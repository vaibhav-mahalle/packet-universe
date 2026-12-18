"""
Packet Transformer - Real-Time Capture Engine (mitmdump addon)

Captures live TCP, UDP, DNS, HTTP/HTTPS, and WebSocket traffic from any browser
routed through mitmdump, and streams structured packet events over SSE on
http://127.0.0.1:8765.
"""

from __future__ import annotations

import json
import os
import queue
import threading
import time
from collections import Counter, OrderedDict, deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any
from urllib.parse import urlparse

from mitmproxy import ctx, dns, http, tcp, udp

API_HOST = os.environ.get("PACKET_API_HOST", "127.0.0.1")
API_PORT = int(os.environ.get("PACKET_API_PORT", "8765"))
WEB_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "web")
STATIC_MIME = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
}
MTU_PAYLOAD_BYTES = 1460
MAX_RECENT_EVENTS = 250
MAX_CACHED_IMAGES = 100
MAX_IMAGE_BYTES = 5 * 1024 * 1024  # 5 MB per image
MAX_STORED_CHUNKS = 512


def _addr_str(addr: tuple[Any, ...] | None) -> str:
    if not addr:
        return "unknown"
    host = addr[0]
    port = addr[1] if len(addr) > 1 else 0
    return f"{host}:{port}"


def _hex_preview(data: bytes, limit: int = 32) -> str:
    if not data:
        return ""
    return " ".join(f"{b:02X}" for b in data[:limit])


def _ascii_preview(data: bytes, limit: int = 64) -> str:
    if not data:
        return ""
    sample = data[:limit]
    return "".join(chr(b) if 32 <= b < 127 else "." for b in sample)


def _classify_content(content_type: str, path: str) -> str:
    ct = (content_type or "").lower().split(";")[0].strip()
    if ct.startswith("image/"):
        return "image"
    if ct in ("text/html", "application/xhtml+xml"):
        return "html"
    if ct in ("application/json", "text/json") or ct.endswith("+json"):
        return "json"
    if "javascript" in ct or ct == "application/ecmascript":
        return "script"
    if ct == "text/css":
        return "style"
    if ct.startswith(("video/", "audio/")):
        return "media"
    if ct.startswith("font/") or "woff" in ct:
        return "font"
    if ct.startswith("text/"):
        return "text"
    lower_path = (path or "").lower().split("?")[0]
    if lower_path.endswith((".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg", ".avif", ".ico")):
        return "image"
    return "other"


def _build_chunks(data: bytes, mtu: int = MTU_PAYLOAD_BYTES) -> list[dict[str, Any]]:
    chunks: list[dict[str, Any]] = []
    total = len(data)
    if total == 0:
        return chunks
    seq = 0
    for offset in range(0, total, mtu):
        if seq >= MAX_STORED_CHUNKS:
            break
        piece = data[offset : offset + mtu]
        chunks.append(
            {
                "seq": seq,
                "offset": offset,
                "size": len(piece),
                "hex": _hex_preview(piece, 24),
                "ascii": _ascii_preview(piece, 24),
            }
        )
        seq += 1
    return chunks


class PacketStore:
    """Thread-safe ring buffer, image cache, and SSE fan-out hub."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._seq = 0
        self._recent: deque[dict[str, Any]] = deque(maxlen=MAX_RECENT_EVENTS)
        self._images: OrderedDict[int, tuple[bytes, str]] = OrderedDict()
        self._chunks: OrderedDict[int, list[dict[str, Any]]] = OrderedDict()
        self._subscribers: set[queue.Queue[str]] = set()
        self._stats = {
            "startedAt": time.time(),
            "totalEvents": 0,
            "tcpEvents": 0,
            "udpEvents": 0,
            "dnsEvents": 0,
            "httpEvents": 0,
            "wsEvents": 0,
            "imageEvents": 0,
            "totalBytes": 0,
        }
        self._hosts: Counter[str] = Counter()

    def next_id(self) -> int:
        with self._lock:
            self._seq += 1
            return self._seq

    def publish(
        self,
        event: dict[str, Any],
        image_bytes: bytes | None = None,
        image_mime: str | None = None,
        chunks: list[dict[str, Any]] | None = None,
    ) -> None:
        payload_line = f"data: {json.dumps(event, separators=(',', ':'))}\n\n"
        with self._lock:
            self._recent.append(event)
            eid = event["id"]
            if image_bytes is not None and image_mime:
                self._images[eid] = (image_bytes, image_mime)
                self._images.move_to_end(eid)
                while len(self._images) > MAX_CACHED_IMAGES:
                    self._images.popitem(last=False)
            if chunks:
                self._chunks[eid] = chunks
                self._chunks.move_to_end(eid)
                while len(self._chunks) > MAX_CACHED_IMAGES * 2:
                    self._chunks.popitem(last=False)

            self._stats["totalEvents"] += 1
            self._stats["totalBytes"] += int(event.get("size", 0))
            transport = event.get("transport", "")
            proto = event.get("protocol", "")
            if transport == "UDP" or proto in ("UDP", "DNS", "QUIC", "HTTP/3"):
                self._stats["udpEvents"] += 1
            else:
                self._stats["tcpEvents"] += 1
            if proto == "DNS":
                self._stats["dnsEvents"] += 1
            elif proto == "WS":
                self._stats["wsEvents"] += 1
            elif proto.startswith("HTTP"):
                self._stats["httpEvents"] += 1
            if event.get("category") == "image":
                self._stats["imageEvents"] += 1
            host = event.get("host")
            if host:
                self._hosts[host] += 1

            dead: list[queue.Queue[str]] = []
            for sub in self._subscribers:
                try:
                    sub.put_nowait(payload_line)
                except queue.Full:
                    dead.append(sub)
            for sub in dead:
                self._subscribers.discard(sub)

    def subscribe(self) -> queue.Queue[str]:
        q: queue.Queue[str] = queue.Queue(maxsize=256)
        with self._lock:
            self._subscribers.add(q)
        return q

    def unsubscribe(self, q: queue.Queue[str]) -> None:
        with self._lock:
            self._subscribers.discard(q)

    def get_recent(self, limit: int = 100) -> list[dict[str, Any]]:
        with self._lock:
            items = list(self._recent)
        return items[-limit:]

    def get_stats(self) -> dict[str, Any]:
        with self._lock:
            return {
                **self._stats,
                "subscribers": len(self._subscribers),
                "cachedImages": len(self._images),
                "topHosts": self._hosts.most_common(10),
            }

    def get_image(self, event_id: int) -> tuple[bytes, str] | None:
        with self._lock:
            return self._images.get(event_id)

    def get_chunks(self, event_id: int) -> list[dict[str, Any]] | None:
        with self._lock:
            return self._chunks.get(event_id)


STORE = PacketStore()

STATUS_HTML = """<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Packet Transformer Capture Engine</title>
  <style>
    body { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; background: #0d1117; color: #e6edf3; margin: 24px; }
    h1 { font-size: 18px; margin: 0 0 12px; color: #58a6ff; }
    .meta { color: #8b949e; margin-bottom: 16px; font-size: 13px; }
    #stats { display: flex; gap: 16px; flex-wrap: wrap; margin-bottom: 16px; font-size: 13px; }
    .pill { background: #161b22; border: 1px solid #30363d; padding: 6px 10px; border-radius: 6px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid #21262d; }
    th { color: #8b949e; }
    .tag { padding: 2px 6px; border-radius: 4px; font-size: 11px; }
    .TCP { background: #1f6feb33; color: #58a6ff; }
    .UDP { background: #a371f733; color: #d2a8ff; }
    .image { background: #2ea04333; color: #3fb950; }
  </style>
</head>
<body>
  <h1>Packet Transformer Capture Engine (Plan 1)</h1>
  <div class="meta">Endpoints: <code>/events</code> (SSE) &middot; <code>/api/recent</code> &middot; <code>/api/stats</code> &middot; <code>/api/image/&lt;id&gt;</code> &middot; <code>/api/packet/&lt;id&gt;/chunks</code></div>
  <div id="stats"></div>
  <table>
    <thead><tr><th>ID</th><th>Transport</th><th>Proto</th><th>Cat</th><th>Host / Path</th><th>Size</th><th>Chunks</th><th>Hex Preview</th></tr></thead>
    <tbody id="rows"></tbody>
  </table>
  <script>
    const rows = document.getElementById('rows');
    const statsEl = document.getElementById('stats');
    function addRow(ev) {
      const tr = document.createElement('tr');
      const urlText = (ev.host || '') + (ev.path ? ev.path.slice(0, 48) : '');
      const imgLink = ev.imageUrl ? ` <a href="${ev.imageUrl}" target="_blank" style="color:#3fb950">[img]</a>` : '';
      tr.innerHTML = `<td>${ev.id}</td><td><span class="tag ${ev.transport}">${ev.transport}</span></td><td>${ev.protocol}</td><td><span class="tag ${ev.category}">${ev.category}</span></td><td>${urlText}${imgLink}</td><td>${ev.size} B</td><td>${ev.chunkCount || 1}</td><td>${(ev.hexPreview || '').slice(0, 35)}</td>`;
      rows.prepend(tr);
      while (rows.children.length > 80) rows.removeChild(rows.lastChild);
    }
    async function refreshStats() {
      const s = await fetch('/api/stats').then(r => r.json());
      statsEl.innerHTML = `<div class="pill">Events: ${s.totalEvents}</div><div class="pill">TCP: ${s.tcpEvents}</div><div class="pill">UDP/QUIC: ${s.udpEvents}</div><div class="pill">Images: ${s.imageEvents}</div><div class="pill">Bytes: ${s.totalBytes}</div>`;
    }
    fetch('/api/recent?limit=30').then(r => r.json()).then(list => list.forEach(addRow));
    refreshStats();
    setInterval(refreshStats, 2000);
    const es = new EventSource('/events');
    es.onmessage = (m) => addRow(JSON.parse(m.data));
  </script>
</body>
</html>
"""


class CaptureAPIHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format: str, *args: Any) -> None:
        # Keep mitmdump output clean.
        return

    def _send_cors(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def _send_json(self, obj: Any, status: int = 200) -> None:
        body = json.dumps(obj).encode("utf-8")
        self.send_response(status)
        self._send_cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self._send_cors()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        if path in ("/", "/index.html", "/styles.css", "/app.js", "/swarm-engine.js", "/data-sources.js", "/network-labs.js", "/learn.html", "/learn.css", "/learn.js", "/story.html", "/story.css", "/story.js"):
            rel = "index.html" if path == "/" else path.lstrip("/")
            file_path = os.path.join(WEB_DIR, rel)
            if os.path.isfile(file_path):
                ext = os.path.splitext(file_path)[1].lower()
                with open(file_path, "rb") as f:
                    body = f.read()
                self.send_response(200)
                self._send_cors()
                self.send_header("Content-Type", STATIC_MIME.get(ext, "application/octet-stream"))
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
            if path == "/":
                body = STATUS_HTML.encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return

        if path == "/health":
            self._send_json({"ok": True, "proxy": "127.0.0.1:8080", "api": f"{API_HOST}:{API_PORT}"})
            return

        if path == "/api/stats":
            self._send_json(STORE.get_stats())
            return

        if path == "/api/recent":
            limit = 100
            if parsed.query:
                for part in parsed.query.split("&"):
                    if part.startswith("limit="):
                        try:
                            limit = max(1, min(MAX_RECENT_EVENTS, int(part.split("=", 1)[1])))
                        except ValueError:
                            pass
            self._send_json(STORE.get_recent(limit))
            return

        if path.startswith("/api/image/"):
            try:
                eid = int(path.split("/")[-1])
            except ValueError:
                self._send_json({"error": "invalid id"}, 400)
                return
            item = STORE.get_image(eid)
            if not item:
                self._send_json({"error": "image not found"}, 404)
                return
            raw, mime = item
            self.send_response(200)
            self._send_cors()
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Cache-Control", "public, max-age=300")
            self.end_headers()
            self.wfile.write(raw)
            return

        if path.startswith("/api/packet/") and path.endswith("/chunks"):
            parts = path.strip("/").split("/")
            if len(parts) != 4:
                self._send_json({"error": "invalid path"}, 400)
                return
            try:
                eid = int(parts[2])
            except ValueError:
                self._send_json({"error": "invalid id"}, 400)
                return
            chunks = STORE.get_chunks(eid)
            if chunks is None:
                self._send_json({"error": "chunks not found"}, 404)
                return
            self._send_json({"id": eid, "mtu": MTU_PAYLOAD_BYTES, "chunks": chunks})
            return

        if path == "/events":
            self.send_response(200)
            self._send_cors()
            self.send_header("Content-Type", "text/event-stream; charset=utf-8")
            self.send_header("Cache-Control", "no-cache")
            self.send_header("Connection", "keep-alive")
            self.end_headers()

            sub = STORE.subscribe()
            try:
                self.wfile.write(b": connected\n\n")
                self.wfile.flush()
                while True:
                    try:
                        msg = sub.get(timeout=15.0)
                        self.wfile.write(msg.encode("utf-8"))
                        self.wfile.flush()
                    except queue.Empty:
                        self.wfile.write(b": keepalive\n\n")
                        self.wfile.flush()
            except (BrokenPipeError, ConnectionResetError, OSError):
                pass
            finally:
                STORE.unsubscribe(sub)
            return

        self._send_json({"error": "not found"}, 404)


class PacketCaptureAddon:
    """mitmproxy addon that captures TCP, UDP, DNS, HTTP/HTTPS, and WebSocket traffic."""

    def __init__(self) -> None:
        self._server: ThreadingHTTPServer | None = None
        self._thread: threading.Thread | None = None

    def running(self) -> None:
        if self._server is not None:
            return
        self._server = ThreadingHTTPServer((API_HOST, API_PORT), CaptureAPIHandler)
        self._server.daemon_threads = True
        self._thread = threading.Thread(target=self._server.serve_forever, daemon=True)
        self._thread.start()
        ctx.log.info(f"[PacketCapture] Live SSE API listening on http://{API_HOST}:{API_PORT}")

    def done(self) -> None:
        if self._server is not None:
            self._server.shutdown()
            self._server.server_close()
            self._server = None

    def _is_self_traffic(self, host: str | None, port: int | None) -> bool:
        return host in ("127.0.0.1", "localhost") and port == API_PORT

    def response(self, flow: http.HTTPFlow) -> None:
        req = flow.request
        resp = flow.response
        if resp is None or self._is_self_traffic(req.host, req.port):
            return

        raw_body = resp.raw_content or b""
        decoded_body = resp.content or raw_body
        content_type = resp.headers.get("content-type", "")
        category = _classify_content(content_type, req.path)
        http_ver = req.http_version or "HTTP/1.1"
        transport = "UDP" if "3" in http_ver else "TCP"

        server_addr = _addr_str(flow.server_conn.peername if flow.server_conn else None)
        client_addr = _addr_str(flow.client_conn.peername if flow.client_conn else None)
        tls_ver = flow.server_conn.tls_version if flow.server_conn else None
        sni = flow.server_conn.sni if flow.server_conn else None

        duration_ms = 0
        if resp.timestamp_end and req.timestamp_start:
            duration_ms = max(0, int((resp.timestamp_end - req.timestamp_start) * 1000))

        eid = STORE.next_id()
        chunks = _build_chunks(decoded_body if category == "image" else raw_body)
        chunk_count = max(1, (len(raw_body) + MTU_PAYLOAD_BYTES - 1) // MTU_PAYLOAD_BYTES)

        image_bytes: bytes | None = None
        image_mime: str | None = None
        image_url: str | None = None
        if category == "image" and 0 < len(decoded_body) <= MAX_IMAGE_BYTES:
            image_bytes = decoded_body
            image_mime = content_type.split(";")[0].strip() or "application/octet-stream"
            image_url = f"/api/image/{eid}"

        text_preview = ""
        if category in ("html", "json", "script", "style", "text"):
            text_preview = decoded_body[:160].decode("utf-8", errors="replace").replace("\n", " ")

        event = {
            "id": eid,
            "timestamp": time.time(),
            "direction": "inbound",
            "transport": transport,
            "protocol": http_ver,
            "tls": tls_ver or ("HTTPS" if req.scheme == "https" else "PLAIN"),
            "sni": sni or req.host,
            "src": server_addr,
            "dst": client_addr,
            "method": req.method,
            "host": req.pretty_host,
            "path": req.path[:200],
            "status": resp.status_code,
            "contentType": content_type.split(";")[0].strip(),
            "category": category,
            "size": len(raw_body),
            "decodedSize": len(decoded_body),
            "durationMs": duration_ms,
            "chunkCount": chunk_count,
            "chunksUrl": f"/api/packet/{eid}/chunks" if chunks else None,
            "imageUrl": image_url,
            "hexPreview": _hex_preview(decoded_body if category == "image" else raw_body, 32),
            "textPreview": text_preview,
        }
        STORE.publish(event, image_bytes=image_bytes, image_mime=image_mime, chunks=chunks)

    def dns_response(self, flow: dns.DNSFlow) -> None:
        if not flow.request or not flow.request.questions:
            return
        q = flow.request.questions[0]
        answers = []
        if flow.response and flow.response.answers:
            answers = [str(a.data) for a in flow.response.answers[:4]]
        raw_size = len(flow.response.packed) if flow.response else 0
        eid = STORE.next_id()
        event = {
            "id": eid,
            "timestamp": time.time(),
            "direction": "inbound",
            "transport": "UDP",
            "protocol": "DNS",
            "src": _addr_str(flow.server_conn.peername if flow.server_conn else None),
            "dst": _addr_str(flow.client_conn.peername if flow.client_conn else None),
            "host": q.name,
            "path": ", ".join(answers),
            "category": "dns",
            "size": raw_size,
            "chunkCount": 1,
            "hexPreview": _hex_preview(flow.response.packed, 24) if flow.response else "",
        }
        STORE.publish(event)

    def tcp_message(self, flow: tcp.TCPFlow) -> None:
        if not flow.messages:
            return
        msg = flow.messages[-1]
        data = msg.content or b""
        eid = STORE.next_id()
        event = {
            "id": eid,
            "timestamp": time.time(),
            "direction": "outbound" if msg.from_client else "inbound",
            "transport": "TCP",
            "protocol": "TCP",
            "src": _addr_str(flow.client_conn.peername if msg.from_client else flow.server_conn.peername),
            "dst": _addr_str(flow.server_conn.peername if msg.from_client else flow.client_conn.peername),
            "host": flow.server_conn.sni or _addr_str(flow.server_conn.peername),
            "path": "",
            "category": "raw",
            "size": len(data),
            "chunkCount": max(1, (len(data) + MTU_PAYLOAD_BYTES - 1) // MTU_PAYLOAD_BYTES),
            "hexPreview": _hex_preview(data, 32),
        }
        STORE.publish(event)

    def udp_message(self, flow: udp.UDPFlow) -> None:
        if not flow.messages:
            return
        msg = flow.messages[-1]
        data = msg.content or b""
        eid = STORE.next_id()
        event = {
            "id": eid,
            "timestamp": time.time(),
            "direction": "outbound" if msg.from_client else "inbound",
            "transport": "UDP",
            "protocol": "UDP",
            "src": _addr_str(flow.client_conn.peername if msg.from_client else flow.server_conn.peername),
            "dst": _addr_str(flow.server_conn.peername if msg.from_client else flow.client_conn.peername),
            "host": _addr_str(flow.server_conn.peername),
            "path": "",
            "category": "raw",
            "size": len(data),
            "chunkCount": 1,
            "hexPreview": _hex_preview(data, 32),
        }
        STORE.publish(event)

    def websocket_message(self, flow: http.HTTPFlow) -> None:
        if not flow.websocket or not flow.websocket.messages:
            return
        msg = flow.websocket.messages[-1]
        data = msg.content if isinstance(msg.content, bytes) else str(msg.content).encode("utf-8")
        eid = STORE.next_id()
        event = {
            "id": eid,
            "timestamp": time.time(),
            "direction": "outbound" if msg.from_client else "inbound",
            "transport": "TCP",
            "protocol": "WS",
            "src": _addr_str(flow.client_conn.peername if msg.from_client else flow.server_conn.peername),
            "dst": _addr_str(flow.server_conn.peername if msg.from_client else flow.client_conn.peername),
            "host": flow.request.pretty_host,
            "path": flow.request.path[:120],
            "category": "websocket",
            "size": len(data),
            "chunkCount": 1,
            "hexPreview": _hex_preview(data, 32),
            "textPreview": _ascii_preview(data, 120),
        }
        STORE.publish(event)


addons = [PacketCaptureAddon()]

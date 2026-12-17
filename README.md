# PACKET // UNIVERSE

Interactive 3D WebGL network packet visualizer and computer-networks lab built with Three.js, custom GLSL shaders, and an optional local `mitmdump` live capture engine.

## Features

- **Stage 1 — DNS 3D Galaxy (UDP:53):** Recursive -> Root -> TLD -> Authoritative hop cascade with TTL countdown ring, Cache Hit vs Cache Miss, and TTL flush.
- **Stage 2 — TCP Handshake & Congestion (`cwnd`):** 3-Way Handshake (`SYN -> SYN-ACK -> ACK`), live AIMD sawtooth `cwnd` chart, `Inject Packet Loss` (shattered packets + 3 Duplicate ACKs + Fast Retransmit), and `TIME_WAIT`.
- **Stage 3 — TLS 1.3 & mTLS Shield:** Asymmetric key exchange, Leaf -> Intermediate -> Root CA certificate chain verification, AES-GCM cipher tunnel, Load Balancer TLS termination, and Corrupt Cert chaos.
- **Stage 4 — Multi-Path 3D Packet Swarm Morph:** 5,040 instanced 3D metallic packet slabs travel along 4 distinct TCP/UDP router paths and morph into real fetched website images.
- **One-Click `▶ Full Journey`:** Traces your active live request end-to-end from DNS to 3D Swarm Morph.
- **Zero-Overlap Docked Inspector:** `X-Ray` (L2–L7 encapsulation stack + Cisco interview Q&A), `Stream` (live captured assets), and `Hex` (real 1460-byte MTU packet chunks).
- **Three Zero-Cost Input Modes:**
  1. **Public Fetch:** Streams real CORS-enabled images (Wikimedia Commons / Dog CEO / direct URLs) via `ReadableStream`.
  2. **Chrome `.HAR` Drop:** Drop any `.har` capture from Chrome DevTools to replay real website traffic 100% client-side.
  3. **Local Live Chrome Engine:** Captures real HTTPS/TCP/UDP/DNS traffic from any website in an isolated Chrome window via `mitmdump`.

## Run Locally (Static Web Preview)

```bash
python3 -m http.server 8788 --bind 127.0.0.1 --directory web
```

Open `http://127.0.0.1:8788/`.

## Run Local Live Chrome Capture (Any Website)

Requires `mitmproxy` (`brew install mitmproxy`) and Google Chrome on macOS:

```bash
./start_capture.sh
```

This launches `mitmdump` on `127.0.0.1:8080`, serves the 3D UI + live SSE stream on `http://127.0.0.1:8765`, and opens an isolated Chrome window without modifying your main Chrome profile or system proxy.

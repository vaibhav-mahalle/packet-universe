/**
 * Networking Essentials · Chapter 1 Interactive Visual Guide
 *
 * 1. Real RFC 32-bit Packet Header Inspector (Eth / IPv4 / TCP 20B vs UDP 8B / Payload)
 * 2. Byte-by-Byte JSON (40B) vs Protobuf (15B) Serialization Inspector
 * 3. High-DPI 2D Vector Wire Simulator: TCP (3-Way Handshake + Reorder Buffer + 3 Dup ACKs + Fast Retransmit)
 *    vs UDP (Connectionless Fire-and-Forget + Visible Gap on Loss)
 */

// ==================== 1A. PACKET HEADER ANATOMY ====================
const HEADERS = {
  eth: [
    { name: 'Dest MAC (6B)', span: 16, meta: 'Bytes 0–5 · MAC: AA:BB:CC:DD:EE:FF', desc: 'Hardware address of the next-hop router or local NIC on your LAN.' },
    { name: 'Src MAC (6B)', span: 16, meta: 'Bytes 6–11 · MAC: 10:22:33:44:55:66', desc: 'Hardware address of the sending network interface. Rewritten at every L3 router hop.' },
    { name: 'EtherType (2B)', span: 32, meta: 'Bytes 12–13 · 0x0800 (IPv4) / 0x86DD (IPv6)', desc: 'Tells the OS kernel which Layer 3 protocol sits inside this Ethernet frame.' },
  ],
  ip: [
    { name: 'Ver/IHL', span: 8, meta: 'Byte 0 · 0x45 (IPv4, 20B header)', desc: 'IP version (4) and header length in 32-bit words (5 × 4 = 20 bytes).' },
    { name: 'DSCP/ECN', span: 8, meta: 'Byte 1 · QoS & Congestion Flag', desc: 'Priority marking and Explicit Congestion Notification bits set by routers.' },
    { name: 'Total Length (16b)', span: 16, meta: 'Bytes 2–3 · Max 1500B on Ethernet MTU', desc: 'Total IP packet size in bytes (header + TCP/UDP + payload).' },
    { name: 'Identification (16b)', span: 16, meta: 'Bytes 4–5 · Fragment ID', desc: 'Groups IP fragments if a packet is split by a smaller MTU link.' },
    { name: 'Flags & Frag Offset', span: 16, meta: 'Bytes 6–7 · DF (Don’t Fragment)', desc: 'Controls IP fragmentation along intermediate routers.' },
    { name: 'TTL (8b)', span: 8, meta: 'Byte 8 · e.g. 64 hops', desc: 'Decremented by 1 at every router hop. Prevents packets from looping forever on the internet.' },
    { name: 'Protocol (8b)', span: 8, meta: 'Byte 9 · 6 = TCP, 17 = UDP', desc: 'Identifies the Layer 4 transport protocol carried inside this IP packet.' },
    { name: 'Header Checksum', span: 16, meta: 'Bytes 10–11 · Integrity check', desc: 'Verifies the IP header was not corrupted in transit.' },
    { name: 'Source IP Address (32b)', span: 32, meta: 'Bytes 12–15 · e.g. 192.168.1.42', desc: 'Routable IP address of the sender (or NAT public IP on the internet).' },
    { name: 'Destination IP Address (32b)', span: 32, meta: 'Bytes 16–19 · e.g. 103.102.166.224', desc: 'Target server IP resolved earlier via DNS.' },
  ],
  tcp: [
    { name: 'Source Port (16b)', span: 16, meta: 'Bytes 0–1 · e.g. 54321 (ephemeral)', desc: 'Identifies the client browser socket so the OS delivers replies to the right tab.' },
    { name: 'Dest Port (16b)', span: 16, meta: 'Bytes 2–3 · 443 (HTTPS)', desc: 'Identifies the server process listening for incoming traffic.' },
    { name: 'Sequence Number (32b)', span: 32, meta: 'Bytes 4–7 · e.g. 0x000003E8 (1000)', desc: 'Marks the byte offset of this segment so the receiver reassembles out-of-order packets cleanly.' },
    { name: 'Acknowledgment Number (32b)', span: 32, meta: 'Bytes 8–11 · Next expected byte', desc: 'Confirms all bytes before this number arrived safely. Missing ACKs trigger retransmission.' },
    { name: 'Offset', span: 8, meta: 'Byte 12 · Header size', desc: 'TCP header length (20 bytes minimum, up to 60 bytes with options).' },
    { name: 'Flags (SYN/ACK)', span: 8, meta: 'Byte 13 · SYN, ACK, FIN, RST control bits', desc: 'Drives the 3-Way Handshake (SYN, SYN-ACK, ACK) and 4-Way Teardown (FIN).' },
    { name: 'Window Size / rwnd (16b)', span: 16, meta: 'Bytes 14–15 · e.g. 65535 B', desc: 'Flow control valve: advertises how much free space remains in the receiver OS buffer.' },
    { name: 'Checksum (16b)', span: 16, meta: 'Bytes 16–17 · Error check', desc: 'Detects bit flips in the TCP header and payload.' },
    { name: 'Urgent Ptr (16b)', span: 16, meta: 'Bytes 18–19 · Legacy pointer', desc: 'Rarely used today; points to urgent out-of-band data when URG flag is set.' },
  ],
  udp: [
    { name: 'Source Port (16b)', span: 16, meta: 'Bytes 0–1 · e.g. 51820', desc: 'Optional reply port on the sender.' },
    { name: 'Dest Port (16b)', span: 16, meta: 'Bytes 2–3 · e.g. 53 (DNS) / 443 (QUIC)', desc: 'Target service port on the receiver.' },
    { name: 'Length (16b)', span: 16, meta: 'Bytes 4–5 · Header + payload size', desc: 'Total UDP datagram length in bytes. Minimum is 8 bytes.' },
    { name: 'Checksum (16b)', span: 16, meta: 'Bytes 6–7 · Integrity check', desc: 'Checks for bit errors. Notice what is missing: no Seq, no Ack, no Flags, no Window!' },
  ],
  payload: [
    { name: 'TLS 1.3 Record Header (5B)', span: 12, meta: 'Encrypted L6 wrapper', desc: 'Wraps HTTP/2 or gRPC bytes with AES-GCM encryption and authentication tag.' },
    { name: 'Application Data (up to 1460B MSS)', span: 20, meta: 'HTTP/2, JSON, Protobuf, or Image bytes', desc: '1500B Ethernet MTU minus 20B IPv4 minus 20B TCP leaves 1460 bytes per TCP segment.' },
  ],
};

let currentL4 = 'tcp';
let currentLayer = 'l4';

const rfcGrid = document.getElementById('rfc-grid');
const detailBadge = document.getElementById('detail-badge');
const detailTitle = document.getElementById('detail-title');
const detailMeta = document.getElementById('detail-meta');
const detailDesc = document.getElementById('detail-desc');
const l4Strip = document.getElementById('l4-strip');
const l4StripName = document.getElementById('l4-strip-name');
const l4StripBytes = document.getElementById('l4-strip-bytes');

function renderHeaderGrid() {
  const key = currentLayer === 'l4' ? currentL4 : currentLayer;
  const fields = HEADERS[key];
  rfcGrid.innerHTML = '';

  fields.forEach((f, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'rfc-field' + (idx === (key === 'tcp' ? 2 : 0) ? ' selected' : '');
    btn.style.gridColumn = `span ${f.span}`;
    btn.textContent = f.name;
    btn.addEventListener('click', () => {
      rfcGrid.querySelectorAll('.rfc-field').forEach((el) => el.classList.remove('selected'));
      btn.classList.add('selected');
      showFieldDetail(key.toUpperCase(), f);
    });
    rfcGrid.appendChild(btn);
  });

  const defaultField = fields[key === 'tcp' ? 2 : 0];
  showFieldDetail(key.toUpperCase(), defaultField);
}

function showFieldDetail(proto, f) {
  detailBadge.textContent = `${proto} · ${f.span} BITS`;
  detailTitle.textContent = f.name;
  detailMeta.innerHTML = f.meta;
  detailDesc.textContent = f.desc;
}

document.getElementById('transport-switch').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-proto]');
  if (!btn) return;
  currentL4 = btn.dataset.proto;
  document.querySelectorAll('#transport-switch .seg').forEach((b) => b.classList.toggle('active', b === btn));
  l4StripName.textContent = currentL4.toUpperCase();
  l4StripBytes.textContent = currentL4 === 'tcp' ? '20 B' : '8 B';
  l4Strip.style.flex = currentL4 === 'tcp' ? '20' : '8';
  currentLayer = 'l4';
  document.querySelectorAll('.frame-seg').forEach((s) => s.classList.toggle('active', s.dataset.layer === 'l4'));
  renderHeaderGrid();
});

document.getElementById('frame-strip').addEventListener('click', (e) => {
  const seg = e.target.closest('.frame-seg[data-layer]');
  if (!seg) return;
  currentLayer = seg.dataset.layer;
  document.querySelectorAll('.frame-seg').forEach((s) => s.classList.toggle('active', s === seg));
  renderHeaderGrid();
});

renderHeaderGrid();

// ==================== 1B. JSON vs PROTOBUF TILES ====================
const JSON_BYTES = [
  { ch: '{', cls: 'syntax', f: 'none' },
  { ch: '"', cls: 'syntax', f: 'id' }, { ch: 'i', cls: 'syntax', f: 'id' }, { ch: 'd', cls: 'syntax', f: 'id' }, { ch: '"', cls: 'syntax', f: 'id' }, { ch: ':', cls: 'syntax', f: 'id' },
  { ch: '"', cls: 'syntax', f: 'id' }, { ch: '1', cls: 'data', f: 'id' }, { ch: '2', cls: 'data', f: 'id' }, { ch: '3', cls: 'data', f: 'id' }, { ch: '"', cls: 'syntax', f: 'id' },
  { ch: ',', cls: 'syntax', f: 'none' },
  { ch: '"', cls: 'syntax', f: 'name' }, { ch: 'n', cls: 'syntax', f: 'name' }, { ch: 'a', cls: 'syntax', f: 'name' }, { ch: 'm', cls: 'syntax', f: 'name' }, { ch: 'e', cls: 'syntax', f: 'name' }, { ch: '"', cls: 'syntax', f: 'name' }, { ch: ':', cls: 'syntax', f: 'name' },
  { ch: '"', cls: 'syntax', f: 'name' },
  { ch: 'J', cls: 'data', f: 'name' }, { ch: 'o', cls: 'data', f: 'name' }, { ch: 'h', cls: 'data', f: 'name' }, { ch: 'n', cls: 'data', f: 'name' }, { ch: '·', cls: 'data', f: 'name' }, { ch: 'D', cls: 'data', f: 'name' }, { ch: 'o', cls: 'data', f: 'name' }, { ch: 'e', cls: 'data', f: 'name' },
  { ch: '"', cls: 'syntax', f: 'name' }, { ch: '}', cls: 'syntax', f: 'none' },
];

const PROTO_BYTES = [
  { ch: '0A', tip: 'Field #1 (string)', cls: 'tag', f: 'id' },
  { ch: '03', tip: 'Length = 3', cls: 'tag', f: 'id' },
  { ch: '31', tip: '"1"', cls: 'data', f: 'id' },
  { ch: '32', tip: '"2"', cls: 'data', f: 'id' },
  { ch: '33', tip: '"3"', cls: 'data', f: 'id' },
  { ch: '12', tip: 'Field #2 (string)', cls: 'tag', f: 'name' },
  { ch: '08', tip: 'Length = 8', cls: 'tag', f: 'name' },
  { ch: '4A', tip: '"J"', cls: 'data', f: 'name' },
  { ch: '6F', tip: '"o"', cls: 'data', f: 'name' },
  { ch: '68', tip: '"h"', cls: 'data', f: 'name' },
  { ch: '6E', tip: '"n"', cls: 'data', f: 'name' },
  { ch: '20', tip: '" "', cls: 'data', f: 'name' },
  { ch: '44', tip: '"D"', cls: 'data', f: 'name' },
  { ch: '6F', tip: '"o"', cls: 'data', f: 'name' },
  { ch: '65', tip: '"e"', cls: 'data', f: 'name' },
];

function renderSerialization(filter = 'all') {
  const jEl = document.getElementById('json-tiles');
  const pEl = document.getElementById('proto-tiles');
  jEl.innerHTML = JSON_BYTES.map(
    (b) => `<span class="btile ${b.cls} ${filter !== 'all' && b.f !== filter ? 'dim' : ''}">${b.ch}</span>`
  ).join('');
  pEl.innerHTML = PROTO_BYTES.map(
    (b) => `<span class="btile ${b.cls} ${filter !== 'all' && b.f !== filter ? 'dim' : ''}" title="${b.tip}">${b.ch}</span>`
  ).join('');
}

document.getElementById('schema-pills').addEventListener('click', (e) => {
  const pill = e.target.closest('.pill[data-field]');
  if (!pill) return;
  document.querySelectorAll('#schema-pills .pill').forEach((p) => p.classList.toggle('active', p === pill));
  renderSerialization(pill.dataset.field);
});
renderSerialization('all');

// ==================== 2. HIGH-DPI 2D VECTOR WIRE SIMULATOR ====================
const canvas = document.getElementById('wire-canvas');
const ctx = canvas.getContext('2d');
const simLog = document.getElementById('sim-log');

const sim = {
  mode: 'tcp', // tcp | udp
  paused: false,
  pace: 0.85,
  phase: 'handshake', // handshake | stream
  handshakeStep: 0,
  nextSeq: 1,
  expectedSeq: 1,
  dropNext: false,
  spawnTimer: 0,
  packets: [], // { label, seq, kind, dir, t, speed, color, dropped, x, y }
  buffered: new Set(),
  delivered: [],
  dupAckCount: 0,
  retxCount: 0,
  lostCount: 0,
  bursts: [], // { x, y, life }
};

function updateMetrics() {
  document.getElementById('m-delivered').textContent = String(sim.delivered.filter((d) => d !== 'GAP').length);
  document.getElementById('m-buffered').textContent = String(sim.buffered.size);
  document.getElementById('m-retx').textContent = String(sim.retxCount);
  document.getElementById('m-lost').textContent = String(sim.lostCount);
}

function resetSim() {
  sim.packets = [];
  sim.buffered.clear();
  sim.delivered = [];
  sim.bursts = [];
  sim.nextSeq = 1;
  sim.expectedSeq = 1;
  sim.dropNext = false;
  sim.dupAckCount = 0;
  sim.retxCount = 0;
  sim.lostCount = 0;
  sim.spawnTimer = 0;
  updateMetrics();

  if (sim.mode === 'tcp') {
    sim.phase = 'handshake';
    sim.handshakeStep = 1;
    simLog.textContent = 'TCP Step 1/3: Client sends SYN to establish stateful connection...';
    sim.packets.push({ label: 'SYN', kind: 'syn', dir: 1, t: 0, speed: 0.55, color: '#2563eb' });
  } else {
    sim.phase = 'stream';
    simLog.textContent = 'UDP: Zero handshake! Datagrams stream immediately with no delivery guarantee.';
  }
}

function spawnDropBurst(x, y) {
  sim.bursts.push({ x, y, life: 1.0 });
}

function dropPacket(p) {
  p.dropped = true;
  sim.lostCount++;
  spawnDropBurst(p.x, p.y);
  updateMetrics();
  if (sim.mode === 'tcp') {
    simLog.textContent = `TCP: ${p.label} DROPPED in transit! Later packets will stall in the server reorder buffer until Fast Retransmit.`;
  } else {
    simLog.textContent = `UDP: ${p.label} DROPPED! No ACK, no retransmit — receiver keeps going with a visible gap.`;
  }
}

function handleArrival(p) {
  if (sim.mode === 'tcp') {
    if (p.kind === 'syn') {
      simLog.textContent = 'TCP Step 2/3: Server replies SYN-ACK...';
      sim.packets.push({ label: 'SYN-ACK', kind: 'synack', dir: -1, t: 0, speed: 0.55, color: '#059669' });
      return;
    }
    if (p.kind === 'synack') {
      simLog.textContent = 'TCP Step 3/3: Client sends ACK -> Connection ESTABLISHED. Streaming ordered segments.';
      sim.packets.push({ label: 'ACK', kind: 'ack0', dir: 1, t: 0, speed: 0.65, color: '#d97706' });
      return;
    }
    if (p.kind === 'ack0') {
      sim.phase = 'stream';
      return;
    }
    if (p.kind === 'data') {
      if (p.seq === sim.expectedSeq) {
        sim.delivered.push(p.seq);
        sim.expectedSeq++;
        while (sim.buffered.has(sim.expectedSeq)) {
          sim.buffered.delete(sim.expectedSeq);
          sim.delivered.push(sim.expectedSeq);
          sim.expectedSeq++;
        }
        if (sim.delivered.length > 14) sim.delivered.shift();
        sim.packets.push({ label: `ACK ${sim.expectedSeq}`, kind: 'ack', seq: sim.expectedSeq, dir: -1, t: 0, speed: 0.72, color: '#059669' });
        if (p.retx) {
          simLog.textContent = `TCP: Retransmitted SEQ ${p.seq} arrived! Server flushed reorder buffer in exact order.`;
        }
      } else if (p.seq > sim.expectedSeq) {
        sim.buffered.add(p.seq);
        sim.packets.push({ label: `DUP ACK ${sim.expectedSeq}`, kind: 'dupack', seq: sim.expectedSeq, dir: -1, t: 0, speed: 0.75, color: '#d97706' });
      }
      updateMetrics();
      return;
    }
    if (p.kind === 'dupack') {
      sim.dupAckCount++;
      if (sim.dupAckCount === 3) {
        sim.dupAckCount = 0;
        sim.retxCount++;
        updateMetrics();
        simLog.textContent = `TCP: 3 Duplicate ACKs received! Triggering Fast Retransmit for SEQ ${p.seq}...`;
        sim.packets.push({
          label: `RETX ${p.seq}`,
          kind: 'data',
          seq: p.seq,
          retx: true,
          dir: 1,
          t: 0,
          speed: 0.62,
          color: '#d97706',
        });
      }
      return;
    }
  } else {
    // UDP: deliver immediately even if earlier datagram was lost
    if (p.kind === 'data') {
      if (p.seq > sim.expectedSeq) {
        sim.delivered.push('GAP');
      }
      sim.delivered.push(p.seq);
      sim.expectedSeq = Math.max(sim.expectedSeq, p.seq + 1);
      if (sim.delivered.length > 14) sim.delivered.shift();
      updateMetrics();
    }
  }
}

function resizeCanvas() {
  const rect = canvas.parentElement.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(300, Math.floor(rect.width * dpr));
  canvas.height = Math.max(240, Math.floor(rect.height * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

function getThemeColors() {
  const dark = document.body.classList.contains('dark');
  return {
    bg: dark ? '#111827' : '#f1f5f9',
    card: dark ? '#0f1524' : '#ffffff',
    border: dark ? '#334155' : '#cbd5e1',
    ink: dark ? '#f1f5f9' : '#0f172a',
    muted: dark ? '#94a3b8' : '#64748b',
    wire: dark ? '#334155' : '#cbd5e1',
  };
}

let lastTime = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  const rect = canvas.parentElement.getBoundingClientRect();
  const W = rect.width;
  const H = rect.height;
  const C = getThemeColors();

  if (!sim.paused) {
    if (sim.phase === 'stream') {
      sim.spawnTimer += dt * sim.pace;
      const interval = sim.mode === 'tcp' ? 0.95 : 0.65;
      if (sim.spawnTimer >= interval) {
        sim.spawnTimer = 0;
        const seq = sim.nextSeq++;
        const isTcp = sim.mode === 'tcp';
        const pkt = {
          label: isTcp ? `SEQ ${seq}` : `DGRAM ${seq}`,
          kind: 'data',
          seq,
          dir: 1,
          t: 0,
          speed: isTcp ? 0.45 : 0.62,
          color: isTcp ? '#2563eb' : '#059669',
          willDrop: sim.dropNext,
        };
        if (sim.dropNext) sim.dropNext = false;
        sim.packets.push(pkt);
      }
    }

    for (let i = sim.packets.length - 1; i >= 0; i--) {
      const p = sim.packets[i];
      p.t += dt * p.speed * sim.pace;
      if (p.willDrop && p.t >= 0.48 && !p.dropped) {
        dropPacket(p);
        sim.packets.splice(i, 1);
        continue;
      }
      if (p.t >= 1) {
        sim.packets.splice(i, 1);
        handleArrival(p);
      }
    }

    for (let i = sim.bursts.length - 1; i >= 0; i--) {
      sim.bursts[i].life -= dt * 1.4;
      if (sim.bursts[i].life <= 0) sim.bursts.splice(i, 1);
    }
  }

  // --- Draw Crisp Vector Diagram ---
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);

  const boxW = Math.min(180, W * 0.22);
  const boxH = 190;
  const leftX = 24;
  const rightX = W - boxW - 24;
  const topY = (H - boxH) / 2;
  const wireY1 = topY + 62;
  const wireY2 = topY + 132;

  // Wire lanes
  ctx.strokeStyle = C.wire;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(leftX + boxW, wireY1);
  ctx.lineTo(rightX, wireY1);
  ctx.moveTo(leftX + boxW, wireY2);
  ctx.lineTo(rightX, wireY2);
  ctx.stroke();

  ctx.fillStyle = C.muted;
  ctx.font = '600 10px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('CLIENT -> SERVER (DATA)', W / 2, wireY1 - 22);
  ctx.fillText(sim.mode === 'tcp' ? 'SERVER -> CLIENT (ACK / DUP ACK)' : 'NO RETURN ACKS IN UDP', W / 2, wireY2 + 28);

  // Client & Server Boxes
  const drawHost = (x, title, sub) => {
    ctx.fillStyle = C.card;
    ctx.strokeStyle = C.border;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x, topY, boxW, boxH, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = C.ink;
    ctx.font = '700 13px "Inter", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(title, x + 14, topY + 26);

    ctx.fillStyle = C.muted;
    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.fillText(sub, x + 14, topY + 44);
  };

  drawHost(leftX, 'Client (Mac)', sim.mode === 'tcp' ? 'Kernel Send Buf' : 'UDP Socket');
  drawHost(rightX, 'Server (:443)', sim.mode === 'tcp' ? 'Kernel Recv Buf' : 'UDP Receiver');

  // Reorder buffer pills inside Server box
  if (sim.mode === 'tcp') {
    ctx.fillStyle = C.muted;
    ctx.font = '600 9px "JetBrains Mono", monospace';
    ctx.fillText(`REORDER BUF (${sim.buffered.size})`, rightX + 14, topY + 72);
    let bx = rightX + 14;
    for (const seq of Array.from(sim.buffered).slice(0, 4)) {
      ctx.fillStyle = '#d97706';
      ctx.beginPath();
      ctx.roundRect(bx, topY + 80, 32, 20, 4);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.fillText(`#${seq}`, bx + 16, topY + 93);
      bx += 36;
    }
    ctx.textAlign = 'left';
  }

  // Delivered stream strip at bottom of Server box
  ctx.fillStyle = C.muted;
  ctx.font = '600 9px "JetBrains Mono", monospace';
  ctx.fillText('DELIVERED TO APP', rightX + 14, topY + 132);
  let dx = rightX + 14;
  for (const item of sim.delivered.slice(-5)) {
    const isGap = item === 'GAP';
    ctx.fillStyle = isGap ? '#dc2626' : '#059669';
    ctx.beginPath();
    ctx.roundRect(dx, topY + 140, 28, 20, 4);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.fillText(isGap ? '×' : String(item), dx + 14, topY + 153);
    dx += 31;
  }

  // Draw Packets in Flight
  for (const p of sim.packets) {
    const pw = 74;
    const ph = 24;
    const pad = pw / 2 + 8;
    const xStart = p.dir === 1 ? leftX + boxW + pad : rightX - pad;
    const xEnd = p.dir === 1 ? rightX - pad : leftX + boxW + pad;
    p.x = xStart + (xEnd - xStart) * p.t;
    p.y = p.dir === 1 ? wireY1 : wireY2;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.roundRect(p.x - pw / 2, p.y - ph / 2, pw, ph, 6);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(p.label, p.x, p.y + 4);
  }

  // Draw Loss Markers
  for (const b of sim.bursts) {
    ctx.save();
    ctx.globalAlpha = b.life;
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(b.x, b.y, 12 + (1 - b.life) * 28, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#dc2626';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('✕ LOST', b.x, b.y - 14);
    ctx.restore();
  }
}

// Click any flying packet on the canvas to drop it directly!
canvas.addEventListener('click', (e) => {
  const rect = canvas.getBoundingClientRect();
  const mx = e.clientX - rect.left;
  const my = e.clientY - rect.top;
  for (let i = sim.packets.length - 1; i >= 0; i--) {
    const p = sim.packets[i];
    if (p.kind === 'data' && Math.abs(mx - p.x) < 42 && Math.abs(my - p.y) < 18) {
      dropPacket(p);
      sim.packets.splice(i, 1);
      return;
    }
  }
});

document.getElementById('sim-proto-switch').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-mode]');
  if (!btn) return;
  sim.mode = btn.dataset.mode;
  document.querySelectorAll('#sim-proto-switch .seg').forEach((b) => b.classList.toggle('active', b === btn));
  resetSim();
});

document.getElementById('sim-restart').addEventListener('click', resetSim);
document.getElementById('sim-drop').addEventListener('click', () => {
  const activeData = sim.packets.find((p) => p.kind === 'data' && p.t > 0.1 && p.t < 0.85);
  if (activeData) {
    dropPacket(activeData);
    sim.packets = sim.packets.filter((p) => p !== activeData);
  } else {
    sim.dropNext = true;
  }
});

const pauseBtn = document.getElementById('sim-pause');
pauseBtn.addEventListener('click', () => {
  sim.paused = !sim.paused;
  pauseBtn.textContent = sim.paused ? 'Resume' : 'Pause';
});

const paceSlider = document.getElementById('sim-pace-slider');
const paceVal = document.getElementById('sim-pace-val');
paceSlider.addEventListener('input', () => {
  sim.pace = Number(paceSlider.value) / 100;
  paceVal.textContent = `${sim.pace.toFixed(2)}×`;
});

// Theme Toggle
const themeBtn = document.getElementById('theme-toggle');
themeBtn.addEventListener('click', () => {
  const isDark = document.body.classList.toggle('dark');
  themeBtn.textContent = isDark ? 'Light' : 'Dark';
});

resetSim();
requestAnimationFrame(loop);

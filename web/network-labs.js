/**
 * PACKET // UNIVERSE — 3D Interactive Cisco Network Labs (Plan 4)
 *
 * Mounts onto the shared Three.js + UnrealBloomPass scene from PacketSwarmEngine.
 * Implements:
 * - Stage 1: DNS 3D Galaxy Cascade (UDP:53, Cache Hit/Miss, Recursive -> Root -> TLD -> Auth, TTL Ring)
 * - Stage 2: TCP 3-Way Handshake + Live cwnd AIMD Sawtooth + Packet Loss Sparks + TIME_WAIT
 * - Stage 3: TLS 1.3 & mTLS Cryptographic Shield + Cert Chain Tower + LB Termination + Corrupt Cert
 */

import * as THREE from 'three';

function makeLabelSprite(text, color = '#e2e8f0', bg = 'rgba(8, 13, 24, 0.82)') {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 72;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = bg;
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(6, 6, 308, 60, 12);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.font = '700 24px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 160, 38);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.3, 0.52, 1);
  return sprite;
}

function makeNode(pos, color, label, radius = 0.55) {
  const group = new THREE.Group();
  group.position.copy(pos);

  const wire = new THREE.Mesh(
    new THREE.IcosahedronGeometry(radius, 1),
    new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity: 0.78 })
  );
  const core = new THREE.Mesh(
    new THREE.SphereGeometry(radius * 0.45, 16, 16),
    new THREE.MeshBasicMaterial({ color })
  );
  group.add(wire, core);

  const sprite = makeLabelSprite(label, `#${color.toString(16).padStart(6, '0')}`);
  sprite.position.set(0, radius + 0.58, 0);
  group.add(sprite);

  return { group, wire, core, pos: pos.clone(), color };
}

function makeCurveLine(a, b, liftY, color, opacity = 0.42) {
  const mid = a.clone().lerp(b, 0.5);
  mid.y += liftY;
  const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
  // Luminous 3D fiber-optic conduit instead of a thin 1px line
  const tubeGeo = new THREE.TubeGeometry(curve, 36, 0.045, 8, false);
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity });
  const line = new THREE.Mesh(tubeGeo, mat);
  return { curve, line, mat };
}

export const LAB_METADATA = {
  dns: {
    title: 'Stage 1 · DNS 3D Galaxy (UDP:53)',
    layers: ['L7', 'L4', 'L3'],
    controls: [
      { id: 'dns-miss', label: 'Cache Miss (Full Walk)', cls: 'primary' },
      { id: 'dns-hit', label: 'Cache Hit (0.2ms)', cls: 'ghost' },
      { id: 'dns-flush', label: 'Flush TTL Cache', cls: 'danger' },
    ],
    qa: [
      {
        q: 'Recursive vs Authoritative DNS?',
        a: 'Recursive resolver (ISP/8.8.8.8) walks Root -> TLD -> Auth for you and caches the answer. Authoritative NS holds the true DNS zone record.',
      },
      {
        q: 'Why UDP:53 instead of TCP?',
        a: 'DNS queries are tiny (<512B) and need 1-RTT speed without 3-way handshake overhead. DNS falls back to TCP for responses >512B (or DNSSEC/zone transfers).',
      },
      {
        q: 'How does TTL affect failover?',
        a: 'Resolvers cache IPs for TTL seconds. High TTL (3600s) slows incident failover; low TTL (30–60s) speeds failover at higher DNS query cost.',
      },
    ],
  },
  tcp: {
    title: 'Stage 2 · TCP Handshake & Congestion (cwnd)',
    layers: ['L4', 'L3', 'L2'],
    showCwnd: true,
    controls: [
      { id: 'tcp-handshake', label: '3-Way Handshake', cls: 'primary' },
      { id: 'tcp-loss', label: 'Inject Packet Loss', cls: 'danger' },
      { id: 'tcp-close', label: 'Close (FIN -> TIME_WAIT)', cls: 'ghost' },
    ],
    qa: [
      {
        q: 'Flow Control vs Congestion Control?',
        a: 'Flow control (rwnd) protects the receiver buffer from overflow. Congestion control (cwnd + AIMD) protects intermediate network routers from collapse.',
      },
      {
        q: 'What happens on Packet Loss?',
        a: '3 Duplicate ACKs trigger Fast Retransmit and halve cwnd (AIMD sawtooth). A full timeout drops cwnd back to 1 MSS (Slow Start).',
      },
      {
        q: 'Why does TIME_WAIT last 2*MSL (60s)?',
        a: 'Ensures the final ACK reaches the peer and lets delayed stray packets die in the network so they cannot corrupt a new socket on the same 4-tuple.',
      },
    ],
  },
  tls: {
    title: 'Stage 3 · TLS 1.3, mTLS & LB Termination',
    layers: ['L6', 'L4', 'L3'],
    controls: [
      { id: 'tls-13', label: 'TLS 1.3 (1-RTT)', cls: 'primary' },
      { id: 'tls-mtls', label: 'mTLS (Mutual Cert)', cls: 'ghost' },
      { id: 'tls-lb', label: 'LB Termination', cls: 'ghost' },
      { id: 'tls-corrupt', label: 'Corrupt Cert', cls: 'danger' },
    ],
    qa: [
      {
        q: 'Why Asymmetric then Symmetric keys?',
        a: 'Asymmetric crypto (ECDHE/RSA) safely agrees on a shared secret over an untrusted wire, then switches to fast Symmetric AES-GCM for bulk data.',
      },
      {
        q: 'TLS Termination at LB vs End-to-End mTLS?',
        a: 'Terminating at L7 LB lets the LB inspect HTTP headers and offload CPU. Zero-trust/Cisco fintech setups use mTLS to verify BOTH client and server certs.',
      },
      {
        q: 'How does the Certificate Chain verify?',
        a: 'Client checks Leaf Cert -> signed by Intermediate CA -> signed by a trusted Root CA pre-installed in the OS trust store.',
      },
    ],
  },
  swarm: {
    title: 'Stage 6 · Real-Time Multi-Path Packet Swarm',
    layers: ['L7', 'L4', 'L3', 'L2'],
    controls: [],
    qa: [
      {
        q: 'Why do packets take different paths?',
        a: 'IP routing (BGP/ECMP) sends packets across dynamic router hops. TCP reorders them by sequence number before handing bytes to the browser.',
      },
      {
        q: 'Why 1460 bytes per TCP chunk?',
        a: 'Standard Ethernet MTU is 1500B. Subtract 20B IPv4 header and 20B TCP header = 1460B Maximum Segment Size (MSS).',
      },
    ],
  },
};

export class NetworkLabsController {
  constructor(engine, { onStatus, onLayerPulse, cwndCanvas }) {
    this.engine = engine;
    this.scene = engine.getScene();
    this.onStatus = onStatus;
    this.onLayerPulse = onLayerPulse;
    this.cwndCanvas = cwndCanvas;

    this.activeStage = 'swarm';
    this.activeHost = 'thumb.wikimedia.org';
    this.root = new THREE.Group();
    this.root.visible = false;
    this.scene.add(this.root);

    this.pulses = [];
    this.sparks = [];
    this.shockwaves = [];
    this.stageGroups = {};

    this._buildDnsStage();
    this._buildTcpStage();
    this._buildTlsStage();

    this.engine.addTickListener((dt, elapsed, pace) => this._tick(dt, elapsed, pace));
  }

  setActiveHost(host) {
    if (host) this.activeHost = host;
  }

  _spawnShockwave(pos, color) {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.18, 0.28, 32),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
    );
    mesh.position.copy(pos);
    this.root.add(mesh);
    this.shockwaves.push({ mesh, life: 1.0 });
  }

  _spawnPulse(curve, color, speed = 0.7, scale = 0.24, onArrive = null) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(scale * 1.7, scale * 0.75, scale * 0.75),
      new THREE.MeshBasicMaterial({ color })
    );
    this.root.add(mesh);
    this.pulses.push({ curve, color, t: 0, speed, mesh, onArrive });
  }

  _spawnSparks(pos, color = 0xef4444, count = 28) {
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 0.11, 0.11),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 })
      );
      mesh.position.copy(pos);
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 6.5,
        (Math.random() - 0.5) * 6.5,
        (Math.random() - 0.5) * 6.5
      );
      this.root.add(mesh);
      this.sparks.push({ mesh, vel, life: 1.0 });
    }
  }

  _clearDynamic() {
    for (const p of this.pulses) this.root.remove(p.mesh);
    for (const s of this.sparks) this.root.remove(s.mesh);
    for (const w of this.shockwaves) this.root.remove(w.mesh);
    this.pulses = [];
    this.sparks = [];
    this.shockwaves = [];
  }

  // ==================== STAGE 1: DNS GALAXY ====================
  _buildDnsStage() {
    const g = new THREE.Group();
    g.visible = false;
    this.root.add(g);
    this.stageGroups.dns = g;

    const nodes = {
      mac: makeNode(new THREE.Vector3(-6.2, -1.2, 1.0), 0x38bdf8, 'YOUR MAC'),
      cache: makeNode(new THREE.Vector3(-3.0, 1.8, 0.4), 0x34d399, 'LOCAL CACHE', 0.48),
      rec: makeNode(new THREE.Vector3(0.0, -1.4, -0.4), 0xf59e0b, 'RECURSIVE 8.8.8.8'),
      root: makeNode(new THREE.Vector3(2.8, 2.7, -1.6), 0xa78bfa, 'ROOT (.)', 0.5),
      tld: makeNode(new THREE.Vector3(5.6, 0.4, -1.2), 0x38bdf8, '.ORG TLD', 0.5),
      auth: makeNode(new THREE.Vector3(4.2, -2.6, -0.5), 0x34d399, 'AUTH NS', 0.52),
    };
    Object.values(nodes).forEach((n) => g.add(n.group));

    // TTL Countdown Ring around Local Cache
    const ttlGeo = new THREE.RingGeometry(0.75, 0.86, 48);
    const ttlMat = new THREE.MeshBasicMaterial({ color: 0x34d399, side: THREE.DoubleSide, transparent: true, opacity: 0.75 });
    const ttlRing = new THREE.Mesh(ttlGeo, ttlMat);
    ttlRing.position.copy(nodes.cache.pos);
    g.add(ttlRing);

    const links = {
      macCache: makeCurveLine(nodes.mac.pos, nodes.cache.pos, 0.8, 0x34d399),
      cacheMac: makeCurveLine(nodes.cache.pos, nodes.mac.pos, -0.6, 0x34d399),
      macRec: makeCurveLine(nodes.mac.pos, nodes.rec.pos, 0.5, 0xf59e0b),
      recRoot: makeCurveLine(nodes.rec.pos, nodes.root.pos, 0.9, 0xa78bfa),
      rootRec: makeCurveLine(nodes.root.pos, nodes.rec.pos, -0.5, 0xa78bfa),
      recTld: makeCurveLine(nodes.rec.pos, nodes.tld.pos, 0.8, 0x38bdf8),
      tldRec: makeCurveLine(nodes.tld.pos, nodes.rec.pos, -0.5, 0x38bdf8),
      recAuth: makeCurveLine(nodes.rec.pos, nodes.auth.pos, 0.6, 0x34d399),
      authRec: makeCurveLine(nodes.auth.pos, nodes.rec.pos, -0.6, 0x34d399),
      recMac: makeCurveLine(nodes.rec.pos, nodes.mac.pos, -0.9, 0x34d399),
    };
    Object.values(links).forEach((l) => g.add(l.line));

    this.dnsState = { nodes, links, ttlRing, ttl: 0, maxTtl: 60 };
  }

  _runDnsMiss() {
    this._clearDynamic();
    const { links } = this.dnsState;
    this.onLayerPulse('L7');
    this.onStatus(`UDP:53 Cache MISS for ${this.activeHost} -> Querying Recursive Resolver (8.8.8.8)...`);

    this._spawnPulse(links.macRec.curve, 0xf59e0b, 1.1, 0.24, () => {
      this.onLayerPulse('L4');
      this.onStatus('Hop 1: Recursive -> Root (.) asking "Who owns .org?"');
      this._spawnPulse(links.recRoot.curve, 0xa78bfa, 1.1, 0.24, () => {
        this._spawnPulse(links.rootRec.curve, 0xa78bfa, 1.2, 0.2, () => {
          this.onStatus('Hop 2: Recursive -> .ORG TLD asking "Who owns wikimedia.org?"');
          this._spawnPulse(links.recTld.curve, 0x38bdf8, 1.1, 0.24, () => {
            this._spawnPulse(links.tldRec.curve, 0x38bdf8, 1.2, 0.2, () => {
              this.onStatus('Hop 3: Recursive -> Authoritative NS -> Returns IP 103.102.166.224 (TTL=60s)');
              this._spawnPulse(links.recAuth.curve, 0x34d399, 1.1, 0.24, () => {
                this._spawnPulse(links.authRec.curve, 0x34d399, 1.2, 0.22, () => {
                  this.onLayerPulse('L3');
                  this.dnsState.ttl = 60;
                  this._spawnPulse(links.recMac.curve, 0x34d399, 1.1, 0.26, () => {
                    this.onStatus('RESOLVED in 42ms -> Cached in Local Cache (TTL=60s). Next query is a 0.2ms HIT.');
                  });
                });
              });
            });
          });
        });
      });
    });
  }

  _runDnsHit() {
    this._clearDynamic();
    const { links } = this.dnsState;
    this.dnsState.ttl = Math.max(this.dnsState.ttl, 45);
    this.onLayerPulse('L7');
    this.onStatus('LOCAL CACHE HIT (0.2ms) -> Returned 103.102.166.224 directly. Zero external hops!');
    this._spawnPulse(links.macCache.curve, 0x34d399, 1.8, 0.24, () => {
      this._spawnPulse(links.cacheMac.curve, 0x34d399, 1.8, 0.24);
    });
  }

  _runDnsFlush() {
    this.dnsState.ttl = 0;
    this._spawnSparks(this.dnsState.nodes.cache.pos, 0xef4444, 18);
    this.onStatus('TTL Cache FLUSHED (TTL=0s). Next lookup must walk Root -> TLD -> Auth again.');
  }

  // ==================== STAGE 2: TCP HANDSHAKE & CWND ====================
  _buildTcpStage() {
    const g = new THREE.Group();
    g.visible = false;
    this.root.add(g);
    this.stageGroups.tcp = g;

    const client = makeNode(new THREE.Vector3(-5.6, 0.2, 0), 0x38bdf8, 'CLIENT (SYN)', 0.65);
    const router = makeNode(new THREE.Vector3(0, 0.2, -0.6), 0xf59e0b, 'CORE ROUTER', 0.52);
    const server = makeNode(new THREE.Vector3(5.6, 0.2, 0), 0x34d399, 'SERVER :443', 0.65);
    g.add(client.group, router.group, server.group);

    // Translucent 3D Congestion Window Pipe (radius scales with cwnd!)
    const pipeGeo = new THREE.CylinderGeometry(0.6, 0.6, 10.6, 24, 1, true);
    const pipeMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
      transparent: true,
      opacity: 0.22,
    });
    const pipe = new THREE.Mesh(pipeGeo, pipeMat);
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(0, 0.2, 0);
    g.add(pipe);

    const c2s = makeCurveLine(client.pos, server.pos, 1.4, 0x38bdf8, 0.4);
    const s2c = makeCurveLine(server.pos, client.pos, -1.4, 0x34d399, 0.4);
    g.add(c2s.line, s2c.line);

    this.tcpState = {
      client,
      router,
      server,
      pipe,
      c2s,
      s2c,
      cwnd: 2,
      ssthresh: 16,
      history: [1, 2, 4, 8, 12, 14, 16],
      streaming: false,
      timer: 0,
      timeWait: 0,
    };
  }

  _runTcpHandshake() {
    this._clearDynamic();
    const st = this.tcpState;
    st.streaming = false;
    st.timeWait = 0;
    st.cwnd = 1;
    st.ssthresh = 16;
    st.history = [1];
    this.onLayerPulse('L4');
    this.onStatus('Step 1/3: Client sends SYN (seq=100) -> requesting TCP session...');

    this._spawnPulse(st.c2s.curve, 0x38bdf8, 1.0, 0.28, () => {
      this.onStatus('Step 2/3: Server replies SYN-ACK (seq=500, ack=101)...');
      this._spawnPulse(st.s2c.curve, 0x34d399, 1.0, 0.28, () => {
        this.onStatus('Step 3/3: Client sends ACK (ack=501) -> ESTABLISHED! Slow Start begins (cwnd=1 -> 2 -> 4 -> 8).');
        this._spawnPulse(st.c2s.curve, 0xf59e0b, 1.1, 0.28, () => {
          st.streaming = true;
          st.cwnd = 2;
        });
      });
    });
  }

  _runTcpLoss() {
    const st = this.tcpState;
    st.streaming = true;
    // Shatter packet at router midpoint!
    this._spawnSparks(new THREE.Vector3(0, 1.4, 0), 0xef4444, 34);
    st.ssthresh = Math.max(2, Math.floor(st.cwnd / 2));
    st.cwnd = st.ssthresh;
    st.history.push(st.cwnd);
    if (st.history.length > 44) st.history.shift();
    this.onLayerPulse('L4');
    this.onStatus(
      `PACKET DROPPED at Core Router! 3 Dup ACKs -> Fast Retransmit -> cwnd halved to ${st.cwnd} MSS (AIMD sawtooth).`
    );

    // Fire 3 golden Duplicate ACKs back to client
    for (let i = 0; i < 3; i++) {
      setTimeout(() => {
        if (this.activeStage === 'tcp') {
          this._spawnPulse(st.s2c.curve, 0xf59e0b, 1.6, 0.2);
        }
      }, i * 160);
    }
  }

  _runTcpClose() {
    const st = this.tcpState;
    st.streaming = false;
    st.timeWait = 8.0;
    this.onLayerPulse('L4');
    this.onStatus('4-Way Teardown: FIN -> ACK -> FIN -> ACK -> Client enters TIME_WAIT (2*MSL = 60s drain).');
    this._spawnPulse(st.c2s.curve, 0xef4444, 1.0, 0.26, () => {
      this._spawnPulse(st.s2c.curve, 0xef4444, 1.0, 0.26);
    });
  }

  _drawCwndGraph() {
    if (!this.cwndCanvas) return;
    const ctx = this.cwndCanvas.getContext('2d');
    const w = this.cwndCanvas.width;
    const h = this.cwndCanvas.height;
    ctx.clearRect(0, 0, w, h);

    // ssthresh dashed line
    const st = this.tcpState;
    const maxY = 24;
    const threshY = h - (st.ssthresh / maxY) * (h - 14) - 6;
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.5)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(0, threshY);
    ctx.lineTo(w, threshY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Sawtooth line
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    const hist = st.history;
    hist.forEach((val, idx) => {
      const x = (idx / Math.max(1, hist.length - 1)) * (w - 12) + 6;
      const y = h - (Math.min(maxY, val) / maxY) * (h - 14) - 6;
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.fillText(`cwnd: ${st.cwnd.toFixed(1)} MSS`, 8, 14);
    ctx.fillStyle = '#f59e0b';
    ctx.fillText(`ssthresh: ${st.ssthresh}`, w - 88, 14);
  }

  // ==================== STAGE 3: TLS 1.3 & MTLS ====================
  _buildTlsStage() {
    const g = new THREE.Group();
    g.visible = false;
    this.root.add(g);
    this.stageGroups.tls = g;

    const client = makeNode(new THREE.Vector3(-5.8, -0.2, 0), 0x38bdf8, 'CLIENT', 0.6);
    const lb = makeNode(new THREE.Vector3(0.0, -0.2, 0), 0xf59e0b, 'L7 LOAD BALANCER', 0.62);
    const backend = makeNode(new THREE.Vector3(5.8, -0.2, 0), 0x34d399, 'BACKEND POD', 0.6);
    g.add(client.group, lb.group, backend.group);

    // Vertical Certificate Chain Tower above LB
    const leaf = makeNode(new THREE.Vector3(0, 1.5, 0), 0xf59e0b, 'LEAF CERT', 0.34);
    const inter = makeNode(new THREE.Vector3(0, 2.75, 0), 0x38bdf8, 'INTERMEDIATE CA', 0.34);
    const rootCa = makeNode(new THREE.Vector3(0, 4.0, 0), 0x34d399, 'ROOT CA TRUST', 0.36);
    g.add(leaf.group, inter.group, rootCa.group);

    // Encrypted AES-GCM Shield Tunnels (Client->LB and LB->Backend)
    const shieldLeft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.72, 0.72, 5.2, 24, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x34d399, wireframe: true, transparent: true, opacity: 0.0 })
    );
    shieldLeft.rotation.z = Math.PI / 2;
    shieldLeft.position.set(-2.9, -0.2, 0);
    g.add(shieldLeft);

    const shieldRight = new THREE.Mesh(
      new THREE.CylinderGeometry(0.72, 0.72, 5.2, 24, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xa78bfa, wireframe: true, transparent: true, opacity: 0.0 })
    );
    shieldRight.rotation.z = Math.PI / 2;
    shieldRight.position.set(2.9, -0.2, 0);
    g.add(shieldRight);

    const c2lb = makeCurveLine(client.pos, lb.pos, 0.9, 0x38bdf8, 0.45);
    const lb2c = makeCurveLine(lb.pos, client.pos, -0.9, 0xf59e0b, 0.45);
    const lb2be = makeCurveLine(lb.pos, backend.pos, 0.8, 0x34d399, 0.45);
    const certUp = makeCurveLine(leaf.pos, rootCa.pos, 0.0, 0xf59e0b, 0.55);
    g.add(c2lb.line, lb2c.line, lb2be.line, certUp.line);

    this.tlsState = {
      client,
      lb,
      backend,
      leaf,
      inter,
      rootCa,
      shieldLeft,
      shieldRight,
      c2lb,
      lb2c,
      lb2be,
      certUp,
      leftShieldTarget: 0,
      rightShieldTarget: 0,
    };
  }

  _runTls13(isMtls = false, terminateAtLb = false) {
    this._clearDynamic();
    const st = this.tlsState;
    st.leftShieldTarget = 0;
    st.rightShieldTarget = 0;
    st.shieldLeft.material.color.setHex(0x34d399);
    this.onLayerPulse('L6');
    this.onStatus(
      isMtls
        ? 'mTLS Step 1: ClientHello + Client Certificate sent (Mutual Authentication)...'
        : 'TLS 1.3 Step 1: ClientHello + ECDHE Key Share (1-RTT handshake)...'
    );

    this._spawnPulse(st.c2lb.curve, 0x38bdf8, 1.1, 0.26, () => {
      this.onStatus('Step 2: Verifying Certificate Chain (Leaf -> Intermediate -> Root CA)...');
      this._spawnPulse(st.certUp.curve, 0xf59e0b, 1.1, 0.24, () => {
        this._spawnPulse(st.lb2c.curve, 0xf59e0b, 1.1, 0.26, () => {
          st.leftShieldTarget = 0.34;
          st.rightShieldTarget = terminateAtLb ? 0.0 : 0.34;
          this._spawnPulse(st.lb2be.curve, terminateAtLb ? 0xf59e0b : 0xa78bfa, 1.0, 0.26);
          if (terminateAtLb) {
            this.onStatus(
              'TLS TERMINATED AT LB: Client<->LB is AES-GCM encrypted; LB<->Backend is internal plain HTTP (saves backend CPU).'
            );
          } else if (isMtls) {
            this.onStatus(
              'mTLS LOCKED: Both Client and Server verified certs! End-to-end AES-256-GCM shield active across all hops.'
            );
          } else {
            this.onStatus(
              'TLS 1.3 ESTABLISHED (1-RTT): Asymmetric ECDHE derived symmetric AES-GCM session keys. Shield active!'
            );
          }
        });
      });
    });
  }

  _runTlsCorrupt() {
    this._clearDynamic();
    const st = this.tlsState;
    st.leftShieldTarget = 0;
    st.rightShieldTarget = 0;
    this.onLayerPulse('L6');
    this.onStatus('CERT VERIFICATION FAILED! Untrusted/expired Leaf Cert -> TLS Handshake ABORTED (SSL_ERROR).');
    this._spawnPulse(st.c2lb.curve, 0x38bdf8, 1.3, 0.25, () => {
      this._spawnSparks(st.leaf.pos, 0xef4444, 36);
      this._spawnPulse(st.lb2c.curve, 0xef4444, 1.4, 0.28);
    });
  }

  // ==================== PUBLIC STAGE API ====================
  setStage(stage) {
    this.activeStage = stage;
    this._clearDynamic();

    const isSwarm = stage === 'swarm';
    this.engine.setSwarmVisible(isSwarm);
    this.root.visible = !isSwarm;

    Object.entries(this.stageGroups).forEach(([key, grp]) => {
      grp.visible = key === stage;
    });

    if (stage === 'dns') {
      this.engine.focusCamera(new THREE.Vector3(0.0, 0.8, 13.5), new THREE.Vector3(0, 0, 0));
      this._runDnsMiss();
    } else if (stage === 'tcp') {
      this.engine.focusCamera(new THREE.Vector3(0.0, 1.0, 12.2), new THREE.Vector3(0, 0.2, 0));
      this._runTcpHandshake();
    } else if (stage === 'tls') {
      this.engine.focusCamera(new THREE.Vector3(0.0, 1.5, 13.2), new THREE.Vector3(0, 1.0, 0));
      this._runTls13(false, false);
    } else {
      this.engine.focusCamera(new THREE.Vector3(1.2, 0.7, 12.6), new THREE.Vector3(0, 0, 0));
    }
  }

  triggerAction(actionId) {
    if (actionId === 'dns-miss') this._runDnsMiss();
    else if (actionId === 'dns-hit') this._runDnsHit();
    else if (actionId === 'dns-flush') this._runDnsFlush();
    else if (actionId === 'tcp-handshake') this._runTcpHandshake();
    else if (actionId === 'tcp-loss') this._runTcpLoss();
    else if (actionId === 'tcp-close') this._runTcpClose();
    else if (actionId === 'tls-13') this._runTls13(false, false);
    else if (actionId === 'tls-mtls') this._runTls13(true, false);
    else if (actionId === 'tls-lb') this._runTls13(false, true);
    else if (actionId === 'tls-corrupt') this._runTlsCorrupt();
  }

  _tick(dt, elapsed, pace) {
    if (!this.root.visible) return;
    const speedScale = Math.max(0.15, pace);

    // Animate traveling pulses
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      const p = this.pulses[i];
      p.t += dt * p.speed * speedScale;
      if (p.t >= 1) {
        const endPos = p.curve.getPoint(1);
        this._spawnShockwave(endPos, p.color);
        this.root.remove(p.mesh);
        this.pulses.splice(i, 1);
        if (p.onArrive) p.onArrive();
      } else {
        p.mesh.position.copy(p.curve.getPoint(p.t));
        p.mesh.rotation.y = elapsed * 4;
      }
    }

    // Animate arrival shockwave rings
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const w = this.shockwaves[i];
      w.life -= dt * 2.2;
      w.mesh.scale.setScalar(1.0 + (1.0 - w.life) * 3.8);
      w.mesh.material.opacity = Math.max(0, w.life * 0.85);
      if (w.life <= 0) {
        this.root.remove(w.mesh);
        this.shockwaves.splice(i, 1);
      }
    }

    // Animate sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt * 1.4;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.mesh.material.opacity = Math.max(0, s.life);
      if (s.life <= 0) {
        this.root.remove(s.mesh);
        this.sparks.splice(i, 1);
      }
    }

    // Stage 1: DNS TTL Ring countdown
    if (this.activeStage === 'dns') {
      const ds = this.dnsState;
      ds.ttl = Math.max(0, ds.ttl - dt * 2.0 * speedScale);
      const ratio = ds.ttl / ds.maxTtl;
      ds.ttlRing.scale.setScalar(0.6 + ratio * 0.65);
      ds.ttlRing.material.opacity = ratio > 0.01 ? 0.25 + ratio * 0.6 : 0.06;
      ds.ttlRing.rotation.z = elapsed * 0.8;
    }

    // Stage 2: TCP cwnd AIMD growth + continuous packets
    if (this.activeStage === 'tcp') {
      const st = this.tcpState;
      const targetScale = 0.45 + (st.cwnd / 22) * 1.45;
      st.pipe.scale.x += (targetScale - st.pipe.scale.x) * 0.1;
      st.pipe.scale.z += (targetScale - st.pipe.scale.z) * 0.1;
      st.pipe.rotation.x = elapsed * 0.4;

      if (st.streaming) {
        st.timer += dt * speedScale;
        if (st.timer >= 0.45) {
          st.timer = 0;
          // Slow Start (exponential) below ssthresh, Congestion Avoidance (linear) above
          if (st.cwnd < st.ssthresh) st.cwnd = Math.min(st.ssthresh, st.cwnd * 1.45);
          else st.cwnd = Math.min(22, st.cwnd + 0.8);
          st.history.push(st.cwnd);
          if (st.history.length > 44) st.history.shift();
          this._spawnPulse(st.c2s.curve, 0x38bdf8, 1.35, 0.2);
          this._spawnPulse(st.s2c.curve, 0x34d399, 1.45, 0.14);
        }
      } else if (st.timeWait > 0) {
        st.timeWait = Math.max(0, st.timeWait - dt * speedScale);
      }
      this._drawCwndGraph();
    }

    // Stage 3: TLS Shield fade & rotation
    if (this.activeStage === 'tls') {
      const st = this.tlsState;
      st.shieldLeft.material.opacity += (st.leftShieldTarget - st.shieldLeft.material.opacity) * 0.08;
      st.shieldRight.material.opacity += (st.rightShieldTarget - st.shieldRight.material.opacity) * 0.08;
      st.shieldLeft.rotation.x = elapsed * 0.5;
      st.shieldRight.rotation.x = -elapsed * 0.5;
    }
  }
}

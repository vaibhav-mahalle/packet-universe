/**
 * PACKET // UNIVERSE — Unified Product Controller (Plan 5)
 *
 * Connects the zero-overlap CSS Grid shell, docked right Inspector tabs,
 * live request state across all stages, and one-click Full Journey playback.
 */

import { PacketSwarmEngine } from './swarm-engine.js';
import { LocalLiveClient, fetchPublicImageStream, parseHarFile } from './data-sources.js';
import { NetworkLabsController, LAB_METADATA } from './network-labs.js';

const STAGE_LABELS = {
  dns: 'STAGE 1 · DNS 3D GALAXY (UDP:53)',
  tcp: 'STAGE 2 · TCP HANDSHAKE & CWND CONGESTION',
  tls: 'STAGE 3 · TLS 1.3 / MTLS CRYPTOGRAPHIC SHIELD',
  swarm: 'STAGE 4 · MULTI-PATH PACKET SWARM MORPH',
};

const state = {
  mode: 'PUBLIC', // PUBLIC | LOCAL | HAR
  stage: 'swarm',
  autoMorph: true,
  protoFilter: 'ALL',
  packets: [],
  selectedId: null,
  activeHost: 'thumb.wikimedia.org',
  stats: { tcp: 0, udp: 0, img: 0, bytes: 0 },
  journeyTimers: [],
};

const els = {
  shell: document.getElementById('app-shell'),
  stage: document.getElementById('stage-container'),
  statusDot: document.getElementById('status-dot'),
  modeBadge: document.getElementById('mode-badge'),
  searchForm: document.getElementById('search-form'),
  searchInput: document.getElementById('search-input'),
  fetchBtn: document.getElementById('fetch-btn'),
  harInput: document.getElementById('har-input'),
  localBtn: document.getElementById('local-btn'),
  stageBar: document.getElementById('stage-bar'),
  journeyBtn: document.getElementById('journey-btn'),
  sidebarToggle: document.getElementById('sidebar-toggle'),
  stageChip: document.getElementById('stage-chip'),
  stageSub: document.getElementById('stage-sub'),
  statTcp: document.getElementById('stat-tcp'),
  statUdp: document.getElementById('stat-udp'),
  statImg: document.getElementById('stat-img'),
  statBytes: document.getElementById('stat-bytes'),
  inspectorTabs: document.getElementById('inspector-tabs'),
  xrayTitle: document.getElementById('xray-title'),
  xrayStatus: document.getElementById('xray-status'),
  activeHost: document.getElementById('active-host'),
  activeTransport: document.getElementById('active-transport'),
  activeSize: document.getElementById('active-size'),
  activeChunks: document.getElementById('active-chunks'),
  cwndWrap: document.getElementById('cwnd-wrap'),
  cwndCanvas: document.getElementById('cwnd-canvas'),
  routesLegend: document.getElementById('routes-legend'),
  osiStack: document.getElementById('osi-stack'),
  xrayQa: document.getElementById('xray-qa'),
  assetCount: document.getElementById('asset-count'),
  assetList: document.getElementById('asset-list'),
  drawerTitle: document.getElementById('drawer-title'),
  drawerBody: document.getElementById('drawer-body'),
  playBtn: document.getElementById('play-btn'),
  scrubberWrap: document.getElementById('scrubber-wrap'),
  morphSlider: document.getElementById('morph-slider'),
  morphPct: document.getElementById('morph-pct'),
  paceSlider: document.getElementById('pace-slider'),
  paceVal: document.getElementById('pace-val'),
  swarmControls: document.getElementById('swarm-controls'),
  labControls: document.getElementById('lab-controls'),
  protoToggle: document.getElementById('proto-toggle'),
  replayBtn: document.getElementById('replay-btn'),
  explodeBtn: document.getElementById('explode-btn'),
  autoBtn: document.getElementById('auto-btn'),
  dropOverlay: document.getElementById('drop-overlay'),
};

function formatBytes(b) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
}

function setOsiHighlight(activeLayers) {
  const set = new Set(Array.isArray(activeLayers) ? activeLayers : [activeLayers]);
  els.osiStack.querySelectorAll('.osi-layer').forEach((el) => {
    el.classList.toggle('lit', set.has(el.dataset.layer));
  });
}

function setStatus(text) {
  els.xrayStatus.textContent = text;
  els.stageSub.textContent = text;
}

const engine = new PacketSwarmEngine(els.stage, (p, isPlaying) => {
  const pct = Math.round(p * 100);
  els.morphSlider.value = String(Math.round(p * 1000));
  els.morphPct.textContent = `${pct}%`;
  els.playBtn.textContent = isPlaying ? 'Pause' : 'Play';
  if (state.stage === 'swarm') {
    const phase = pct <= 5 ? 'In transit across 4 routes' : pct < 95 ? `Reconstructing image (${pct}%)` : 'Image assembled in 3D';
    els.stageSub.textContent = `${state.activeHost} — ${phase}`;
  }
});

const labs = new NetworkLabsController(engine, {
  onStatus: (text) => setStatus(text),
  onLayerPulse: (layer) => setOsiHighlight(layer),
  cwndCanvas: els.cwndCanvas,
});

const localClient = new LocalLiveClient(
  window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost'
    ? window.location.origin
    : 'http://127.0.0.1:8765'
);

function setMode(mode) {
  state.mode = mode;
  els.modeBadge.textContent = mode === 'LOCAL' ? 'LOCAL' : mode === 'HAR' ? 'HAR' : 'PUBLIC';
  els.modeBadge.classList.toggle('live', mode === 'LOCAL');
  els.statusDot.classList.toggle('live', mode === 'LOCAL');
  els.localBtn.classList.toggle('active', mode === 'LOCAL');
}

function updateStatsUI() {
  els.statTcp.textContent = String(state.stats.tcp);
  els.statUdp.textContent = String(state.stats.udp);
  els.statImg.textContent = String(state.stats.img);
  els.statBytes.textContent = formatBytes(state.stats.bytes);
}

function switchInspectorTab(tabName) {
  els.inspectorTabs.querySelectorAll('.tab-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tabName);
  });
  document.querySelectorAll('.tab-pane').forEach((p) => {
    p.classList.toggle('active', p.id === `pane-${tabName}`);
  });
}

function cancelJourney() {
  for (const t of state.journeyTimers) clearTimeout(t);
  state.journeyTimers = [];
  els.journeyBtn.textContent = '▶ Full Journey';
}

function switchStage(stage, keepJourney = false) {
  if (!keepJourney) cancelJourney();
  state.stage = stage;

  els.stageBar.querySelectorAll('.step-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.stage === stage);
  });

  els.stageChip.textContent = STAGE_LABELS[stage] || STAGE_LABELS.swarm;
  const meta = LAB_METADATA[stage] || LAB_METADATA.swarm;
  els.xrayTitle.textContent = meta.title;
  setOsiHighlight(meta.layers);

  const isSwarm = stage === 'swarm';
  els.cwndWrap.classList.toggle('hidden', !meta.showCwnd);
  els.routesLegend.classList.toggle('hidden', !isSwarm);
  els.scrubberWrap.classList.toggle('hidden', !isSwarm);
  els.swarmControls.classList.toggle('hidden', !isSwarm);
  els.labControls.classList.toggle('hidden', isSwarm);

  els.xrayQa.innerHTML = (meta.qa || [])
    .map((item) => `<div class="qa-card"><div class="qa-q">${item.q}</div><div class="qa-a">${item.a}</div></div>`)
    .join('');

  if (!isSwarm) {
    els.labControls.innerHTML = (meta.controls || [])
      .map((c) => `<button type="button" class="btn ${c.cls} small" data-action="${c.id}">${c.label}</button>`)
      .join('');
    switchInspectorTab('xray');
  } else {
    setStatus(`Multi-path 3D swarm active for ${state.activeHost}`);
  }

  labs.setActiveHost(state.activeHost);
  labs.setStage(stage);
}

function runFullJourney() {
  cancelJourney();
  els.journeyBtn.textContent = '■ Stop Journey';
  switchInspectorTab('xray');

  switchStage('dns', true);
  state.journeyTimers.push(
    setTimeout(() => switchStage('tcp', true), 4800),
    setTimeout(() => switchStage('tls', true), 9600),
    setTimeout(() => {
      switchStage('swarm', true);
      engine.replayMorph();
      els.journeyBtn.textContent = '▶ Full Journey';
    }, 14400)
  );
}

function renderPacketCardCanvas(packet) {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 600;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 960, 600);
  grad.addColorStop(0, '#0b1224');
  grad.addColorStop(1, '#13203d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 960, 600);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 4;
  ctx.strokeRect(20, 20, 920, 560);
  ctx.fillStyle = '#38bdf8';
  ctx.font = '600 22px "JetBrains Mono", monospace';
  ctx.fillText(`${packet.transport} // ${packet.protocol} // ${packet.category.toUpperCase()}`, 48, 78);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 32px "Inter", sans-serif';
  ctx.fillText((packet.host || 'unknown').slice(0, 38), 48, 134);
  ctx.fillStyle = '#f59e0b';
  ctx.font = '600 22px "JetBrains Mono", monospace';
  ctx.fillText(`SIZE: ${formatBytes(packet.size || 0)}   CHUNKS: ${packet.chunkCount || 1} x 1460B`, 48, 200);
  ctx.fillStyle = '#7dd3fc';
  ctx.font = '500 20px "JetBrains Mono", monospace';
  ctx.fillText((packet.hexPreview || '00 00 00 00').slice(0, 58), 48, 280);
  return canvas;
}

async function populateHexDrawer(packet) {
  els.drawerTitle.textContent = `PACKET #${packet.id} · ${packet.host} (${packet.chunkCount || 1} MTU CHUNKS)`;
  let chunks = packet.chunks;
  if (!chunks && packet.chunksUrl) {
    try {
      const data = await fetch(packet.chunksUrl).then((r) => r.json());
      chunks = data.chunks || [];
      packet.chunks = chunks;
    } catch {
      chunks = [];
    }
  }
  if (!chunks || chunks.length === 0) {
    els.drawerBody.innerHTML = `<div class="chunk-row"><span class="cyan">PKT #0</span><span class="amber">${packet.size || 0}B</span><span>${packet.hexPreview || '—'}</span></div>`;
    return;
  }
  els.drawerBody.innerHTML = chunks
    .slice(0, 100)
    .map((c) => `<div class="chunk-row"><span class="cyan">PKT #${c.seq}</span><span class="amber">${c.size}B</span><span>${c.hex}</span></div>`)
    .join('');
}

async function selectPacket(packet) {
  state.selectedId = packet.id;
  if (packet.host) {
    state.activeHost = packet.host;
    labs.setActiveHost(packet.host);
  }
  document.querySelectorAll('.asset-card').forEach((c) => {
    c.classList.toggle('selected', Number(c.dataset.id) === packet.id);
  });

  els.activeHost.textContent = packet.host || '—';
  els.activeTransport.textContent = `${packet.transport || 'TCP'} / ${packet.protocol || 'HTTPS'}`;
  els.activeSize.textContent = formatBytes(packet.size || 0);
  els.activeChunks.textContent = `${packet.chunkCount || 1} x 1460B`;

  if (state.stage !== 'swarm') switchStage('swarm');

  if (packet.imageUrl) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => engine.loadImageElement(img);
    img.src = packet.imageUrl;
  } else {
    engine.loadCanvasCard(renderPacketCardCanvas(packet));
  }
  await populateHexDrawer(packet);
}

function addPacketToRail(packet, isHistorical = false) {
  state.packets.unshift(packet);
  if (state.packets.length > 100) state.packets.pop();

  if (packet.transport === 'UDP' || packet.protocol === 'DNS' || packet.protocol === 'QUIC') {
    state.stats.udp++;
  } else {
    state.stats.tcp++;
  }
  if (packet.category === 'image') state.stats.img++;
  state.stats.bytes += Number(packet.size || 0);
  updateStatsUI();

  engine.pulsePacket(packet.category, packet.transport || 'TCP');

  const hint = els.assetList.querySelector('.empty-hint');
  if (hint) hint.remove();

  const card = document.createElement('div');
  card.className = 'asset-card';
  card.dataset.id = String(packet.id);
  const thumbHtml = packet.imageUrl
    ? `<img class="asset-thumb" src="${packet.imageUrl}" alt="" />`
    : `<div class="asset-thumb">${(packet.category || 'PKT').slice(0, 4).toUpperCase()}</div>`;
  card.innerHTML = `
    ${thumbHtml}
    <div class="asset-meta">
      <div class="asset-host">${packet.host || 'stream'}</div>
      <div class="asset-sub">${packet.transport} &middot; ${formatBytes(packet.size || 0)} &middot; ${packet.chunkCount || 1} pkts</div>
    </div>
  `;
  card.addEventListener('click', () => selectPacket(packet));
  els.assetList.prepend(card);
  els.assetCount.textContent = String(state.packets.length);

  if (!isHistorical && state.autoMorph && packet.imageUrl) {
    selectPacket(packet);
  }
}

async function runPublicFetch(query) {
  els.fetchBtn.disabled = true;
  els.fetchBtn.textContent = '...';
  setStatus(`Fetching live packets for "${query}"...`);
  try {
    setMode('PUBLIC');
    localClient.disconnect();
    await fetchPublicImageStream(query, {
      onChunk: ({ host, bytes }) => {
        state.activeHost = host;
        els.activeHost.textContent = host;
        els.activeSize.textContent = formatBytes(bytes);
        engine.pulsePacket('image', 'TCP');
      },
      onPacket: (packet) => {
        addPacketToRail(packet, false);
        if (packet.imageUrl) selectPacket(packet);
      },
    });
  } catch (err) {
    setStatus(err.message || 'Fetch failed');
  } finally {
    els.fetchBtn.disabled = false;
    els.fetchBtn.textContent = 'Fetch';
  }
}

async function connectLocalLive() {
  const ok = await localClient.checkHealth();
  if (!ok) {
    setStatus('Local engine offline. Run start_capture.sh first.');
    return false;
  }
  setMode('LOCAL');
  setStatus('Connected to 127.0.0.1:8765 — browse any website in Chrome');
  localClient.connect(
    (packet, isHistorical) => {
      addPacketToRail(packet, isHistorical);
      if (isHistorical && state.selectedId === null && packet.imageUrl) selectPacket(packet);
    },
    () => setStatus('Reconnecting to local capture engine...')
  );
  return true;
}

// --- Event Bindings ---
els.searchForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const q = els.searchInput.value.trim();
  if (q) runPublicFetch(q);
});

els.localBtn.addEventListener('click', () => {
  if (state.mode === 'LOCAL') {
    localClient.disconnect();
    setMode('PUBLIC');
  } else {
    connectLocalLive();
  }
});

els.stageBar.addEventListener('click', (e) => {
  const pill = e.target.closest('.step-pill[data-stage]');
  if (pill) switchStage(pill.dataset.stage);
});

els.journeyBtn.addEventListener('click', () => {
  if (state.journeyTimers.length > 0) cancelJourney();
  else runFullJourney();
});

els.sidebarToggle.addEventListener('click', () => {
  els.shell.classList.toggle('inspector-collapsed');
});

els.inspectorTabs.addEventListener('click', (e) => {
  const btn = e.target.closest('.tab-btn[data-tab]');
  if (btn) switchInspectorTab(btn.dataset.tab);
});

els.labControls.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;
  cancelJourney();
  els.labControls.querySelectorAll('button').forEach((b) => b.classList.remove('active'));
  btn.classList.add('active');
  labs.triggerAction(btn.dataset.action);
});

els.playBtn.addEventListener('click', () => {
  const playing = engine.togglePlay();
  els.playBtn.textContent = playing ? 'Pause' : 'Play';
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && document.activeElement !== els.searchInput) {
    e.preventDefault();
    const playing = engine.togglePlay();
    els.playBtn.textContent = playing ? 'Pause' : 'Play';
  }
});

els.morphSlider.addEventListener('input', () => {
  const v = Number(els.morphSlider.value) / 1000;
  engine.setProgressManual(v);
  els.morphPct.textContent = `${Math.round(v * 100)}%`;
});

els.paceSlider.addEventListener('input', () => {
  const mult = Number(els.paceSlider.value) / 100;
  engine.setPace(mult);
  els.paceVal.textContent = `${mult.toFixed(2)}x`;
});

els.protoToggle.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-proto]');
  if (!btn) return;
  const proto = btn.dataset.proto;
  state.protoFilter = proto;
  els.protoToggle.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.proto === proto));
  engine.setProtoMode(proto);
  els.activeTransport.textContent = proto === 'ALL' ? 'TCP + UDP' : proto;
  engine.replayMorph();
});

els.replayBtn.addEventListener('click', () => engine.replayMorph());
els.explodeBtn.addEventListener('click', () => engine.explode());
els.autoBtn.addEventListener('click', () => {
  state.autoMorph = !state.autoMorph;
  els.autoBtn.classList.toggle('active', state.autoMorph);
});

async function handleHarUpload(file) {
  if (!file) return;
  try {
    localClient.disconnect();
    setMode('HAR');
    let firstImg = null;
    const count = await parseHarFile(file, (packet) => {
      addPacketToRail(packet, true);
      if (!firstImg && packet.imageUrl) firstImg = packet;
    });
    setStatus(`Loaded ${count} real requests from ${file.name}`);
    if (firstImg) selectPacket(firstImg);
  } catch (err) {
    setStatus(`HAR parse error: ${err.message}`);
  }
}

els.harInput.addEventListener('change', (e) => handleHarUpload(e.target.files?.[0]));
window.addEventListener('dragover', (e) => {
  e.preventDefault();
  els.dropOverlay.classList.remove('hidden');
});
window.addEventListener('dragleave', (e) => {
  if (e.relatedTarget === null) els.dropOverlay.classList.add('hidden');
});
window.addEventListener('drop', (e) => {
  e.preventDefault();
  els.dropOverlay.classList.add('hidden');
  handleHarUpload(e.dataTransfer?.files?.[0]);
});

// --- Boot ---
(async function boot() {
  switchStage('swarm');
  const isLocal = await connectLocalLive();
  if (!isLocal) {
    await runPublicFetch('dog');
  }
})();

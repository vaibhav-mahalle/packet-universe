/**
 * PACKET // SWARM — Multi-Path 3D WebGL Swarm-to-Image Morph Engine (Plan 3)
 *
 * Renders:
 * - Remote Server Origin Orb + 4 3D Router Hop Nodes + 4 Curved Network Routes
 * - 5,040 3D metallic packet slabs flying along distinct TCP (ordered) and
 *   UDP/QUIC (fast parallel) Bezier rivers before morphing into the real image
 * - Continuous reconstruction pace (0.05x to 3.0x) and Play / Pause control
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

const GRID_COLS = 84;
const GRID_ROWS = 60;
const SHARD_COUNT = GRID_COLS * GRID_ROWS; // 5,040 3D metallic packet slabs
const AMBIENT_COUNT = 440;

const SERVER_ORIGIN = new THREE.Vector3(-7.4, 1.3, -5.8);
const ROUTER_HOPS = [
  { name: 'Edge CDN', proto: 'TCP', pos: new THREE.Vector3(-3.4, 4.1, -2.5), color: 0x38bdf8 },
  { name: 'IXP Core', proto: 'TCP', pos: new THREE.Vector3(-4.2, -3.7, -1.9), color: 0xf59e0b },
  { name: 'QUIC Edge', proto: 'UDP', pos: new THREE.Vector3(4.2, 3.6, -3.1), color: 0x34d399 },
  { name: 'Transit Peer', proto: 'UDP', pos: new THREE.Vector3(4.6, -3.4, -2.3), color: 0xa78bfa },
];

const VERTEX_SHADER = /* glsl */ `
  attribute vec3 aTargetPos;
  attribute vec2 aGridUv;
  attribute vec4 aSeed;     // x: rand0, y: rand1, z: rand2, w: seqDelay (0..1)
  attribute vec4 aPathInfo; // x: pathId (0..3), y: isUdp (0 or 1), z: udpDelay (0..1), w: laneOffset

  uniform float uTime;
  uniform float uProgress;   // 0.0 = at server / in flight, 1.0 = fully reconstructed image
  uniform float uProtoMode;  // 0.0 = ALL (TCP+UDP), 1.0 = TCP only, 2.0 = UDP/QUIC only
  uniform vec2 uCellSize;
  uniform vec2 uGridDims;
  uniform vec3 uOrigin;
  uniform vec3 uHop0;
  uniform vec3 uHop1;
  uniform vec3 uHop2;
  uniform vec3 uHop3;

  varying vec2 vUv;
  varying vec2 vLocalUv;
  varying float vMorph;
  varying float vEnergy;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying float vPathId;
  varying float vIsUdp;

  mat3 rotX(float a) {
    float c = cos(a), s = sin(a);
    return mat3(1.0, 0.0, 0.0,  0.0, c, -s,  0.0, s, c);
  }
  mat3 rotY(float a) {
    float c = cos(a), s = sin(a);
    return mat3(c, 0.0, s,  0.0, 1.0, 0.0,  -s, 0.0, c);
  }
  mat3 rotZ(float a) {
    float c = cos(a), s = sin(a);
    return mat3(c, -s, 0.0,  s, c, 0.0,  0.0, 0.0, 1.0);
  }

  vec3 getHop(float pid) {
    if (pid < 0.5) return uHop0;
    if (pid < 1.5) return uHop1;
    if (pid < 2.5) return uHop2;
    return uHop3;
  }

  void main() {
    float pid = aPathInfo.x;
    float effectiveUdp = uProtoMode > 1.5 ? 1.0 : (uProtoMode > 0.5 ? 0.0 : aPathInfo.y);
    vPathId = pid;
    vIsUdp = effectiveUdp;

    // TCP: strictly ordered sequence arrival with brief handshake lead-in.
    // UDP/QUIC: faster parallel fire-and-forget bursts across scattered tiles.
    float delay = mix(aSeed.w * 0.68, aPathInfo.z * 0.62, effectiveUdp);
    float span = mix(0.32, 0.34, effectiveUdp);
    float rawM = clamp((uProgress - delay) / span, 0.0, 1.0);

    // Smooth arrival curve: TCP settles smoothly; UDP snaps fast
    float m = effectiveUdp > 0.5
      ? pow(rawM, 0.78) * (3.0 - 2.0 * rawM) * rawM / max(0.0001, rawM)
      : rawM * rawM * (3.0 - 2.0 * rawM);
    m = clamp(m, 0.0, 1.0);
    float invM = 1.0 - m;

    // Energy glow spikes right as the packet locks into the screen pixel
    float energy = sin(m * 3.14159265);
    vEnergy = pow(max(energy, 0.0), 1.7);
    vMorph = m;

    // --- Quadratic Bezier Multi-Path Flight: Origin -> Router Hop -> Target Pixel ---
    vec3 hop = getHop(pid);
    // Slight per-shard orbital spread around the server orb before launch
    float orbitT = uTime * (1.2 + aSeed.x * 0.6) + aSeed.z * 6.2831;
    vec3 originJitter = vec3(
      cos(orbitT) * 0.65,
      sin(orbitT * 1.1) * 0.65,
      sin(orbitT * 0.7) * 0.65
    ) * (1.0 - smoothstep(0.0, 0.25, m));

    vec3 p0 = uOrigin + originJitter;
    vec3 p1 = hop + vec3(
      sin(orbitT + aSeed.x * 6.0) * 0.55,
      cos(orbitT * 0.9 + aSeed.y * 6.0) * 0.55,
      sin(orbitT * 0.5 + aPathInfo.w * 6.0) * 0.45
    ) * invM;
    vec3 p2 = aTargetPos;

    vec3 bezierPos = invM * invM * p0 + 2.0 * invM * m * p1 + m * m * p2;

    // Coherent stream ribbon swirl along the flight path (like the 2.0 phone river)
    float streamTube = sin(m * 3.14159265);
    vec3 ribbonSwirl = vec3(
      cos(uTime * 2.2 + aSeed.z * 18.0 + m * 8.0),
      sin(uTime * 2.0 + aSeed.x * 16.0 + m * 7.0),
      cos(uTime * 1.7 + aSeed.y * 14.0)
    ) * (0.48 * streamTube);

    vec3 worldCenter = bezierPos + ribbonSwirl;

    // --- Shard Scale & 3D Tumbling ---
    // Elongated metallic packet slab in flight -> flush pixel tile when assembled
    vec3 slabScale = mix(
      vec3(uCellSize.x * 1.65, uCellSize.y * 0.72, 0.16),
      vec3(uCellSize.x * 1.015, uCellSize.y * 1.015, 0.035),
      m
    );

    float spin = invM * invM;
    mat3 rot = rotY((orbitT * 1.8 + aSeed.x * 6.28) * spin)
             * rotX((orbitT * 1.3 + aSeed.y * 6.28) * spin)
             * rotZ((aSeed.z * 6.28) * spin);

    vec3 localPos = rot * (position * slabScale);
    vec3 finalPos = worldCenter + localPos;

    vNormal = normalize(normalMatrix * (rot * normal));
    vLocalUv = uv;
    vUv = aGridUv + (uv - 0.5) / uGridDims;

    vec4 mvPos = modelViewMatrix * vec4(finalPos, 1.0);
    vViewPos = -mvPos.xyz;
    gl_Position = projectionMatrix * mvPos;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uImageTex;
  uniform float uHasImage;
  uniform float uProtoMode;

  varying vec2 vUv;
  varying vec2 vLocalUv;
  varying float vMorph;
  varying float vEnergy;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying float vPathId;
  varying float vIsUdp;

  vec3 getPathColor(float pid, float protoMode) {
    if (protoMode > 0.5 && protoMode < 1.5) {
      // TCP only: cyan & amber
      return mod(pid, 2.0) < 0.5 ? vec3(0.22, 0.74, 0.97) : vec3(0.96, 0.62, 0.07);
    }
    if (protoMode > 1.5) {
      // UDP/QUIC only: emerald & violet
      return mod(pid, 2.0) < 0.5 ? vec3(0.20, 0.83, 0.60) : vec3(0.65, 0.55, 0.98);
    }
    // ALL mode: 4 distinct route colors
    if (pid < 0.5) return vec3(0.22, 0.74, 0.97); // Path 0: TCP Cyan
    if (pid < 1.5) return vec3(0.96, 0.62, 0.07); // Path 1: TCP Amber
    if (pid < 2.5) return vec3(0.20, 0.83, 0.60); // Path 2: UDP Emerald
    return vec3(0.65, 0.55, 0.98);                // Path 3: UDP Violet
  }

  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(vViewPos);
    vec3 L1 = normalize(vec3(0.6, 0.85, 1.0));
    vec3 L2 = normalize(vec3(-0.8, -0.3, 0.6));

    float diff = max(dot(N, L1), 0.0) * 0.65 + max(dot(N, L2), 0.0) * 0.35;
    vec3 H = normalize(L1 + V);
    float spec = pow(max(dot(N, H), 0.0), 28.0);
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.4);

    float edgeX = smoothstep(0.41, 0.5, abs(vLocalUv.x - 0.5));
    float edgeY = smoothstep(0.41, 0.5, abs(vLocalUv.y - 0.5));
    float border = max(edgeX, edgeY);

    vec3 pathCol = getPathColor(vPathId, uProtoMode);
    vec3 metalBase = vec3(0.08, 0.11, 0.18) + vec3(0.22, 0.28, 0.40) * diff + vec3(0.8, 0.9, 1.0) * spec * 0.95;
    vec3 wireColor = metalBase + pathCol * (border * 0.95 + fresnel * 0.65 + 0.18);

    vec3 imgColor = uHasImage > 0.5
      ? texture2D(uImageTex, clamp(vUv, 0.001, 0.999)).rgb
      : mix(vec3(0.1, 0.4, 0.8), vec3(0.95, 0.6, 0.15), vUv.x);

    float frontFacing = step(0.0, N.z);
    vec3 assembledColor = mix(metalBase * 0.8 + pathCol * border * 0.3, imgColor, frontFacing);

    float colorBlend = smoothstep(0.48, 0.92, vMorph);
    vec3 col = mix(wireColor, assembledColor, colorBlend);

    // Bright path-colored lock-in flash as each packet solidifies into screen pixels
    col += pathCol * vEnergy * (0.75 + border * 0.9);

    gl_FragColor = vec4(col, 1.0);
  }
`;

export class PacketSwarmEngine {
  constructor(container, onProgressChange) {
    this.container = container;
    this.onProgressChange = onProgressChange;

    this.progress = 0;
    this.targetProgress = 0;
    this.isPlaying = false;
    this.pace = 0.45; // Default cinematic pace (~6.5s full assembly)
    this.protoMode = 0; // 0 = ALL, 1 = TCP, 2 = UDP
    this.cameraTargetY = 0;
    this.swarmVisible = true;
    this.tickListeners = [];
    this.clock = new THREE.Clock();

    this._initScene();
    this.swarmGroup = new THREE.Group();
    this.scene.add(this.swarmGroup);
    this._initNetworkTopology();
    this._initMorphSwarm();
    this._initAmbientStream();
    this._bindResize();
    this._animate();
  }

  getScene() {
    return this.scene;
  }

  getPace() {
    return this.pace;
  }

  addTickListener(fn) {
    this.tickListeners.push(fn);
  }

  setSwarmVisible(visible) {
    this.swarmVisible = visible;
    this.swarmGroup.visible = visible;
  }

  _initScene() {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(48, w / h, 0.1, 120);
    this.camera.position.set(1.2, 0.7, 12.6);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 4.5;
    this.controls.maxDistance = 26;

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.38, 0.55, 0.76);
    this.composer.addPass(this.bloomPass);
  }

  _initNetworkTopology() {
    // 1. Remote Server Origin Orb
    const orbGeo = new THREE.IcosahedronGeometry(0.68, 1);
    const orbWire = new THREE.MeshBasicMaterial({ color: 0x38bdf8, wireframe: true, transparent: true, opacity: 0.7 });
    this.serverOrb = new THREE.Mesh(orbGeo, orbWire);
    this.serverOrb.position.copy(SERVER_ORIGIN);
    this.swarmGroup.add(this.serverOrb);

    const coreGeo = new THREE.SphereGeometry(0.32, 16, 16);
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
    const core = new THREE.Mesh(coreGeo, coreMat);
    this.serverOrb.add(core);

    // 2. Four Router Hop Nodes + Curved 3D Network Route Lines
    this.hopMeshes = [];
    this.routeLines = [];
    const targetCenter = new THREE.Vector3(0, 0, 0);

    ROUTER_HOPS.forEach((hop) => {
      const hopGeo = new THREE.OctahedronGeometry(0.28, 0);
      const hopMat = new THREE.MeshBasicMaterial({
        color: hop.color,
        wireframe: true,
        transparent: true,
        opacity: 0.85,
      });
      const hopMesh = new THREE.Mesh(hopGeo, hopMat);
      hopMesh.position.copy(hop.pos);
      this.swarmGroup.add(hopMesh);
      this.hopMeshes.push(hopMesh);

      const curve = new THREE.QuadraticBezierCurve3(SERVER_ORIGIN, hop.pos, targetCenter);
      const pts = curve.getPoints(48);
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const lineMat = new THREE.LineBasicMaterial({
        color: hop.color,
        transparent: true,
        opacity: 0.28,
      });
      const line = new THREE.Line(lineGeo, lineMat);
      this.swarmGroup.add(line);
      this.routeLines.push({ line, mat: lineMat, proto: hop.proto, baseColor: hop.color });
    });

    // 3. Receiver Platform Ring (Your Mac)
    const ringGeo = new THREE.RingGeometry(4.35, 4.4, 96);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
    });
    this.ring = new THREE.Mesh(ringGeo, ringMat);
    this.ring.rotation.x = Math.PI * 0.42;
    this.ring.position.y = -3.1;
    this.swarmGroup.add(this.ring);
  }

  _initMorphSwarm() {
    const baseGeo = new THREE.BoxGeometry(1, 1, 1);
    const instGeo = new THREE.InstancedBufferGeometry();
    instGeo.index = baseGeo.index;
    instGeo.attributes.position = baseGeo.attributes.position;
    instGeo.attributes.normal = baseGeo.attributes.normal;
    instGeo.attributes.uv = baseGeo.attributes.uv;
    instGeo.instanceCount = SHARD_COUNT;

    this.targetPositions = new Float32Array(SHARD_COUNT * 3);
    const gridUvs = new Float32Array(SHARD_COUNT * 2);
    const seeds = new Float32Array(SHARD_COUNT * 4);
    const pathInfos = new Float32Array(SHARD_COUNT * 4);

    let idx = 0;
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const u = (c + 0.5) / GRID_COLS;
        const v = (r + 0.5) / GRID_ROWS;
        gridUvs[idx * 2] = u;
        gridUvs[idx * 2 + 1] = v;

        // Assign contiguous packet-block stripes to different internet routes (0..3)
        // so you visually watch bands of packets arrive along all 4 paths!
        const blockIndex = Math.floor(r / 4) * 3 + Math.floor(c / 28);
        const pathId = blockIndex % 4;
        const isUdp = pathId >= 2 ? 1.0 : 0.0;

        const seqDelay = (1.0 - v) * 0.78 + u * 0.14 + Math.random() * 0.08;
        const udpDelay = Math.random() * 0.85;

        seeds[idx * 4 + 0] = Math.random();
        seeds[idx * 4 + 1] = Math.random();
        seeds[idx * 4 + 2] = Math.random();
        seeds[idx * 4 + 3] = Math.min(1.0, seqDelay);

        pathInfos[idx * 4 + 0] = pathId;
        pathInfos[idx * 4 + 1] = isUdp;
        pathInfos[idx * 4 + 2] = udpDelay;
        pathInfos[idx * 4 + 3] = Math.random();
        idx++;
      }
    }

    this.targetPosAttr = new THREE.InstancedBufferAttribute(this.targetPositions, 3);
    instGeo.setAttribute('aTargetPos', this.targetPosAttr);
    instGeo.setAttribute('aGridUv', new THREE.InstancedBufferAttribute(gridUvs, 2));
    instGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
    instGeo.setAttribute('aPathInfo', new THREE.InstancedBufferAttribute(pathInfos, 4));

    this.uniforms = {
      uTime: { value: 0 },
      uProgress: { value: 0 },
      uProtoMode: { value: 0 },
      uImageTex: { value: null },
      uHasImage: { value: 0 },
      uCellSize: { value: new THREE.Vector2(0.1, 0.1) },
      uGridDims: { value: new THREE.Vector2(GRID_COLS, GRID_ROWS) },
      uOrigin: { value: SERVER_ORIGIN.clone() },
      uHop0: { value: ROUTER_HOPS[0].pos.clone() },
      uHop1: { value: ROUTER_HOPS[1].pos.clone() },
      uHop2: { value: ROUTER_HOPS[2].pos.clone() },
      uHop3: { value: ROUTER_HOPS[3].pos.clone() },
    };

    const mat = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms: this.uniforms,
    });

    this.morphMesh = new THREE.Mesh(instGeo, mat);
    this.morphMesh.frustumCulled = false;
    this.swarmGroup.add(this.morphMesh);

    this._layoutPlane(16 / 10);
  }

  _layoutPlane(aspect) {
    const maxH = 5.1;
    const maxW = 8.0;
    let planeW = maxH * aspect;
    let planeH = maxH;
    if (planeW > maxW) {
      planeW = maxW;
      planeH = maxW / aspect;
    }

    const cellW = planeW / GRID_COLS;
    const cellH = planeH / GRID_ROWS;
    this.uniforms.uCellSize.value.set(cellW, cellH);

    let idx = 0;
    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const x = (c + 0.5) * cellW - planeW * 0.5;
        const y = (r + 0.5) * cellH - planeH * 0.5;
        this.targetPositions[idx * 3 + 0] = x;
        this.targetPositions[idx * 3 + 1] = y;
        this.targetPositions[idx * 3 + 2] = 0;
        idx++;
      }
    }
    this.targetPosAttr.needsUpdate = true;
  }

  _initAmbientStream() {
    // Live packets continuously flowing along the 4 network routes
    const geo = new THREE.BoxGeometry(0.16, 0.055, 0.04);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });
    this.ambientMesh = new THREE.InstancedMesh(geo, mat, AMBIENT_COUNT);
    this.ambientParticles = [];
    this._dummy = new THREE.Object3D();
    this._tmpVec = new THREE.Vector3();

    for (let i = 0; i < AMBIENT_COUNT; i++) {
      const pathIdx = i % 4;
      const hop = ROUTER_HOPS[pathIdx];
      this.ambientParticles.push({
        pathIdx,
        t: Math.random(),
        speed: (hop.proto === 'UDP' ? 0.34 : 0.22) + Math.random() * 0.16,
        spread: new THREE.Vector3(
          (Math.random() - 0.5) * 0.45,
          (Math.random() - 0.5) * 0.45,
          (Math.random() - 0.5) * 0.45
        ),
        burst: 0,
      });
      this.ambientMesh.setColorAt(i, new THREE.Color(hop.color));
    }
    this.ambientMesh.instanceColor.needsUpdate = true;
    this.swarmGroup.add(this.ambientMesh);
  }

  pulsePacket(category, transport = 'TCP') {
    const targetPaths = transport === 'UDP' ? [2, 3] : [0, 1];
    const start = Math.floor(Math.random() * (AMBIENT_COUNT - 36));
    for (let i = start; i < start + 32; i++) {
      const p = this.ambientParticles[i];
      if (targetPaths.includes(p.pathIdx)) {
        p.burst = 1.0;
        p.t = Math.random() * 0.18;
      }
    }
  }

  loadImageElement(img) {
    const tex = new THREE.Texture(img);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;

    if (this.uniforms.uImageTex.value) {
      this.uniforms.uImageTex.value.dispose();
    }
    this.uniforms.uImageTex.value = tex;
    this.uniforms.uHasImage.value = 1.0;

    const aspect = (img.naturalWidth || img.width || 16) / (img.naturalHeight || img.height || 10);
    this._layoutPlane(Math.max(0.55, Math.min(2.2, aspect)));
    this.replayMorph();
  }

  loadCanvasCard(canvas) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    if (this.uniforms.uImageTex.value) {
      this.uniforms.uImageTex.value.dispose();
    }
    this.uniforms.uImageTex.value = tex;
    this.uniforms.uHasImage.value = 1.0;
    this._layoutPlane(canvas.width / canvas.height);
    this.replayMorph();
  }

  replayMorph() {
    this.progress = 0.0;
    this.targetProgress = 1.0;
    this.isPlaying = true;
    this.uniforms.uProgress.value = 0.0;
    if (this.onProgressChange) this.onProgressChange(0, true);
  }

  explode() {
    this.targetProgress = 0.0;
    this.isPlaying = true;
    if (this.onProgressChange) this.onProgressChange(this.progress, true);
  }

  togglePlay() {
    if (this.isPlaying) {
      this.isPlaying = false;
    } else {
      if (this.progress >= 0.995) {
        this.progress = 0.0;
        this.uniforms.uProgress.value = 0.0;
      }
      this.targetProgress = 1.0;
      this.isPlaying = true;
    }
    if (this.onProgressChange) this.onProgressChange(this.progress, this.isPlaying);
    return this.isPlaying;
  }

  setProgressManual(value01) {
    this.isPlaying = false;
    this.progress = Math.max(0, Math.min(1, value01));
    this.targetProgress = this.progress;
    this.uniforms.uProgress.value = this.progress;
    if (this.onProgressChange) this.onProgressChange(this.progress, false);
  }

  setPace(mult) {
    this.pace = Math.max(0.05, Math.min(3.0, mult));
  }

  setProtoMode(mode) {
    // 'ALL' -> 0, 'TCP' -> 1, 'UDP' -> 2
    this.protoMode = mode === 'TCP' ? 1 : mode === 'UDP' ? 2 : 0;
    this.uniforms.uProtoMode.value = this.protoMode;

    // Update route line visual emphasis
    this.routeLines.forEach((r, idx) => {
      if (this.protoMode === 1) {
        r.mat.color.setHex(idx % 2 === 0 ? 0x38bdf8 : 0xf59e0b);
        r.mat.opacity = 0.34;
      } else if (this.protoMode === 2) {
        r.mat.color.setHex(idx % 2 === 0 ? 0x34d399 : 0xa78bfa);
        r.mat.opacity = 0.34;
      } else {
        r.mat.color.setHex(r.baseColor);
        r.mat.opacity = 0.28;
      }
    });
  }

  setDrawerOpen(open) {
    this.cameraTargetY = open ? -0.95 : 0.0;
  }

  _bindResize() {
    const onResize = () => {
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      if (w < 10 || h < 10) return;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.composer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);
    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(onResize);
      this._ro.observe(this.container);
    }
  }

  focusCamera(pos, target = new THREE.Vector3(0, 0, 0)) {
    this._camGoalPos = pos.clone();
    this._camGoalTarget = target.clone();
  }

  _animate() {
    requestAnimationFrame(() => this._animate());
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;
    this.uniforms.uTime.value = elapsed;

    if (this.isPlaying) {
      const dir = this.targetProgress >= this.progress ? 1 : -1;
      const baseRate = dir > 0 ? 0.32 : 0.65;
      this.progress += dir * dt * baseRate * this.pace;
      if ((dir > 0 && this.progress >= this.targetProgress) || (dir < 0 && this.progress <= this.targetProgress)) {
        this.progress = this.targetProgress;
        this.isPlaying = false;
      }
      this.uniforms.uProgress.value = this.progress;
      if (this.onProgressChange) this.onProgressChange(this.progress, this.isPlaying);
    }

    // Rotate server orb and router hop nodes
    this.serverOrb.rotation.y = elapsed * 0.6;
    this.serverOrb.rotation.x = elapsed * 0.25;
    this.hopMeshes.forEach((m, i) => {
      m.rotation.y = elapsed * (0.9 + i * 0.2);
      m.rotation.z = elapsed * 0.5;
    });

    // Move ambient live packets along the 4 Bezier routes from Server -> Hop -> Mac
    const targetCenter = new THREE.Vector3(0, 0, 0);
    for (let i = 0; i < AMBIENT_COUNT; i++) {
      const p = this.ambientParticles[i];
      const hop = ROUTER_HOPS[p.pathIdx];
      const speedBoost = 1.0 + p.burst * 2.5;
      p.t += dt * p.speed * speedBoost * Math.max(0.25, this.pace);
      if (p.t > 1.0) p.t -= 1.0;
      p.burst = Math.max(0, p.burst - dt * 1.4);

      const inv = 1.0 - p.t;
      this._tmpVec.set(
        inv * inv * SERVER_ORIGIN.x + 2 * inv * p.t * hop.pos.x + p.t * p.t * targetCenter.x,
        inv * inv * SERVER_ORIGIN.y + 2 * inv * p.t * hop.pos.y + p.t * p.t * targetCenter.y,
        inv * inv * SERVER_ORIGIN.z + 2 * inv * p.t * hop.pos.z + p.t * p.t * targetCenter.z
      );
      const env = Math.sin(p.t * Math.PI);
      this._dummy.position.copy(this._tmpVec).addScaledVector(p.spread, env);
      this._dummy.rotation.set(elapsed + i, p.t * 6.0, 0);

      // Hide non-matching protocol particles when user filters TCP or UDP only
      let visibleScale = 1.0 + p.burst * 1.4;
      if (this.protoMode === 1 && hop.proto === 'UDP') visibleScale = 0.001;
      if (this.protoMode === 2 && hop.proto === 'TCP') visibleScale = 0.001;
      this._dummy.scale.set(visibleScale, visibleScale, visibleScale);
      this._dummy.updateMatrix();
      this.ambientMesh.setMatrixAt(i, this._dummy.matrix);
    }
    this.ambientMesh.instanceMatrix.needsUpdate = true;

    // Smooth camera focus transition when switching stages
    if (this._camGoalPos && this._camGoalTarget) {
      this.camera.position.lerp(this._camGoalPos, 0.07);
      this.controls.target.lerp(this._camGoalTarget, 0.07);
      if (this.camera.position.distanceTo(this._camGoalPos) < 0.05) {
        this._camGoalPos = null;
        this._camGoalTarget = null;
      }
    }
    this.ring.rotation.z = elapsed * 0.15;

    for (const fn of this.tickListeners) {
      fn(dt, elapsed, this.pace);
    }

    this.controls.update();
    this.composer.render();
  }
}

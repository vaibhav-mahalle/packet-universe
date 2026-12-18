/**
 * But What Is a Network Packet? — 3Blue1Brown / Manim-Style Interactive Film
 *
 * Pure matte-black 60 FPS HTML5 Canvas animation engine with Manim primitives:
 * - Cubic / quintic ease curves and sub-interval choreography
 * - Self-drawing vector strokes and mathematical braces
 * - Six continuous morphing scenes covering real packet anatomy, TCP vs UDP,
 *   and JSON vs Protobuf serialization.
 */

const C = {
  cream: '#ece6d8',
  muted: '#6b7280',
  dim: '#262b36',
  blue: '#58c4dd',
  gold: '#f0c05a',
  green: '#83c167',
  red: '#fc6255',
  purple: '#9a72ac',
};

const SCENES = [
  {
    title: 'Chapter 1 · From Image to Bytes',
    caption: 'Every image on your screen begins as a mathematical grid of numeric bytes.',
  },
  {
    title: 'Chapter 2 · Slicing Into 1460-Byte Segments',
    caption: 'Networks cannot send an entire image at once — Ethernet MTU slices the stream into 1460-byte TCP segments.',
  },
  {
    title: 'Chapter 3 · Wrapping the Protocol Headers',
    caption: 'Each layer wraps the payload with its own compact header: TCP (20B), IP (20B), and Ethernet (14B).',
  },
  {
    title: 'Chapter 4 · TCP vs UDP Under Packet Loss',
    caption: 'When packet #2 disappears, TCP buffers #3 & #4 and retransmits #2; UDP keeps moving and leaves a gap.',
  },
  {
    title: 'Chapter 5 · Why Protobuf Beats JSON on the Wire',
    caption: 'JSON spends 72% of its bytes repeating field names and quotes; Protobuf collapses 40 bytes into 15.',
  },
  {
    title: 'Chapter 6 · Unwrap and Reassemble',
    caption: 'At your machine, each layer peels off its header in reverse order and reconstructs the original image.',
  },
];

// --- Manim Math & Easing Helpers ---
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
const sub = (t, a, b) => ease((t - a) / Math.max(0.0001, b - a));

// Stylized golden dog pixel-art matrix (12x9) so Scene 1 & Scene 6 look crisp offline & online!
const DOG_PALETTE = {
  '.': null,
  'd': '#3b2414', // dark ear / nose
  'b': '#8b5a2b', // warm brown coat
  'g': '#d49a54', // golden fur
  'l': '#f3d29c', // light muzzle / chest
  'e': '#120d0a', // eye
  'w': '#f8fafc', // eye glint
};
const DOG_GRID = [
  '..dd....dd..',
  '.dbbd..dbbd.',
  '.dbggggggbd.',
  '.bggbggbggb.',
  '.bgweggwggb.',
  '.bggllllggb.',
  '..bglddlbg..',
  '...bllllb...',
  '..bggllggb..',
];

const HEX_SAMPLE = [
  'FF', 'D8', 'FF', 'E0', '00', '10', '4A', '46', '49', '46', '00', '01',
  '01', '01', '00', '48', '00', '48', '00', '00', 'FF', 'DB', '00', '43',
  '08', '06', '06', '07', '06', '05', '08', '07', '07', '07', '09', '09',
  '08', '0A', '0C', '14', '0D', '0C', '0B', '0B', '0C', '19', '12', '13',
  '0F', '14', '1D', '1A', '1F', '1E', '1D', '1A', '1C', '1C', '20', '24',
  '2E', '27', '20', '22', '2C', '23', '1C', '1C', '28', '37', '29', '2C',
  '30', '31', '34', '34', '34', '1F', '27', '39', '3D', '38', '32', '3C',
  '2E', '33', '34', '32', 'FF', 'C0', '00', '11', '08', '02', '00', '02',
  '80', '03', '01', '22', '00', '02', '11', '01', '03', '11', '01', 'FF',
];

// --- Manim Drawing Primitives ---
function drawLine(ctx, x1, y1, x2, y2, prog, color, width = 2) {
  const p = clamp01(prog);
  if (p <= 0) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(lerp(x1, x2, p), lerp(y1, y2, p));
  ctx.stroke();
  ctx.restore();
}

function drawBox(ctx, x, y, w, h, stroke, fill, alpha = 1, radius = 8) {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();
}

function drawBrace(ctx, x, y, w, label, color, prog) {
  const p = clamp01(prog);
  if (p <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = p;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  const h = 10;
  const mid = x + w / 2;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x, y + h, x + Math.min(14, w * 0.2), y + h);
  ctx.lineTo(mid - 8, y + h);
  ctx.quadraticCurveTo(mid, y + h, mid, y + h + 7);
  ctx.quadraticCurveTo(mid, y + h, mid + 8, y + h);
  ctx.lineTo(x + w - Math.min(14, w * 0.2), y + h);
  ctx.quadraticCurveTo(x + w, y + h, x + w, y);
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.font = '500 13px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(label, mid, y + h + 25);
  ctx.restore();
}

function drawGlowDot(ctx, x, y, r, color, alpha = 1) {
  if (alpha <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.shadowColor = color;
  ctx.shadowBlur = 16;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ==================== SCENE 1: IMAGE -> PIXEL/BYTE GRID ====================
function renderScene1(ctx, W, H, t) {
  const cx = W / 2;
  const cy = H * 0.46;
  const cols = 12;
  const rows = 9;
  const zoom = lerp(0.88, 1.12, sub(t, 0.15, 0.75));
  const cell = Math.min(W * 0.044, H * 0.056) * zoom;
  const gridW = cols * cell;
  const gridH = rows * cell;
  const startX = cx - gridW / 2;
  const startY = cy - gridH / 2;

  const gridReveal = sub(t, 0.25, 0.72);
  const hexReveal = sub(t, 0.48, 0.92);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ch = DOG_GRID[r][c];
      const col = DOG_PALETTE[ch];
      const x = startX + c * cell;
      const y = startY + r * cell;
      const gap = lerp(0, 4, gridReveal);

      if (col) {
        ctx.save();
        ctx.fillStyle = col;
        ctx.globalAlpha = lerp(1, 0.24, hexReveal);
        ctx.beginPath();
        ctx.roundRect(x + gap / 2, y + gap / 2, cell - gap, cell - gap, lerp(0, 5, gridReveal));
        ctx.fill();
        ctx.restore();
      }

      if (gridReveal > 0.02) {
        ctx.save();
        ctx.strokeStyle = col ? C.blue : C.dim;
        ctx.globalAlpha = gridReveal * (col ? 0.65 : 0.28);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(x + gap / 2, y + gap / 2, cell - gap, cell - gap, 5);
        ctx.stroke();
        ctx.restore();
      }

      if (hexReveal > 0.02) {
        const hex = HEX_SAMPLE[(r * cols + c) % HEX_SAMPLE.length];
        ctx.save();
        ctx.fillStyle = col ? C.cream : C.muted;
        ctx.globalAlpha = hexReveal * (col ? 0.95 : 0.35);
        ctx.font = `500 ${Math.max(10, Math.floor(cell * 0.32))}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(hex, x + cell / 2, y + cell / 2);
        ctx.restore();
      }
    }
  }

  // Equation annotation
  const eqAlpha = sub(t, 0.65, 0.95);
  if (eqAlpha > 0.01) {
    ctx.save();
    ctx.globalAlpha = eqAlpha;
    ctx.fillStyle = C.blue;
    ctx.font = '500 18px "EB Garamond", serif';
    ctx.textAlign = 'center';
    ctx.fillText('dog.jpg  →  314,500 raw bytes  (FF D8 FF E0 00 10 4A 46 ...)', cx, startY + gridH + 42);
    ctx.restore();
  }
}

// ==================== SCENE 2: SLICE INTO 1460B SEGMENTS ====================
function renderScene2(ctx, W, H, t) {
  const cx = W / 2;
  const cy = H * 0.45;
  const totalW = Math.min(760, W * 0.78);
  const segH = 74;
  const split = sub(t, 0.35, 0.8);
  const cutProg = sub(t, 0.12, 0.38);
  const eqProg = sub(t, 0.62, 0.94);

  const count = 4;
  const segW = totalW / count;
  const gap = lerp(0, 26, split);
  const fullSpan = segW * count + gap * (count - 1);
  const originX = cx - fullSpan / 2;

  for (let i = 0; i < count; i++) {
    const x = originX + i * (segW + gap);
    const y = cy - segH / 2;
    drawBox(ctx, x, y, segW, segH, C.blue, 'rgba(88, 196, 221, 0.10)', 1, lerp(4, 10, split));

    ctx.save();
    ctx.fillStyle = C.cream;
    ctx.font = '600 14px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`SEGMENT #${i + 1}`, x + segW / 2, y + 32);
    ctx.fillStyle = C.blue;
    ctx.font = '500 12px "JetBrains Mono", monospace';
    ctx.fillText('1,460 bytes', x + segW / 2, y + 54);
    ctx.restore();

    // Golden Manim slice laser lines
    if (i > 0 && split < 0.85) {
      const cutX = x - gap / 2;
      drawLine(ctx, cutX, cy - 68, cutX, cy + 68, cutProg * (1 - split), C.gold, 2.2);
    }
  }

  // Formula brace below Segment #1
  drawBrace(ctx, originX, cy + segH / 2 + 12, segW, '1460 B MSS', C.gold, eqProg);

  if (eqProg > 0.01) {
    ctx.save();
    ctx.globalAlpha = eqProg;
    ctx.fillStyle = C.cream;
    ctx.font = '400 22px "EB Garamond", serif';
    ctx.textAlign = 'center';
    ctx.fillText('1500 B  (Ethernet MTU)   −   20 B (IP)   −   20 B (TCP)   =   1460 B Payload', cx, cy + 128);
    ctx.restore();
  }
}

// ==================== SCENE 3: HEADER ENCAPSULATION ====================
function renderScene3(ctx, W, H, t) {
  const cx = W / 2;
  const cy = H * 0.44;
  const h = 84;

  const pTcp = sub(t, 0.14, 0.36);
  const pIp = sub(t, 0.38, 0.60);
  const pEth = sub(t, 0.62, 0.84);
  const pBrace = sub(t, 0.72, 0.88);

  const wEth = 112;
  const wIp = 128;
  const wTcp = 144;
  const wPay = Math.min(340, W * 0.34);
  const totalW = wEth + wIp + wTcp + wPay;
  const startX = cx - totalW / 2;

  // Payload (always centered first, glides right as headers wrap)
  const payX = lerp(cx - wPay / 2, startX + wEth + wIp + wTcp, sub(t, 0.1, 0.72));
  drawBox(ctx, payX, cy - h / 2, wPay, h, C.purple, 'rgba(154, 114, 172, 0.14)', 1, 8);
  ctx.fillStyle = C.cream;
  ctx.font = '600 14px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('PAYLOAD (1460 B)', payX + wPay / 2, cy - 4);
  ctx.fillStyle = C.purple;
  ctx.font = '400 11px "JetBrains Mono", monospace';
  ctx.fillText('FF D8 FF E0 4A 46 ...', payX + wPay / 2, cy + 18);

  // TCP Header
  const tcpX = lerp(payX - wTcp - 60, payX - wTcp - 6, pTcp);
  drawBox(ctx, tcpX, cy - h / 2, wTcp, h, C.blue, 'rgba(88, 196, 221, 0.15)', pTcp, 8);
  if (pTcp > 0.1) {
    ctx.save();
    ctx.globalAlpha = pTcp;
    ctx.fillStyle = C.blue;
    ctx.font = '600 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('TCP · 20B', tcpX + wTcp / 2, cy - 8);
    ctx.fillStyle = C.cream;
    ctx.font = '400 10px "JetBrains Mono", monospace';
    ctx.fillText('Seq · Ack · rwnd', tcpX + wTcp / 2, cy + 14);
    ctx.restore();
  }

  // IP Header
  const ipX = lerp(tcpX - wIp - 60, tcpX - wIp - 6, pIp);
  drawBox(ctx, ipX, cy - h / 2, wIp, h, C.gold, 'rgba(240, 192, 90, 0.14)', pIp, 8);
  if (pIp > 0.1) {
    ctx.save();
    ctx.globalAlpha = pIp;
    ctx.fillStyle = C.gold;
    ctx.font = '600 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('IPv4 · 20B', ipX + wIp / 2, cy - 8);
    ctx.fillStyle = C.cream;
    ctx.font = '400 10px "JetBrains Mono", monospace';
    ctx.fillText('Src -> Dst · TTL', ipX + wIp / 2, cy + 14);
    ctx.restore();
  }

  // Ethernet Header
  const ethX = lerp(ipX - wEth - 60, ipX - wEth - 6, pEth);
  drawBox(ctx, ethX, cy - h / 2, wEth, h, C.green, 'rgba(131, 193, 103, 0.14)', pEth, 8);
  if (pEth > 0.1) {
    ctx.save();
    ctx.globalAlpha = pEth;
    ctx.fillStyle = C.green;
    ctx.font = '600 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('ETH · 14B', ethX + wEth / 2, cy - 8);
    ctx.fillStyle = C.cream;
    ctx.font = '400 10px "JetBrains Mono", monospace';
    ctx.fillText('Next-Hop MAC', ethX + wEth / 2, cy + 14);
    ctx.restore();
  }

  drawBrace(ctx, ethX, cy + h / 2 + 16, totalW + 18, 'One Complete Frame on the Wire = 1,514 bytes', C.cream, pBrace);
}

// ==================== SCENE 4: TCP vs UDP UNDER PACKET LOSS ====================
function renderScene4(ctx, W, H, t) {
  const leftX = Math.max(110, W * 0.16);
  const rightX = Math.min(W - 110, W * 0.84);
  const tcpY = H * 0.34;
  const udpY = H * 0.60;

  const lineProg = sub(t, 0.0, 0.18);
  drawLine(ctx, leftX, tcpY, rightX, tcpY, lineProg, 'rgba(88, 196, 221, 0.35)', 2);
  drawLine(ctx, leftX, udpY, rightX, udpY, lineProg, 'rgba(131, 193, 103, 0.35)', 2);

  // Track Labels
  ctx.font = '600 13px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = C.blue;
  ctx.fillText('TCP  (20B Header · Reliable · Ordered)', leftX, tcpY - 38);
  ctx.fillStyle = C.green;
  ctx.fillText('UDP  (8B Header · Fast · Best-Effort)', leftX, udpY - 38);

  // Endpoints
  [tcpY, udpY].forEach((y, idx) => {
    const col = idx === 0 ? C.blue : C.green;
    drawGlowDot(ctx, leftX, y, 7, col, 1);
    drawGlowDot(ctx, rightX, y, 7, col, 1);
  });

  // --- TCP Track: Packet #1 arrives, #2 drops at midpoint, #3/#4 buffer, RETX #2 arrives! ---
  const p1 = sub(t, 0.10, 0.36);
  const p2 = sub(t, 0.22, 0.48); // drops at 0.50 of wire
  const p3 = sub(t, 0.34, 0.62);
  const dupAck = sub(t, 0.56, 0.72);
  const retx2 = sub(t, 0.70, 0.92);

  const drawPkt = (x, y, label, col, alpha = 1) => {
    drawBox(ctx, x - 26, y - 14, 52, 28, col, '#05080f', alpha, 6);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = col;
    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(label, x, y + 4);
    ctx.restore();
  };

  if (p1 > 0 && p1 < 1) drawPkt(lerp(leftX, rightX, p1), tcpY, 'SEQ 1', C.blue);
  if (p2 > 0 && p2 < 0.55) {
    drawPkt(lerp(leftX, rightX, p2), tcpY, 'SEQ 2', C.blue);
  } else if (p2 >= 0.55) {
    const midX = lerp(leftX, rightX, 0.55);
    const fade = 1 - sub(t, 0.70, 0.82);
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.fillStyle = C.red;
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('✕ LOST', midX, tcpY - 18);
    drawGlowDot(ctx, midX, tcpY, 6, C.red, fade);
    ctx.restore();
  }
  if (p3 > 0 && p3 < 1) drawPkt(lerp(leftX, rightX, p3), tcpY, 'SEQ 3', C.blue);
  if (dupAck > 0 && dupAck < 1) drawPkt(lerp(rightX, leftX, dupAck), tcpY + 34, '3×ACK', C.gold);
  if (retx2 > 0 && retx2 < 1) drawPkt(lerp(leftX, rightX, retx2), tcpY, 'RETX 2', C.gold);

  // TCP Delivered sequence on right
  const tcpRes = retx2 >= 0.98 ? '[ 1, 2, 3 ]  Ordered' : p3 >= 0.98 ? '[ 1 ]  (#3 waiting...)' : p1 >= 0.98 ? '[ 1 ]' : '[ ]';
  ctx.fillStyle = retx2 >= 0.98 ? C.blue : C.gold;
  ctx.font = '600 12px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(tcpRes, rightX, tcpY - 38);

  // --- UDP Track: Zero handshake, #2 drops, #3 delivers immediately with a gap ---
  const u1 = sub(t, 0.08, 0.30);
  const u2 = sub(t, 0.18, 0.42);
  const u3 = sub(t, 0.28, 0.52);

  if (u1 > 0 && u1 < 1) drawPkt(lerp(leftX, rightX, u1), udpY, 'UDP 1', C.green);
  if (u2 > 0 && u2 < 0.55) {
    drawPkt(lerp(leftX, rightX, u2), udpY, 'UDP 2', C.green);
  } else if (u2 >= 0.55) {
    const midX = lerp(leftX, rightX, 0.55);
    ctx.fillStyle = C.red;
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('✕ LOST (no retry)', midX, udpY - 18);
    drawGlowDot(ctx, midX, udpY, 6, C.red, 0.8);
  }
  if (u3 > 0 && u3 < 1) drawPkt(lerp(leftX, rightX, u3), udpY, 'UDP 3', C.green);

  const udpRes = u3 >= 0.98 ? '[ 1, ×, 3 ]  Fast gap' : u1 >= 0.98 ? '[ 1 ]' : '[ ]';
  ctx.fillStyle = u3 >= 0.98 ? C.red : C.green;
  ctx.font = '600 12px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(udpRes, rightX, udpY - 38);
}

// ==================== SCENE 5: 40B JSON -> 15B PROTOBUF COLLAPSE ====================
function renderScene5(ctx, W, H, t) {
  const cx = W / 2;
  const cy = H * 0.44;
  const collapse = sub(t, 0.32, 0.78);
  const tagReveal = sub(t, 0.58, 0.92);

  const jsonStr = '{"id":"123","name":"John Doe"}';
  const tileW = Math.min(24, (W * 0.82) / jsonStr.length);
  const jsonTotalW = jsonStr.length * (tileW + 2);
  const jsonStartX = cx - jsonTotalW / 2;

  // Top row: JSON (40 bytes conceptual, syntax fades red -> dim)
  ctx.fillStyle = C.muted;
  ctx.font = '500 12px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('REST / JSON  (40 bytes on wire)', jsonStartX, cy - 64);

  const dataIndices = new Set([7, 8, 9, 20, 21, 22, 23, 24, 25, 26, 27]);
  for (let i = 0; i < jsonStr.length; i++) {
    const isData = dataIndices.has(i);
    const x = jsonStartX + i * (tileW + 2);
    const y = cy - 48;
    const col = isData ? C.blue : collapse > 0.05 ? C.red : C.cream;
    const alpha = isData ? 1 : lerp(0.85, 0.22, collapse);

    drawBox(ctx, x, y, tileW, 34, col, isData ? 'rgba(88,196,221,0.14)' : 'rgba(255,255,255,0.03)', alpha, 4);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = col;
    ctx.font = '600 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(jsonStr[i], x + tileW / 2, y + 21);
    ctx.restore();
  }

  // Bottom row: Protobuf (15 compact binary bytes gliding into place!)
  const protoTokens = [
    { txt: '0A', tag: true }, { txt: '03', tag: true },
    { txt: '1', tag: false }, { txt: '2', tag: false }, { txt: '3', tag: false },
    { txt: '12', tag: true }, { txt: '08', tag: true },
    { txt: 'J', tag: false }, { txt: 'o', tag: false }, { txt: 'h', tag: false }, { txt: 'n', tag: false },
    { txt: '·', tag: false }, { txt: 'D', tag: false }, { txt: 'o', tag: false }, { txt: 'e', tag: false },
  ];

  const pbW = 32;
  const pbTotalW = protoTokens.length * (pbW + 3);
  const pbStartX = cx - pbTotalW / 2;
  const pbY = lerp(cy + 10, cy + 44, collapse);

  if (collapse > 0.02) {
    ctx.save();
    ctx.globalAlpha = collapse;
    ctx.fillStyle = C.green;
    ctx.font = '600 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('gRPC / Protobuf  (15 bytes · 2.6× smaller)', pbStartX, pbY - 14);
    ctx.restore();

    protoTokens.forEach((tok, i) => {
      const targetX = pbStartX + i * (pbW + 3);
      const fromX = jsonStartX + (i / protoTokens.length) * jsonTotalW;
      const x = lerp(fromX, targetX, collapse);
      const col = tok.tag ? C.gold : C.blue;
      const alpha = tok.tag ? tagReveal : collapse;
      drawBox(ctx, x, pbY, pbW, 36, col, tok.tag ? 'rgba(240,192,90,0.16)' : 'rgba(88,196,221,0.16)', alpha, 5);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = col;
      ctx.font = '600 12px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(tok.txt, x + pbW / 2, pbY + 22);
      ctx.restore();
    });

    drawBrace(ctx, pbStartX, pbY + 46, pbTotalW, '4B binary tags + 11B values = 0 wasted syntax', C.gold, tagReveal);
  }
}

// ==================== SCENE 6: UNWRAP & REASSEMBLE ====================
function renderScene6(ctx, W, H, t) {
  const cx = W / 2;
  const cy = H * 0.46;
  const merge = sub(t, 0.12, 0.62);
  const bloom = sub(t, 0.52, 0.94);

  const cols = 12;
  const rows = 9;
  const cell = Math.min(W * 0.042, H * 0.054);
  const gridW = cols * cell;
  const gridH = rows * cell;
  const startX = cx - gridW / 2;
  const startY = cy - gridH / 2;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ch = DOG_GRID[r][c];
      const col = DOG_PALETTE[ch];
      if (!col) continue;
      // Split into 4 quadrants flying in from 4 routes, locking seamlessly into the dog!
      const quadX = c < 6 ? -160 : 160;
      const quadY = r < 5 ? -90 : 90;
      const x = lerp(startX + c * cell + quadX, startX + c * cell, merge);
      const y = lerp(startY + r * cell + quadY, startY + r * cell, merge);

      ctx.save();
      ctx.fillStyle = col;
      ctx.globalAlpha = lerp(0.5, 1.0, bloom);
      const gap = lerp(5, 0, bloom);
      ctx.beginPath();
      ctx.roundRect(x + gap / 2, y + gap / 2, cell - gap, cell - gap, lerp(5, 0, bloom));
      ctx.fill();
      ctx.restore();
    }
  }

  if (bloom > 0.1) {
    ctx.save();
    ctx.globalAlpha = bloom;
    ctx.fillStyle = C.green;
    ctx.font = '500 20px "EB Garamond", serif';
    ctx.textAlign = 'center';
    ctx.fillText('Headers peeled · Bytes reordered · Original image reconstructed', cx, startY + gridH + 44);
    ctx.restore();
  }
}

// ==================== FILM ENGINE & TIMELINE CONTROLLER ====================
const canvas = document.getElementById('manim-stage');
const ctx = canvas.getContext('2d');
const headingEl = document.getElementById('chapter-heading');
const captionEl = document.getElementById('caption');
const timelineEl = document.getElementById('timeline');
const counterEl = document.getElementById('scene-counter');
const playBtn = document.getElementById('play-btn');
const dots = Array.from(document.querySelectorAll('.sdot'));

const SCENE_DURATION = 7.5; // seconds per scene
let globalTime = 0; // 0 .. 6.0
let playing = true;
let lastFrame = performance.now();

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(window.innerWidth * dpr);
  canvas.height = Math.floor(window.innerHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

function syncUI() {
  globalTime = Math.max(0, Math.min(5.999, globalTime));
  const idx = Math.max(0, Math.min(5, Math.floor(globalTime)));
  headingEl.textContent = SCENES[idx].title;
  captionEl.textContent = SCENES[idx].caption;
  counterEl.textContent = `${idx + 1} / 6`;
  timelineEl.value = String(Math.round(globalTime * 1000));
  dots.forEach((d, i) => d.classList.toggle('active', i === idx));
  playBtn.textContent = playing ? 'Pause' : 'Play';
}

function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.max(0, Math.min((now - lastFrame) / 1000, 0.05));
  lastFrame = now;

  if (playing) {
    globalTime += dt / SCENE_DURATION;
    if (globalTime >= 6.0) {
      globalTime = 5.999;
      playing = false;
    }
    syncUI();
  }

  const W = window.innerWidth;
  const H = window.innerHeight;
  ctx.clearRect(0, 0, W, H);

  const idx = Math.min(5, Math.floor(globalTime));
  const localT = clamp01(globalTime - idx);

  if (idx === 0) renderScene1(ctx, W, H, localT);
  else if (idx === 1) renderScene2(ctx, W, H, localT);
  else if (idx === 2) renderScene3(ctx, W, H, localT);
  else if (idx === 3) renderScene4(ctx, W, H, localT);
  else if (idx === 4) renderScene5(ctx, W, H, localT);
  else renderScene6(ctx, W, H, localT);
}

playBtn.addEventListener('click', () => {
  if (!playing && globalTime >= 5.95) globalTime = 0;
  playing = !playing;
  syncUI();
});

document.getElementById('prev-btn').addEventListener('click', () => {
  const idx = Math.max(0, Math.floor(globalTime) - 1);
  globalTime = idx;
  playing = true;
  syncUI();
});

document.getElementById('next-btn').addEventListener('click', () => {
  const idx = Math.min(5, Math.floor(globalTime) + 1);
  globalTime = idx;
  playing = true;
  syncUI();
});

timelineEl.addEventListener('input', () => {
  playing = false;
  globalTime = Number(timelineEl.value) / 1000;
  syncUI();
});

dots.forEach((btn) => {
  btn.addEventListener('click', () => {
    globalTime = Number(btn.dataset.scene);
    playing = true;
    syncUI();
  });
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    e.preventDefault();
    if (!playing && globalTime >= 5.95) globalTime = 0;
    playing = !playing;
    syncUI();
  } else if (e.code === 'ArrowRight') {
    globalTime = Math.min(5, Math.floor(globalTime) + 1);
    playing = true;
    syncUI();
  } else if (e.code === 'ArrowLeft') {
    globalTime = Math.max(0, Math.floor(globalTime) - 1);
    playing = true;
    syncUI();
  }
});

syncUI();
requestAnimationFrame(tick);

// DATAMOSH: the look of broken video compression, in four kinds.
//
//  Fragment Tear - short horizontal fragments torn out and shifted, mostly on the subject.
//  Slip          - wide bands slide sideways, their ends repeating to the frame edge.
//  Melt          - rows smear sideways into soft, streaky trails, with colour bleeding.
//  Macroblock    - square blocks repeat from elsewhere, flatten, smear or drop to black,
//                  with bars of corrupted rainbow colour.
// Then a colour stage (tone, hue, saturation, duotone, RGB split) and grain or noise.
// Random choices are tied to a step of the loop, so loops close. Lengths are in reference
// units (frame width 1080).
import { REF, clamp } from './engine.js';
import { readSource } from './fracture.js';
import { boxBlur } from './thermal.js';
import { cache } from './engine.js';

export const DATAMOSH_DEFAULTS = {
  look: 'fragment', mode: 'fragment', amount: 60, focus: 'subject', seed: 1,
  // fragment tear
  fragH: 6, fragLen: 45, shift: 35,
  // slip
  sliceH: 70, density: 40,
  // melt
  meltLen: 60, meltDir: 'right', bleed: 35, wobble: 30,
  // macroblock
  blockSize: 16, repeat: 55, rainbow: 25, blackBlocks: 12,
  // colour
  colorMode: 'original', dark: '#1418a8', light: '#8fe6d2', duoMix: 100,
  hue: 0, saturation: 0, contrast: 0, brightness: 0, rgbSplit: 0,
  // grain and noise
  grain: 15, grainSize: 1, colorNoise: 0, dust: 0,
  // motion
  animate: false, rate: 8, loopDur: 4,
};

const base = { hue: 0, saturation: 0, contrast: 0, brightness: 0, colorMode: 'original', rgbSplit: 0, colorNoise: 0, dust: 0 };
export const DATAMOSH_LOOKS = [
  ['fragment', 'Fragment Tear', { ...base, look: 'fragment', mode: 'fragment', amount: 60, focus: 'subject', fragH: 6, fragLen: 45, shift: 35, grain: 15, grainSize: 1 }],
  ['slip', 'Slip Duotone', { ...base, look: 'slip', mode: 'slip', amount: 70, focus: 'subject', sliceH: 70, density: 40, colorMode: 'duotone', dark: '#1418a8', light: '#8fe6d2', duoMix: 100, contrast: 20, grain: 55, grainSize: 1.4, dust: 20 }],
  ['melt', 'Melt', { ...base, look: 'melt', mode: 'melt', amount: 70, focus: 'subject', meltLen: 60, meltDir: 'right', bleed: 35, wobble: 30, saturation: 10, grain: 8, grainSize: 1 }],
  ['block', 'Macroblock', { ...base, look: 'block', mode: 'block', amount: 65, focus: 'subject', blockSize: 16, repeat: 55, rainbow: 25, blackBlocks: 12, contrast: 10, saturation: 15, rgbSplit: 2, grain: 25, grainSize: 1, colorNoise: 35 }],
  ['crash', 'Rainbow Crash', { ...base, look: 'crash', mode: 'block', amount: 90, focus: 'all', blockSize: 22, repeat: 70, rainbow: 70, blackBlocks: 30, contrast: 25, saturation: 30, rgbSplit: 4, grain: 30, grainSize: 1.2, colorNoise: 50 }],
  ['tape', 'Broken Tape', { ...base, look: 'tape', mode: 'fragment', amount: 80, focus: 'all', fragH: 3, fragLen: 70, shift: 20, saturation: -25, contrast: 15, rgbSplit: 5, grain: 35, grainSize: 1, colorNoise: 40, dust: 10 }],
];
export const DATAMOSH_SECTIONS = {
  mosh: ['mode', 'amount', 'focus', 'fragH', 'fragLen', 'shift', 'sliceH', 'density', 'meltLen', 'meltDir', 'bleed', 'wobble', 'blockSize', 'repeat', 'rainbow', 'blackBlocks'],
  color: ['colorMode', 'dark', 'light', 'duoMix', 'hue', 'saturation', 'contrast', 'brightness', 'rgbSplit'],
  grain: ['grain', 'grainSize', 'colorNoise', 'dust'],
  motion: ['animate', 'rate', 'loopDur'],
};
export function datamoshTimeline(S) { return S.animate ? { dur: Math.max(1, S.loopDur), loop: 'seamless', mirror: false } : null; }

export const hex = (h) => [1, 3, 5].map((i) => parseInt(String(h).slice(i, i + 2), 16) || 0);
export const rnd = (i, k) => { let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(k + 0x632be5ab, 0xc2b2ae35); h ^= h >>> 16; h = Math.imul(h, 0x7feb352d); h ^= h >>> 15; h = Math.imul(h, 0x846ca68b); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
let noiseTile = null;
const tile = () => noiseTile || (noiseTile = Float32Array.from({ length: 512 * 512 }, (_, i) => rnd(i, 7) + rnd(i, 8) - 1));
export const hsv = (h, s, v) => { const i = Math.floor(h * 6), f = h * 6 - i, p = v * (1 - s), q = v * (1 - f * s), t = v * (1 - (1 - f) * s); return [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][((i % 6) + 6) % 6].map((c) => c * 255); };

// Where the mosh lands: everywhere, on what stands out from the frame's edges, or centred.
export function focusMap(d, W, H, G, s) {
  if (G.focus === 'all') return null;
  const w = new Float32Array(W * H);
  if (G.focus === 'center') {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const dx = (x / W - 0.5) / 0.42, dy = (y / H - 0.5) / 0.46, r = Math.sqrt(dx * dx + dy * dy); w[y * W + x] = clamp(1.25 - r, 0, 1); }
    return w;
  }
  // a cut-out picture says where its subject is: whatever is not see-through
  // (empty margins from a canvas size do not count: only see-through holes within the picture)
  const n = W * H;
  let x0 = W, y0 = H, x1 = -1, y1 = -1, clear = 0, seen = 0;
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) if (d[(y * W + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  for (let y = y0; y <= y1; y += 3) for (let x = x0; x <= x1; x += 3) { seen++; if (d[(y * W + x) * 4 + 3] < 250) clear++; }
  if (seen && clear > seen * 0.03) {
    for (let i = 0; i < n; i++) w[i] = d[i * 4 + 3] / 255;
    return boxBlur(w, W, H, 10 * s);
  }
  // what differs from a very blurred copy of the frame stands out; soft gradients do not
  const R = new Float32Array(n), Gc = new Float32Array(n), Bc = new Float32Array(n);
  for (let i = 0, q = 0; i < n; i++, q += 4) { R[i] = d[q] / 255; Gc[i] = d[q + 1] / 255; Bc[i] = d[q + 2] / 255; }
  const r0 = 140 * s, bR = boxBlur(R, W, H, r0), bG = boxBlur(Gc, W, H, r0), bB = boxBlur(Bc, W, H, r0);
  for (let i = 0; i < n; i++) w[i] = clamp(((Math.abs(R[i] - bR[i]) + Math.abs(Gc[i] - bG[i]) + Math.abs(Bc[i] - bB[i])) / 3 - 0.05) * 7, 0, 1);
  const b = boxBlur(w, W, H, 22 * s);
  for (let i = 0; i < b.length; i++) b[i] = clamp(b[i] * 1.5 - 0.1, 0, 1);
  return b;
}

const focusCache = cache(3);
export function renderDatamosh(ctx, W, H, src, G, { time = 0, duration = 0, frameKey = null, transparent = false } = {}) {
  const s = W / REF, n = W * H;
  const d = readSource(src, W, H, { black: 0, white: 255, mid: 1, invert: false }, false);
  const live = G.animate || duration > 0, dur = Math.max(1, G.loopDur), rate = Math.max(1, G.rate);
  const steps = Math.max(1, Math.round(dur * rate)), ph = ((time / dur) % 1 + 1) % 1;
  const step = !live ? 0 : duration > 0 ? Math.floor(time * rate) : Math.floor(ph * steps) % steps;
  const K = (G.seed | 0) * 7919 + step * 104729, A = G.amount / 100;
  const w = frameKey == null ? focusMap(d, W, H, G, s) : focusCache(`${frameKey}|${W}x${H}|${G.focus}`, () => focusMap(d, W, H, G, s)), wAt = (x, y) => (w ? w[clamp(y, 0, H - 1) * W + clamp(x, 0, W - 1)] : 1);
  const img = ctx.createImageData(W, H), o = img.data;
  o.set(d);
  // see-through parts of the picture travel with the pixels, so a cut-out stays cut out
  const cp = (di, sx, sy) => { const si = (clamp(sy, 0, H - 1) * W + clamp(sx, 0, W - 1)) * 4; o[di] = d[si]; o[di + 1] = d[si + 1]; o[di + 2] = d[si + 2]; o[di + 3] = d[si + 3]; };

  if (A > 0) {
    if (G.mode === 'fragment') fragment(o, W, H, G, s, A, K, wAt, cp);
    else if (G.mode === 'slip') slip(o, W, H, G, s, A, K, w, cp);
    else if (G.mode === 'melt') melt(o, d, W, H, G, s, A, K, wAt);
    else block(o, d, W, H, G, s, A, K, wAt, cp);
  }
  color(o, W, H, G, s);
  grain(o, W, H, G, s, live ? step : 0, K);
  if (!transparent) for (let i = 3; i < o.length; i += 4) o[i] = 255;
  ctx.putImageData(img, 0, 0);
}

/* ---------- the four kinds ---------- */

function fragment(o, W, H, G, s, A, K, wAt, cp) {
  // positions add up in fractions of a pixel, so every output size gets the same fragments
  let y = 0, yf = 0, band = 0;
  while (y < H) {
    yf += G.fragH * s * (0.5 + rnd(band, K + 1));
    const h = Math.max(1, Math.round(yf) - y);
    let x = 0, xf = 0, seg = 0;
    while (x < W) {
      const id = band * 977 + seg;
      xf += Math.max(2 * s, G.fragLen * s * (0.2 + 0.8 * rnd(id, K + 2)));
      const L = Math.max(1, Math.round(xf) - x);
      if (rnd(id, K + 3) < A * wAt(x + (L >> 1), y + (h >> 1)) * 1.15) {
        const dx = Math.round((rnd(id, K + 4) - 0.5) * 2 * G.shift * s * 3), dy = rnd(id, K + 5) < 0.25 ? Math.round((rnd(id, K + 6) - 0.5) * h * 3) : 0;
        const smear = rnd(id, K + 7) < 0.22;
        for (let yy = y; yy < Math.min(H, y + h); yy++) for (let xx = x; xx < Math.min(W, x + L); xx++) cp((yy * W + xx) * 4, smear ? x + dx : xx + dx, yy + dy);
      }
      x += L; seg++;
    }
    y += h; band++;
  }
}

function slip(o, W, H, G, s, A, K, w, cp) {
  let y = 0, yf = 0, band = 0;
  while (y < H) {
    yf += G.sliceH * s * (0.3 + 1.4 * rnd(band, K + 21));
    const h = Math.max(1, Math.round(yf) - y);
    let rw = 1;
    if (w) { let t = 0, c = 0; for (let yy = y; yy < Math.min(H, y + h); yy += 2) for (let x = 0; x < W; x += 4) { t += w[yy * W + x]; c++; } rw = Math.min(1, (t / (c || 1)) * 2.2); }
    if (rnd(band, K + 22) < (G.density / 100) * A * 1.6 * rw) {
      const dx = Math.round((rnd(band, K + 23) - 0.5) * 2 * W * 0.35 * A);
      // a band sometimes splits into a few parts that slide by different amounts
      const parts = rnd(band, K + 24) < 0.35 ? 2 + Math.floor(rnd(band, K + 25) * 2) : 1;
      for (let p = 0; p < parts; p++) {
        const y0 = y + Math.round((h * p) / parts), y1 = Math.min(H, y + Math.round((h * (p + 1)) / parts)), ddx = dx + (p ? Math.round((rnd(band * 7 + p, K + 26) - 0.5) * W * 0.12) : 0);
        for (let yy = y0; yy < y1; yy++) for (let x = 0; x < W; x++) cp((yy * W + x) * 4, x - ddx, yy);
      }
    }
    y += h; band++;
  }
}

function melt(o, d, W, H, G, s, A, K, wAt) {
  const maxL = G.meltLen * s * A * 2.2, wob = G.wobble / 100, bl = (G.bleed / 100) * 7 * s * A;
  // a slow shape down the frame plus per-row jitter, so trails come in streaky clumps
  const rows = new Float32Array(H), jit = new Float32Array(H), sgn = new Int8Array(H);
  const ph0 = rnd(1, K + 31) * 6.28, ph1 = rnd(2, K + 31) * 6.28;
  for (let y = 0; y < H; y++) {
    const smooth = 0.55 + 0.25 * Math.sin(y / (H * 0.09) + ph0) + 0.2 * Math.sin(y / (H * 0.031) + ph1);
    const r = rnd(Math.floor(y / Math.max(1, 1.5 * s)), K + 32); // rows come in thin streaks of different lengths
    rows[y] = maxL * clamp(smooth * (0.55 - wob * 0.35) + r * r * (0.4 + wob * 1.2), 0, 1.6);
    jit[y] = (rnd(y, K + 33) - 0.5) * wob * 10 * s * A;
    sgn[y] = G.meltDir === 'left' ? -1 : G.meltDir === 'both' ? (rnd(Math.floor(y / Math.max(1, 6 * s)), K + 34) < 0.5 ? -1 : 1) : 1;
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, L = rows[y] * wAt(x, y), dir = sgn[y], bx = x + jit[y];
    // colour is averaged by how opaque each sample is, so see-through parts do not darken the trail
    let r = 0, g = 0, b = 0, al = 0, ws = 0, wr = 0, wg = 0, wb = 0;
    const Kn = L < 1 ? 1 : Math.min(18, Math.ceil(L / 3)), st = L / Kn;
    for (let k = 0; k < Kn; k++) {
      const f = 1 - k / (Kn + 0.5), sx = clamp(Math.round(bx - dir * st * k), 0, W - 1), q = (y * W + sx) * 4;
      const qr = (y * W + clamp(Math.round(bx - dir * (st * k + bl)), 0, W - 1)) * 4, qb = (y * W + clamp(Math.round(bx - dir * (st * k - bl)), 0, W - 1)) * 4;
      const fr = f * (d[qr + 3] + 1), fg = f * (d[q + 3] + 1), fb = f * (d[qb + 3] + 1);
      r += d[qr] * fr; g += d[q + 1] * fg; b += d[qb + 2] * fb; wr += fr; wg += fg; wb += fb; al += d[q + 3] * f; ws += f;
    }
    // the far end of the trail, unblurred, gives the streaks their hard texture
    const fx = clamp(Math.round(bx - dir * L * 0.85), 0, W - 1), qf = (y * W + fx) * 4, hard = L < 2 ? 0 : 0.45 * (d[qf + 3] / 255);
    o[i] = (r / wr) * (1 - hard) + d[qf] * hard; o[i + 1] = (g / wg) * (1 - hard) + d[qf + 1] * hard; o[i + 2] = (b / wb) * (1 - hard) + d[qf + 2] * hard;
    o[i + 3] = (al / ws) * (1 - hard) + d[qf + 3] * hard;
  }
}

function block(o, d, W, H, G, s, A, K, wAt, cp) {
  // the block grid is in reference units, so preview and export get the same blocks
  const Bf = Math.max(2, G.blockSize * s), B = Math.max(2, Math.round(Bf)), cols = Math.ceil(W / Bf - 1e-6), rows = Math.ceil(H / Bf - 1e-6);
  const black = G.blackBlocks / 100, rep = G.repeat / 100;
  for (let by = 0; by < rows; by++) for (let bx = 0; bx < cols; bx++) {
    const j = by * cols + bx, x0 = Math.round(bx * Bf), y0 = Math.round(by * Bf), x1 = Math.min(W, Math.round((bx + 1) * Bf)), y1 = Math.min(H, Math.round((by + 1) * Bf));
    if (rnd(j, K + 41) >= Math.min(0.97, A * wAt(x0 + (B >> 1), y0 + (B >> 1)) * 1.35)) continue;
    const t = rnd(j, K + 42);
    if (t < black * 0.35) { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * W + x) * 4; o[i] = o[i + 1] = o[i + 2] = 8; o[i + 3] = 255; } continue; }
    const kind = rnd(j, K + 43);
    if (kind < rep * 0.8) { // a block from elsewhere: the wrong motion vector
      // neighbouring blocks share a vector, so whole chunks of the picture slide together
      const g = Math.floor(bx / 3) * 7 + by * 131 + Math.floor(by / 2) * 17;
      const ox = Math.round(Math.round((rnd(g, K + 44) - 0.5) * 10) * Bf), oy = Math.round(Math.round((rnd(g, K + 45) - 0.5) * 4) * Bf);
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) cp((y * W + x) * 4, x + ox, y + oy);
    } else if (kind < 0.82) { // flat block: only its average colour survives, in quarters
      const hB = Math.max(2, B >> 1);
      for (let qy = y0; qy < y1; qy += hB) for (let qx = x0; qx < x1; qx += hB) {
        let r = 0, g = 0, b = 0, a = 0, c = 0, wa = 0;
        for (let y = qy; y < Math.min(y1, qy + hB); y++) for (let x = qx; x < Math.min(x1, qx + hB); x++) { const i = (y * W + x) * 4, w = d[i + 3] + 1; r += d[i] * w; g += d[i + 1] * w; b += d[i + 2] * w; wa += w; a += d[i + 3]; c++; }
        for (let y = qy; y < Math.min(y1, qy + hB); y++) for (let x = qx; x < Math.min(x1, qx + hB); x++) { const i = (y * W + x) * 4; o[i] = r / wa; o[i + 1] = g / wa; o[i + 2] = b / wa; o[i + 3] = a / c; }
      }
    } else { // smeared block: its top row drips down
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) cp((y * W + x) * 4, x, y0);
    }
    // corrupted chroma: a few saturated specks inside damaged blocks
    if (rnd(j, K + 46) < 0.35) for (let k = 0; k < 3; k++) {
      const sx = x0 + Math.floor(rnd(j * 3 + k, K + 47) * B), sy = y0 + Math.floor(rnd(j * 3 + k, K + 48) * B), c = hsv(rnd(j * 3 + k, K + 49), 1, 1), sz = Math.max(1, Math.round(B / 6));
      for (let y = sy; y < Math.min(H, sy + sz); y++) for (let x = sx; x < Math.min(W, sx + sz * 2); x++) { const i = (y * W + x) * 4; o[i] = c[0]; o[i + 1] = c[1]; o[i + 2] = c[2]; }
    }
  }
  // black runs and rainbow bars, a few blocks long
  const runs = Math.round(black * 10 * A * (H / W)), bars = Math.round((G.rainbow / 100) * 34 * A * (H / W));
  for (let k = 0; k < runs + bars; k++) {
    const isBar = k >= runs;
    let bx = 0, by = 0, ok = false;
    for (let t = 0; t < 8 && !ok; t++) { // only where the mosh is allowed (a few stray ones may land outside)
      bx = Math.floor(rnd(k * 7 + t, K + 51) * cols); by = Math.floor(rnd(k * 7 + t, K + 52) * rows * 2) / 2;
      ok = wAt(Math.round(bx * Bf), Math.round(by * Bf)) > 0.35 || rnd(k * 7 + t, K + 58) < 0.04;
    }
    if (!ok) continue;
    const len = Math.round((1 + Math.floor(rnd(k, K + 53) * (isBar ? 8 : 3))) * Bf), hh = isBar ? Math.max(2, Math.round(B * (rnd(k, K + 54) < 0.5 ? 0.5 : 0.25))) : B * (1 + Math.floor(rnd(k, K + 55) * 2));
    const x0 = Math.round(bx * Bf), y0 = Math.round(by * Bf), h0 = rnd(k, K + 56), seg = Math.max(2, B >> 2);
    for (let y = y0; y < Math.min(H, y0 + hh); y++) for (let x = x0; x < Math.min(W, x0 + len); x++) {
      const i = (y * W + x) * 4;
      o[i + 3] = 255;
      if (!isBar) { o[i] = o[i + 1] = o[i + 2] = 10; continue; }
      const sgi = Math.floor((x - x0) / seg), c = hsv((h0 + sgi * 0.09 + (rnd(sgi, K + k) < 0.2 ? 0.5 : 0)) % 1, 0.9, rnd(sgi * 31 + y, K + 57) < 0.08 ? 0.3 : 1);
      o[i] = c[0]; o[i + 1] = c[1]; o[i + 2] = c[2];
    }
  }
}

/* ---------- colour, grain ---------- */

export function color(o, W, H, G, s) {
  const con = 1 + (G.contrast / 100) * (G.contrast > 0 ? 1.5 : 1), bri = (G.brightness / 100) * 120, sat = 1 + G.saturation / 100;
  const a = (G.hue * Math.PI) / 180, cosA = Math.cos(a), sinA = Math.sin(a);
  // hue rotation around the grey axis
  const m = G.hue ? [
    cosA + (1 - cosA) / 3, (1 - cosA) / 3 - Math.sqrt(1 / 3) * sinA, (1 - cosA) / 3 + Math.sqrt(1 / 3) * sinA,
    (1 - cosA) / 3 + Math.sqrt(1 / 3) * sinA, cosA + (1 - cosA) / 3, (1 - cosA) / 3 - Math.sqrt(1 / 3) * sinA,
    (1 - cosA) / 3 - Math.sqrt(1 / 3) * sinA, (1 - cosA) / 3 + Math.sqrt(1 / 3) * sinA, cosA + (1 - cosA) / 3] : null;
  const duo = G.colorMode === 'duotone', mix = G.duoMix / 100, D = hex(G.dark), Lc = hex(G.light);
  const plain = !G.hue && G.saturation === 0 && G.contrast === 0 && G.brightness === 0 && !duo;
  if (!plain) for (let i = 0; i < o.length; i += 4) {
    let r = o[i], g = o[i + 1], b = o[i + 2];
    if (m) { const R = r * m[0] + g * m[1] + b * m[2], Gc = r * m[3] + g * m[4] + b * m[5], Bc = r * m[6] + g * m[7] + b * m[8]; r = R; g = Gc; b = Bc; }
    if (sat !== 1) { const L = 0.2126 * r + 0.7152 * g + 0.0722 * b; r = L + (r - L) * sat; g = L + (g - L) * sat; b = L + (b - L) * sat; }
    r = (r - 128) * con + 128 + bri; g = (g - 128) * con + 128 + bri; b = (b - 128) * con + 128 + bri;
    if (duo) { const t = clamp((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255, 0, 1); r += (D[0] + (Lc[0] - D[0]) * t - r) * mix; g += (D[1] + (Lc[1] - D[1]) * t - g) * mix; b += (D[2] + (Lc[2] - D[2]) * t - b) * mix; }
    o[i] = r; o[i + 1] = g; o[i + 2] = b;
  }
  // RGB split: red and blue pulled apart sideways
  const k = Math.round(G.rgbSplit * s);
  if (k) {
    const c = new Uint8ClampedArray(o);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, a = (y * W + clamp(x - k, 0, W - 1)) * 4, b = (y * W + clamp(x + k, 0, W - 1)) * 4; o[i] = c[a]; o[i + 2] = c[b + 2]; o[i + 3] = Math.max(c[i + 3], c[a + 3], c[b + 3]); }
  }
}

export function grain(o, W, H, G, s, step, K) {
  const ga = (G.grain / 100) * 70, cn = (G.colorNoise / 100) * 80, dust = (G.dust / 100) * 0.004;
  if (!ga && !cn && !dust) return;
  const T = tile(), gs = Math.max(0.5, G.grainSize * s), ox = Math.floor(rnd(step, 3) * 512), oy = Math.floor(rnd(step, 4) * 512);
  for (let y = 0; y < H; y++) {
    const ty = ((((y / gs) | 0) + oy) & 511) * 512;
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4, tx = ((x / gs) | 0) + ox;
      const e = ga ? T[ty + (tx & 511)] * ga : 0;
      if (cn) { o[i] += e + T[ty + ((tx + 101) & 511)] * cn; o[i + 1] += e + T[ty + ((tx + 211) & 511)] * cn; o[i + 2] += e + T[ty + ((tx + 307) & 511)] * cn; }
      else if (e) { o[i] += e; o[i + 1] += e; o[i + 2] += e; }
    }
  }
  if (dust) { // specks of dust and dropouts
    const cnt = Math.round(dust * W * H / Math.max(1, gs * gs)), sz = Math.max(1, Math.round(1.5 * s));
    for (let k = 0; k < cnt; k++) {
      const x0 = Math.floor(rnd(k, K + 61) * W), y0 = Math.floor(rnd(k, K + 62) * H), v = rnd(k, K + 63) < 0.5 ? 0 : 255;
      for (let y = y0; y < Math.min(H, y0 + sz); y++) for (let x = x0; x < Math.min(W, x0 + sz); x++) { const i = (y * W + x) * 4; o[i] = o[i + 1] = o[i + 2] = v; }
    }
  }
}

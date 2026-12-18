// BITMAP: the picture as a grid of square (or round) pixels in a few flat colours, with
// ordered (Bayer) or error-diffusion dithering, gaps between pixels and an optional glow.
//
// The picture is averaged into one value per cell, toned, then dithered to as many levels
// as the palette has colours (darkest first). Pixels are drawn inset by the gap over the
// background colour. Glow spreads each pixel's difference from the background: lit pixels
// bloom on a dark background, ink bleeds softly on a light one. Lengths are in reference
// units (frame width 1080).
import { REF, clamp } from './engine.js';
import { readSource } from './fracture.js';
import { boxBlur } from './thermal.js';

export const BITMAP_DEFAULTS = {
  look: 'pastel',
  pixelSize: 9, gap: 12, shape: 'square', dither: 'bayer4',
  palette: ['#1b0a2c', '#8f8ad8', '#ffdbe8'], bg: '#ffdbe8',
  brightness: 0, contrast: 15, gamma: 1, invert: false, detail: 0,
  glow: 0, glowRadius: 14, glowColor: false, glowTint: '#ffffff',
  motion: 'none', motionAmt: 50, loopDur: 3,
};

export const BITMAP_LOOKS = [
  ['classic', 'Classic 1-Bit', { invert: false, glowColor: false, brightness: 0, gamma: 1, look: 'classic', palette: ['#000000', '#ffffff'], bg: '#ffffff', dither: 'bayer4', pixelSize: 6, gap: 0, shape: 'square', glow: 0, contrast: 20 }],
  ['pastel', 'Pastel Print', { invert: false, glowColor: false, brightness: 0, gamma: 1, look: 'pastel', palette: ['#1b0a2c', '#8f8ad8', '#ffdbe8'], bg: '#ffdbe8', dither: 'bayer4', pixelSize: 9, gap: 12, shape: 'square', glow: 0, contrast: 15 }],
  ['phosphor', 'Green Phosphor', { invert: false, glowColor: false, brightness: 0, gamma: 1, look: 'phosphor', palette: ['#000000', '#2f8f0c', '#8dff2e'], bg: '#000000', dither: 'bayer4', pixelSize: 10, gap: 28, shape: 'square', glow: 55, glowRadius: 14, contrast: 25 }],
  ['handheld', 'Handheld Game', { invert: false, glowColor: false, brightness: 0, gamma: 1, look: 'handheld', palette: ['#0f380f', '#306230', '#8bac0f', '#9bbc0f'], bg: '#9bbc0f', dither: 'bayer4', pixelSize: 8, gap: 6, shape: 'square', glow: 0, contrast: 10 }],
  ['amber', 'Amber Terminal', { invert: false, glowColor: false, brightness: 0, gamma: 1, look: 'amber', palette: ['#0a0500', '#7a3d00', '#ffb000'], bg: '#0a0500', dither: 'atkinson', pixelSize: 7, gap: 22, shape: 'round', glow: 45, glowRadius: 10, contrast: 20 }],
  ['newsprint', 'Newsprint', { invert: false, glowColor: false, brightness: 0, gamma: 1, look: 'newsprint', palette: ['#1a1a1a', '#efe8d8'], bg: '#efe8d8', dither: 'floyd', pixelSize: 4, gap: 0, shape: 'square', glow: 0, contrast: 10 }],
];
export const BITMAP_SECTIONS = {
  pixels: ['pixelSize', 'gap', 'shape', 'dither', 'detail'],
  color: ['palette', 'bg', 'invert'],
  tone: ['brightness', 'contrast', 'gamma'],
  glow: ['glow', 'glowRadius', 'glowColor', 'glowTint'],
  motion: ['motion', 'motionAmt', 'loopDur'],
};

export function bitmapTimeline(S) { return S.motion && S.motion !== 'none' ? { dur: Math.max(1, S.loopDur), loop: 'seamless', mirror: false } : null; }

const hex = (h) => [1, 3, 5].map((i) => parseInt(String(h).slice(i, i + 2), 16) || 0);
const rnd = (i, k) => { let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(k + 0x632be5ab, 0xc2b2ae35); h ^= h >>> 16; h = Math.imul(h, 0x7feb352d); h ^= h >>> 15; h = Math.imul(h, 0x846ca68b); h ^= h >>> 16; return (h >>> 0) / 4294967296; };

// Bayer threshold matrices, values 0..1
const bayer = (n) => {
  let m = [[0]];
  while (m.length < n) {
    const k = m.length, out = Array.from({ length: k * 2 }, () => new Array(k * 2));
    for (let y = 0; y < k; y++) for (let x = 0; x < k; x++) { const v = m[y][x] * 4; out[y][x] = v; out[y][x + k] = v + 2; out[y + k][x] = v + 3; out[y + k][x + k] = v + 1; }
    m = out;
  }
  return m.map((r) => r.map((v) => (v + 0.5) / (n * n)));
};
const BAYER = { bayer2: bayer(2), bayer4: bayer(4), bayer8: bayer(8) };

export const DITHERS = [['bayer2', 'Bayer 2×2'], ['bayer4', 'Bayer 4×4'], ['bayer8', 'Bayer 8×8'], ['floyd', 'Floyd–Steinberg'], ['atkinson', 'Atkinson'], ['noise', 'Noise'], ['none', 'Threshold']];

export function renderBitmap(ctx, W, H, src, G, { transparent = false, time = 0, duration = 0 } = {}) {
  const s = W / REF, cell = Math.max(1, G.pixelSize * s), cols = Math.max(1, Math.ceil(W / cell)), rows = Math.max(1, Math.ceil(H / cell));
  // one value per cell from a reduced copy of the picture
  const d = readSource(src, cols, rows, { black: 0, white: 255, mid: 1, invert: false }, false), n = cols * rows, V = new Float32Array(n);
  const con = 1 + G.contrast / 100 * (G.contrast > 0 ? 2 : 1), bri = G.brightness / 100 * 0.5, gam = Math.max(0.2, G.gamma);
  for (let i = 0, q = 0; i < n; i++, q += 4) {
    let v = (0.2126 * d[q] + 0.7152 * d[q + 1] + 0.0722 * d[q + 2]) / 255;
    v = Math.pow(clamp(v, 0, 1), 1 / gam);
    v = clamp((v - 0.5) * con + 0.5 + bri, 0, 1);
    if (G.invert) v = 1 - v;
    V[i] = d[q + 3] < 8 ? -1 : v; // fully transparent cells stay background
  }
  // detail: sharpen against the neighbourhood so edges hold up at large pixel sizes
  if (G.detail > 0) {
    const b = boxBlur(V.map((v) => Math.max(0, v)), cols, rows, 2.2), k = (G.detail / 100) * 1.6;
    for (let i = 0; i < n; i++) if (V[i] >= 0) V[i] = clamp(V[i] + (V[i] - b[i]) * k, 0, 1);
  }

  // motion: crawl moves the threshold pattern, shimmer re-rolls noise, pulse breathes the glow
  const moving = G.motion && G.motion !== 'none', dur = Math.max(1, G.loopDur), ph = moving ? (((time / dur) % 1) + 1) % 1 : 0, ma = G.motionAmt / 100;
  const step = duration > 0 ? Math.floor(time * 12) : moving ? Math.floor(ph * Math.round(dur * 12)) : 0;
  const pal = (G.palette && G.palette.length ? G.palette : ['#000000', '#ffffff']).map(hex), L = pal.length, Q = new Int16Array(n);
  const mat = BAYER[G.dither];
  const crawl = G.motion === 'crawl' ? Math.round(ph * (mat ? mat.length : 8)) : 0;
  const wave = G.motion === 'wave' ? ma * 0.18 : 0;
  if (G.dither === 'floyd' || G.dither === 'atkinson') {
    const E = Float32Array.from(V);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const i = y * cols + x; if (V[i] < 0) { Q[i] = -1; continue; }
      let v = E[i] + (wave ? Math.sin((y / rows + ph) * Math.PI * 2 * 3) * wave : 0);
      const q = clamp(Math.round(clamp(v, 0, 1) * (L - 1)), 0, L - 1); Q[i] = q;
      const err = v - q / (L - 1), put = (dx, dy, f) => { const xx = x + dx, yy = y + dy; if (xx >= 0 && xx < cols && yy < rows) E[yy * cols + xx] += err * f; };
      if (G.dither === 'floyd') { put(1, 0, 7 / 16); put(-1, 1, 3 / 16); put(0, 1, 5 / 16); put(1, 1, 1 / 16); }
      else { const f = 1 / 8; put(1, 0, f); put(2, 0, f); put(-1, 1, f); put(0, 1, f); put(1, 1, f); put(0, 2, f); }
    }
  } else {
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const i = y * cols + x; if (V[i] < 0) { Q[i] = -1; continue; }
      let t = 0.5;
      if (mat) { const m = mat.length; t = mat[(y + crawl) % m][(x + crawl) % m]; }
      else if (G.dither === 'noise') t = rnd(i, G.motion === 'shimmer' ? step : 0);
      if (G.motion === 'shimmer' && mat) t = clamp(t + (rnd(i, step) - 0.5) * ma * 0.5, 0, 1);
      const v = V[i] + (wave ? Math.sin((y / rows + ph) * Math.PI * 2 * 3) * wave : 0);
      Q[i] = clamp(Math.floor(clamp(v, 0, 1) * (L - 1) + t), 0, L - 1);
    }
  }

  // draw: background, then each pixel inset by the gap
  const bg = hex(G.bg), img = ctx.createImageData(W, H), o = img.data, g = clamp(G.gap / 100, 0, 0.9), round = G.shape === 'round';
  const inset = (cell * g) / 2, size = cell - 2 * inset, r2 = (size / 2) ** 2;
  for (let y = 0, p = 0; y < H; y++) {
    const cy = Math.min(rows - 1, Math.floor(y / cell)), fy = y + 0.5 - cy * cell;
    for (let x = 0; x < W; x++, p += 4) {
      const cx = Math.min(cols - 1, Math.floor(x / cell)), fx = x + 0.5 - cx * cell, q = Q[cy * cols + cx];
      let on = q >= 0 && fx >= inset && fx <= cell - inset && fy >= inset && fy <= cell - inset;
      if (on && round) { const ax = fx - cell / 2, ay = fy - cell / 2; on = ax * ax + ay * ay <= r2; }
      const c = on ? pal[q] : bg;
      o[p] = c[0]; o[p + 1] = c[1]; o[p + 2] = c[2];
      o[p + 3] = !transparent || (on && (c[0] !== bg[0] || c[1] !== bg[1] || c[2] !== bg[2])) ? 255 : 0;
    }
  }

  // glow: blurred difference from the background, added back
  let gl = G.glow / 100;
  if (G.motion === 'pulse') gl *= 1 - ma * 0.7 * (0.5 + 0.5 * Math.cos(ph * Math.PI * 2));
  if (gl > 0 && !transparent) {
    const N = W * H, r = Math.max(1, G.glowRadius * s), tint = G.glowColor ? hex(G.glowTint) : null;
    const ch = [0, 1, 2].map((c) => { const a = new Float32Array(N); for (let i = 0; i < N; i++) a[i] = o[i * 4 + c] - bg[c]; return a; });
    let lum = null;
    if (tint) { lum = new Float32Array(N); for (let i = 0; i < N; i++) lum[i] = (Math.abs(ch[0][i]) + Math.abs(ch[1][i]) + Math.abs(ch[2][i])) / 3; lum = boxBlur(lum, W, H, r); }
    const B = tint ? null : ch.map((a) => boxBlur(a, W, H, r)), k = gl * 1.3;
    for (let i = 0, p = 0; i < N; i++, p += 4) {
      if (tint) { const v = lum[i] / 255 * k; o[p] += (tint[0] - o[p] * 0.25) * v; o[p + 1] += (tint[1] - o[p + 1] * 0.25) * v; o[p + 2] += (tint[2] - o[p + 2] * 0.25) * v; }
      else { o[p] += B[0][i] * k; o[p + 1] += B[1][i] * k; o[p + 2] += B[2][i] * k; }
    }
  }
  ctx.putImageData(img, 0, 0);
}

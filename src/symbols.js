// SYMBOL GRID: every cell becomes a small sign chosen by brightness, lit in the colour of
// the picture over a soft, darkened copy of it. Signs are drawn from distance formulas, so
// edges are smooth at every size.
import { REF, clamp } from './engine.js';
import { boxBlur } from './thermal.js';
import { FINISH_DEFAULTS, load, clock, loopOf, finish, hexRgb, rnd } from './finish.js';

export const SYMBOL_DEFAULTS = {
  ...FINISH_DEFAULTS, look: 'signs', set: 'signs', cell: 30, size: 80, stroke: 32, levelsC: 25, levelsB: 0, detail: 25, flip: false,
  inkMode: 'original', ink1: '#ff5a1f', ink2: '#e9fbff', vivid: 55, pale: 45, backdrop: 70, backBlur: 45, backColor: '#050507',
  glow: 45, glowSize: 28, glowFrom: 35, motion: 'none', motionAmt: 40, loopDur: 4,
};
const b = { ...SYMBOL_DEFAULTS };
export const SYMBOL_LOOKS = [
  ['signs', 'Lit Signs', { ...b }],
  ['dice', 'Dice Wall', { ...b, look: 'dice', set: 'dice', cell: 34, stroke: 26, pale: 60, backdrop: 45 }],
  ['shapes', 'Neon Shapes', { ...b, look: 'shapes', set: 'shapes', cell: 28, inkMode: 'two', ink1: '#7a2bff', ink2: '#5dffe0', backdrop: 15, glow: 65, glowSize: 40, glowFrom: 25 }],
  ['stitch', 'Cross Stitch', { ...b, look: 'stitch', set: 'stitch', cell: 16, size: 96, stroke: 48, vivid: 25, pale: 5, backdrop: 85, backBlur: 10, glow: 0, saturation: 10 }],
  ['terminal', 'Green Terminal', { ...b, look: 'terminal', set: 'lines', cell: 22, inkMode: 'two', ink1: '#0f6b2a', ink2: '#b8ffb0', backdrop: 0, glow: 55, glowFrom: 25, levelsC: 35 }],
  ['ember', 'Ember Grid', { ...b, look: 'ember', set: 'signs', cell: 24, inkMode: 'two', ink1: '#a31204', ink2: '#fff0c4', backdrop: 25, glow: 70, glowSize: 45, glowFrom: 30 }],
];
export const symbolsTimeline = loopOf;
export const SYMBOL_SETS = [['signs', 'Signs'], ['shapes', 'Shapes'], ['dice', 'Dice'], ['lines', 'Lines'], ['stitch', 'Stitch']];

// each returns a distance: negative inside. h is half the sign's size, w half its stroke
const bar = (x, y, l, w) => Math.max(Math.abs(x) - l, Math.abs(y) - w);
const R2 = Math.SQRT1_2;
const D = {
  dot: (x, y, h) => Math.hypot(x, y) - h * 0.26, disc: (x, y, h) => Math.hypot(x, y) - h, solid: (x, y, h) => Math.max(Math.abs(x), Math.abs(y)) - h,
  box: (x, y, h, w) => Math.abs(Math.max(Math.abs(x), Math.abs(y)) - h + w) - w, ring: (x, y, h, w) => Math.abs(Math.hypot(x, y) - h + w) - w,
  minus: (x, y, h, w) => bar(x, y, h * 0.48, w), plus: (x, y, h, w) => Math.min(bar(x, y, h * 0.62, w), bar(y, x, h * 0.62, w)),
  cross: (x, y, h, w) => { const a = (x + y) * R2, c = (x - y) * R2; return Math.min(bar(a, c, h * 0.8, w), bar(c, a, h * 0.8, w)); },
  bigx: (x, y, h, w) => { const a = (x + y) * R2, c = (x - y) * R2; return Math.min(bar(a, c, h * 1.25, w), bar(c, a, h * 1.25, w)); },
  slash: (x, y, h, w) => bar((x - y) * R2, (x + y) * R2, h, w), half: (x, y, h, w) => bar((x - y) * R2, (x + y) * R2, h * 1.25, w),
  tri: (x, y, h, w) => { const t = Math.max(Math.abs(x) * 0.894 - (y + h) * 0.447, y - h * 0.8); return Math.abs(t + w) - w; },
  diamond: (x, y, h, w) => Math.abs((Math.abs(x) + Math.abs(y) - h) * R2 + w) - w,
};
const PIPS = [[], [[0, 0]], [[-1, -1], [1, 1]], [[-1, -1], [0, 0], [1, 1]], [[-1, -1], [1, -1], [-1, 1], [1, 1]], [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]], [[-1, -1], [1, -1], [-1, 1], [1, 1], [-1, 0], [1, 0]]];
const pips = (k, spread, r) => (x, y, h) => { let m = 9; for (const [a, c] of PIPS[k]) m = Math.min(m, Math.hypot(x - a * h * spread, y - c * h * spread)); return m - h * r; };
const SETS = { // dark to light
  signs: [[], [D.dot], [D.plus], [D.cross], [D.box, D.minus], [D.box, pips(4, 0.32, 0.13)], [D.solid]],
  shapes: [[], [D.dot], [D.tri], [D.diamond], [D.ring], [D.ring, D.dot], [D.disc]],
  dice: [[], ...[1, 2, 3, 4, 5, 6].map((k) => [D.box, pips(k, 0.42, 0.14)]), [D.solid]],
  lines: [[], [D.minus], [D.slash], [D.plus], [D.cross], [D.box, D.minus], [D.box, D.slash], [D.solid]],
  stitch: [[D.half], [D.half], [D.bigx]],
};

export function renderSymbols(ctx, W, H, src, G, { transparent = false, time = 0, duration = 0 } = {}) {
  const s = W / REF, n = W * H, cell = Math.max(3, G.cell * s), cols = Math.ceil(W / cell - 1e-6), rows = Math.ceil(H / cell - 1e-6);
  const { ph, step } = clock(G, time, duration, 8), amt = G.motionAmt / 100, TAU = Math.PI * 2, img = ctx.createImageData(W, H), o = img.data, d = load(src, W, H);
  // average each cell from the picture itself, so odd frame sizes line up exactly
  const C = new Float32Array(cols * rows * 5);
  for (let y = 0; y < H; y++) { const r = Math.min(rows - 1, Math.floor(y / cell)); for (let x = 0; x < W; x++) { const k = (r * cols + Math.min(cols - 1, Math.floor(x / cell))) * 5, q = (y * W + x) * 4; C[k] += d[q]; C[k + 1] += d[q + 1]; C[k + 2] += d[q + 2]; C[k + 3] += d[q + 3]; C[k + 4]++; } }
  const N = cols * rows, V = new Float32Array(N), con = 1 + (G.levelsC / 100) * (G.levelsC > 0 ? 1.6 : 0.8), bri = G.levelsB / 200;
  for (let i = 0; i < N; i++) { const k = i * 5, c = C[k + 4] || 1; for (let j = 0; j < 4; j++) C[k + j] /= c; V[i] = (0.3 * C[k] + 0.59 * C[k + 1] + 0.11 * C[k + 2]) / 255; }
  if (G.detail > 0) { const bl = boxBlur(Float32Array.from(V), cols, rows, 2.5), k = (G.detail / 100) * 1.8; for (let i = 0; i < N; i++) V[i] += (V[i] - bl[i]) * k; }
  const set = SETS[G.set] || SETS.signs, LV = set.length, Lv = new Uint8Array(N), Col = new Float32Array(N * 3), Li = new Float32Array(N);
  const i1 = hexRgb(G.ink1), i2 = hexRgb(G.ink2), viv = G.vivid / 100, pale = G.pale / 100;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const i = r * cols + c, k = i * 5;
    let v = clamp((V[i] - 0.5) * con + 0.5 + bri, 0, 1); if (G.flip) v = 1 - v;
    let lit = 1;
    if (G.motion === 'shimmer') v += (rnd(i, step * 37 + 3) - 0.5) * amt * 0.5;
    else if (G.motion === 'wave') v += amt * 0.35 * Math.sin(TAU * ((c + r) * 0.035 - ph));
    else if (G.motion === 'twinkle') lit = 1 - amt * (0.5 + 0.5 * Math.sin(TAU * (ph * (1 + Math.floor(rnd(i, 7) * 3)) + rnd(i, 8)))) ** 3;
    v = clamp(v, 0, 1); Lv[i] = C[k + 3] < 20 ? 255 : Math.min(LV - 1, Math.floor(v * LV)); Li[i] = lit;
    if (G.inkMode === 'two') { const t = v * v * (3 - 2 * v); for (let j = 0; j < 3; j++) Col[i * 3 + j] = i1[j] + (i2[j] - i1[j]) * t; }
    else { // the picture's own colour, lifted to full light so dark areas still glow in their hue
      const hi = Math.max(C[k], C[k + 1], C[k + 2], 1), up = 1 + ((255 / hi) * (0.4 + 0.6 * Math.sqrt(v)) - 1) * viv, mean = (C[k] + C[k + 1] + C[k + 2]) / 3;
      for (let j = 0; j < 3; j++) { let x = (mean + (C[k + j] - mean) * (1 + viv * 0.5)) * Math.max(1, up); x += (255 - x) * pale * v * v; Col[i * 3 + j] = clamp(x, 0, 255); }
    }
  }
  // backdrop: a blurred, dimmed copy of the picture
  const bc = hexRgb(G.backColor), bk = (G.backdrop / 100) * 0.72, Bd = [0, 1, 2].map((c) => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = d[i * 4 + c]; return boxBlur(a, W, H, (G.backBlur / 100) * 60 * s); });
  const h = (G.size / 100) * 0.5, w = 0.012 + (G.stroke / 100) * 0.115;
  for (let y = 0, i = 0; y < H; y++) {
    const r = Math.min(rows - 1, Math.floor(y / cell)), fy = (y + 0.5) / cell - r - 0.5;
    for (let x = 0; x < W; x++, i++) {
      const c = Math.min(cols - 1, Math.floor(x / cell)), fx = (x + 0.5) / cell - c - 0.5, j = r * cols + c, q = i * 4, lv = Lv[j];
      let dist = 9; if (lv !== 255) for (const f of set[lv]) dist = Math.min(dist, f(fx, fy, h, w));
      const a = clamp(0.5 - dist * cell, 0, 1) * Li[j], p = j * 3;
      if (transparent) { o[q] = Col[p]; o[q + 1] = Col[p + 1]; o[q + 2] = Col[p + 2]; o[q + 3] = 255 * a; continue; }
      for (let k = 0; k < 3; k++) { const g = bc[k] + (Bd[k][i] - bc[k]) * bk; o[q + k] = g + (Col[p + k] - g) * a; }
      o[q + 3] = 255;
    }
  }
  finish(o, d, W, H, transparent ? { ...G, glow: 0 } : G, G.motion === 'none' ? 0 : step);
  ctx.putImageData(img, 0, 0);
}

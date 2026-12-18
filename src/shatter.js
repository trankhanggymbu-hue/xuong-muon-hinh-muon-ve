// SHATTER: a picture broken like glass.
//
//  Shards     - Voronoi pieces (stretched along the scatter direction) carry the picture a
//               little way off, turned slightly, with bright edges, a glassy sheen and a
//               prism split. Small debris flies further from the subject's edge.
//  Streaks    - horizontal bars of stretched, rainbow-shifted pixels.
//  Background - kept, darkened, or replaced by a swirling liquid-chrome pattern.
//  Blocks     - pixelated squares over the subject.
//  Frames     - thin panels and lines, with small vertical text, like a screen readout.
// Then scanlines, tint or duotone, colour, grain. Lengths are in reference units (frame
// width 1080), random choices are tied to the seed or to a step of the loop, so loops close
// and preview matches export.
import { REF, clamp, cache } from './engine.js';
import { readSource } from './fracture.js';
import { focusMap, color as colorStage, grain as grainStage, rnd, hsv, hex } from './datamosh.js';

export const SHATTER_DEFAULTS = {
  look: 'face', seed: 1, focus: 'subject', grow: 0, showMask: false,
  // shards
  where: 'subject', dirMode: 'angle', angle: 180, lean: 70, shards: 55, shardSize: 70, stretch: 45, scatter: 45, spread: 25,
  debris: 45, gaps: 12, edgeGlow: 50, sheen: 35, prism: 3,
  // streaks
  streaks: 55, streakLen: 50, streakH: 6, rainbow: 75,
  // background
  bg: 'darken', bgKeep: 15, liq1: '#8a2bff', liq2: '#21ff9a', liq3: '#ff2bd0', liqDark: '#07040d', liqScale: 50, liqBands: 45, liqGloss: 60,
  // pixel blocks
  pixBlocks: 0, pixSize: 14,
  // frames and text
  frames: 0, hudText: 0,
  // finish
  scan: 35, scanGap: 4,
  colorMode: 'tint', tint: '#c9a2ff', tintAmt: 45, dark: '#1a0b3a', light: '#e8d8ff', duoMix: 100,
  hue: 0, saturation: 0, contrast: 15, brightness: 0, rgbSplit: 2,
  grain: 18, grainSize: 1, colorNoise: 10, dust: 0,
  // motion
  animate: false, rate: 6, drift: 50, flow: 50, loopDur: 4,
};

const base = { hue: 0, saturation: 0, brightness: 0, colorNoise: 0, dust: 0, pixBlocks: 0, frames: 0, hudText: 0, grow: 0 };
export const SHATTER_LOOKS = [
  ['face', 'Shattered Face', { ...base, look: 'face', where: 'subject', dirMode: 'angle', angle: 180, lean: 70, shards: 55, shardSize: 70, stretch: 45, scatter: 45, spread: 25, debris: 45, gaps: 12, edgeGlow: 50, sheen: 35, prism: 3, streaks: 55, streakLen: 50, streakH: 6, rainbow: 75, bg: 'darken', bgKeep: 15, scan: 35, scanGap: 4, colorMode: 'tint', tint: '#c9a2ff', tintAmt: 45, contrast: 15, rgbSplit: 2, grain: 18, grainSize: 1, colorNoise: 10 }],
  ['chrome', 'Liquid Chrome', { ...base, look: 'chrome', where: 'edge', dirMode: 'outward', angle: 180, lean: 30, shards: 70, shardSize: 46, stretch: 15, scatter: 30, spread: 40, debris: 65, gaps: 10, edgeGlow: 70, sheen: 60, prism: 4, streaks: 8, streakLen: 35, streakH: 4, rainbow: 60, bg: 'liquid', bgKeep: 8, liq1: '#8a2bff', liq2: '#21ff9a', liq3: '#ff2bd0', liqDark: '#07040d', liqScale: 50, liqBands: 45, liqGloss: 60, pixBlocks: 30, pixSize: 14, frames: 55, hudText: 45, scan: 0, scanGap: 4, colorMode: 'original', contrast: 15, saturation: 10, rgbSplit: 1, grain: 15, grainSize: 1, colorNoise: 10 }],
  ['prism', 'Prism Burst', { ...base, look: 'prism', where: 'subject', dirMode: 'outward', angle: 180, lean: 50, shards: 75, shardSize: 55, stretch: 30, scatter: 55, spread: 30, debris: 60, gaps: 30, edgeGlow: 75, sheen: 55, prism: 8, streaks: 35, streakLen: 40, streakH: 5, rainbow: 90, bg: 'darken', bgKeep: 30, scan: 20, scanGap: 3, colorMode: 'original', contrast: 20, saturation: 25, rgbSplit: 3, grain: 20, grainSize: 1, colorNoise: 20 }],
  ['holo', 'Hologram Break', { ...base, look: 'holo', where: 'subject', dirMode: 'angle', angle: 0, lean: 60, shards: 55, shardSize: 80, stretch: 60, scatter: 40, spread: 15, debris: 40, gaps: 25, edgeGlow: 45, sheen: 35, prism: 5, streaks: 70, streakLen: 60, streakH: 8, rainbow: 80, bg: 'liquid', bgKeep: 5, liq1: '#2b6bff', liq2: '#ff3dc8', liq3: '#3dfff2', liqDark: '#03030b', liqScale: 70, liqBands: 30, liqGloss: 45, frames: 25, hudText: 30, scan: 45, scanGap: 3, colorMode: 'tint', tint: '#a8c8ff', tintAmt: 35, contrast: 10, rgbSplit: 3, grain: 22, grainSize: 1.2, colorNoise: 15 }],
];
export const SHATTER_SECTIONS = {
  subject: ['focus', 'grow', 'showMask'],
  shards: ['where', 'dirMode', 'angle', 'lean', 'shards', 'shardSize', 'stretch', 'scatter', 'spread', 'debris', 'gaps', 'edgeGlow', 'sheen', 'prism'],
  streaks: ['streaks', 'streakLen', 'streakH', 'rainbow'],
  bg: ['bg', 'bgKeep', 'liq1', 'liq2', 'liq3', 'liqDark', 'liqScale', 'liqBands', 'liqGloss'],
  extras: ['pixBlocks', 'pixSize', 'frames', 'hudText', 'scan', 'scanGap'],
  color: ['colorMode', 'tint', 'tintAmt', 'dark', 'light', 'duoMix', 'hue', 'saturation', 'contrast', 'brightness', 'rgbSplit'],
  grain: ['grain', 'grainSize', 'colorNoise', 'dust'],
  motion: ['animate', 'rate', 'drift', 'flow', 'loopDur'],
};
export function shatterTimeline(S) { return S.animate ? { dur: Math.max(1, S.loopDur), loop: 'seamless', mirror: false } : null; }

const TAU = Math.PI * 2;
const hid = (a, b) => (Math.imul(a, 73856093) ^ Math.imul(b, 19349663)) | 0;
const sstep = (t) => t * t * (3 - 2 * t);

/* ---------- noise for the liquid background ---------- */
function vn(x, y, k) {
  const xi = Math.floor(x), yi = Math.floor(y), u = sstep(x - xi), v = sstep(y - yi);
  const a = rnd(hid(xi, yi), k), b = rnd(hid(xi + 1, yi), k), c = rnd(hid(xi, yi + 1), k), d = rnd(hid(xi + 1, yi + 1), k);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, k) { let s = 0, a = 0.5, f = 1; for (let o = 0; o < 4; o++) { s += a * vn(x * f, y * f, k + o * 13); f *= 2.03; a *= 0.5; } return s / 0.9375; }

const liqCache = cache(4);
function liquidField(W, H, s, G, ph, K) {
  const q = Math.max(1, Math.round(3 * s)), gw = Math.ceil(W / q) + 2, gh = Math.ceil(H / q) + 2;
  const F = new Float32Array(gw * gh), Q = new Float32Array(gw * gh);
  const lsz = 120 + G.liqScale * 7, fl = (G.flow / 100) * 0.6, ox = Math.cos(TAU * ph) * fl, oy = Math.sin(TAU * ph) * fl;
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    const X = (gx * q) / s / lsz, Y = (gy * q) / s / lsz;
    const qx = fbm(X + ox, Y + oy, K + 101), qy = fbm(X + 5.2 - oy, Y + 1.3 + ox, K + 211);
    F[gy * gw + gx] = fbm(X + 3.2 * qx, Y + 3.2 * qy, K + 307); Q[gy * gw + gx] = qx;
  }
  return { F, Q, q, gw };
}

/* ---------- Voronoi grid for shards, in reference units ---------- */
function cellGrid(W, H, s, Cu, Cv, a, K) {
  const ca = Math.cos(a), sa = Math.sin(a), Wr = W / s, Hr = H / s;
  const us = [], vs = [];
  for (const [X, Y] of [[0, 0], [Wr, 0], [0, Hr], [Wr, Hr]]) { us.push((X * ca + Y * sa) / Cu); vs.push((-X * sa + Y * ca) / Cv); }
  const u0 = Math.floor(Math.min(...us)) - 2, u1 = Math.ceil(Math.max(...us)) + 2, v0 = Math.floor(Math.min(...vs)) - 2, v1 = Math.ceil(Math.max(...vs)) + 2;
  const nu = u1 - u0 + 1, nv = v1 - v0 + 1, n = nu * nv;
  const su = new Float32Array(n), sv = new Float32Array(n), px = new Float32Array(n), py = new Float32Array(n), id = new Int32Array(n);
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const c = j * nu + i, gu = u0 + i, gv = v0 + j, h = hid(gu, gv);
    id[c] = h; su[c] = gu + 0.08 + 0.84 * rnd(h, K + 1); sv[c] = gv + 0.08 + 0.84 * rnd(h, K + 2);
    const U = su[c] * Cu, V = sv[c] * Cv; px[c] = (U * ca - V * sa) * s; py[c] = (U * sa + V * ca) * s;
  }
  return { ca, sa, Cu, Cv, u0, v0, nu, n, su, sv, px, py, id };
}
// nearest seed and the distance to the next one, which marks the shard's edge
function nearest(g, X, Y, out) {
  const u = (X * g.ca + Y * g.sa) / g.Cu, v = (-X * g.sa + Y * g.ca) / g.Cv, iu = Math.floor(u) - g.u0, iv = Math.floor(v) - g.v0;
  let d1 = 1e9, d2 = 1e9, c1 = -1, c2 = -1;
  for (let j = iv - 1; j <= iv + 1; j++) for (let i = iu - 1; i <= iu + 1; i++) {
    const c = j * g.nu + i, du = u - g.su[c], dv = v - g.sv[c], dd = du * du + dv * dv;
    if (dd < d1) { d2 = d1; c2 = c1; d1 = dd; c1 = c; } else if (dd < d2) { d2 = dd; c2 = c; }
  }
  out.c = c1; out.c2 = c2; out.e = Math.sqrt(d2) - Math.sqrt(d1);
}

const maskCache = cache(3);
export function renderShatter(ctx, W, H, src, G, { time = 0, duration = 0, frameKey = null, preview = false, transparent = false } = {}) {
  const s = W / REF, n = W * H;
  const d = readSource(src, W, H, { black: 0, white: 255, mid: 1, invert: false }, false);
  const live = G.animate || duration > 0, dur = Math.max(1, G.loopDur), rate = Math.max(1, G.rate);
  const steps = Math.max(1, Math.round(dur * rate)), ph = live ? ((time / dur) % 1 + 1) % 1 : 0;
  const step = !live ? 0 : duration > 0 ? Math.floor(time * rate) : Math.floor(ph * steps) % steps;
  const K0 = (G.seed | 0) * 7919, K = K0 + step * 104729;

  // the subject: what stands out from the frame (or the centre), grown or shrunk
  const raw = frameKey == null ? focusMap(d, W, H, { focus: G.focus }, s) : maskCache(`${frameKey}|${W}x${H}|${G.focus}`, () => focusMap(d, W, H, { focus: G.focus }, s));
  const t = G.grow / 100, m = new Float32Array(n);
  for (let i = 0; i < n; i++) m[i] = t >= 0 ? 1 - Math.pow(1 - raw[i], 1 + 3 * t) : Math.pow(raw[i], 1 - 3 * t);
  const mAt = (x, y) => m[clamp(Math.round(y), 0, H - 1) * W + clamp(Math.round(x), 0, W - 1)];
  const edge = (x, y) => clamp(1 - Math.abs(mAt(x, y) - 0.5) * 3, 0, 1);
  const wAt = G.where === 'all' ? () => 1 : G.where === 'edge' ? edge : mAt;
  let cx = 0, cy = 0, cw = 0;
  for (let y = 0; y < H; y += 4) for (let x = 0; x < W; x += 4) { const v = m[y * W + x]; cx += x * v; cy += y * v; cw += v; }
  cx = cw ? cx / cw : W / 2; cy = cw ? cy / cw : H / 2;

  const img = ctx.createImageData(W, H), o = img.data;
  o.set(d);

  /* background */
  if (G.bg !== 'keep') {
    const keep = G.bgKeep / 100, liquid = G.bg === 'liquid';
    let L = null, panels = [];
    if (liquid) {
      const key = `${W}x${H}|${G.seed}|${G.liqScale}|${G.flow}|${ph.toFixed(4)}`;
      L = liqCache(key, () => liquidField(W, H, s, G, ph, K0));
      panels = framePanels(G, K0);
    }
    const P = [hex(G.liq1), hex(G.liq2), hex(G.liq3)], Dk = hex(G.liqDark), bands = 3 + (G.liqBands / 100) * 22, gloss = G.liqGloss / 100;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const j = y * W + x, i = j * 4, a = (1 - m[j]) * (1 - keep);
      if (a <= 0.002) continue;
      if (!liquid) { const k = 1 - a; o[i] *= k; o[i + 1] *= k; o[i + 2] *= k; continue; }
      const fx = x / L.q, fy = y / L.q, xi = fx | 0, yi = fy | 0, ax = fx - xi, ay = fy - yi, b = yi * L.gw + xi;
      let f = L.F[b] * (1 - ax) * (1 - ay) + L.F[b + 1] * ax * (1 - ay) + L.F[b + L.gw] * (1 - ax) * ay + L.F[b + L.gw + 1] * ax * ay;
      const h = L.Q[b] * (1 - ax) * (1 - ay) + L.Q[b + 1] * ax * (1 - ay) + L.Q[b + L.gw] * (1 - ax) * ay + L.Q[b + L.gw + 1] * ax * ay;
      for (let p = 0; p < panels.length; p++) { const R = panels[p]; if (x >= R.x * W && x < (R.x + R.w) * W && y >= R.y * H && y < (R.y + R.h) * H) f += R.off; }
      const tt = f * bands, fr = tt - Math.floor(tt), ridge = 1 - Math.abs(fr * 2 - 1);
      let u = ((tt * 0.23 + h * 1.7) % 1 + 1) % 1 * 3; const ci = Math.floor(u), cf = sstep(u - ci), c0 = P[ci % 3], c1 = P[(ci + 1) % 3];
      const body = Math.pow(ridge, 2.6), spec = Math.pow(ridge, 14 + gloss * 30) * gloss;
      // the original picture shows faintly through, so its shapes still bend the colour
      const lum = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255, sh = 0.75 + lum * 0.5;
      for (let ch = 0; ch < 3; ch++) {
        const pc = c0[ch] + (c1[ch] - c0[ch]) * cf, v = (Dk[ch] + (pc - Dk[ch]) * body * sh) + 255 * spec * 0.85;
        o[i + ch] = o[i + ch] * (1 - a) + v * a;
      }
      o[i + 3] += (255 - o[i + 3]) * (1 - m[j]); // the liquid fills see-through parts
    }
  }

  /* pixel blocks on the subject */
  if (G.pixBlocks > 0) {
    const Bf = Math.max(2, G.pixSize * s), cols = Math.ceil(W / Bf), rows = Math.ceil(H / Bf), pb = G.pixBlocks / 100;
    for (let by = 0; by < rows; by++) for (let bx = 0; bx < cols; bx++) {
      const j = by * cols + bx, x0 = Math.round(bx * Bf), y0 = Math.round(by * Bf), x1 = Math.min(W, Math.round((bx + 1) * Bf)), y1 = Math.min(H, Math.round((by + 1) * Bf));
      if (rnd(j, K0 + 71) >= pb * mAt((x0 + x1) / 2, (y0 + y1) / 2) * 1.3) continue;
      const split = rnd(j, K0 + 72) < 0.4, hx = split ? Math.max(1, (x1 - x0) >> 1) : x1 - x0, hy = split ? Math.max(1, (y1 - y0) >> 1) : y1 - y0;
      for (let qy = y0; qy < y1; qy += hy) for (let qx = x0; qx < x1; qx += hx) {
        let r = 0, g = 0, b = 0, al = 0, c = 0, wa = 0;
        const ex = Math.min(x1, qx + hx), ey = Math.min(y1, qy + hy);
        for (let y = qy; y < ey; y++) for (let x = qx; x < ex; x++) { const i = (y * W + x) * 4, w = o[i + 3] + 1; r += o[i] * w; g += o[i + 1] * w; b += o[i + 2] * w; wa += w; al += o[i + 3]; c++; }
        for (let y = qy; y < ey; y++) for (let x = qx; x < ex; x++) { const i = (y * W + x) * 4; o[i] = r / wa; o[i + 1] = g / wa; o[i + 2] = b / wa; o[i + 3] = al / c; }
      }
    }
  }

  /* shards and debris */
  const Bc = new Uint8ClampedArray(o);
  if (G.shards > 0 || G.debris > 0) shatter(o, Bc, W, H, s, G, K0, ph, live, wAt, edge, cx, cy);

  /* tint, before the streaks so their colour stays bright */
  if (G.colorMode === 'tint' && G.tintAmt > 0) {
    const T = hex(G.tint), mix = G.tintAmt / 100;
    for (let i = 0; i < o.length; i += 4) {
      const L = (o[i] * 0.2126 + o[i + 1] * 0.7152 + o[i + 2] * 0.0722) / 255, hi = clamp((L - 0.7) / 0.3, 0, 1);
      for (let ch = 0; ch < 3; ch++) { const v = T[ch] * Math.min(1, L / 0.7) * (1 - hi) + 255 * hi; o[i + ch] += (v - o[i + ch]) * mix; }
    }
  }

  /* rainbow streaks */
  if (G.streaks > 0) streaks(o, Bc, W, H, s, G, K, (x, y) => Math.max(wAt(x, y), edge(x, y)), cx);

  /* scanlines */
  if (G.scan > 0) {
    const gap = Math.max(1, G.scanGap * s), k = 1 - (G.scan / 100) * 0.5;
    for (let y = 0; y < H; y++) {
      const f = (y / gap) % 1; if (f >= 0.5) continue;
      for (let x = 0, i = y * W * 4; x < W; x++, i += 4) { o[i] *= k; o[i + 1] *= k; o[i + 2] *= k; }
    }
  }

  /* colour, grain */
  colorStage(o, W, H, { ...G, colorMode: G.colorMode === 'duotone' ? 'duotone' : 'original' }, s);
  grainStage(o, W, H, G, s, live ? step : 0, K);
  if (preview && G.showMask) for (let j = 0; j < n; j++) { const i = j * 4, a = m[j] * 0.55; o[i] += (255 - o[i]) * a; o[i + 1] *= 1 - a; o[i + 2] *= 1 - a; }
  if (!transparent) for (let i = 3; i < o.length; i += 4) o[i] = 255;
  ctx.putImageData(img, 0, 0);
  if (G.frames > 0 || G.hudText > 0) drawHud(ctx, W, H, s, G, K0);
}

/* ---------- the shards ---------- */
function shatter(o, Bc, W, H, s, G, K0, ph, live, wAt, edge, cx, cy) {
  const a = ((G.angle % 360) * Math.PI) / 180, outward = G.dirMode === 'outward', st = 1 + (G.stretch / 100) * 2.5;
  const reach = (G.scatter / 100) * 260 * s, spread = (G.spread / 100) * Math.PI * 0.6, drift = live ? (G.drift / 100) * 0.4 : 0;
  const edgeGlow = G.edgeGlow / 100, sheen = G.sheen / 100, prism = G.prism * s, gaps = (G.gaps / 100) * 0.45;
  const dirAt = (px, py) => (outward ? Math.atan2(py - cy, px - cx) : a);
  // a piece is weighted by where it sits and by what lies upstream, so pieces carry the subject outwards
  const up = (fn, px, py, R) => { const da = dirAt(px, py), ux = Math.cos(da), uy = Math.sin(da); return Math.max(fn(px, py), 0.9 * fn(px - ux * R, py - uy * R), 0.7 * fn(px - ux * R * 2, py - uy * R * 2)); };
  // Lean: the break favours the side the pieces fly towards (or the outside, when they fly outward)
  const lean = G.lean / 100, span = Math.max(W, H) * 0.32;
  const leanAt = (px, py) => {
    const f = outward ? clamp(Math.hypot(px - cx, py - cy) / span - 0.2, 0, 1) : clamp(0.5 + ((px - cx) * Math.cos(a) + (py - cy) * Math.sin(a)) / span, 0, 1);
    return 1 - lean + lean * Math.min(1, f * 1.6);
  };

  const layer = (size, chance, wFn, far, kk) => {
    const C = Math.max(4, size), g = cellGrid(W, H, s, C * st, C, outward ? 0 : a, K0 + kk);
    const act = new Uint8Array(g.n), dx = new Float32Array(g.n), dy = new Float32Array(g.n), cr = new Float32Array(g.n), sr = new Float32Array(g.n);
    const lx = new Float32Array(g.n), ly = new Float32Array(g.n), br = new Float32Array(g.n), hu = new Float32Array(g.n), ux = new Float32Array(g.n), uy = new Float32Array(g.n);
    // neighbouring cells often join into one larger piece, so pieces come in many sizes
    const grp = new Int32Array(g.n);
    for (let c = 0; c < g.n; c++) { const h0 = g.id[c]; grp[c] = rnd(h0, K0 + kk + 13) < 0.45 ? h0 : hid(Math.floor(g.su[c] / 2.3) + 7777, Math.floor(g.sv[c] / 2.3) - 3131); }
    for (let c = 0; c < g.n; c++) {
      const h = grp[c], px = g.px[c], py = g.py[c];
      if (px < -C * 3 * s || py < -C * 3 * s || px > W + C * 3 * s || py > H + C * 3 * s) continue;
      const w = up(wFn, px, py, reach * far * 0.6) * leanAt(px, py);
      if (rnd(h, K0 + kk + 3) >= chance * w * 1.3) continue;
      act[c] = rnd(h, K0 + kk + 6) < gaps ? 2 : 1;
      const da = dirAt(px, py) + (rnd(h, K0 + kk + 4) - 0.5) * 2 * spread;
      let dist = reach * far * (0.12 + 0.88 * Math.pow(rnd(h, K0 + kk + 5), 1.4)) * (0.4 + 0.6 * w);
      if (drift) dist *= 1 + drift * Math.sin(TAU * (ph + rnd(h, K0 + kk + 7)));
      dx[c] = Math.cos(da) * dist; dy[c] = Math.sin(da) * dist; ux[c] = Math.cos(da); uy[c] = Math.sin(da);
      const rot = (rnd(h, K0 + kk + 8) - 0.5) * 0.5 * (G.scatter / 100) + (drift ? Math.sin(TAU * (ph + rnd(h, K0 + kk + 9))) * 0.04 * drift : 0);
      cr[c] = Math.cos(rot); sr[c] = Math.sin(rot);
      const la = rnd(h, K0 + kk + 10) * TAU; lx[c] = Math.cos(la) / (C * s); ly[c] = Math.sin(la) / (C * s);
      br[c] = 0.85 + rnd(h, K0 + kk + 11) * 0.35; hu[c] = rnd(h, K0 + kk + 12);
    }
    return { g, grp, act, dx, dy, cr, sr, lx, ly, br, hu, ux, uy };
  };
  const big = G.shards > 0 ? layer(G.shardSize, G.shards / 100, wAt, 1, 0) : null;
  const deb = G.debris > 0 ? layer(G.shardSize * 0.32, (G.debris / 100) * 0.8, G.where === 'all' ? wAt : edge, 1.7, 500) : null;

  const r1 = {}, r2 = {}, ew = 0.025 + edgeGlow * 0.045;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const X = x / s, Y = y / s;
    let L = null, c = -1, e = 0;
    if (deb) { nearest(deb.g, X, Y, r2); if (deb.act[r2.c]) { L = deb; c = r2.c; e = deb.grp[r2.c] === deb.grp[r2.c2] && deb.act[r2.c2] ? 9 : r2.e; } }
    if (!L && big) { nearest(big.g, X, Y, r1); if (big.act[r1.c]) { L = big; c = r1.c; e = big.grp[r1.c] === big.grp[r1.c2] && big.act[r1.c2] ? 9 : r1.e; } }
    if (!L) continue;
    const i = (y * W + x) * 4, g = L.g, rx = x - g.px[c], ry = y - g.py[c];
    let R, Gc, B, Al = 255;
    if (L.act[c] === 2) { R = Gc = B = 6; } // a missing piece
    else {
      const sx = g.px[c] + rx * L.cr[c] + ry * L.sr[c] - L.dx[c], sy = g.py[c] - rx * L.sr[c] + ry * L.cr[c] - L.dy[c];
      const at = (xx, yy) => (clamp(Math.round(yy), 0, H - 1) * W + clamp(Math.round(xx), 0, W - 1)) * 4;
      const q = at(sx, sy), br = L.br[c];
      const qa = at(sx + prism * L.ux[c], sy + prism * L.uy[c]), qb = at(sx - prism * L.ux[c], sy - prism * L.uy[c]);
      R = Bc[qa] * br; Gc = Bc[q + 1] * br; B = Bc[qb + 2] * br; Al = Math.max(Bc[q + 3], Bc[qa + 3], Bc[qb + 3]);
    }
    // a glassy sheen across the piece
    const gl = clamp((rx * L.lx[c] + ry * L.ly[c]) * 1.1 + 0.15, 0, 1), sh = gl * gl * gl * sheen * 110;
    R += sh; Gc += sh; B += sh;
    // bright, faintly iridescent edges
    if (edgeGlow > 0 && e < ew) {
      const k = Math.pow(1 - e / ew, 2) * edgeGlow * 0.8, col = hsv((L.hu[c] + y / (H * 3)) % 1, 0.4, 1);
      R += (col[0] - R) * k; Gc += (col[1] - Gc) * k; B += (col[2] - B) * k;
    }
    o[i] = R; o[i + 1] = Gc; o[i + 2] = B; o[i + 3] = Al;
  }
}

/* ---------- rainbow streaks ---------- */
function streaks(o, Bc, W, H, s, G, K, wFn, cx) {
  const count = Math.round((G.streaks / 100) * 240 * (H / W)), rb = G.rainbow / 100, ang = (G.angle * Math.PI) / 180;
  for (let k = 0; k < count; k++) {
    let x0 = 0, y0 = 0, ok = false;
    for (let t = 0; t < 6 && !ok; t++) { x0 = rnd(k * 7 + t, K + 81) * W; y0 = rnd(k * 7 + t, K + 82) * H; ok = wFn(x0, y0) > 0.3 || rnd(k * 7 + t, K + 83) < 0.2; }
    if (!ok) continue;
    const dir = G.dirMode === 'outward' ? (x0 < cx ? -1 : 1) : Math.cos(ang) >= 0 ? 1 : -1;
    const h = Math.max(1, Math.round((1.5 + Math.pow(rnd(k, K + 84), 1.5) * G.streakH * 3.5) * s));
    const L = Math.max(4, W * (G.streakLen / 100) * (0.04 + 0.5 * Math.pow(rnd(k, K + 85), 2)));
    const h0 = rnd(k, K + 86), blocky = rnd(k, K + 87) < 0.35, seg = Math.max(2, (4 + rnd(k, K + 88) * 14) * s);
    const xs = Math.round(x0), ys = Math.round(y0);
    for (let yy = ys; yy < Math.min(H, ys + h); yy++) for (let n = 0; n < L; n++) {
      const x = xs + dir * n; if (x < 0 || x >= W) break;
      const tt = n / L, sxp = clamp(Math.round(xs + dir * n * 0.12), 0, W - 1), q = (yy * W + sxp) * 4, i = (yy * W + x) * 4;
      let r = Bc[q], g = Bc[q + 1], b = Bc[q + 2];
      const lum = (r * 0.3 + g * 0.59 + b * 0.11) / 255;
      const hpos = blocky ? h0 + Math.floor(n / seg) * 0.13 + (rnd(Math.floor(n / seg), K + k) < 0.15 ? 0.5 : 0) : h0 + tt * 0.8 + (yy - ys) * 0.02;
      const c = hsv(((hpos % 1) + 1) % 1, 0.8, 0.45 + 0.55 * Math.max(lum, 0.5));
      const mix = rb * (0.45 + 0.55 * tt);
      r += (c[0] - r) * mix; g += (c[1] - g) * mix; b += (c[2] - b) * mix;
      const a = 0.95 * (1 - Math.pow(tt, 3));
      o[i] += (r - o[i]) * a; o[i + 1] += (g - o[i + 1]) * a; o[i + 2] += (b - o[i + 2]) * a; o[i + 3] += (255 - o[i + 3]) * a;
    }
  }
}

/* ---------- frames and readout text ---------- */
function framePanels(G, K0) {
  const nP = Math.round((G.frames / 100) * 9), out = [];
  for (let k = 0; k < nP; k++) out.push({ x: rnd(k, K0 + 91) * 0.85, y: rnd(k, K0 + 92) * 0.9, w: 0.12 + rnd(k, K0 + 93) * 0.33, h: 0.06 + rnd(k, K0 + 94) * 0.22, off: 0.08 + rnd(k, K0 + 95) * 0.3 });
  return out;
}
const GLYPHS = 'ABCDEFHKMNRSTUVXYZ0123456789/:.·';
function drawHud(ctx, W, H, s, G, K0) {
  ctx.save();
  ctx.strokeStyle = 'rgba(225,225,235,0.42)'; ctx.lineWidth = Math.max(1, 1.3 * s);
  for (const R of framePanels(G, K0)) ctx.strokeRect(Math.round(R.x * W) + 0.5, Math.round(R.y * H) + 0.5, Math.round(R.w * W), Math.round(R.h * H));
  const lines = Math.round((G.frames / 100) * 4);
  for (let k = 0; k < lines; k++) {
    const y = Math.round(rnd(k, K0 + 96) * H) + 0.5, x0 = rnd(k, K0 + 97) < 0.5 ? 0 : rnd(k, K0 + 98) * W * 0.6, len = W * (0.15 + rnd(k, K0 + 99) * 0.4);
    ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(Math.min(W, x0 + len), y); ctx.stroke();
  }
  const texts = Math.round((G.hudText / 100) * 10), fs = Math.max(6, 13 * s);
  ctx.fillStyle = 'rgba(235,235,242,0.85)'; ctx.font = `600 ${fs}px ui-monospace, Menlo, monospace`; ctx.textBaseline = 'middle';
  for (let k = 0; k < texts; k++) {
    const len = 3 + Math.floor(rnd(k, K0 + 111) * 4);
    let str = ''; for (let c = 0; c < len; c++) str += GLYPHS[Math.floor(rnd(k * 11 + c, K0 + 112) * GLYPHS.length)] + (rnd(k * 11 + c, K0 + 113) < 0.3 ? ' ' : '');
    const x = (0.03 + rnd(k, K0 + 114) * 0.94) * W, y = (0.04 + rnd(k, K0 + 115) * 0.9) * H;
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 2); ctx.fillText(str, 0, 0); ctx.restore();
  }
  ctx.restore();
}

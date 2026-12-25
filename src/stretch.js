// PIXEL STRETCH: colours are dragged out of the picture into long streaks.
//
// The frame is cut into strips of uneven width. Along each strip a "brush" walks in the
// drag direction: it picks up the strongest colour it meets (bright, dark or vivid) and
// holds it, losing strength until the picture underneath is stronger again. Mixing happens
// in linear light, so streaks melt into the picture without muddy joins.
import { REF, clamp } from './engine.js';
import { boxBlur } from './thermal.js';
import { FINISH_DEFAULTS, load, clock, loopOf, finish, rnd, sm } from './finish.js';

export const STRETCH_DEFAULTS = {
  ...FINISH_DEFAULTS, look: 'petal', dir: 'up', grab: 'color', length: 72, threshold: 15, density: 85, stripW: 14, fibre: 45, pull: 45, keep: 20, melt: 45, comb: 30, opacity: 92, seed: 1,
  glow: 22, glowSize: 35, glowFrom: 60, contrast: 8, saturation: 8, motion: 'none', motionAmt: 50, loopDur: 4,
};
const b = { ...STRETCH_DEFAULTS };
export const STRETCH_LOOKS = [
  ['petal', 'Petal Drag', { ...b }],
  ['rain', 'Colour Rain', { ...b, look: 'rain', dir: 'down', grab: 'bright', length: 85, threshold: 35, density: 60, stripW: 6, fibre: 75, pull: 15, keep: 10, melt: 65, comb: 0, blend: 'lighten', glow: 40, glowSize: 45, glowFrom: 50 }],
  ['curtain', 'Silk Curtain', { ...b, look: 'curtain', dir: 'both', grab: 'color', length: 95, threshold: 10, density: 95, stripW: 34, fibre: 20, pull: 60, keep: 20, melt: 85, comb: 0, glow: 25, glowSize: 60, saturation: 14 }],
  ['wind', 'Side Wind', { ...b, look: 'wind', dir: 'right', grab: 'color', length: 55, threshold: 20, density: 80, stripW: 9, fibre: 55, pull: 30, keep: 40, melt: 55, comb: 10 }],
  ['ink', 'Ink Drip', { ...b, look: 'ink', dir: 'down', grab: 'dark', length: 50, threshold: 45, density: 60, stripW: 10, fibre: 35, pull: 20, keep: 15, melt: 25, comb: 0, glow: 0, blend: 'multiply', saturation: -10, contrast: 0, grain: 12 }],
  ['comb', 'Broken Comb', { ...b, look: 'comb', dir: 'up', grab: 'bright', length: 70, threshold: 20, density: 85, stripW: 22, fibre: 70, pull: 70, keep: 15, melt: 15, comb: 85, rgbSplit: 3, contrast: 15 }],
];
export const stretchTimeline = loopOf;

export function renderStretch(ctx, W, H, src, G, { transparent = false, time = 0, duration = 0 } = {}) {
  const s = W / REF, n = W * H, d = load(src, W, H), img = ctx.createImageData(W, H), o = img.data;
  const { ph, step } = clock(G, time, duration, 12), amt = G.motionAmt / 100, TAU = Math.PI * 2;
  const L2 = new Float32Array(256); for (let i = 0; i < 256; i++) L2[i] = (i / 255) ** 2.2;
  const enc = new Uint8ClampedArray(4097); for (let i = 0; i <= 4096; i++) enc[i] = 255 * (i / 4096) ** (1 / 2.2);
  // how strongly each pixel wants to be dragged
  const th = G.threshold / 100, S = new Float32Array(n);
  for (let i = 0, q = 0; i < n; i++, q += 4) {
    const r = d[q], g = d[q + 1], bl = d[q + 2], l = (0.3 * r + 0.59 * g + 0.11 * bl) / 255, hi = Math.max(r, g, bl), sat = (hi - Math.min(r, g, bl)) / 255;
    const v = G.grab === 'bright' ? l : G.grab === 'dark' ? 1 - l : Math.min(1, sat * 1.25 + l * 0.2);
    S[i] = v;
  }
  // what stands out from its surroundings wins, so veins and highlights inside a shape drag too
  const near = boxBlur(S, W, H, 26 * s);
  for (let i = 0; i < n; i++) S[i] = clamp((S[i] * 0.72 + 1.5 * (S[i] - near[i]) + 0.06 - th * 0.8) / (1 - th * 0.8), 0, 1) * (d[i * 4 + 3] / 255);
  const vert = G.dir !== 'left' && G.dir !== 'right', N = vert ? H : W, M = vert ? W : H, stA = vert ? W : 1, stM = vert ? 1 : W;
  const K = G.seed * 7919, maxL = (G.length / 100) ** 1.5 * N * 1.3, dens = G.density / 100, fib = G.fibre / 100, keep = (G.keep / 100) * 0.75, melt = 0.04 + (G.melt / 100) * 0.55, comb = G.comb / 100, op = G.opacity / 100;
  const absorb = 1 / ((40 + (G.melt / 100) * 400) * s), pullMax = (G.pull / 100) * N * 0.32;
  // strips: uneven widths in reference units, so preview and export cut the same ones
  let strip = 0, end = 0, wide = 0;
  const nextStrip = () => { const u = rnd(strip, K + 1); wide = G.stripW * (0.15 + 2.4 * u * u * u + 0.5 * u); end += Math.max(1, wide); };
  nextStrip();
  for (let m = 0; m < M; m++) {
    const mr = m / s;
    while (mr >= end) { strip++; nextStrip(); }
    const fi = Math.floor(mr / 1.6), h = rnd(strip, K + 2), on = rnd(strip, K + 3) < dens ? 1 : 0.06, fr = 1 + (rnd(fi, K + 4) - 0.6) * 1.5 * fib;
    // broad clumps, so long and short strips gather like brush hairs
    const clump = 0.55 + 0.45 * Math.sin(mr / 71 + G.seed) * Math.sin(mr / 163 + G.seed * 2.3 + 1);
    let life = 1;
    if (G.motion === 'breathe') life = 1 + amt * 0.9 * Math.sin(TAU * (ph + h));
    else if (G.motion === 'surge') life = 0.25 + (1 - amt) * 0.6 + amt * 1.5 * Math.max(0, Math.sin(TAU * (ph - (mr * s) / M))) ** 2;
    else if (G.motion === 'jitter') life = 1 + amt * (rnd(strip + step * 613, K + 5) - 0.5) * 1.6;
    const len = Math.max(1, maxL * on * (0.12 + h ** 1.6) * clump * Math.max(0.05, fr) * Math.max(0, life)), dec = 1 / len;
    const pull = pullMax * on * rnd(strip, K + 6) ** 1.5 * clump * Math.max(0, life);
    const fwd = G.dir === 'both' ? rnd(strip, K + 7) < 0.5 : G.dir === 'down' || G.dir === 'right';
    let cr = 0, cg = 0, cb = 0, ca = 0, str = 0;
    for (let k = 0; k < N; k++) {
      const pos = fwd ? k : N - 1 - k, t = k / N, ramp = G.dir === 'both' ? sm(0.1 + keep * 0.6, 0.75 + keep * 0.2, t) : sm(keep, Math.min(1, keep + 0.45), t), i = m * stM + pos * stA, q = i * 4;
      // the strip itself is stretched: it reads from further back the longer it has travelled
      const at = clamp(pos + (fwd ? -1 : 1) * pull * ramp, 0, N - 1), a0 = at | 0, f = at - a0, i0 = m * stM + a0 * stA, i1 = a0 < N - 1 ? i0 + stA : i0, q0 = i0 * 4, q1 = i1 * 4;
      const A = (d[q0 + 3] * (1 - f) + d[q1 + 3] * f) / 255;
      const r = L2[d[q0]] * (1 - f) + L2[d[q1]] * f, g = L2[d[q0 + 1]] * (1 - f) + L2[d[q1 + 1]] * f, bl = L2[d[q0 + 2]] * (1 - f) + L2[d[q1 + 2]] * f;
      const sal = (S[i0] * (1 - f) + S[i1] * f) * (0.25 + 0.75 * ramp);
      str = Math.max(0, str - dec * (0.35 + 0.65 * str));
      const take = sal > str ? Math.min(1, 0.25 + (sal - str) * 5) : absorb * 0.6;
      cr += (r - cr) * take; cg += (g - cg) * take; cb += (bl - cb) * take; ca += (A - ca) * (sal > str ? take : absorb * 0.2);
      if (sal > str) str = sal;
      let a = sm(0, melt, str - sal * 0.85) * Math.min(1, str * 4) * ramp;
      if (comb && a > 0.02 && a < 0.99) { const row = Math.floor(pos / s / 2.2) & 1; a += ((a > (row ? 0.25 : 0.75) ? 1 : 0) - a) * comb; }
      a *= op;
      o[q] = enc[((r + (cr - r) * a) * 4096) | 0]; o[q + 1] = enc[((g + (cg - g) * a) * 4096) | 0]; o[q + 2] = enc[((bl + (cb - bl) * a) * 4096) | 0];
      o[q + 3] = transparent ? 255 * Math.max(A, A + (ca - A) * a) : 255;
    }
  }
  finish(o, d, W, H, G, step);
  ctx.putImageData(img, 0, 0);
}

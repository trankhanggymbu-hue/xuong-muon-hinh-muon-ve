// PHOTOCOPY: overexposed copier print in one ink on one paper.
//
// Local contrast pulls out fine ridges, then a soft threshold turns tone into toner. The
// edge of the threshold is broken by toner grain, solids get pinholes, paper gets specks,
// and each extra "generation" copies the copy: shapes swell, thin lines drop out.
import { REF, clamp, tileFromLattice } from './engine.js';
import { boxBlur } from './thermal.js';
import { FINISH_DEFAULTS, load, clock, loopOf, finish, hexRgb, rnd, sm } from './finish.js';

export const COPIER_DEFAULTS = {
  ...FINISH_DEFAULTS, look: 'cream', exposure: 50, detail: 55, detailSize: 30, hardness: 65, halftones: 25, generations: 1, invert: false,
  ink: '#0b0907', paper: '#f7efdc', keepColor: 0, toner: 35, pinholes: 25, specks: 20, streaks: 15, lid: 10, seed: 1,
  motion: 'none', motionAmt: 50, loopDur: 2,
};
const b = { ...COPIER_DEFAULTS };
export const COPIER_LOOKS = [
  ['cream', 'Cream Print', { ...b }],
  ['zine', 'Punk Zine', { ...b, look: 'zine', paper: '#f2f1ec', ink: '#121212', exposure: 55, detail: 70, hardness: 88, halftones: 5, generations: 3, toner: 65, pinholes: 60, specks: 60, streaks: 45, lid: 45 }],
  ['silver', 'Silver Plate', { ...b, look: 'silver', paper: '#e6e9ec', ink: '#08090b', exposure: 46, detail: 80, detailSize: 18, hardness: 40, halftones: 60, toner: 15, pinholes: 5, specks: 5, streaks: 0, lid: 0, glow: 25, glowSize: 30, grain: 12 }],
  ['red', 'Red Flyer', { ...b, look: 'red', paper: '#ffe9dc', ink: '#c3150f', exposure: 52, hardness: 75, toner: 50, pinholes: 45, specks: 30, streaks: 25 }],
  ['tinted', 'Colour Copier', { ...b, look: 'tinted', keepColor: 85, paper: '#fff6e6', ink: '#140d12', exposure: 54, detail: 60, hardness: 55, halftones: 45, toner: 30, saturation: 20 }],
  ['blue', 'Blueprint', { ...b, look: 'blue', paper: '#e4efff', ink: '#0b2c8f', invert: true, exposure: 42, detail: 85, detailSize: 20, hardness: 60, halftones: 30, toner: 35, pinholes: 20 }],
];
export const copierTimeline = loopOf;

const T = 512, TM = T - 1, tiles = {};
const tile = (cells) => tiles[cells] || (tiles[cells] = (() => { const o = new Float32Array(T * T); tileFromLattice(cells, T, 900 + cells, o, (v) => v * 2 - 1); return o; })());

export function renderCopier(ctx, W, H, src, G, { transparent = false, time = 0, duration = 0 } = {}) {
  const s = W / REF, n = W * H, d = load(src, W, H, 255), img = ctx.createImageData(W, H), o = img.data;
  const { ph, step } = clock(G, time, duration, 10), amt = G.motionAmt / 100, boil = G.motion === 'boil', K = G.seed * 7919 + (boil ? step * 911 : 0);
  let V = new Float32Array(n);
  for (let i = 0, q = 0; i < n; i++, q += 4) V[i] = (0.3 * d[q] + 0.59 * d[q + 1] + 0.11 * d[q + 2]) / 255;
  // local contrast at two scales: broad for shape, fine for ridges
  const dt = G.detail / 100, r = (4 + (G.detailSize / 100) * 90) * s, wide = boxBlur(V, W, H, r), fine = boxBlur(V, W, H, Math.max(1, r * 0.16)), half = G.halftones / 100;
  const cut = 1 - (0.18 + (G.exposure / 100) * 0.64), width = 0.015 + (1 - G.hardness / 100) ** 1.6 * 0.5;
  for (let i = 0; i < n; i++) V[i] = V[i] + dt * (1.1 * (V[i] - wide[i]) + 1.7 * (V[i] - fine[i]));
  if (G.invert) for (let i = 0; i < n; i++) V[i] = 1 - V[i];
  const flick = boil ? (rnd(step, 5) - 0.5) * 0.05 * amt : 0;
  const gens = Math.round(G.generations);
  for (let g = 1; g < gens; g++) { V = boxBlur(V, W, H, Math.max(0.7, 1.5 * s)); if (g === 1) V = Float32Array.from(V); for (let i = 0; i < n; i++) V[i] = V[i] + (sm(cut - 0.22, cut + 0.22, V[i]) - V[i]) * 0.55 - 0.012; }
  const fineT = tile(256), midT = tile(96), bigT = tile(14), jx = rnd(1, K) * T, jy = rnd(2, K) * T, ton = (G.toner / 100) * 0.22, pin = (G.pinholes / 100) ** 1.3, spk = (G.specks / 100) ** 1.3, stk = (G.streaks / 100) * 0.16, lid = G.lid / 100;
  const ink = hexRgb(G.ink), paper = hexRgb(G.paper), kc = G.keepColor / 100, RH = H / s;
  const pick = (t, x, y) => t[(((y | 0) & TM) * T) + ((x | 0) & TM)];
  const lines = new Float32Array(W); // copier drum lines run down the page
  if (stk) for (let x = 0; x < W; x++) { const xr = x / s, u = rnd(Math.floor(xr / 3), G.seed + 71); lines[x] = (pick(bigT, xr * 0.9 + 40, 77) * 0.6 + (u > 0.985 ? -1.6 : u < 0.012 ? 1.2 : 0)) * stk; }
  for (let y = 0, i = 0; y < H; y++) {
    const yr = y / s, ey = Math.min(yr, RH - yr);
    let lamp = 0; if (G.motion === 'scan') { const p = ph * 1.5 - 0.25; lamp = Math.exp(-(((y / H - p) / 0.07) ** 2)) * amt; }
    for (let x = 0; x < W; x++, i++) {
      const xr = x / s, q = i * 4, big = pick(bigT, xr * 0.5 + jx * 0.2, yr * 0.5), fg = pick(fineT, xr * 1.1 + jx, yr * 1.1 + jy), mg = pick(midT, xr * 0.9 + jy, yr * 0.9 + jx);
      let v = V[i] + ton * (fg * 0.75 + mg * 0.45) * (0.7 + 0.5 * big) + lines[x] * (0.6 + 0.4 * big) + flick + lamp * 0.55;
      if (lid) { const e = Math.min(xr, REF - xr, ey) + big * 14; v -= lid * 0.9 * (1 - sm(0, 60, e)); }
      // hard toner edge, with a little of the real tone left inside the light areas
      let p = sm(cut - width, cut + width, v);
      if (half) { const tone = clamp((V[i] - cut * 0.75) / (1 - cut * 0.75), 0, 1); p *= 1 - half * 0.75 * (1 - Math.sqrt(tone)); }
      if (pin && p < 0.5) { const h = fg * 0.6 + mg * 0.7 + big * 0.25; p = Math.max(p, sm(1.02 - pin * 0.42, 1.12 - pin * 0.34, h) * 0.85); }
      if (spk && p > 0.5) { const h = mg * 0.75 - fg * 0.55 - big * 0.2; p = Math.min(p, 1 - sm(1.04 - spk * 0.38, 1.12 - spk * 0.32, h) * 0.9); }
      for (let c = 0; c < 3; c++) { const pc = kc ? paper[c] + ((paper[c] * Math.min(255, d[q + c] * 1.25 + 30)) / 255 - paper[c]) * kc : paper[c]; o[q + c] = ink[c] + (pc - ink[c]) * p + lamp * 26; }
      o[q + 3] = transparent ? (kc ? d[q + 3] : 255 * (1 - p) * (d[q + 3] / 255)) : 255;
      if (transparent && !kc) { o[q] = ink[0]; o[q + 1] = ink[1]; o[q + 2] = ink[2]; } // only the toner, no paper
    }
  }
  finish(o, d, W, H, G, G.motion === 'none' ? 0 : step);
  ctx.putImageData(img, 0, 0);
}

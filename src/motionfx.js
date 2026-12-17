// MOTION FX: motion laid over a finished effect, shared by Grain Field, the Distortion
// effects and Line Screen. Works on the effect's pixels, so it fits any look.
//
//  Signal Tear  - horizontal bands of the picture stretch sideways from one pixel, in
//                 bursts that come and go, like a damaged video signal.
//  Digital Rain - bright marks leave diagonal trails and dotted streaks fall across the
//                 frame at an angle.
//  Both can add chunky pixels, cell flicker and a two-colour (duotone) finish.
// Every random choice is tied to a step of the loop, so loops close. Lengths are in
// reference units (frame width 1080).
import { REF, clamp } from './engine.js';

export const MFX_PRESETS = ['grain', 'refract', 'scan', 'dissolve', 'lines'];
export const MFX_DEFAULTS = {
  type: 'none', amount: 70, loopDur: 4, rate: 12, seed: 1,
  // signal tear
  bandH: 9, density: 45, streakLen: 55, bursts: 60, shift: 20,
  // digital rain
  angle: 32, rainCount: 45, rainLen: 46, rainSpeed: 2, trail: 35,
  // finish
  block: 0, flicker: 25, duotone: false, hard: false, color: '#ff2414', dark: '#140000',
};
export const MFX_LOOKS = [
  ['none', 'Off', { type: 'none' }],
  ['tear', 'Signal Tear', { type: 'tear', amount: 75, bandH: 9, density: 45, streakLen: 55, bursts: 60, shift: 20, block: 3, flicker: 15, duotone: true, hard: false, color: '#ff1a10', dark: '#1a0000' }],
  ['rain', 'Digital Rain', { type: 'rain', amount: 70, angle: 32, rainCount: 28, rainLen: 75, rainSpeed: 2, trail: 40, block: 4, flicker: 30, duotone: true, hard: true, color: '#ff3b1f', dark: '#000000' }],
  ['both', 'Tear and Rain', { type: 'both', amount: 65, bandH: 7, density: 30, streakLen: 40, bursts: 50, trail: 25, rainCount: 30, block: 3, flicker: 25, duotone: false }],
];

export const mfxOn = (preset, S) => MFX_PRESETS.includes(preset) && S && S.mfx && S.mfx.type !== 'none';
export const mfxTimeline = (M) => ({ dur: Math.max(1, M.loopDur), loop: 'seamless', mirror: false });

const rnd = (i, k) => { let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(k + 0x632be5ab, 0xc2b2ae35); h ^= h >>> 16; h = Math.imul(h, 0x7feb352d); h ^= h >>> 15; h = Math.imul(h, 0x846ca68b); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
const hex = (h) => [1, 3, 5].map((i) => parseInt(String(h).slice(i, i + 2), 16) || 0);

// M.dur, when set, is the timeline length the motion has to repeat within.
export function applyMotionFX(ctx, W, H, M, time = 0, isVideo = false) {
  if (!M || M.type === 'none') return;
  const s = W / REF, dur = Math.max(1, M.dur || M.loopDur), ph = ((time / dur) % 1 + 1) % 1;
  const steps = Math.max(1, Math.round(dur * M.rate)), step = isVideo ? Math.floor(time * M.rate) : Math.floor(ph * steps) % steps;
  const seed = M.seed | 0, amt = M.amount / 100;
  const img = ctx.getImageData(0, 0, W, H), o = img.data, n = W * H;

  // overall tone decides whether marks are light on dark or dark on light
  let sum = 0; for (let i = 0; i < n; i += 7) sum += o[i * 4] + o[i * 4 + 1] + o[i * 4 + 2];
  const darkBg = sum / (Math.ceil(n / 7) * 765) < 0.5;

  if (M.block > 1) pixelate(o, W, H, M.block * s);
  if (M.type === 'rain' || M.type === 'both') trails(o, W, H, M, s, amt, darkBg);
  if (M.type === 'tear' || M.type === 'both') tear(o, W, H, M, s, amt, step, steps, seed, isVideo);
  if (M.duotone) duotone(o, W, H, M, darkBg, cellSize(M, s), step, seed);
  if (M.type === 'rain' || M.type === 'both') rain(o, W, H, M, s, amt, ph, step, seed, darkBg, isVideo ? time / dur : 0);
  if (M.flicker > 0) flicker(o, W, H, M, s, step, seed, darkBg);
  ctx.putImageData(img, 0, 0);
}

// Cells sit on a grid in reference units, so preview and export get the same cells and the
// same random choices for them.
const cellId = (x, y, bf) => Math.floor(y / bf) * 100003 + Math.floor(x / bf);
const cellSize = (M, s) => Math.max(2, M.block > 1 ? M.block : 2) * s;
function eachCell(W, H, bf, fn) {
  for (let iy = 0; Math.round(iy * bf) < H; iy++) for (let ix = 0; Math.round(ix * bf) < W; ix++)
    fn(Math.round(ix * bf), Math.round(iy * bf), Math.min(W, Math.round((ix + 1) * bf)), Math.min(H, Math.round((iy + 1) * bf)), iy * 100003 + ix);
}
function pixelate(o, W, H, bf) {
  eachCell(W, H, Math.max(1, bf), (bx, by, x1, y1) => {
    let r = 0, g = 0, bl = 0, c = 0;
    for (let y = by; y < y1; y++) for (let x = bx; x < x1; x++) { const q = (y * W + x) * 4; r += o[q]; g += o[q + 1]; bl += o[q + 2]; c++; }
    r /= c; g /= c; bl /= c;
    for (let y = by; y < y1; y++) for (let x = bx; x < x1; x++) { const q = (y * W + x) * 4; o[q] = r; o[q + 1] = g; o[q + 2] = bl; }
  });
}

// Bands of rows stretch sideways from an anchor pixel. Bursts: how strongly the amount
// rises and falls over the loop (0 = always the same).
function tear(o, W, H, M, s, amt, step, steps, seed, isVideo) {
  const raw = (k) => rnd(isVideo ? k : ((k % steps) + steps) % steps, seed * 31 + 5);
  const e0 = 0.5 * raw(step) + 0.25 * (raw(step - 1) + raw(step + 1));
  const b = M.bursts / 100, t = clamp((e0 - 0.32) / 0.36, 0, 1), env = 1 - b + b * t * t * (3 - 2 * t); // calm between bursts, never fully still
  const str = amt * env;
  if (str <= 0.01) return;
  const row = new Uint8ClampedArray(W * 4);
  let y = 0, yf = 0, band = 0;
  while (y < H) {
    const hf = M.bandH * s * (0.4 + 1.6 * rnd(band, seed + 11 + step * 3)), yEnd = Math.max(y + 1, Math.round(yf + hf)), h = yEnd - y; yf += hf;
    const r = rnd(band * 13 + step * 7919, seed + 1);
    if (r < Math.min(0.95, (M.density / 100) * str * 1.9)) {
      const sh = rnd(band, step + seed + 5) < 0.35 ? Math.round((rnd(band, step + seed + 6) - 0.5) * 2 * (M.shift / 100) * W * 0.25 * str) : 0;
      // one to four streaks per band, each stretching the pixel at its start
      const many = 1 + Math.floor(rnd(band, step + seed + 7) * 3.99 * str), xs = [], ds = [], ls = [];
      for (let m = 0; m < many; m++) {
        xs.push(Math.floor(rnd(band * 5 + m, step * 17 + seed + 2) * W)); ds.push(rnd(band * 5 + m, step + seed + 3) < 0.5 ? -1 : 1);
        ls.push(Math.round((M.streakLen / 100) * W * (0.15 + 0.85 * rnd(band * 5 + m, step + seed + 4)) * (0.4 + 0.6 * str)));
      }
      for (let yy = y; yy < Math.min(H, y + h); yy++) {
        const base = yy * W * 4;
        if (sh) { row.set(o.subarray(base, base + W * 4)); for (let x = 0; x < W; x++) { const sx = clamp(x - sh, 0, W - 1) * 4, q = base + x * 4; o[q] = row[sx]; o[q + 1] = row[sx + 1]; o[q + 2] = row[sx + 2]; } }
        for (let m = 0; m < many; m++) {
          const x0 = xs[m], dir = ds[m], len = ls[m], a = base + x0 * 4, R = o[a], G = o[a + 1], B = o[a + 2];
          for (let k = 1; k <= len; k++) { const x = x0 + dir * k; if (x < 0 || x >= W) break; const q = base + x * 4; o[q] = R; o[q + 1] = G; o[q + 2] = B; }
        }
      }
    }
    y += h; band++;
  }
}

// Marks smear along the rain direction: each pixel takes the brightest (or darkest, on a
// light picture) of the pixels behind it, fading with distance.
function trails(o, W, H, M, s, amt, darkBg) {
  const L = (M.trail / 100) * 60 * s * amt;
  if (L < 1.5) return;
  const a = (M.angle * Math.PI) / 180, dx = Math.sin(a), dy = Math.cos(a), K = Math.min(14, Math.ceil(L / 2)), st = L / K;
  const src = new Uint8ClampedArray(o);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const q = (y * W + x) * 4;
    let r = o[q], g = o[q + 1], b = o[q + 2];
    for (let k = 1; k <= K; k++) {
      const sx = Math.round(x - dx * st * k), sy = Math.round(y - dy * st * k);
      if (sx < 0 || sy < 0 || sx >= W || sy >= H) break;
      const p = (sy * W + sx) * 4, f = 1 - k / (K + 1);
      if (darkBg) { r = Math.max(r, src[p] * f); g = Math.max(g, src[p + 1] * f); b = Math.max(b, src[p + 2] * f); }
      else { r = Math.min(r, 255 - (255 - src[p]) * f); g = Math.min(g, 255 - (255 - src[p + 1]) * f); b = Math.min(b, 255 - (255 - src[p + 2]) * f); }
    }
    o[q] = r; o[q + 1] = g; o[q + 2] = b;
  }
}

// Hard Pixels: every cell is either colour, chosen against a random threshold that changes
// each step, so tones become a crawling stipple.
function duotone(o, W, H, M, darkBg, b, step, seed) {
  const [cr, cg, cb] = hex(M.color), [dr, dg, db] = hex(M.dark);
  for (let i = 0, q = 0; i < W * H; i++, q += 4) {
    let t = (0.2126 * o[q] + 0.7152 * o[q + 1] + 0.0722 * o[q + 2]) / 255;
    if (!darkBg) t = 1 - t; // the marks take the colour, the background the dark tone
    if (M.hard) { const x = i % W, y = (i / W) | 0; t = t * 1.25 > 0.2 + 0.78 * rnd(cellId(x, y, b), step * 7 + seed + 50) ? 1 : 0; }
    o[q] = dr + (cr - dr) * t; o[q + 1] = dg + (cg - dg) * t; o[q + 2] = db + (cb - db) * t;
  }
}

// Dotted streaks falling at the rain angle. Each drop crosses the frame a whole number of
// times per loop.
function rain(o, W, H, M, s, amt, ph, step, seed, darkBg, vph) {
  const count = Math.round((M.rainCount / 100) * 2000 * amt * (H / W) / 1.25); // the same drops at any output size
  if (!count) return;
  const a = (M.angle * Math.PI) / 180, dx = Math.sin(a), dy = Math.cos(a), span = H + Math.abs(dx / Math.max(0.2, dy)) * W;
  const dot = Math.max(1, Math.round(Math.max(1.6, M.block > 1 ? M.block : 0) * s)), lenBase = M.rainLen * s;
  // colour: the brightest (or darkest) marks in the picture
  const col = M.duotone ? hex(M.color) : pick(o, W * H, darkBg);
  const put = (x, y) => {
    for (let yy = y; yy < y + dot; yy++) { if (yy < 0 || yy >= H) continue; for (let xx = x; xx < x + dot; xx++) { if (xx < 0 || xx >= W) continue; const q = (yy * W + xx) * 4; o[q] = col[0]; o[q + 1] = col[1]; o[q + 2] = col[2]; } }
  };
  for (let i = 0; i < count; i++) {
    const cycles = 1 + Math.floor(rnd(i, seed + 21) * Math.max(1, M.rainSpeed));
    const t = ((rnd(i, seed + 22) + (vph || ph) * cycles) % 1) * (span + lenBase * 2) - lenBase;
    const x0 = rnd(i, seed + 23) * (W + span * Math.abs(dx)) - (dx > 0 ? span * dx : 0), len = lenBase * (0.4 + 1.2 * rnd(i, seed + 24));
    const hx = x0 + dx * t, hy = dy * t;
    for (let k = 0; k < len; k += dot * 1.5) {
      if (rnd(i * 97 + Math.round(k / s), step + seed) < 0.3) continue; // broken, dotted streaks
      put(Math.round(hx - dx * k), Math.round(hy - dy * k));
    }
  }
}
function pick(o, n, darkBg) {
  let best = darkBg ? -1 : 1e9, c = [255, 255, 255];
  for (let i = 0; i < n; i += 13) { const q = i * 4, v = o[q] + o[q + 1] + o[q + 2]; if (darkBg ? v > best : v < best) { best = v; c = [o[q], o[q + 1], o[q + 2]]; } }
  return c;
}

// Cells of marks drop out at random every step, so the picture crawls.
function flicker(o, W, H, M, s, step, seed, darkBg) {
  const p = (M.flicker / 100) * 0.45;
  const bg = M.duotone ? hex(M.dark) : darkBg ? [0, 0, 0] : [255, 255, 255]; // duotone always ends on its dark tone
  eachCell(W, H, cellSize(M, s), (bx, by, x1, y1, j) => {
    if (rnd(j, step * 131 + seed + 40) >= p) return;
    for (let y = by; y < y1; y++) for (let x = bx; x < x1; x++) { const q = (y * W + x) * 4; o[q] = bg[0]; o[q + 1] = bg[1]; o[q + 2] = bg[2]; }
  });
}

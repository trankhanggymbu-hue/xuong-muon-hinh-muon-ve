// THERMAL VISION: the picture as a heat map, with sensor grain, heat halos and automatic
// detection boxes around the hottest areas.
//
// "Heat" comes from the picture itself (brightness, darkness, mid-tones or local contrast),
// is smoothed and spread into a halo, gets grain where tones change, then goes through a
// thermal palette. Boxes are found on a small copy of the heat map: hot connected areas
// above the sensitivity, largest first. Lengths are in reference units (frame width 1080).
import { REF, clamp, cache } from './engine.js';
import { readSource } from './fracture.js';

export const PALETTES = {
  crowd: [[0, '#060606'], [0.2, '#08302c'], [0.4, '#22e0c6'], [0.56, '#d9f54c'], [0.7, '#ffb21a'], [0.84, '#ff5414'], [1, '#ff2014']],
  ironbow: [[0, '#000000'], [0.2, '#25084f'], [0.42, '#8c1185'], [0.62, '#e5371a'], [0.82, '#ffa000'], [1, '#fffde0']],
  rainbow: [[0, '#00000f'], [0.2, '#1230ff'], [0.4, '#00ddff'], [0.6, '#36ff3f'], [0.8, '#ffe000'], [1, '#ff1e00']],
  whitehot: [[0, '#000000'], [1, '#ffffff']],
  night: [[0, '#000500'], [0.45, '#13702a'], [0.8, '#8cf07a'], [1, '#e6ffd8']],
  arctic: [[0, '#00030c'], [0.35, '#0b3a8c'], [0.65, '#36c4ff'], [0.85, '#d2f4ff'], [1, '#ffffff']],
};
const stopsOf = (p) => PALETTES[p].map(([pos, color]) => ({ pos, color }));

export const THERMAL_DEFAULTS = {
  palette: 'crowd', stops: stopsOf('crowd'), reverse: false,
  heatSource: 'bright', coldPoint: 18, hotPoint: 88, contrast: 15, smoothing: 30, halo: 55, haloRadius: 34,
  grain: 50, grainSize: 1.3, posterize: 0, filmGrain: 18,
  boxes: true, boxThreshold: 70, boxMin: 2, boxMax: 8, boxPad: 10, boxColor: '#e9ee5c', boxWidth: 1.8, boxGlow: 45, labels: true, labelText: 'PERSON',
  scanLines: 2, scanAngle: -28, scanColor: '#e9ee5c',
  animate: false, loopDur: 4, flicker: 35, seed: 1,
};

export const THERMAL_LOOKS = [
  ['crowd', 'Crowd Thermal', { palette: 'crowd', stops: stopsOf('crowd'), heatSource: 'bright', halo: 55, grain: 50, boxes: true, scanLines: 2, posterize: 0 }],
  ['ironbow', 'Ironbow', { palette: 'ironbow', stops: stopsOf('ironbow'), heatSource: 'bright', halo: 35, grain: 30, boxes: false, scanLines: 0, posterize: 0 }],
  ['rainbow', 'Rainbow Heatmap', { palette: 'rainbow', stops: stopsOf('rainbow'), heatSource: 'bright', halo: 25, grain: 20, smoothing: 55, boxes: false, scanLines: 0, posterize: 10 }],
  ['whitehot', 'White Hot', { palette: 'whitehot', stops: stopsOf('whitehot'), heatSource: 'bright', halo: 40, grain: 45, boxes: true, scanLines: 0, posterize: 0, boxColor: '#ffffff' }],
  ['night', 'Night Vision', { palette: 'night', stops: stopsOf('night'), heatSource: 'bright', halo: 30, grain: 60, filmGrain: 30, boxes: false, scanLines: 0, posterize: 0 }],
  ['arctic', 'Arctic', { palette: 'arctic', stops: stopsOf('arctic'), heatSource: 'bright', halo: 45, grain: 35, boxes: true, scanLines: 1, posterize: 0, boxColor: '#bfefff', scanColor: '#bfefff' }],
];
export const THERMAL_SECTIONS = {
  heat: ['heatSource', 'coldPoint', 'hotPoint', 'contrast', 'smoothing', 'halo', 'haloRadius', 'grain', 'grainSize', 'posterize', 'filmGrain'],
  palette: ['palette', 'stops', 'reverse'],
  boxes: ['boxes', 'boxThreshold', 'boxMin', 'boxMax', 'boxPad', 'boxColor', 'boxWidth', 'boxGlow', 'labels', 'labelText', 'scanLines', 'scanAngle', 'scanColor'],
  motion: ['animate', 'loopDur', 'flicker', 'seed'],
};

/* ---------- helpers ---------- */

const hex = (h) => [1, 3, 5].map((i) => parseInt(String(h).slice(i, i + 2), 16) || 0);
const rnd = (i, k) => { let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(k + 0x632be5ab, 0xc2b2ae35); h ^= h >>> 16; h = Math.imul(h, 0x7feb352d); h ^= h >>> 15; h = Math.imul(h, 0x846ca68b); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
const memo = (c, key, make) => (key == null ? make() : c(key, make));
export function boxBlur(F, W, H, r) { // three running-sum passes on a reduced copy for large radii
  if (!(r >= 0.6)) return F;
  const f = Math.max(1, Math.floor(r / 4)), w = Math.ceil(W / f), h = Math.ceil(H / f);
  let a = new Float32Array(w * h);
  if (f === 1) a.set(F);
  else { const c = new Float32Array(w * h); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = ((y / f) | 0) * w + ((x / f) | 0); a[k] += F[y * W + x]; c[k]++; } for (let k = 0; k < a.length; k++) a[k] /= c[k] || 1; }
  const t = new Float32Array(w * h), rad = Math.max(1, Math.round(r / f / 1.5)), d = 2 * rad + 1;
  for (let p = 0; p < 3; p++) {
    for (let y = 0; y < h; y++) { const o = y * w; let s = 0; for (let k = -rad; k <= rad; k++) s += a[o + clamp(k, 0, w - 1)]; for (let x = 0; x < w; x++) { t[o + x] = s / d; s += a[o + Math.min(w - 1, x + rad + 1)] - a[o + Math.max(0, x - rad)]; } }
    for (let x = 0; x < w; x++) { let s = 0; for (let k = -rad; k <= rad; k++) s += t[clamp(k, 0, h - 1) * w + x]; for (let y = 0; y < h; y++) { a[y * w + x] = s / d; s += t[Math.min(h - 1, y + rad + 1) * w + x] - t[Math.max(0, y - rad) * w + x]; } }
  }
  if (f === 1) return a;
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const gy = clamp((y + 0.5) / f - 0.5, 0, h - 1), y0 = Math.min(h - 2, Math.floor(gy)), fy = h < 2 ? 0 : gy - y0, Y0 = Math.max(0, y0);
    for (let x = 0; x < W; x++) {
      const gx = clamp((x + 0.5) / f - 0.5, 0, w - 1), x0 = Math.max(0, Math.min(w - 2, Math.floor(gx))), fx = w < 2 ? 0 : gx - x0, i = Y0 * w + x0;
      const A = a[i], B = a[i + (w > 1 ? 1 : 0)], C = a[i + (h > 1 ? w : 0)], D = a[i + (h > 1 ? w : 0) + (w > 1 ? 1 : 0)];
      out[y * W + x] = A + (B - A) * fx + (C - A) * fy + (A - B - C + D) * fx * fy;
    }
  }
  return out;
}
function paletteLut(G) {
  const st = [...G.stops].sort((a, b) => a.pos - b.pos).map((s) => [s.pos, hex(s.color)]), lut = new Uint8ClampedArray(1024 * 3);
  for (let i = 0; i < 1024; i++) {
    const t = G.reverse ? 1 - i / 1023 : i / 1023;
    let k = 0; while (k < st.length - 1 && st[k + 1][0] < t) k++;
    const a = st[k], b = st[Math.min(st.length - 1, k + 1)], f = t <= st[0][0] ? 0 : b[0] > a[0] ? clamp((t - a[0]) / (b[0] - a[0]), 0, 1) : 0;
    for (let c = 0; c < 3; c++) lut[i * 3 + c] = a[1][c] + (b[1][c] - a[1][c]) * f;
  }
  return lut;
}
let noiseTile = null;
const NT = 512, NM = 511;
const tile = () => noiseTile || (noiseTile = Float32Array.from({ length: NT * NT }, (_, i) => rnd(i, 7) + rnd(i, 8) - 1));

/* ---------- heat ---------- */

const heatCache = cache(3);
function heatMap(src, W, H, G, s, key) {
  return memo(heatCache, key, () => {
    const d = readSource(src, W, H, { black: 0, white: 255, mid: 1, invert: false }, false), n = W * H, L = new Float32Array(n), A = new Float32Array(n);
    for (let i = 0, q = 0; i < n; i++, q += 4) { L[i] = (0.2126 * d[q] + 0.7152 * d[q + 1] + 0.0722 * d[q + 2]) / 255; A[i] = d[q + 3] / 255; }
    let h = new Float32Array(n);
    if (G.heatSource === 'dark') for (let i = 0; i < n; i++) h[i] = 1 - L[i];
    else if (G.heatSource === 'mid') for (let i = 0; i < n; i++) h[i] = 1 - Math.abs(L[i] - 0.5) * 2;
    else if (G.heatSource === 'local') { const b = boxBlur(L, W, H, 60 * s); for (let i = 0; i < n; i++) h[i] = Math.min(1, Math.abs(L[i] - b[i]) * 3.2); }
    else h = L;
    h = boxBlur(h, W, H, (G.smoothing / 100) * 14 * s);
    // levels: cold and hot points, then an S-curve for contrast
    const lo = G.coldPoint / 100, hi = Math.max(lo + 0.01, G.hotPoint / 100), k = 1 + (G.contrast / 100) * 2.2;
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) { let v = clamp((h[i] - lo) / (hi - lo), 0, 1); v = clamp(0.5 + (v - 0.5) * k, 0, 1); out[i] = v * A[i]; }
    // halo: heat spreads into the surroundings, giving warm rims around hot shapes
    if (G.halo > 0) {
      const b = boxBlur(out, W, H, Math.max(1, G.haloRadius * s)), m = (G.halo / 100) * 1.15;
      for (let i = 0; i < n; i++) out[i] = Math.max(out[i], Math.min(0.62, b[i] * m));
    }
    return { heat: out, L };
  });
}

// Hot connected areas on a small copy of the heat map, as boxes in 0..1 frame units.
const boxCache = cache(3);
function findBoxes(heat, W, H, G, key) {
  return memo(boxCache, key, () => {
    const w = Math.min(220, W), h = Math.max(1, Math.round((w * H) / W)), small = new Float32Array(w * h), cnt = new Float32Array(w * h);
    for (let y = 0; y < H; y++) { const row = Math.min(h - 1, ((y * h) / H) | 0) * w; for (let x = 0; x < W; x++) { const k = row + Math.min(w - 1, ((x * w) / W) | 0); small[k] += heat[y * W + x]; cnt[k]++; } }
    for (let k = 0; k < small.length; k++) small[k] /= cnt[k] || 1;
    const th = G.boxThreshold / 100, seen = new Uint8Array(w * h), found = [], stack = [];
    for (let i = 0; i < w * h; i++) {
      if (seen[i] || small[i] < th) continue;
      let x0 = w, y0 = h, x1 = 0, y1 = 0, area = 0;
      stack.push(i); seen[i] = 1;
      while (stack.length) {
        const p = stack.pop(), x = p % w, y = (p / w) | 0;
        area++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (const q of [p - 1, p + 1, p - w, p + w]) {
          if (q < 0 || q >= w * h || seen[q] || small[q] < th) continue;
          if ((q === p - 1 && x === 0) || (q === p + 1 && x === w - 1)) continue;
          seen[q] = 1; stack.push(q);
        }
      }
      if (area / (w * h) >= G.boxMin / 1000) found.push({ x0: x0 / w, y0: y0 / h, x1: (x1 + 1) / w, y1: (y1 + 1) / h, area });
    }
    found.sort((a, b) => b.area - a.area);
    const pad = G.boxPad / 100;
    return found.slice(0, G.boxMax).map((b) => { const pw = (b.x1 - b.x0) * pad, ph = (b.y1 - b.y0) * pad; return { x0: Math.max(0, b.x0 - pw), y0: Math.max(0, b.y0 - ph), x1: Math.min(1, b.x1 + pw), y1: Math.min(1, b.y1 + ph) }; })
      .sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
  });
}

/* ---------- render ---------- */

export function thermalTimeline(S) { return S.animate ? { dur: Math.max(1, S.loopDur), loop: 'seamless', mirror: false } : null; }

export function renderThermal(ctx, W, H, src, G, { transparent = false, time = 0, frameKey = null, duration = 0 } = {}) {
  const s = W / REF, n = W * H, isVideo = duration > 0;
  const key = frameKey == null ? null : `${frameKey}|${W}x${H}|${['heatSource', 'coldPoint', 'hotPoint', 'contrast', 'smoothing', 'halo', 'haloRadius'].map((k) => G[k]).join('|')}`;
  const { heat } = heatMap(src, W, H, G, s, key);
  // the timeline: grain refreshes 12 times a second, in whole frames per loop so loops close
  const live = G.animate || isVideo, dur = Math.max(1, G.loopDur), frames = Math.max(1, Math.round(dur * 12));
  const gf = !live ? 0 : isVideo ? Math.floor(time * 12) : Math.floor((((time / dur) % 1 + 1) % 1) * frames) % frames;
  const ph = G.animate ? (((time / dur) % 1) + 1) % 1 : 0, fl = (G.flicker / 100) * (G.animate ? 1 : 0);
  const T = tile(), ox = Math.floor(rnd(gf, 11) * NT), oy = Math.floor(rnd(gf, 12) * NT), ox2 = Math.floor(rnd(gf, 13) * NT), oy2 = Math.floor(rnd(gf, 14) * NT);
  const gs = Math.max(0.5, G.grainSize * s), ga = (G.grain / 100) * 0.42, fg = (G.filmGrain / 100) * 40, post = G.posterize > 1 ? G.posterize : 0;
  const lut = paletteLut(G), img = ctx.createImageData(W, H), o = img.data, wob = 1 + fl * 0.05 * Math.sin(ph * Math.PI * 2 * 3);
  for (let y = 0, i = 0; y < H; y++) {
    const gy = ((y / gs) | 0) + oy;
    for (let x = 0; x < W; x++, i++) {
      let v = heat[i] * wob;
      // sensor grain: strongest where the heat is between cold and hot
      if (ga > 0) v += T[(gy & NM) * NT + ((((x / gs) | 0) + ox) & NM)] * ga * (0.35 + 2.6 * v * (1 - v));
      v = clamp(v, 0, 1);
      if (post) v = Math.round(v * post) / post;
      const m = ((v * 1023 + 0.5) | 0) * 3, q = i * 4, e = fg ? T[((y + oy2) & NM) * NT + ((x + ox2) & NM)] * fg : 0;
      o[q] = lut[m] + e; o[q + 1] = lut[m + 1] + e; o[q + 2] = lut[m + 2] + e; o[q + 3] = transparent ? Math.min(255, v * 400) : 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  overlays(ctx, W, H, heat, G, s, key, ph, fl);
}

function overlays(ctx, W, H, heat, G, s, key, ph, fl) {
  ctx.save();
  // laser scan lines: thin straight lines across the frame
  if (G.scanLines > 0) {
    const a = (G.scanAngle * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a), L = Math.hypot(W, H);
    ctx.strokeStyle = G.scanColor; ctx.lineWidth = Math.max(1, 1.4 * s); ctx.shadowColor = G.scanColor; ctx.shadowBlur = 6 * s;
    for (let k = 0; k < G.scanLines; k++) {
      const off = (0.08 + 0.07 * k + 0.03 * rnd(k, G.seed)) * H + Math.sin(ph * Math.PI * 2 + k) * fl * 12 * s;
      ctx.globalAlpha = 0.85 - k * 0.15;
      ctx.beginPath(); ctx.moveTo(-L * c, off - L * sn); ctx.lineTo(L * c, off + L * sn); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  if (G.boxes) {
    const boxes = findBoxes(heat, W, H, G, key == null ? null : `${key}|${G.boxThreshold}|${G.boxMin}|${G.boxMax}|${G.boxPad}`);
    const lw = Math.max(1, G.boxWidth * s), fs = Math.max(8, 15 * s);
    ctx.strokeStyle = G.boxColor; ctx.fillStyle = G.boxColor; ctx.lineWidth = lw; ctx.shadowColor = G.boxColor; ctx.shadowBlur = (G.boxGlow / 100) * 14 * s;
    ctx.font = `500 ${fs}px "JetBrains Mono", ui-monospace, monospace`; ctx.textBaseline = 'bottom';
    boxes.forEach((b, i) => {
      const j = fl * 4 * s, dx = Math.sin(ph * Math.PI * 2 + i * 1.7) * j, dy = Math.cos(ph * Math.PI * 2 + i * 2.3) * j;
      const x = Math.round(b.x0 * W + dx) + 0.5, y = Math.round(b.y0 * H + dy) + 0.5, w = Math.round((b.x1 - b.x0) * W), h = Math.round((b.y1 - b.y0) * H);
      ctx.strokeRect(x, y, w, h);
      if (G.labels) {
        const tag = `${G.labelText || 'PERSON'}_${String(i + 1).padStart(2, '0')}${rnd(i, G.seed) < 0.5 ? 'X' : 'Y'}${rnd(i, G.seed + 1) < 0.5 ? 'X' : 'Y'}`;
        ctx.fillText(tag, x + 2 * s, y - 3 * s);
      }
    });
  }
  ctx.restore();
}

// FROSTED SILHOUETTE: a figure behind frosted glass. Whatever touches the glass stays sharp;
// everything further back melts into haze.
//
// A sharpness map (0 = far behind the glass, 1 = pressed against it) decides, per pixel,
// how much blur and haze it gets. The map comes from the picture (darkest or brightest
// tones are treated as touching the glass) and from brush strokes painted on the preview:
// Paint Sharp brings areas forward, Paint Blur pushes them back. Blur is a blend between
// a few pre-blurred copies, so changing the map is cheap. Lengths are in reference units
// (frame width 1080).
import { REF, clamp, cache } from './engine.js';
import { readSource } from './fracture.js';
import { boxBlur } from './thermal.js';

export const FROST_DEFAULTS = {
  look: 'soft',
  // sharp areas: automatic from the picture, plus painted strokes
  sharpSource: 'dark', sharpLevel: 30, sharpRange: 14, sharpAuto: 85, feather: 40,
  strokes: [], brushSize: 7, brushStrength: 100, showMask: false,
  // glass
  blur: 48, contactBlur: 3, texture: 'smooth', pebble: 55, pebbleSize: 3, haze: 50, hazeColor: '#eeebe6',
  // tone
  mono: 35, tint: '#d9b9a6', tintAmt: 30, contact: 35, brightness: 0, contrast: 0, vignette: 0, grain: 10,
  // motion
  motion: 'none', motionAmt: 50, loopDur: 4,
};

export const FROST_LOOKS = [
  ['soft', 'Soft Frosted', { look: 'soft', blur: 48, contactBlur: 3, texture: 'smooth', haze: 50, hazeColor: '#eeebe6', mono: 35, tint: '#d9b9a6', tintAmt: 30, contact: 35, vignette: 0, grain: 10 }],
  ['pebbled', 'Pebbled Glass', { look: 'pebbled', blur: 34, contactBlur: 4, texture: 'pebbled', pebble: 65, pebbleSize: 3, haze: 45, hazeColor: '#ececec', mono: 100, tintAmt: 0, contact: 45, vignette: 0, grain: 8 }],
  ['mist', 'White Mist', { look: 'mist', blur: 72, contactBlur: 2, texture: 'smooth', haze: 72, hazeColor: '#e9e9e9', mono: 100, tintAmt: 0, contact: 80, vignette: 35, grain: 6 }],
  ['amber', 'Amber Glow', { look: 'amber', blur: 50, contactBlur: 3, texture: 'smooth', haze: 45, hazeColor: '#f6d9a8', mono: 60, tint: '#ffb066', tintAmt: 45, contact: 40, vignette: 25, grain: 12 }],
  ['cold', 'Cold Glass', { look: 'cold', blur: 44, contactBlur: 3, texture: 'pebbled', pebble: 30, pebbleSize: 2, haze: 50, hazeColor: '#dfeaf2', mono: 80, tint: '#9cc4e4', tintAmt: 40, contact: 45, vignette: 10, grain: 8 }],
];
export const FROST_SECTIONS = {
  sharp: ['sharpSource', 'sharpLevel', 'sharpRange', 'sharpAuto', 'feather'],
  glass: ['blur', 'contactBlur', 'texture', 'pebble', 'pebbleSize', 'haze', 'hazeColor'],
  tone: ['mono', 'tint', 'tintAmt', 'contact', 'brightness', 'contrast', 'vignette', 'grain'],
  motion: ['motion', 'motionAmt', 'loopDur'],
};

export function frostTimeline(S) { return S.motion && S.motion !== 'none' ? { dur: Math.max(1, S.loopDur), loop: 'seamless', mirror: false } : null; }

/* ---------- helpers ---------- */

const hex = (h) => [1, 3, 5].map((i) => (parseInt(String(h).slice(i, i + 2), 16) || 0) / 255);
const rnd = (i, k) => { let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(k + 0x632be5ab, 0xc2b2ae35); h ^= h >>> 16; h = Math.imul(h, 0x7feb352d); h ^= h >>> 15; h = Math.imul(h, 0x846ca68b); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
const memo = (c, key, make) => (key == null ? make() : c(key, make));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a || 1e-6), 0, 1); return t * t * (3 - 2 * t); };

// Blurred copies of the picture at a few radii (level 0 is the picture itself).
export const LEVELS = [0, 0.1, 0.25, 0.5, 1];
const levelCache = cache(2);
function levels(src, W, H, maxR, key) {
  return memo(levelCache, key, () => {
    const d = readSource(src, W, H, { black: 0, white: 255, mid: 1, invert: false }, false), n = W * H;
    const ch = [0, 1, 2].map((c) => { const a = new Float32Array(n); for (let i = 0, q = c; i < n; i++, q += 4) a[i] = d[q] / 255; return a; });
    return LEVELS.map((f) => (f === 0 || maxR * f < 0.6 ? ch : ch.map((a) => boxBlur(a, W, H, maxR * f))));
  });
}

// Pebbled glass: a tileable bump map. Its slopes bend the view and catch a little light.
const NT = 256, NM = 255;
const bumpCache = cache(3);
function bumps(size) {
  return bumpCache(`b${size}`, () => {
    let a = Float32Array.from({ length: NT * NT }, (_, i) => rnd(i, 21) - 0.5);
    const r = Math.max(1, Math.round(size)), t = new Float32Array(NT * NT);
    for (let p = 0; p < 2; p++) { // wrapping box blur keeps the tile seamless
      for (let y = 0; y < NT; y++) for (let x = 0; x < NT; x++) { let s = 0; for (let k = -r; k <= r; k++) s += a[y * NT + ((x + k) & NM)]; t[y * NT + x] = s; }
      for (let y = 0; y < NT; y++) for (let x = 0; x < NT; x++) { let s = 0; for (let k = -r; k <= r; k++) s += t[((y + k) & NM) * NT + x]; a[y * NT + x] = s; }
    }
    const gx = new Float32Array(NT * NT), gy = new Float32Array(NT * NT);
    let sum = 0;
    for (let y = 0; y < NT; y++) for (let x = 0; x < NT; x++) {
      const i = y * NT + x;
      gx[i] = a[y * NT + ((x + 1) & NM)] - a[y * NT + ((x - 1) & NM)];
      gy[i] = a[((y + 1) & NM) * NT + x] - a[((y - 1) & NM) * NT + x];
      sum += gx[i] * gx[i] + gy[i] * gy[i];
    }
    const k = 1 / Math.sqrt(sum / (NT * NT) / 2 || 1);
    for (let i = 0; i < gx.length; i++) { gx[i] *= k; gy[i] *= k; }
    return { gx, gy };
  });
}

// Painted strokes as a change per pixel: +1 sharp, -1 blurred, 0 untouched. Later strokes
// paint over earlier ones.
let sc, sx;
export function strokeField(strokes, W, H) {
  if (!sc) { sc = document.createElement('canvas'); sx = sc.getContext('2d', { willReadFrequently: true }); }
  if (sc.width !== W || sc.height !== H) { sc.width = W; sc.height = H; }
  sx.globalAlpha = 1; sx.fillStyle = 'rgb(128,128,128)'; sx.fillRect(0, 0, W, H);
  sx.lineCap = sx.lineJoin = 'round';
  for (const st of strokes) {
    const c = st.m > 0 ? '#fff' : '#000', w = Math.max(1, (st.r / 100) * W);
    sx.globalAlpha = clamp(st.a ?? 1, 0, 1); sx.strokeStyle = c; sx.fillStyle = c; sx.lineWidth = w;
    if (st.p.length === 1) { sx.beginPath(); sx.arc(st.p[0][0] * W, st.p[0][1] * H, w / 2, 0, 7); sx.fill(); continue; }
    sx.beginPath(); st.p.forEach(([x, y], i) => (i ? sx.lineTo(x * W, y * H) : sx.moveTo(x * W, y * H))); sx.stroke();
  }
  const d = sx.getImageData(0, 0, W, H).data, f = new Float32Array(W * H);
  for (let i = 0; i < f.length; i++) f[i] = (d[i * 4] - 128) / 127;
  if (W * H > 5e6) sc.width = sc.height = 1;
  return f;
}

// The sharpness map, 0..1.
const mapCache = cache(3);
function sharpMap(lv, W, H, G, s, key) {
  return memo(mapCache, key, () => {
    const n = W * H, D = new Float32Array(n), [R, Gc, B] = lv[1];
    const lo = G.sharpLevel / 100, rg = Math.max(0.01, G.sharpRange / 100), amt = G.sharpAuto / 100;
    if (G.sharpSource !== 'none' && amt > 0) {
      for (let i = 0; i < n; i++) {
        const L = 0.2126 * R[i] + 0.7152 * Gc[i] + 0.0722 * B[i];
        D[i] = amt * (G.sharpSource === 'dark' ? 1 - smooth(lo - rg, lo + rg, L) : smooth(1 - lo - rg, 1 - lo + rg, L));
      }
    }
    if (G.strokes && G.strokes.length) {
      const P = strokeField(G.strokes, W, H);
      for (let i = 0; i < n; i++) { const p = P[i]; if (p > 0) D[i] += (1 - D[i]) * p; else if (p < 0) D[i] *= 1 + p; }
    }
    const r = (G.feather / 100) * 40 * s;
    return r >= 0.6 ? boxBlur(D, W, H, r) : D;
  });
}

let noiseTile = null;
const tile = () => noiseTile || (noiseTile = Float32Array.from({ length: 512 * 512 }, (_, i) => rnd(i, 7) + rnd(i, 8) - 1));

/* ---------- render ---------- */

export function renderFrost(ctx, W, H, src, G, { transparent = false, time = 0, frameKey = null, duration = 0, preview = false } = {}) {
  const s = W / REF, n = W * H, maxR = Math.max(1, G.blur * s);
  const kLv = frameKey == null ? null : `${frameKey}|${W}x${H}|${maxR.toFixed(2)}`;
  const lv = levels(src, W, H, maxR, kLv);
  const kMap = kLv == null ? null : `${kLv}|${['sharpSource', 'sharpLevel', 'sharpRange', 'sharpAuto', 'feather'].map((k) => G[k]).join('|')}|${JSON.stringify(G.strokes || [])}`;
  const D = sharpMap(lv, W, H, G, s, kMap);

  // motion: the fog breathes, the figure presses against the glass and pulls back, or the
  // glass slides past. Every one is a full cycle per loop, so loops close.
  const moving = G.motion && G.motion !== 'none', dur = Math.max(1, G.loopDur);
  const ph = moving ? (((time / dur) % 1) + 1) % 1 : 0, wave = 0.5 - 0.5 * Math.cos(ph * Math.PI * 2), ma = G.motionAmt / 100;
  const breathe = G.motion === 'breathe' ? 1 - ma * 0.45 * wave : 1, press = G.motion === 'press' ? ma : 0;
  const drift = G.motion === 'drift' ? Math.round(ph * NT) : 0;

  const cb = clamp(G.contactBlur / Math.max(1, G.blur), 0, 1), hz = G.haze / 100, [hr, hg, hb] = hex(G.hazeColor);
  const mono = G.mono / 100, ta = G.tintAmt / 100, [tr, tg, tb] = hex(G.tint), con = G.contact / 100;
  const bri = G.brightness / 100 * 0.4, ctr = 1 + G.contrast / 100, vig = G.vignette / 100, gr = (G.grain / 100) * 0.09;
  const peb = G.texture === 'pebbled' ? G.pebble / 100 : 0, bm = peb ? bumps(G.pebbleSize) : null, pScale = 1 / Math.max(0.3, s), pAmp = peb * 7 * s;
  const T = gr ? tile() : null, gf = duration > 0 ? Math.floor(time * 12) : moving ? Math.floor(ph * Math.round(dur * 12)) : 0, ox = Math.floor(rnd(gf, 3) * 512), oy = Math.floor(rnd(gf, 4) * 512);
  const top = LEVELS.length - 1, img = ctx.createImageData(W, H), o = img.data, cx = W / 2, cy = H / 2, vr = 1 / Math.hypot(cx, cy);

  for (let y = 0, i = 0; y < H; y++) {
    const by = (((y * pScale) | 0) & NM) * NT;
    for (let x = 0; x < W; x++, i++) {
      let d = D[i];
      if (press) d *= 1 - press * (1 - wave);
      // blur amount 0..1 of the largest blur, then the two copies on either side of it
      const b = (cb + (1 - cb) * (1 - d)) * breathe;
      let sxp = x, syp = y, shade = 0;
      if (peb) {
        const t = by + ((((x * pScale) | 0) + drift) & NM), w = 0.35 + 0.65 * (1 - d);
        sxp = clamp(Math.round(x + bm.gx[t] * pAmp * w), 0, W - 1); syp = clamp(Math.round(y + bm.gy[t] * pAmp * w), 0, H - 1);
        shade = (bm.gx[t] - bm.gy[t]) * 0.035 * peb;
      }
      const j = syp * W + sxp;
      let k = 0; while (k < top - 1 && LEVELS[k + 1] < b) k++;
      const f = clamp((b - LEVELS[k]) / (LEVELS[k + 1] - LEVELS[k]), 0, 1), A = lv[k], Bv = lv[k + 1];
      let r = A[0][j] + (Bv[0][j] - A[0][j]) * f, g = A[1][j] + (Bv[1][j] - A[1][j]) * f, bl = A[2][j] + (Bv[2][j] - A[2][j]) * f;
      // what touches the glass gets deeper and crisper; the rest fades into the haze
      if (con > 0 && d > 0) { const c = 1 + con * d * 1.1, dk = 1 - con * d * 0.22; r = (0.5 + (r - 0.5) * c) * dk; g = (0.5 + (g - 0.5) * c) * dk; bl = (0.5 + (bl - 0.5) * c) * dk; }
      const h = hz * 0.88 * Math.pow(1 - d, 0.9) * (2 - breathe);
      r += (hr - r) * h; g += (hg - g) * h; bl += (hb - bl) * h;
      if (mono > 0) { const L = 0.2126 * r + 0.7152 * g + 0.0722 * bl; r += (L - r) * mono; g += (L - g) * mono; bl += (L - bl) * mono; }
      if (ta > 0) { r *= 1 + (tr - 1) * ta; g *= 1 + (tg - 1) * ta; bl *= 1 + (tb - 1) * ta; }
      r = (r - 0.5) * ctr + 0.5 + bri + shade; g = (g - 0.5) * ctr + 0.5 + bri + shade; bl = (bl - 0.5) * ctr + 0.5 + bri + shade;
      if (vig > 0) { const v = 1 - vig * 0.6 * smooth(0.35, 1.05, Math.hypot(x - cx, y - cy) * vr); r *= v; g *= v; bl *= v; }
      if (gr) { const e = T[((y + oy) & 511) * 512 + ((x + ox) & 511)] * gr; r += e; g += e; bl += e; }
      if (preview && G.showMask) { const m = d * 0.6; r += (1 - r) * m; g *= 1 - m; bl *= 1 - m; }
      const q = i * 4;
      o[q] = r * 255; o[q + 1] = g * 255; o[q + 2] = bl * 255; o[q + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

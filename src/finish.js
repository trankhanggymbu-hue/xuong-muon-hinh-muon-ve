// FINISH: the shared last steps for Pixel Stretch, VHS, Photocopy and Symbol Grid.
// tone and colour -> glow -> blend with the original picture -> grain -> vignette.
import { REF, clamp } from './engine.js';
import { readSource } from './fracture.js';
import { boxBlur } from './thermal.js';
import { color, grain, rnd } from './datamosh.js';

export const FINISH_DEFAULTS = {
  blend: 'normal', mix: 100, glow: 0, glowSize: 30, glowFrom: 55,
  colorMode: 'original', dark: '#14061f', light: '#ffe9d2', duoMix: 100, hue: 0, saturation: 0, contrast: 0, brightness: 0, rgbSplit: 0,
  grain: 0, grainSize: 1, colorNoise: 0, dust: 0, vignette: 0,
};
export const BLENDS = [['normal', 'Normal'], ['screen', 'Screen'], ['lighten', 'Lighten'], ['multiply', 'Multiply'], ['darken', 'Darken'], ['overlay', 'Overlay'], ['softlight', 'Soft Light'], ['color', 'Color'], ['luminosity', 'Luminosity']];

// The picture over a flat backing (black unless given). Alpha is kept for transparent export.
export function load(src, W, H, under = 0) {
  const d = readSource(src, W, H, { black: 0, white: 255, mid: 1, invert: false }, false);
  for (let i = 3; i < d.length; i += 4) if (d[i] < 255) { const a = d[i] / 255; d[i - 3] = under + (d[i - 3] - under) * a; d[i - 2] = under + (d[i - 2] - under) * a; d[i - 1] = under + (d[i - 1] - under) * a; }
  return d;
}

// Loop clock: ph runs 0..1 through the loop, step changes `rate` times a second and wraps with it.
export function clock(G, time, duration, rate) {
  const moving = G.motion !== 'none', dur = Math.max(1, G.loopDur), ph = moving ? (((time / dur) % 1) + 1) % 1 : 0;
  const n = Math.max(1, Math.round(dur * rate));
  return { ph, moving, step: !moving ? 0 : duration > 0 ? Math.floor(time * rate + 1e-4) : Math.floor(ph * n + 1e-4) % n };
}
export const loopOf = (S) => (S.motion !== 'none' ? { dur: Math.max(1, S.loopDur), loop: 'seamless', mirror: false } : null);

const lum = (r, g, b) => 0.3 * r + 0.59 * g + 0.11 * b;
// give colour (r, g, b) the brightness l, pulled back into range without changing its hue
function withLum(r, g, b, l, out) {
  const k = l - lum(r, g, b); r += k; g += k; b += k;
  const lo = Math.min(r, g, b), hi = Math.max(r, g, b);
  if (lo < 0) { const f = l / (l - lo); r = l + (r - l) * f; g = l + (g - l) * f; b = l + (b - l) * f; }
  if (hi > 255) { const f = (255 - l) / (hi - l); r = l + (r - l) * f; g = l + (g - l) * f; b = l + (b - l) * f; }
  out[0] = r; out[1] = g; out[2] = b;
}
const MODES = {
  screen: (b, t) => 255 - ((255 - b) * (255 - t)) / 255, lighten: Math.max, multiply: (b, t) => (b * t) / 255, darken: Math.min,
  overlay: (b, t) => (b < 128 ? (2 * b * t) / 255 : 255 - (2 * (255 - b) * (255 - t)) / 255),
  softlight: (b, t) => { const x = b / 255, y = t / 255, D = x <= 0.25 ? ((16 * x - 12) * x + 4) * x : Math.sqrt(x); return 255 * (y <= 0.5 ? x - (1 - 2 * y) * x * (1 - x) : x + (2 * y - 1) * (D - x)); },
};

export function bloom(o, W, H, s, amount, size, from) {
  if (!(amount > 0)) return;
  // bright parts only, in light rather than pixel values, spread twice: a tight halo and a wide haze
  const n = W * H, th = from / 100, k = (amount / 100) * 1.5, r = (3 + (size / 100) * 75) * s;
  for (let c = 0; c < 3; c++) {
    const a = new Float32Array(n);
    for (let i = 0, q = 0; i < n; i++, q += 4) { const v = o[q + c] / 255, l = Math.max(o[q], o[q + 1], o[q + 2]) / 255, w = clamp((l - th) / (1.001 - th), 0, 1); a[i] = v * v * w * w * (3 - 2 * w); }
    const near = boxBlur(a, W, H, r * 0.3), far = boxBlur(a, W, H, r);
    for (let i = 0, q = c; i < n; i++, q += 4) { const v = o[q] / 255, add = (near[i] * 0.45 + far[i] * 0.75) * k; o[q] = 255 * Math.sqrt(1 - (1 - v * v) * Math.exp(-add)); } // rolls off softly, so highlights never clip
  }
}

// only: where the effect applies (0..1 per pixel); elsewhere the blend mode leaves the picture alone
export function finish(o, d, W, H, G, step, only = null) {
  const s = W / REF, mix = G.mix / 100, K = 4243 + step * 131;
  color(o, W, H, G, s);
  bloom(o, W, H, s, G.glow, G.glowSize, G.glowFrom);
  if (G.blend !== 'normal' || mix < 1) {
    const f = MODES[G.blend], t = [0, 0, 0];
    for (let q = 0; q < o.length; q += 4) {
      if (only && !only[q >> 2]) continue;
      if (f) { t[0] = f(d[q], o[q]); t[1] = f(d[q + 1], o[q + 1]); t[2] = f(d[q + 2], o[q + 2]); }
      else if (G.blend === 'color') withLum(o[q], o[q + 1], o[q + 2], lum(d[q], d[q + 1], d[q + 2]), t);
      else if (G.blend === 'luminosity') withLum(d[q], d[q + 1], d[q + 2], lum(o[q], o[q + 1], o[q + 2]), t);
      else { t[0] = o[q]; t[1] = o[q + 1]; t[2] = o[q + 2]; }
      o[q] = d[q] + (t[0] - d[q]) * mix; o[q + 1] = d[q + 1] + (t[1] - d[q + 1]) * mix; o[q + 2] = d[q + 2] + (t[2] - d[q + 2]) * mix;
    }
  }
  grain(o, W, H, G, s, step, K);
  if (G.vignette > 0) {
    const v = G.vignette / 100;
    for (let y = 0, q = 0; y < H; y++) { const dy = (y / H - 0.5) * 2; for (let x = 0; x < W; x++, q += 4) { const dx = (x / W - 0.5) * 2, r = Math.max(0, dx * dx + dy * dy - 0.35), k = 1 / (1 + v * r * r * 1.6); o[q] *= k; o[q + 1] *= k; o[q + 2] *= k; } }
  }
}
export { rnd };
export const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(String(h).slice(i, i + 2), 16) || 0);
export const sm = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

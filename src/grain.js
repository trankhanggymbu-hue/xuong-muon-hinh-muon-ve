// GRAIN FIELD: two ways of turning a picture into grain, blended by Analog / Particle Mix.
//
// Analog: the continuous image goes through a simulated amplifier (gain with a soft
// shoulder), a film response, optical softness, highlight diffusion and halation, then
// gets spatially correlated luminance noise. Particles: the image is rebuilt from
// thousands of separate marks placed by luminance (stipple), by dithering a grid, or as a
// projected point cloud; marks can scatter past the silhouette and move over time.
// Both layers are "ink" laid over a background: out = background * (1 - c) + ink * c.
// Lengths are in reference units (frame width 1080), so a 4000 px export has the same
// grain and particle density, relative to the frame, as the preview.
import { REF, clamp, cache } from './engine.js';
import { readSource } from './fracture.js';

/* ---------- settings ---------- */

export const KEYABLE = [['gain', 'Signal Gain'], ['noise', 'Noise Intensity'], ['grainSize', 'Grain Size'], ['density', 'Particle Density'], ['pSize', 'Particle Size'],
  ['diffAmount', 'Diffusion'], ['bloomInt', 'Bloom Intensity'], ['scatterDist', 'Scatter Distance'], ['motionInt', 'Motion Intensity'], ['evapProg', 'Evaporation Progress']];

export const GRAIN_BASE = {
  mix: 50, effectMix: 100,
  // analog signal
  gain: 6, exposure: 0, noise: 45, grainSize: 1, roughness: 30, grainContrast: 40, clustering: 15, blackLift: 5,
  shadowNoise: 80, midNoise: 60, highNoise: 35, rolloff: 40, softness: 10, hDiffusion: 10, halation: 0, halRadius: 40,
  stability: 100, monoAmt: 0, response: 'hybrid', film: 'linear', halColor: '#ffffff', filmCurve: [[0, 0], [1, 1]],
  // particles
  method: 'stipple', pSize: 1.2, density: 75, pOpacity: 90, spacing: 20, sizeVar: 30, opVar: 25, pSoft: 30, pCluster: 0, detail: 60, seed: 1,
  shape: 'circle', glyph: '+', dist: 'blue', invertLum: false, ditherType: 'blue', depth: 45, perspective: 35, viewAngle: 0, tilt: 0,
  // wave lines
  lineDir: 'patch', lineAngle: 0, patchScale: 50, bend: 35, lineSpacing: 6, lineWidth: 1.6, lineLength: 24, waveAmp: 1.6, waveLen: 9, zigzag: 45, irregular: 50, breakup: 35, underlay: 45, underlayBlur: 18,
  // tone
  brightness: 0, contrast: 0, gamma: 1, blackPoint: 0, whitePoint: 255, threshold: 50, shadowDensity: 100, midDensity: 100, highDensity: 100, sensitivity: 50, invert: false,
  toneCurve: [[0, 0], [1, 1]], densityCurve: [[0, 0], [1, 1]],
  // diffusion
  diffAmount: 0, diffRadius: 40, edgeScatter: 0, scatterDist: 40, scatterDensity: 50, dirMode: 'all', direction: 90, dirBias: 60, turbulence: 20, noiseScale: 40, falloff: 50,
  dissolve: 0, dissolveSoft: 40, origin: { x: 0.5, y: 0.55 },
  // light and bloom
  bloomMode: 'soft', bloomInt: 0, bloomRadius: 50, bloomThresh: 65, bloomSoft: 30, bloomGrain: 60, bloomPSize: 1, glowFalloff: 50, highlight: 0, lightDiff: 0, ambient: 0, bloomColor: '#ffffff', bloomAlpha: true,
  // background
  bgMode: 'solid', bgColor: '#181818', bgColor2: '#050505', bgGrain: 0, bgGrainSize: 1, bgGrainContrast: 50, bgGrainOpacity: 100, vignette: 0, vignetteSoft: 50, bgBlur: 0,
  // colour
  colorMode: 'mono', particleColor: '#e5e5e5', shadowColor: '#0d0d0d', midColor: '#7d7d7d', highColor: '#f2f2f2',
  stops: [{ pos: 0, color: '#0b0b0b' }, { pos: 0.55, color: '#8c8c8c' }, { pos: 1, color: '#f4f4f4' }], gradientStrength: 100,
  hue: 0, saturation: 0, temperature: 0, colorVar: 0, colorMix: 100,
  // mask
  spill: true,
  // combine: refraction and glitch layers, before or after the grain
  fxRefract: false, fxRefractMode: 'fluted', fxRefractAmt: 70, fxRefractScale: 100, fxGlitch: false, fxGlitchAmt: 50, fxGlitchAnim: true, fxOrder: 'before',
  // motion
  motion: 'none', motionInt: 30, dur: 6, speed: 1, phaseOff: 0, easing: 'inout', loopOut: 'seamless', motionSeed: 1, grainLive: true,
  mDir: 90, mDist: 40, randomness: 30, mSoft: 50,
  expand: 25, freq: 1, densVar: 20,
  flowStrength: 40, flowScale: 40, swirl: 30, evolve: 1,
  flickAmt: 45, flickSpeed: 3, brightVar: 40, persistence: 40,
  evapProg: 70, dissolveSpeed: 50, lifetime: 50, evapDist: 140, evapTurb: 30, fadeOut: 60,
  attract: 60, attractRadius: 160, assembly: 50, overshoot: 25, damping: 50,
  evoSpeed: 1, correlation: 30, grainPersist: 15, fluctuation: 15, expFlicker: 8, refresh: 24, jitter: 0, weave: 0, grainOnly: true,
  keys: {},
};

// Seven looks. Each keeps every setting of its own, so switching looks never loses edits.
export const LOOKS = [
  ['stipple', 'Fine Stipple', { mix: 100, method: 'stipple', pSize: 0.9, density: 92, pOpacity: 100, spacing: 0, sizeVar: 20, opVar: 10, pSoft: 15, dist: 'blue', detail: 85,
    colorMode: 'mono', particleColor: '#121110', bgColor: '#f3efe6', contrast: 15, diffAmount: 0, sensitivity: 55, shadowDensity: 80 }],
  ['dither', 'Noise Dither', { mix: 100, method: 'dither', ditherType: 'blue', pSize: 1.6, spacing: 0, sizeVar: 0, opVar: 0, pSoft: 0, pOpacity: 100, shape: 'square', density: 100,
    colorMode: 'mono', particleColor: '#0e0e0e', bgColor: '#f1f0ea', contrast: 35, threshold: 50, detail: 100, bgGrain: 18, bgGrainSize: 1.4 }],
  ['bloom', 'Grainy Bloom', { mix: 0, gain: 4, noise: 30, grainSize: 0.9, roughness: 25, hDiffusion: 30, halation: 20, halRadius: 60, rolloff: 55, blackLift: 4,
    bloomMode: 'grainy', bloomInt: 75, bloomRadius: 70, bloomThresh: 55, bloomSoft: 35, bloomGrain: 70, bloomPSize: 1.1, glowFalloff: 45, lightDiff: 30, ambient: 10,
    colorMode: 'original', bgColor: '#0a0a0a' }],
  ['cloud', 'Point Cloud', { mix: 100, method: 'cloud', pSize: 1.8, spacing: 45, density: 100, pOpacity: 95, sizeVar: 10, opVar: 15, pSoft: 20, depth: 55, perspective: 40, viewAngle: 22, tilt: 12,
    colorMode: 'mono', particleColor: '#d6ecff', bgColor: '#05070a', contrast: 10, bgGrain: 6 }],
  ['dust', 'Dust Field', { mix: 92, method: 'stipple', dist: 'cluster', shape: 'dust', pSize: 1.6, density: 80, sizeVar: 75, opVar: 45, pSoft: 45, spacing: 22, pCluster: 15, detail: 55,
    diffAmount: 40, diffRadius: 70, edgeScatter: 55, scatterDist: 120, scatterDensity: 50, dirMode: 'right', direction: 0, dirBias: 50, turbulence: 55, noiseScale: 45, falloff: 70,
    bloomInt: 15, bloomRadius: 40, colorMode: 'mono', particleColor: '#efe6d6', bgColor: '#0e0d0c', bgGrain: 10, vignette: 30,
    noise: 25, gain: 3, motion: 'turbulence', motionInt: 35, dur: 6, flowStrength: 45, flowScale: 50 }],
  ['analog', 'Analog High-Gain Fine', { mix: 20, gain: 12, noise: 75, grainSize: 0.8, roughness: 35, grainContrast: 45, clustering: 20, blackLift: 10, contrast: 25,
    hDiffusion: 25, softness: 22, halation: 12, halRadius: 45, monoAmt: 100, response: 'hybrid', film: 'soft', rolloff: 80, shadowNoise: 90, midNoise: 80, highNoise: 75,
    pSize: 0.8, density: 80, spacing: 15, dist: 'stochastic', edgeScatter: 15, scatterDist: 25,
    colorMode: 'original', bgColor: '#181818', motion: 'noise', motionInt: 15, dur: 4, loopOut: 'seamless', refresh: 24 }],
  ['signal', 'Signal Lines', { mix: 100, method: 'waves', lineDir: 'contour', bend: 35, patchScale: 55, lineSpacing: 10, lineWidth: 3.4, lineLength: 30, waveAmp: 4, waveLen: 13, zigzag: 75, irregular: 60, breakup: 35,
    underlay: 55, underlayBlur: 18, density: 95, pOpacity: 100, contrast: 20, sensitivity: 50, colorMode: 'mono', particleColor: '#ffffff', bgColor: '#000000', bloomInt: 0, bgGrain: 0, vignette: 0 }],
  ['ghost', 'Ghost Light', { mix: 90, shape: 'circle', pSize: 1.1, density: 85, sizeVar: 35, pOpacity: 90, opVar: 30, spacing: 12, dist: 'stochastic', detail: 55, sensitivity: 58,
    edgeScatter: 30, scatterDist: 60, scatterDensity: 55, dirMode: 'up', dirBias: 35, turbulence: 30, falloff: 55, diffAmount: 35, diffRadius: 55,
    bloomMode: 'grainy', bloomInt: 30, bloomRadius: 65, bloomThresh: 65, bloomGrain: 75, bloomPSize: 1,
    gain: 6, noise: 40, grainSize: 0.9, blackLift: 3, contrast: 12,
    bgGrain: 12, bgGrainSize: 0.9, bgColor: '#181818', particleColor: '#e5e5e5', colorMode: 'mono', vignette: 25,
    motion: 'drift', mDir: 90, motionInt: 12, dur: 6, mDist: 40 }],
];
export const GRAIN_LOOKS = Object.fromEntries(LOOKS.map(([id, , v]) => [id, { ...GRAIN_BASE, ...v }]));

export const GRAIN_SECTIONS = {
  analog: ['gain', 'exposure', 'noise', 'grainSize', 'roughness', 'grainContrast', 'clustering', 'blackLift', 'shadowNoise', 'midNoise', 'highNoise', 'rolloff', 'softness', 'hDiffusion',
    'halation', 'halRadius', 'stability', 'monoAmt', 'response', 'film', 'halColor', 'filmCurve'],
  particles: ['method', 'pSize', 'density', 'pOpacity', 'spacing', 'sizeVar', 'opVar', 'pSoft', 'pCluster', 'detail', 'seed', 'shape', 'glyph', 'dist', 'invertLum', 'ditherType',
    'depth', 'perspective', 'viewAngle', 'tilt', 'lineDir', 'lineAngle', 'patchScale', 'bend', 'lineSpacing', 'lineWidth', 'lineLength', 'waveAmp', 'waveLen', 'zigzag', 'irregular', 'breakup', 'underlay', 'underlayBlur', 'mix', 'effectMix'],
  tone: ['brightness', 'contrast', 'gamma', 'blackPoint', 'whitePoint', 'threshold', 'shadowDensity', 'midDensity', 'highDensity', 'sensitivity', 'invert', 'toneCurve', 'densityCurve'],
  diffusion: ['diffAmount', 'diffRadius', 'edgeScatter', 'scatterDist', 'scatterDensity', 'dirMode', 'direction', 'dirBias', 'turbulence', 'noiseScale', 'falloff', 'dissolve', 'dissolveSoft', 'origin'],
  bloom: ['bloomMode', 'bloomInt', 'bloomRadius', 'bloomThresh', 'bloomSoft', 'bloomGrain', 'bloomPSize', 'glowFalloff', 'highlight', 'lightDiff', 'ambient', 'bloomColor', 'bloomAlpha'],
  background: ['bgMode', 'bgColor', 'bgColor2', 'bgGrain', 'bgGrainSize', 'bgGrainContrast', 'bgGrainOpacity', 'vignette', 'vignetteSoft', 'bgBlur'],
  color: ['colorMode', 'particleColor', 'shadowColor', 'midColor', 'highColor', 'stops', 'gradientStrength', 'hue', 'saturation', 'temperature', 'colorVar', 'colorMix'],
  combine: ['fxRefract', 'fxRefractMode', 'fxRefractAmt', 'fxRefractScale', 'fxGlitch', 'fxGlitchAmt', 'fxGlitchAnim', 'fxOrder'],
  motion: ['motion', 'motionInt', 'dur', 'speed', 'phaseOff', 'easing', 'loopOut', 'motionSeed', 'grainLive', 'mDir', 'mDist', 'randomness', 'mSoft', 'expand', 'freq', 'densVar',
    'flowStrength', 'flowScale', 'swirl', 'evolve', 'flickAmt', 'flickSpeed', 'brightVar', 'persistence', 'evapProg', 'dissolveSpeed', 'lifetime', 'evapDist', 'evapTurb', 'fadeOut',
    'attract', 'attractRadius', 'assembly', 'overshoot', 'damping', 'evoSpeed', 'correlation', 'grainPersist', 'fluctuation', 'expFlicker', 'refresh', 'jitter', 'weave', 'grainOnly', 'keys'],
};

export const COLOR_SETS = [
  ['charcoal', 'White on Charcoal', { colorMode: 'mono', particleColor: '#e5e5e5', bgColor: '#181818', bgMode: 'solid' }],
  ['ivory', 'Black on Ivory', { colorMode: 'mono', particleColor: '#141210', bgColor: '#f3eee2', bgMode: 'solid' }],
  ['red', 'Red on Black', { colorMode: 'mono', particleColor: '#ff3b2a', bgColor: '#060505', bgMode: 'solid' }],
  ['cyan', 'Cyan on Black', { colorMode: 'mono', particleColor: '#4fe3ff', bgColor: '#03080a', bgMode: 'solid' }],
  ['sepia', 'Warm Sepia', { colorMode: 'tritone', shadowColor: '#1c130c', midColor: '#8b5d36', highColor: '#f4dfbb', bgColor: '#120c08', bgMode: 'solid' }],
  ['source', 'Original Image Colors', { colorMode: 'original', bgColor: '#0b0b0b', bgMode: 'solid', monoAmt: 0 }],
];

/* ---------- small helpers ---------- */

const hexRgb = (h) => [1, 3, 5].map((i) => (parseInt(String(h).slice(i, i + 2), 16) || 0) / 255);
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const EASE = { linear: (t) => t, in: (t) => t * t, out: (t) => 1 - (1 - t) ** 2, inout: (t) => t * t * (3 - 2 * t) };
const TAU = Math.PI * 2;
// Integer hash to 0..1, for particle IDs and seeds.
const rnd = (i, k) => {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(k + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 16; h = Math.imul(h, 0x7feb352d); h ^= h >>> 15; h = Math.imul(h, 0x846ca68b); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
};
const memo = (c, key, make) => (key == null ? make() : c(key, make));
const sig = (G, keys) => keys.map((k) => { const v = G[k]; return v && typeof v === 'object' ? JSON.stringify(v) : v; }).join('|');

// Monotone cubic through curve points, sampled to a table of n entries over 0..1.
export function curveLut(pts, n = 256) {
  const p = [...pts].sort((a, b) => a[0] - b[0]), out = new Float32Array(n);
  if (p.length < 2) { for (let i = 0; i < n; i++) out[i] = i / (n - 1); return out; }
  const m = p.length, d = [], t = [];
  for (let i = 0; i < m - 1; i++) d.push((p[i + 1][1] - p[i][1]) / Math.max(1e-6, p[i + 1][0] - p[i][0]));
  for (let i = 0; i < m; i++) t.push(i === 0 ? d[0] : i === m - 1 ? d[m - 2] : d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2);
  for (let i = 0; i < m - 1; i++) if (d[i] === 0) { t[i] = t[i + 1] = 0; } else {
    const a = t[i] / d[i], b = t[i + 1] / d[i], h = a * a + b * b;
    if (h > 9) { const k = 3 / Math.sqrt(h); t[i] = k * a * d[i]; t[i + 1] = k * b * d[i]; }
  }
  let k = 0;
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1);
    if (x <= p[0][0]) { out[i] = p[0][1]; continue; }
    if (x >= p[m - 1][0]) { out[i] = p[m - 1][1]; continue; }
    while (k < m - 2 && p[k + 1][0] < x) k++;
    const h = p[k + 1][0] - p[k][0], s = (x - p[k][0]) / h, s2 = s * s, s3 = s2 * s;
    out[i] = clamp((2 * s3 - 3 * s2 + 1) * p[k][1] + (s3 - 2 * s2 + s) * h * t[k] + (-2 * s3 + 3 * s2) * p[k + 1][1] + (s3 - s2) * h * t[k + 1], 0, 1);
  }
  return out;
}
const flat = (pts) => pts.length === 2 && pts[0][0] === 0 && pts[0][1] === 0 && pts[1][0] === 1 && pts[1][1] === 1;

/* ---------- keyframes and timing ---------- */

const hasKeys = (G) => !!G.keys && Object.values(G.keys).some((l) => l && l.length);
// Whether this look gives a still image a timeline, and how it loops.
export function grainTimeline(G) {
  if ((G.motion === 'none' && !hasKeys(G)) || G.loopOut === 'static') return null;
  return { dur: Math.max(0.5, G.dur), loop: G.loopOut, mirror: G.loopOut === 'pingpong' };
}
// Value of a keyframed setting at a time. Seamless loops wrap from the last key to the first.
export function keyValue(G, k, t) {
  const l = G.keys?.[k];
  if (!l || !l.length) return G[k];
  const K = [...l].sort((a, b) => a.t - b.t), d = Math.max(0.5, G.dur);
  if (K.length === 1) return K[0].v;
  const wrap = G.loopOut === 'seamless' || G.loopOut === 'cycle';
  let a, b, f;
  if (t <= K[0].t || t >= K[K.length - 1].t) {
    if (!wrap) return t <= K[0].t ? K[0].v : K[K.length - 1].v;
    a = K[K.length - 1]; b = K[0];
    const span = d - a.t + b.t, at = t >= a.t ? t - a.t : t + d - a.t;
    f = span > 0 ? at / span : 0;
  } else {
    let i = 0; while (i < K.length - 2 && K[i + 1].t <= t) i++;
    a = K[i]; b = K[i + 1]; f = (t - a.t) / Math.max(1e-6, b.t - a.t);
  }
  return a.v + (b.v - a.v) * (EASE[a.ease] || EASE.linear)(clamp(f, 0, 1));
}
const keyed = (G, t) => { if (!hasKeys(G)) return G; const o = { ...G }; for (const k in G.keys) if (G.keys[k]?.length) o[k] = keyValue(G, k, t); return o; };

// Loop position. f: periodic 0..1 for cyclic motions (Speed whole cycles per loop, so
// loops still close); p: one-way progress 0..1. raw: position in the loop for the grain.
function phase(G, t) {
  const d = Math.max(0.5, G.dur), e = EASE[G.easing] || EASE.inout, sp = Math.max(1, Math.round(G.speed)), raw = t / d + G.phaseOff / 100, f = ((raw % 1) + 1) % 1;
  const wrap = (v) => ((v % 1) + 1) % 1;
  if (G.loopOut === 'once') { const v = e(clamp(t / d + G.phaseOff / 100, 0, 1)); return { f: wrap(v * sp), p: v, raw: f }; }
  if (G.loopOut === 'pingpong') { const v = e(1 - Math.abs(2 * f - 1)); return { f: wrap(v * 0.5 * sp), p: v, raw: f }; }
  if (G.loopOut === 'cycle') { const v = e(f); return { f: wrap(v * sp), p: v, raw: f }; }
  const fs = wrap(f * sp);
  return { f: fs, p: 0.5 - 0.5 * Math.cos(TAU * fs), raw: f };
}

/* ---------- noise tiles ---------- */

const TN = 512, TM = TN - 1, LN = 256, LM = LN - 1;
const tiles = cache(10);
function whiteTile(seed) { // roughly Gaussian, unit variance, periodic
  return tiles(`w${seed}`, () => {
    const T = new Float32Array(TN * TN), k = seed * 5 + 1;
    for (let i = 0; i < T.length; i++) T[i] = (rnd(i, k) + rnd(i, k + 1) + rnd(i, k + 2) + rnd(i, k + 3) - 2) * 1.732;
    return T;
  });
}
function evenTile(seed) { // uniform 0..1
  return tiles(`u${seed}`, () => { const T = new Float32Array(TN * TN); for (let i = 0; i < T.length; i++) T[i] = rnd(i, seed * 7 + 3); return T; });
}
function fbmTile(seed) { // smooth periodic value noise, -1..1, features of about 1/8 tile
  return tiles(`f${seed}`, () => {
    const T = new Float32Array(LN * LN);
    let total = 0;
    for (const [cells, amp] of [[8, 1], [16, 0.5], [32, 0.25]]) {
      total += amp;
      const step = LN / cells, lat = (i, j) => rnd(((j % cells) + cells) % cells * 4096 + ((i % cells) + cells) % cells, seed * 31 + cells) * 2 - 1;
      for (let y = 0; y < LN; y++) {
        const gy = y / step, j = Math.floor(gy), fy = gy - j, sy = fy * fy * (3 - 2 * fy);
        for (let x = 0; x < LN; x++) {
          const gx = x / step, i = Math.floor(gx), fx = gx - i, sx = fx * fx * (3 - 2 * fx);
          const a = lat(i, j), b = lat(i + 1, j), c = lat(i, j + 1), dd = lat(i + 1, j + 1);
          T[y * LN + x] += amp * (a + (b - a) * sx + (c - a) * sy + (a - b - c + dd) * sx * sy);
        }
      }
    }
    for (let i = 0; i < T.length; i++) T[i] /= total * 0.6;
    return T;
  });
}
const sampleL = (T, x, y) => {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, i = x0 & LM, j = y0 & LM, i1 = (i + 1) & LM, j1 = (j + 1) & LM;
  const a = T[j * LN + i], b = T[j * LN + i1], c = T[j1 * LN + i], d = T[j1 * LN + i1];
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
};

// 64 x 64 blue-noise thresholds (void and cluster), made once when first needed.
let blue = null;
function blueTile() {
  if (blue) return blue;
  const N = 64, n = N * N, K = new Float32Array(n), E = new Float32Array(n), B = new Uint8Array(n), R = new Float32Array(n);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const dx = Math.min(x, N - x), dy = Math.min(y, N - y); K[y * N + x] = Math.exp(-(dx * dx + dy * dy) / (2 * 1.9 * 1.9)); }
  const add = (p, s) => { const px = p & 63, py = p >> 6; for (let y = 0; y < N; y++) { const ky = ((y - py) & 63) * N, ey = y * N; for (let x = 0; x < N; x++) E[ey + x] += s * K[ky + ((x - px) & 63)]; } };
  const tight = () => { let b = -1, v = -Infinity; for (let i = 0; i < n; i++) if (B[i] && E[i] > v) { v = E[i]; b = i; } return b; };
  const loose = () => { let b = -1, v = Infinity; for (let i = 0; i < n; i++) if (!B[i] && E[i] < v) { v = E[i]; b = i; } return b; };
  let ones = 0;
  for (let i = 0; i < n; i++) if (rnd(i, 77) < 0.1) { B[i] = 1; add(i, 1); ones++; }
  for (let it = 0; it < n; it++) { const t = tight(); B[t] = 0; add(t, -1); const v = loose(); if (v === t) { B[t] = 1; add(t, 1); break; } B[v] = 1; add(v, 1); }
  const B0 = B.slice(), E0 = E.slice();
  for (let r = ones - 1; r >= 0; r--) { const t = tight(); B[t] = 0; add(t, -1); R[t] = r; }
  B.set(B0); E.set(E0);
  for (let r = ones; r < n; r++) { const v = loose(); B[v] = 1; add(v, 1); R[v] = r; }
  for (let i = 0; i < n; i++) R[i] = (R[i] + 0.5) / n;
  return (blue = R);
}
const BAYER = (() => { // 8 x 8 ordered-dither thresholds
  let m = [0], z = 1;
  while (z < 8) { const w = z * 2, nm = new Array(w * w); for (let y = 0; y < z; y++) for (let x = 0; x < z; x++) { const v = m[y * z + x] * 4; nm[y * w + x] = v; nm[y * w + x + z] = v + 2; nm[(y + z) * w + x] = v + 3; nm[(y + z) * w + x + z] = v + 1; } m = nm; z = w; }
  return Float32Array.from(m, (v) => (v + 0.5) / 64);
})();

// Poisson-disk points on a periodic 96 x 96 tile (minimum distance 1), for blue-noise placement.
let disk = null;
function diskTile() {
  if (disk) return disk;
  const T = 96, r = 1, cs = r / Math.SQRT2, gw = Math.ceil(T / cs), grid = new Int32Array(gw * gw).fill(-1), P = [], act = [];
  let s = 5;
  const rand = () => rnd(s++, 991);
  const put = (x, y) => { const i = P.length / 2; P.push(x, y); act.push(i); grid[Math.floor(y / cs) % gw * gw + Math.floor(x / cs) % gw] = i; };
  const fits = (x, y) => {
    const gx = Math.floor(x / cs), gy = Math.floor(y / cs);
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
      const k = grid[((gy + j + gw) % gw) * gw + ((gx + i + gw) % gw)];
      if (k < 0) continue;
      let dx = Math.abs(P[k * 2] - x), dy = Math.abs(P[k * 2 + 1] - y);
      if (dx > T / 2) dx = T - dx; if (dy > T / 2) dy = T - dy;
      if (dx * dx + dy * dy < r * r) return false;
    }
    return true;
  };
  put(T / 2, T / 2);
  while (act.length) {
    const a = Math.floor(rand() * act.length), i = act[a];
    let ok = false;
    for (let t = 0; t < 24; t++) {
      const ang = rand() * TAU, d = r * (1 + rand());
      const x = (P[i * 2] + Math.cos(ang) * d + T) % T, y = (P[i * 2 + 1] + Math.sin(ang) * d + T) % T;
      if (fits(x, y)) { put(x, y); ok = true; break; }
    }
    if (!ok) { act[a] = act[act.length - 1]; act.pop(); }
  }
  return (disk = { P: Float32Array.from(P), T, rho: P.length / 2 / (T * T) });
}

/* ---------- blur ---------- */

function boxPass(a, t, w, h, r) {
  const d = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    const o = y * w; let s = 0;
    for (let k = -r; k <= r; k++) s += a[o + clamp(k, 0, w - 1)];
    for (let x = 0; x < w; x++) { t[o + x] = s / d; s += a[o + Math.min(w - 1, x + r + 1)] - a[o + Math.max(0, x - r)]; }
  }
  const col = new Float32Array(w);
  for (let x = 0; x < w; x++) { let s = 0; for (let k = -r; k <= r; k++) s += t[clamp(k, 0, h - 1) * w + x]; col[x] = s; }
  for (let y = 0; y < h; y++) {
    const add = Math.min(h - 1, y + r + 1) * w, sub = Math.max(0, y - r) * w, o = y * w;
    for (let x = 0; x < w; x++) { a[o + x] = col[x] / d; col[x] += t[add + x] - t[sub + x]; }
  }
}
// Gaussian-like blur of a single channel; large radii work on a reduced copy.
function blurF(F, W, H, r) {
  if (!(r >= 0.6)) return F;
  const f = Math.max(1, Math.floor(r / 4)), w = Math.ceil(W / f), h = Math.ceil(H / f);
  let a;
  if (f === 1) a = Float32Array.from(F);
  else {
    a = new Float32Array(w * h); const cnt = new Float32Array(w * h);
    for (let y = 0; y < H; y++) { const row = ((y / f) | 0) * w; for (let x = 0; x < W; x++) { const k = row + ((x / f) | 0); a[k] += F[y * W + x]; cnt[k]++; } }
    for (let k = 0; k < a.length; k++) a[k] /= cnt[k] || 1;
  }
  const t = new Float32Array(w * h), rad = Math.max(1, Math.round(r / f / 1.5));
  for (let p = 0; p < 3; p++) boxPass(a, t, w, h, rad);
  if (f === 1) return a;
  const out = new Float32Array(W * H), X0 = new Int32Array(W), FX = new Float32Array(W);
  for (let x = 0; x < W; x++) { const g = clamp((x + 0.5) / f - 0.5, 0, w - 1); X0[x] = Math.min(w - 2, Math.floor(g)); FX[x] = g - X0[x]; if (w < 2) { X0[x] = 0; FX[x] = 0; } }
  for (let y = 0; y < H; y++) {
    const g = clamp((y + 0.5) / f - 0.5, 0, h - 1), y0 = h < 2 ? 0 : Math.min(h - 2, Math.floor(g)), fy = h < 2 ? 0 : g - y0, r0 = y0 * w, r1 = h < 2 ? r0 : r0 + w, o = y * W;
    for (let x = 0; x < W; x++) {
      const i = X0[x], fx = FX[x], i1 = w < 2 ? i : i + 1, A = a[r0 + i], B = a[r0 + i1], C = a[r1 + i], D = a[r1 + i1];
      out[o + x] = A + (B - A) * fx + (C - A) * fy + (A - B - C + D) * fx * fy;
    }
  }
  return out;
}

/* ---------- tone ---------- */

const toneSig = ['blackPoint', 'whitePoint', 'exposure', 'brightness', 'contrast', 'gamma', 'toneCurve', 'invert'];
function toneLut(G) {
  const lut = new Float32Array(1024), curve = flat(G.toneCurve) ? null : curveLut(G.toneCurve, 1024);
  const k = G.contrast >= 0 ? 1 + (G.contrast / 100) * 1.5 : 1 + G.contrast / 100, ex = 2 ** G.exposure, gi = 1 / Math.max(0.05, G.gamma);
  for (let i = 0; i < 1024; i++) {
    let v = clamp((i / 1023 * 255 - G.blackPoint) / Math.max(1, G.whitePoint - G.blackPoint), 0, 1);
    v = v * ex + G.brightness / 200;
    v = clamp(0.5 + (v - 0.5) * k, 0, 1) ** gi;
    if (curve) v = curve[Math.round(v * 1023)];
    lut[i] = G.invert ? 1 - v : v;
  }
  return lut;
}
function filmLut(G) {
  const lut = new Float32Array(1024), c = G.film === 'custom' ? curveLut(G.filmCurve, 1024) : null;
  for (let i = 0; i < 1024; i++) {
    const x = i / 1023;
    let y = x;
    if (G.film === 'soft') y = x + 0.35 * (x * x * (3 - 2 * x) - x);
    else if (G.film === 'high') y = smooth(0.08, 0.92, x);
    else if (G.film === 'faded') y = 0.13 + 0.85 * x ** 1.08;
    else if (G.film === 'crushed') y = x < 0.32 ? 0.32 * (x / 0.32) ** 2.2 : x;
    else if (c) y = c[i];
    lut[i] = y;
  }
  return lut;
}

/* ---------- caches ---------- */

const srcCache = cache(3), toneCache = cache(4), softCache = cache(3), edgeCache = cache(3), densCache = cache(4), bloomCache = cache(3), haloCache = cache(4), bgCache = cache(2), candCache = cache(4);

function readFrame(src, W, H, key) {
  return memo(srcCache, key, () => {
    const d = readSource(src, W, H, { black: 0, white: 255, mid: 1, invert: false }, false), n = W * H, L = new Float32Array(n), A = new Float32Array(n);
    let opaque = true;
    for (let i = 0, q = 0; i < n; i++, q += 4) { L[i] = (0.2126 * d[q] + 0.7152 * d[q + 1] + 0.0722 * d[q + 2]) / 255; A[i] = d[q + 3] / 255; if (d[q + 3] < 255) opaque = false; }
    return { d, L, A, opaque };
  });
}

/* ---------- particle candidates ---------- */

const MAXC = 2.4e6;
function candidates(G, RH, px) {
  // A few candidates per output pixel at most, so small outputs (thumbnails) stay quick but even.
  const sp0 = G.pSize * (0.5 + (G.spacing / 100) * 2.5), area = REF * RH, sp = Math.max(sp0, Math.sqrt(area / clamp(px * 6, 1e5, MAXC)));
  const key = [G.dist, sp.toFixed(4), G.seed, RH.toFixed(1), G.pCluster].join('|');
  const c = candCache(key, () => {
    const seed = G.seed * 13;
    let X, Y, n;
    if (G.dist === 'jitter') {
      const cols = Math.ceil(REF / sp), rows = Math.ceil(RH / sp); n = cols * rows; X = new Float32Array(n); Y = new Float32Array(n);
      for (let j = 0, i = 0; j < rows; j++) for (let k = 0; k < cols; k++, i++) { X[i] = (k + 0.5 + (rnd(i, seed + 1) - 0.5) * 0.9) * sp; Y[i] = (j + 0.5 + (rnd(i, seed + 2) - 0.5) * 0.9) * sp; }
    } else if (G.dist === 'blue') {
      const D = diskTile(), f = sp * Math.sqrt(D.rho), TS = D.T * f, tx = Math.ceil(REF / TS), ty = Math.ceil(RH / TS), m = D.P.length / 2;
      const xs = [], ys = [];
      for (let b = 0; b < ty; b++) for (let a = 0; a < tx; a++) {
        const sym = Math.floor(rnd(b * 977 + a, seed + 5) * 4);
        for (let p = 0; p < m; p++) {
          let u = D.P[p * 2], v = D.P[p * 2 + 1];
          if (sym & 1) u = D.T - u; if (sym & 2) v = D.T - v;
          const x = a * TS + u * f, y = b * TS + v * f;
          if (x < REF && y < RH) { xs.push(x); ys.push(y); }
        }
      }
      n = xs.length; X = Float32Array.from(xs); Y = Float32Array.from(ys);
    } else {
      n = Math.round(area / (sp * sp)); X = new Float32Array(n); Y = new Float32Array(n);
      for (let i = 0; i < n; i++) { X[i] = rnd(i, seed + 1) * REF; Y[i] = rnd(i, seed + 2) * RH; }
    }
    if (G.pCluster > 0) { // pull marks toward scattered cluster centres
      const cs = sp * 7, pull = (G.pCluster / 100) * 0.85;
      for (let i = 0; i < n; i++) {
        const gx = Math.floor(X[i] / cs), gy = Math.floor(Y[i] / cs), h = gy * 7919 + gx;
        const cx = (gx + rnd(h, seed + 7)) * cs, cy = (gy + rnd(h, seed + 8)) * cs, t = pull * (0.35 + 0.65 * rnd(i, seed + 9));
        X[i] += (cx - X[i]) * t; Y[i] += (cy - Y[i]) * t;
      }
    }
    const U = new Float32Array(n);
    for (let i = 0; i < n; i++) U[i] = rnd(i, seed + 3);
    return { n, X, Y, U, sp };
  });
  return { ...c, wMul: (c.sp / sp0) ** 2 };
}

/* ---------- the layer of marks ---------- */

// Coverage plus, when marks have their own colours, premultiplied colour.
function splatter(W, H, colored) {
  const cov = new Float32Array(W * H), R = colored ? new Float32Array(W * H) : null, Gc = colored ? new Float32Array(W * H) : null, B = colored ? new Float32Array(W * H) : null;
  const over = (j, w, ink) => {
    if (w <= 0) return;
    if (w > 1) w = 1;
    cov[j] += w * (1 - cov[j]);
    if (R) { R[j] += (ink[0] - R[j]) * w; Gc[j] += (ink[1] - Gc[j]) * w; B[j] += (ink[2] - B[j]) * w; }
  };
  // A mark smaller than a pixel: its area spread over the four nearest pixels.
  const point = (x, y, w, ink) => {
    const fx = x - 0.5, fy = y - 0.5, x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0;
    if (x0 >= 0 && y0 >= 0 && x0 < W - 1 && y0 < H - 1) {
      const j = y0 * W + x0;
      over(j, w * (1 - ax) * (1 - ay), ink); over(j + 1, w * ax * (1 - ay), ink); over(j + W, w * (1 - ax) * ay, ink); over(j + W + 1, w * ax * ay, ink);
    } else {
      for (const [dx, dy, k] of [[0, 0, (1 - ax) * (1 - ay)], [1, 0, ax * (1 - ay)], [0, 1, (1 - ax) * ay], [1, 1, ax * ay]]) {
        const xx = x0 + dx, yy = y0 + dy;
        if (xx >= 0 && yy >= 0 && xx < W && yy < H) over(yy * W + xx, w * k, ink);
      }
    }
  };
  // A larger mark, drawn by its distance function with an anti-aliased (or soft) edge.
  const mark = (x, y, r, a, kind, ang, soft, ink, glyph) => {
    const e = 0.75 + soft * r * 1.6, ext = r + e, x0 = Math.max(0, Math.floor(x - ext)), x1 = Math.min(W - 1, Math.ceil(x + ext)), y0 = Math.max(0, Math.floor(y - ext)), y1 = Math.min(H - 1, Math.ceil(y + ext));
    const ca = Math.cos(ang), sa = Math.sin(ang);
    for (let yy = y0; yy <= y1; yy++) {
      const dy = yy + 0.5 - y;
      for (let xx = x0; xx <= x1; xx++) {
        const dx = xx + 0.5 - x;
        let d;
        if (kind === 'square') d = Math.max(Math.abs(dx * ca + dy * sa), Math.abs(-dx * sa + dy * ca)) - r * 0.886;
        else if (kind === 'diamond') d = (Math.abs(dx * ca + dy * sa) + Math.abs(-dx * sa + dy * ca)) * 0.7071 - r * 0.886;
        else if (kind === 'line') { const u = dx * ca + dy * sa, v = -dx * sa + dy * ca, L = r * 1.8; d = Math.hypot(Math.max(0, Math.abs(u) - L), v) - r * 0.32; }
        else if (kind === 'dust') { const t = Math.atan2(dy, dx); d = Math.hypot(dx, dy) - r * (1 + 0.32 * Math.sin(3 * t + ang * 5) + 0.18 * Math.sin(5 * t - ang * 3)); }
        else if (kind === 'glyph' && glyph) { const u = (dx / (r * 2.4) + 0.5) * glyph.n, v = (dy / (r * 2.4) + 0.5) * glyph.n; const gi = u | 0, gj = v | 0; d = gi >= 0 && gj >= 0 && gi < glyph.n && gj < glyph.n ? (0.5 - glyph.a[gj * glyph.n + gi]) * 1.6 : 1; }
        else d = Math.hypot(dx, dy) - r;
        const w = clamp(0.5 - d / e, 0, 1);
        if (w > 0) over(yy * W + xx, w * a, ink);
      }
    }
  };
  return { cov, R, G: Gc, B, over, point, mark };
}
const glyphCache = cache(4);
function glyphMask(ch) {
  return glyphCache(ch, () => {
    const n = 24, c = document.createElement('canvas'); c.width = c.height = n;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `700 ${n * 0.9}px "JetBrains Mono", monospace`;
    x.fillText(ch || '+', n / 2, n / 2 + 1);
    const d = x.getImageData(0, 0, n, n).data, a = new Float32Array(n * n);
    for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3] / 255;
    return { n, a };
  });
}

/* ---------- colour ---------- */

function colourAdjust(G) { // hue, saturation and temperature as one linear map, faded by Color Mix
  const h = (G.hue * Math.PI) / 180, c = Math.cos(h), s = Math.sin(h), sat = 1 + G.saturation / 100, mix = G.colorMix / 100, t = G.temperature / 100;
  // hue rotation about the grey axis (luminance weights 0.299/0.587/0.114)
  const M = [
    0.299 + 0.701 * c + 0.168 * s, 0.587 - 0.587 * c + 0.330 * s, 0.114 - 0.114 * c - 0.497 * s,
    0.299 - 0.299 * c - 0.328 * s, 0.587 + 0.413 * c + 0.035 * s, 0.114 - 0.114 * c + 0.292 * s,
    0.299 - 0.300 * c + 1.250 * s, 0.587 - 0.588 * c - 1.050 * s, 0.114 + 0.886 * c - 0.203 * s,
  ];
  const k = [1 + 0.18 * t, 1 + 0.03 * t, 1 - 0.18 * t];
  if (!G.hue && !G.saturation && !G.temperature) return null;
  return (r, g, b, out) => {
    let R = M[0] * r + M[1] * g + M[2] * b, Gg = M[3] * r + M[4] * g + M[5] * b, B = M[6] * r + M[7] * g + M[8] * b;
    const y = 0.299 * R + 0.587 * Gg + 0.114 * B;
    R = (y + (R - y) * sat) * k[0]; Gg = (y + (Gg - y) * sat) * k[1]; B = (y + (B - y) * sat) * k[2];
    out[0] = r + (R - r) * mix; out[1] = g + (Gg - g) * mix; out[2] = b + (B - b) * mix;
    return out;
  };
}
function mapLut(G) { // luminance -> colour for Duotone, Tritone and Gradient Map
  let st;
  if (G.colorMode === 'duotone') st = [[0, hexRgb(G.shadowColor)], [1, hexRgb(G.highColor)]];
  else if (G.colorMode === 'tritone') st = [[0, hexRgb(G.shadowColor)], [0.5, hexRgb(G.midColor)], [1, hexRgb(G.highColor)]];
  else if (G.colorMode === 'gradient') st = [...G.stops].sort((a, b) => a.pos - b.pos).map((s) => [s.pos, hexRgb(s.color)]);
  else return null;
  const lut = new Float32Array(256 * 3);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let k = 0; while (k < st.length - 1 && st[k + 1][0] < t) k++;
    const a = st[k], b = st[Math.min(st.length - 1, k + 1)], f = t <= st[0][0] ? 0 : b[0] > a[0] ? clamp((t - a[0]) / (b[0] - a[0]), 0, 1) : 0;
    for (let c = 0; c < 3; c++) lut[i * 3 + c] = a[1][c] + (b[1][c] - a[1][c]) * f;
  }
  return lut;
}

/* ---------- render ---------- */

let lastMarks = null;
// The marks of the last render, so Clear Window can let them cross its edge.
export const grainMarks = () => lastMarks;

export function renderGrain(ctx, W, H, src, G0, opts = {}) {
  const { time = 0, frameKey = null, emit = null } = opts, isVideo = (opts.duration || 0) > 0;
  const G = keyed(G0, time), s = W / REF, RH = (REF * H) / W, n = W * H;
  const fk = frameKey == null ? null : `${frameKey}|${W}x${H}`;
  const k = (base, keys) => (fk == null ? null : `${fk}|${base}|${sig(G, keys)}`);
  const tl = grainTimeline(G), moving = !!tl || isVideo, ph = tl ? phase(G, time) : { f: 0, p: 0, raw: 0 };
  const I = (G.motion !== 'none' && tl ? G.motionInt / 100 : 0);
  const mixP = G.mix / 100, mixA = 1 - mixP;

  const F = readFrame(src, W, H, fk);
  const lut = toneLut(G), toneKey = k('tone', toneSig);
  const Lt = memo(toneCache, toneKey, () => { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = lut[(F.L[i] * 1023 + 0.5) | 0]; return o; });

  // Grain frame: still unless a timeline (or video) moves it.
  const live = moving && (G.grainLive || G.motion === 'noise');
  const dur = tl ? tl.dur : 1, rate = clamp(G.refresh, 1, 60), frames = Math.max(1, Math.round(rate * dur));
  const raw = tl ? ph.raw : 0;
  const gf = !live ? 0 : isVideo && !tl ? Math.floor(time * rate) : Math.floor(raw * frames) % frames;
  const noiseOn = G.motion === 'noise' && tl;
  const persist = noiseOn ? G.grainPersist / 100 : 0, corr = noiseOn ? G.correlation / 100 : 0;
  const fluct = noiseOn ? 1 + (G.fluctuation / 100) * 0.8 * (rnd(gf, 41) * 2 - 1) * Math.max(0.2, I * 4) : 1;
  const flick = noiseOn ? 1 + (G.expFlicker / 100) * 0.35 * (rnd(gf, 43) * 2 - 1) * Math.max(0.2, I * 4) : 1;
  const offs = (f) => [Math.floor(rnd(f, 11) * TN), Math.floor(rnd(f, 12) * TN)];

  // Background and ink colours. Ink lighter than the background means light marks on a
  // dark ground (coverage follows brightness); darker ink follows darkness instead.
  const bg = hexRgb(G.bgColor), bg2 = hexRgb(G.bgColor2), adj = colourAdjust(G), tmp = [0, 0, 0];
  const mono = G.colorMode === 'mono', original = G.colorMode === 'original', lutMap = mapLut(G);
  let inkMono = mono ? hexRgb(G.particleColor) : null;
  const transparentBg = G.bgMode === 'transparent', photoBg = G.bgMode === 'original';
  const refBg = photoBg ? [0.1, 0.1, 0.1] : bg;
  const light = mono ? lum(inkMono) >= lum(refBg) : lum(refBg) < 0.5;
  if (mono) { if (adj) inkMono = adj(...inkMono, [0, 0, 0]); const g = lum(inkMono), m = G.colorMix / 100; inkMono = inkMono.map((v) => g + (v - g) * m); }
  if (!mono && !original) inkMono = light ? [1, 1, 1] : [0, 0, 0];

  /* --- analog layer --- */
  let cA = null, halo = null;
  if (mixA > 0.001) {
    const soft = memo(softCache, k('soft', [...toneSig, 'softness']), () => blurF(Lt, W, H, (G.softness / 100) * 5 * s));
    const film = G.film === 'linear' ? null : filmLut(G);
    const hd = G.hDiffusion > 0 ? memo(haloCache, k('hd', [...toneSig, 'hDiffusion']), () => { const b = new Float32Array(n); for (let i = 0; i < n; i++) b[i] = Math.max(0, Lt[i] - 0.55) * 2.2; return blurF(b, W, H, (6 + (G.hDiffusion / 100) * 34) * s); }) : null;
    if (G.halation > 0) halo = memo(haloCache, k('hal', [...toneSig, 'halRadius']), () => { const b = new Float32Array(n); for (let i = 0; i < n; i++) b[i] = smooth(0.6, 1, Lt[i]); return blurF(b, W, H, Math.max(1, G.halRadius * s)); });
    // Exposure-aware gain: the picture brightens by about half the gain in dB (exposure
    // catches the rest), while the noise is amplified by all of it.
    const g = 10 ** (G.gain / 40), g2 = g * g, ro = G.rolloff / 100, knee = 1 - 0.55 * ro, top = 1 - 0.14 * ro, lift = (G.blackLift / 100) * 0.4;
    const amp = (G.noise / 100) * 0.42 * (1 + (G.gain / 36) * 1.6) * fluct, hdk = (G.hDiffusion / 100) * 0.7;
    const N = grainNoise(G, W, H, s, gf, frames, live, persist, corr);
    const keep = dissolveField(G, W, H, s, fk);
    cA = new Float32Array(n);
    const resp = G.response, pol = light;
    for (let i = 0; i < n; i++) {
      const v = soft[i] * g;
      let f = g > 1.001 ? (v * (1 + v / g2)) / (1 + v) : v;
      if (f > 1) f = 1;
      if (film) f = film[(f * 1023 + 0.5) | 0];
      if (ro > 0 && f > knee) f = knee + (top - knee) * Math.tanh((f - knee) / (top - knee));
      if (hd) f += hd[i] * hdk;
      f *= flick;
      const band = (G.shadowNoise * (1 - f) * (1 - f) + G.midNoise * 2 * f * (1 - f) + G.highNoise * f * f) / 100;
      const shape = resp === 'fine' ? 0.45 + 2 * Math.sqrt(Math.max(0, f * (1 - f))) : resp === 'electronic' ? 0.75 + 0.5 * (1 - f) : 0.6 + Math.sqrt(Math.max(0, f * (1 - f))) + 0.25 * (1 - f);
      let c = pol ? lift + (1 - lift) * f : (1 - lift) * (1 - f);
      c += amp * band * shape * N[i];
      if (keep) c *= keep[i];
      cA[i] = (c < 0 ? 0 : c > 1 ? 1 : c) * F.A[i];
    }
  }

  /* --- particle layer --- */
  let marks = null;
  if (mixP > 0.001) {
    const D = densityMap(G, W, H, s, Lt, F.A, light, fk, k);
    const colored = original || G.colorVar > 0;
    marks = splatter(W, H, colored);
    const E = (G.edgeScatter > 0 || G.motion === 'evaporation' || G.detail > 0) ? memo(edgeCache, k('edge', toneSig), () => edges(Lt, W, H, s)) : null;
    const inkAt = colored ? inkSampler(G, F, light, bg, adj, inkMono, photoBg) : null;
    drawMarks(G, marks, { W, H, s, RH, D, E, F, emit, ph, I, inkAt, inkMono, time, light, Lt, k });
  }
  lastMarks = marks && emit ? { ...marks, ink: inkMono } : null;

  /* --- bloom --- */
  let bloom = null;
  if (G.bloomInt > 0 || G.highlight > 0 || G.ambient > 0 || G.lightDiff > 0) bloom = bloomLayer(G, W, H, s, Lt, fk, k, gf, live);

  /* --- background --- */
  const bgImg = photoBg ? memo(bgCache, k('bg', ['bgBlur']), () => {
    const d = F.d;
    if (G.bgBlur <= 0) return null;
    const out = [0, 1, 2].map((c) => { const ch = new Float32Array(n); for (let i = 0; i < n; i++) ch[i] = d[i * 4 + c] / 255; return blurF(ch, W, H, (G.bgBlur / 100) * 40 * s); });
    return out;
  }) : null;
  const tex = G.bgMode === 'texture' ? fbmTile(G.seed + 300) : null, texK = 1 / Math.max(4, 3.2 * s);
  let bgN = null;
  if (G.bgGrain > 0 && !transparentBg) {
    const [ox, oy] = offs(gf + 500), Tw = whiteTile(G.seed + 9), gs = Math.max(0.35, G.bgGrainSize * s), ak = (G.bgGrain / 100) * 0.3 * (G.bgGrainOpacity / 100), ex = 1 - (G.bgGrainContrast / 100) * 0.6;
    bgN = new Float32Array(n);
    const nearest = gs < 1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let v;
      if (nearest) v = Tw[((y + oy) & TM) * TN + ((x + ox) & TM)] * gs;
      else { const u = x / gs + ox, w = y / gs + oy, x0 = Math.floor(u), y0 = Math.floor(w), fx = u - x0, fy = w - y0, a = Tw[(y0 & TM) * TN + (x0 & TM)], b = Tw[(y0 & TM) * TN + ((x0 + 1) & TM)], c = Tw[((y0 + 1) & TM) * TN + (x0 & TM)], d = Tw[((y0 + 1) & TM) * TN + ((x0 + 1) & TM)]; v = a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy; }
      bgN[y * W + x] = Math.sign(v) * Math.abs(v) ** ex * ak;
    }
  }

  /* --- compose --- */
  const out = ctx.createImageData(W, H), o = out.data, d = F.d;
  const vig = G.vignette / 100, vin = 1 - (0.25 + 0.65 * (G.vignetteSoft / 100)), hal = halo ? hexRgb(G.halColor).map((v) => v * (G.halation / 100) * 1.3 * mixA) : null;
  const bc = bloom ? hexRgb(G.bloomColor) : null, em = G.effectMix / 100, gstr = (G.gradientStrength / 100) * (G.colorMix / 100), monoA = G.monoAmt / 100;
  const cx = W / 2, cy = H / 2, rr = 1 / Math.hypot(cx, cy);
  const cov = marks?.cov, PR = marks?.R, PG = marks?.G, PB = marks?.B;
  const ink = [0, 0, 0], col = [0, 0, 0];
  for (let y = 0, i = 0; y < H; y++) {
    const gy = y / Math.max(1, H - 1);
    for (let x = 0; x < W; x++, i++) {
      const q = i * 4, sr = d[q] / 255, sg = d[q + 1] / 255, sb = d[q + 2] / 255, sa = F.A[i];
      // background
      let br, bgG, bb;
      if (transparentBg) br = bgG = bb = 0;
      else if (photoBg) { if (bgImg) { br = bgImg[0][i]; bgG = bgImg[1][i]; bb = bgImg[2][i]; } else { br = sr; bgG = sg; bb = sb; } }
      else if (G.bgMode === 'gradient') { br = bg[0] + (bg2[0] - bg[0]) * gy; bgG = bg[1] + (bg2[1] - bg[1]) * gy; bb = bg[2] + (bg2[2] - bg[2]) * gy; }
      else if (tex) { const t = 1 + sampleL(tex, x * texK, y * texK) * 0.22 * (0.4 + G.bgGrainContrast / 100); br = bg[0] * t; bgG = bg[1] * t; bb = bg[2] * t; }
      else { br = bg[0]; bgG = bg[1]; bb = bg[2]; }
      if (bgN) { br += bgN[i]; bgG += bgN[i]; bb += bgN[i]; }
      let r = 0, g = 0, b = 0, cover = 0;
      // analog: background with the processed picture as ink
      if (cA) {
        const c = cA[i];
        if (original) { inkFromSource(sr, sg, sb, Lt[i], light, transparentBg ? null : [br, bgG, bb], ink); if (monoA) { const yv = 0.2126 * ink[0] + 0.7152 * ink[1] + 0.0722 * ink[2]; ink[0] += (yv - ink[0]) * monoA; ink[1] += (yv - ink[1]) * monoA; ink[2] += (yv - ink[2]) * monoA; } if (adj) adj(ink[0], ink[1], ink[2], ink); }
        else { ink[0] = inkMono[0]; ink[1] = inkMono[1]; ink[2] = inkMono[2]; }
        r += (br * (1 - c) + ink[0] * c) * mixA; g += (bgG * (1 - c) + ink[1] * c) * mixA; b += (bb * (1 - c) + ink[2] * c) * mixA; cover += c * mixA;
        if (hal) { const h = halo[i]; r += hal[0] * h; g += hal[1] * h; b += hal[2] * h; }
      }
      if (cov) {
        const c = cov[i];
        if (PR) { r += (br * (1 - c) + PR[i]) * mixP; g += (bgG * (1 - c) + PG[i]) * mixP; b += (bb * (1 - c) + PB[i]) * mixP; }
        else { r += (br * (1 - c) + inkMono[0] * c) * mixP; g += (bgG * (1 - c) + inkMono[1] * c) * mixP; b += (bb * (1 - c) + inkMono[2] * c) * mixP; }
        cover += c * mixP;
      }
      // light: screen the bloom over the picture
      if (bloom) { const L = bloom[i]; r = 1 - (1 - r) * (1 - bc[0] * L); g = 1 - (1 - g) * (1 - bc[1] * L); b = 1 - (1 - b) * (1 - bc[2] * L); if (G.bloomAlpha) cover = Math.max(cover, L); }
      if (lutMap) { const yv = clamp(0.2126 * r + 0.7152 * g + 0.0722 * b, 0, 1), m = ((yv * 255 + 0.5) | 0) * 3; r += (lutMap[m] - r) * gstr; g += (lutMap[m + 1] - g) * gstr; b += (lutMap[m + 2] - b) * gstr; }
      else if (G.colorMode === 'bw') { const yv = 0.2126 * r + 0.7152 * g + 0.0722 * b; r = g = b = yv; }
      if (vig > 0) { const dd = Math.hypot(x - cx, y - cy) * rr, v = 1 - vig * smooth(vin, 1.05, dd); r *= v; g *= v; b *= v; }
      let a = 1;
      if (transparentBg) { a = clamp(cover, 0, 1); if (a > 0.002) { r /= a; g /= a; b /= a; } }
      else if (photoBg || !F.opaque) a = photoBg ? sa : 1;
      if (em < 1) { r = sr + (r - sr) * em; g = sg + (g - sg) * em; b = sb + (b - sb) * em; a = sa + (a - sa) * em; }
      o[q] = r * 255; o[q + 1] = g * 255; o[q + 2] = b * 255; o[q + 3] = a * 255;
    }
  }
  // Film jitter and gate weave move the whole frame, unless only the grain should move.
  const shift = noiseOn && !G.grainOnly ? frameShift(G, gf, ph.f, s, I) : null;
  if (shift && (Math.abs(shift[0]) > 0.01 || Math.abs(shift[1]) > 0.01)) {
    const c = holder(W, H); c.getContext('2d').putImageData(out, 0, 0);
    ctx.putImageData(out, 0, 0);
    ctx.drawImage(c, shift[0], shift[1]);
  } else ctx.putImageData(out, 0, 0);
}
let hold = null;
const holder = (W, H) => { hold ||= document.createElement('canvas'); if (hold.width !== W || hold.height !== H) { hold.width = W; hold.height = H; } return hold; };
function frameShift(G, gf, f, s, I) {
  const k = Math.max(0.15, I * 4) * s;
  const jx = (rnd(gf, 51) - 0.5) * 2 * (G.jitter / 100) * 3 * k, jy = (rnd(gf, 52) - 0.5) * 2 * (G.jitter / 100) * 3 * k;
  const wx = Math.sin(TAU * f) * (G.weave / 100) * 4 * k, wy = Math.sin(TAU * f * 2 + 1.3) * (G.weave / 100) * 2 * k;
  return [jx + wx, jy + wy];
}

// The ink that, laid over the background with coverage equal to the picture's tone,
// gives back the source colour. That keeps Original Color faithful in both polarities.
function inkFromSource(r, g, b, L, light, bgc, out) {
  const br = bgc ? bgc[0] : 0, bG = bgc ? bgc[1] : 0, bb = bgc ? bgc[2] : 0;
  if (light) { const c = Math.max(0.06, L); out[0] = clamp((r - br * (1 - c)) / c, 0, 1.4); out[1] = clamp((g - bG * (1 - c)) / c, 0, 1.4); out[2] = clamp((b - bb * (1 - c)) / c, 0, 1.4); }
  else { const c = Math.max(0.06, 1 - L); out[0] = clamp((r - br * (1 - c)) / c, 0, 1); out[1] = clamp((g - bG * (1 - c)) / c, 0, 1); out[2] = clamp((b - bb * (1 - c)) / c, 0, 1); }
  return out;
}
function inkSampler(G, F, light, bg, adj, inkMono, photoBg) {
  const d = F.d, monoA = G.monoAmt / 100, cv = (G.colorVar / 100) * 0.7, o = [0, 0, 0];
  return (j, id) => {
    const q = j * 4;
    if (G.colorMode === 'original') {
      inkFromSource(d[q] / 255, d[q + 1] / 255, d[q + 2] / 255, F.L[j], light, photoBg ? null : bg, o);
      if (monoA) { const y = 0.2126 * o[0] + 0.7152 * o[1] + 0.0722 * o[2]; o[0] += (y - o[0]) * monoA; o[1] += (y - o[1]) * monoA; o[2] += (y - o[2]) * monoA; }
      if (adj) adj(o[0], o[1], o[2], o);
    } else { o[0] = inkMono[0]; o[1] = inkMono[1]; o[2] = inkMono[2]; }
    if (cv > 0) { const b = 1 + (rnd(id, 61) - 0.5) * cv, h = (rnd(id, 62) - 0.5) * cv * 0.5; o[0] = clamp(o[0] * b * (1 + h), 0, 1.4); o[1] = clamp(o[1] * b, 0, 1.4); o[2] = clamp(o[2] * b * (1 - h), 0, 1.4); }
    return o;
  };
}

/* ---------- analog noise ---------- */

let nbuf = null;
function grainNoise(G, W, H, s, gf, frames, live, persist, corr) {
  const n = W * H;
  if (!nbuf || nbuf.length !== n) nbuf = new Float32Array(n);
  const N = nbuf, gs = Math.max(0.25, G.grainSize) * s, seed = G.seed;
  const Tw = whiteTile(seed), Te = whiteTile(seed + 1), Lf = fbmTile(seed + 2);
  const rough = G.roughness / 100, ex = 1 - (G.grainContrast / 100) * 0.55, cl = (G.clustering / 100) * 1.6;
  const resp = G.response, row = G.stability < 100 ? (1 - G.stability / 100) * 0.45 : 0;
  const fine = resp !== 'electronic', sharp = resp !== 'fine', mixK = resp === 'hybrid' ? 0.5 : resp === 'fine' ? 0 : 1;
  const evo = live ? (G.motion === 'noise' ? G.evoSpeed * Math.max(1, Math.round(G.speed)) : 1) : 0;
  const ang = live ? TAU * ((gf / frames) * evo) : 0, ca = Math.cos(ang), sa = Math.sin(ang);
  const layer = (f, out, add) => { // one frame of grain, written or added into out
    const ox = Math.floor(rnd(f, 11) * TN), oy = Math.floor(rnd(f, 12) * TN), ox2 = Math.floor(rnd(f, 13) * TN), oy2 = Math.floor(rnd(f, 14) * TN);
    const small = gs < 1, amp = small ? gs : 1, cs = 1 / Math.max(1, gs * 9);
    for (let y = 0, i = 0; y < H; y++) {
      const rv = row ? (rnd(y + f * 7919, 17) * 2 - 1) * row * 1.7 : 0;
      for (let x = 0; x < W; x++, i++) {
        let v = 0;
        if (small) v = Tw[((y + oy) & TM) * TN + ((x + ox) & TM)] * amp;
        else {
          const u = x / gs + ox, w = y / gs + oy, x0 = Math.floor(u), y0 = Math.floor(w);
          if (fine) { const fx = u - x0, fy = w - y0, a = Tw[(y0 & TM) * TN + (x0 & TM)], b = Tw[(y0 & TM) * TN + ((x0 + 1) & TM)], c = Tw[((y0 + 1) & TM) * TN + (x0 & TM)], d = Tw[((y0 + 1) & TM) * TN + ((x0 + 1) & TM)]; v = (a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy) * 1.35 * (1 - mixK); }
          if (sharp) v += Te[((y0 + oy2) & TM) * TN + ((x0 + ox2) & TM)] * mixK;
          if (mixK > 0 && mixK < 1) v *= 1.25;
        }
        if (rough > 0) v = v * (1 - rough) + Te[((y + oy2 + 37) & TM) * TN + ((x + ox2 + 91) & TM)] * rough * Math.max(0.4, Math.min(1, gs));
        v = v < 0 ? -((-v) ** ex) : v ** ex;
        if (cl > 0) { const c0 = sampleL(Lf, x * cs + ox * 0.37, y * cs + oy * 0.37), c1 = live ? sampleL(Lf, x * cs + 97, y * cs + 53) : 0; v *= Math.max(0, 1 + cl * (c0 * ca + c1 * sa)); }
        v += rv;
        if (add) out[i] += v * add; else out[i] = v;
      }
    }
  };
  layer(gf + seed * 1000, N, 0);
  if (corr > 0 && frames > 1) {
    const prev = new Float32Array(n); layer(((gf - 1 + frames) % frames) + seed * 1000, prev, 0);
    const k = 1 / Math.sqrt(1 + corr * corr);
    for (let i = 0; i < n; i++) N[i] = (N[i] + prev[i] * corr) * k;
  }
  if (persist > 0) {
    const fixed = new Float32Array(n); layer(seed * 1000 + 99991, fixed, 0);
    const a = Math.sqrt(1 - persist), b = Math.sqrt(persist);
    for (let i = 0; i < n; i++) N[i] = N[i] * a + fixed[i] * b;
  }
  return N;
}

function dissolveField(G, W, H, s, fk) {
  if (G.dissolve <= 0) return null;
  const T = fbmTile(G.seed + 7), sc = (20 + G.noiseScale * 4) / 32, sw = (G.dissolveSoft / 100) * 0.3 + 0.02, d = (G.dissolve / 100) * (1 + 2 * sw), out = new Float32Array(W * H);
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) { const u = clamp(0.5 + 0.5 * sampleL(T, x / s / sc, y / s / sc), 0, 1); out[i] = clamp((u - d + sw) / (2 * sw), 0, 1); }
  return out;
}

/* ---------- emission density ---------- */

function densityMap(G, W, H, s, Lt, A, light, fk, k) {
  const keys = [...toneSig, 'invertLum', 'threshold', 'shadowDensity', 'midDensity', 'highDensity', 'sensitivity', 'densityCurve', 'diffAmount', 'diffRadius', 'detail', 'dissolve', 'dissolveSoft', 'noiseScale', 'seed', 'bgMode', 'bgColor', 'particleColor', 'colorMode'];
  return memo(densCache, k('dens', keys), () => {
    const n = W * H, D = new Float32Array(n), curve = flat(G.densityCurve) ? null : curveLut(G.densityCurve, 1024);
    const th = (G.threshold - 50) / 50, gam = 2 ** ((50 - G.sensitivity) / 25), sd = G.shadowDensity / 100, md = G.midDensity / 100, hd = G.highDensity / 100;
    const flip = light === G.invertLum;
    const table = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      let l = i / 1023;
      if (flip) l = 1 - l;
      l = th > 0 ? clamp((l - th) / (1 - th), 0, 1) : clamp(l - th * 0.5 * (1 - l), 0, 1);
      l = l ** gam;
      if (curve) l = curve[Math.round(l * 1023)];
      table[i] = l * (sd * (1 - l) * (1 - l) + md * 2 * l * (1 - l) + hd * l * l);
    }
    for (let i = 0; i < n; i++) D[i] = table[(Lt[i] * 1023 + 0.5) | 0] * A[i];
    let out = D;
    const a = G.diffAmount / 100;
    if (a > 0) {
      const b = blurF(D, W, H, Math.max(1, G.diffRadius * s));
      out = new Float32Array(n);
      for (let i = 0; i < n; i++) out[i] = D[i] * (1 - a * 0.45) + Math.max(0, b[i] * 1.25 - D[i] * 0.3) * a;
    }
    const lo = (1 - G.detail / 100) * 2.5 * s;
    if (lo >= 0.6) out = blurF(out, W, H, lo);
    const keep = dissolveField(G, W, H, s);
    if (keep) { if (out === D) out = Float32Array.from(D); for (let i = 0; i < n; i++) out[i] *= keep[i]; }
    return out;
  });
}
function edges(Lt, W, H, s) {
  const b = blurF(Lt, W, H, Math.max(0.8, 1.4 * s)), E = new Float32Array(W * H), k = 1.6 * s;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x, gx = b[i + 1] - b[i - 1], gy = b[i + W] - b[i - W];
    E[i] = Math.min(1, Math.hypot(gx, gy) * k * 2.2);
  }
  return E;
}

/* ---------- placing and moving marks ---------- */

function baseAngle(G, x, y, ox, oy) {
  switch (G.dirMode) {
    case 'up': return -Math.PI / 2;
    case 'down': return Math.PI / 2;
    case 'left': return Math.PI;
    case 'right': return 0;
    case 'radial': return Math.atan2(y - oy, x - ox);
    case 'custom': return (-G.direction * Math.PI) / 180;
    default: return null;
  }
}

function drawMarks(G, M, { W, H, s, RH, D, E, F, emit, ph, I, inkAt, inkMono, time, light, Lt, k }) {
  if (G.method === 'waves') return drawWaves(G, M, { W, H, s, D, Lt, emit, ph, I, inkAt, inkMono, k });
  const ox = G.origin.x * REF, oy = G.origin.y * RH, flow = fbmTile(G.seed + 11), flow2 = fbmTile(G.seed + 12);
  const nsc = (20 + G.noiseScale * 4) / 32, turb = (G.turbulence / 100) * Math.PI;
  const scat = G.edgeScatter / 100, sdens = G.scatterDensity / 100, sdist = G.scatterDist, fo = 1 + (G.falloff / 100) * 3, bias = G.dirBias / 100;
  const shape = G.shape === 'glyph' ? 'glyph' : G.shape, glyph = shape === 'glyph' ? glyphMask(G.glyph) : null, soft = G.pSoft / 100;
  const pa = G.pOpacity / 100, ov = G.opVar / 100, sv = G.sizeVar / 100, det = G.detail / 100, mseed = G.motionSeed * 101;
  const mot = I > 0 ? G.motion : 'none', f = ph.f, P = ph.p;
  const mdir = (-G.mDir * Math.PI) / 180, mcx = Math.cos(mdir), mcy = Math.sin(mdir);
  const ink = (j, id) => (inkAt ? inkAt(j, id) : inkMono);

  // One mark: home in reference units, size and alpha, then scatter and motion.
  const place = (id, x, y, r0, a0, j, wgt = 1) => {
    let r = r0, a = a0, px = x, py = y;
    // scatter past the silhouette, more at edges, thinning with distance
    if (scat > 0 && sdist > 0) {
      const e = E ? E[j] : 0.5, chance = sdens * Math.min(1, scat * (0.25 + e * 2.2));
      if (rnd(id, 21) < chance) {
        const t = rnd(id, 22) ** fo, dist = sdist * t;
        let th = baseAngle(G, x, y, ox, oy);
        th = th == null ? rnd(id, 23) * TAU : th + (rnd(id, 23) - 0.5) * TAU * (1 - bias);
        if (turb) th += turb * sampleL(flow, x / nsc, y / nsc) * 2;
        px += Math.cos(th) * dist; py += Math.sin(th) * dist;
        a *= 1 - t * 0.55 * (G.falloff / 100);
      }
    }
    if (mot !== 'none') {
      const ri = rnd(id, mseed + 1);
      if (mot === 'drift') {
        const spread = (G.randomness / 100) * Math.PI * 0.8, th = mdir + (rnd(id, mseed + 2) - 0.5) * 2 * spread, dist = G.mDist * I * 4 * (0.4 + 0.6 * rnd(id, mseed + 3) * (1 + G.randomness / 100));
        const u = (f + ri) % 1;
        px += Math.cos(th) * (u - 0.5) * dist; py += Math.sin(th) * (u - 0.5) * dist;
        a *= Math.sin(Math.PI * u) ** (0.15 + (G.mSoft / 100) * 1.6) * (1 + (G.mSoft / 100) * 0.35);
      } else if (mot === 'breathing') {
        const w = Math.sin(TAU * (f * G.freq)), sc = 1 + (G.expand / 100) * I * 0.6 * w;
        px = ox + (px - ox) * sc; py = oy + (py - oy) * sc;
        a *= 1 - (G.densVar / 100) * I * 2 * (0.5 + 0.5 * Math.sin(TAU * (f * G.freq + ri)));
      } else if (mot === 'turbulence') {
        const sc = (10 + G.flowScale * 3) / 32, c = Math.cos(TAU * f * G.evolve), sn = Math.sin(TAU * f * G.evolve);
        let vx = sampleL(flow, px / sc, py / sc) * c + sampleL(flow2, px / sc + 71, py / sc + 13) * sn;
        let vy = sampleL(flow2, px / sc, py / sc) * c - sampleL(flow, px / sc + 29, py / sc + 47) * sn;
        const sw = (G.swirl / 100) * Math.PI * 0.75, cs = Math.cos(sw), ss = Math.sin(sw), tx = vx * cs - vy * ss; vy = vx * ss + vy * cs; vx = tx;
        const k = G.flowStrength * I * 2.2;
        px += (vx + mcx * 0.3) * k; py += (vy + mcy * 0.3) * k;
      } else if (mot === 'flicker') {
        if (rnd(id, mseed + 4) >= G.persistence / 100) {
          const b = 0.5 + 0.5 * Math.sin(TAU * (f * G.flickSpeed + ri));
          a *= 1 - (G.flickAmt / 100) * Math.min(1, I * 2.5) * (1 - b) * (1 - (G.brightVar / 100) * rnd(id, mseed + 5) * 0.6);
          r *= 1 - (G.brightVar / 100) * 0.4 * (1 - b) * Math.min(1, I * 2.5);
        }
      } else if (mot === 'evaporation') {
        const e = E ? E[j] : 0, along = ((px - ox) * mcx + (py - oy) * mcy) / REF;
        const th = clamp(0.55 * ri + 0.3 * (1 - e) + 0.15 * (0.5 - along), 0, 1), prog = P * (G.evapProg / 100) * (1 + Math.min(1, I * 3)) * 0.5;
        if (prog > th) {
          const life = 0.08 + (G.lifetime / 100) * 0.6, age = clamp(((prog - th) / life) * (0.5 + G.dissolveSpeed / 100), 0, 1.5);
          const dist = G.evapDist * age ** 1.2, wob = (G.evapTurb / 100) * 0.9 * sampleL(flow, px / nsc + age * 3, py / nsc);
          px += (mcx * Math.cos(wob) - mcy * Math.sin(wob)) * dist; py += (mcy * Math.cos(wob) + mcx * Math.sin(wob)) * dist;
          a *= clamp(1 - (G.fadeOut / 100) * age, 0, 1);
        }
      } else if (mot === 'magnetic') {
        const A = clamp(P * (1 + G.assembly / 50) - G.assembly / 100, 0, 1), dmp = 2 + (G.damping / 100) * 8, om = (G.overshoot / 100) * 14;
        const sp = (1 - Math.exp(-dmp * A) * Math.cos(om * A)) / (1 - Math.exp(-dmp) * Math.cos(om)), rest = 1 - sp;
        const th = rnd(id, mseed + 6) * TAU, rad = G.attractRadius * (0.25 + 0.75 * rnd(id, mseed + 7)) * (1 - (G.attract / 100) * 0.5) * Math.min(1, I * 3);
        px += Math.cos(th) * rad * rest; py += Math.sin(th) * rad * rest;
      }
    }
    if (a <= 0.003) return;
    const X = px * s, Y = py * s;
    if (X < -8 || Y < -8 || X > W + 8 || Y > H + 8) return;
    const inkc = ink(j, id);
    // Marks below a pixel carry their area (and any thinning weight) as alpha.
    if (r * Math.sqrt(wgt) < 0.62) M.point(X, Y, a * Math.min(1.6, Math.PI * r * r * wgt), inkc);
    else M.mark(X, Y, r * Math.sqrt(wgt), a, shape, rnd(id, 24) * Math.PI, soft, inkc, glyph);
  };

  const at = (x, y) => { const X = Math.min(W - 1, Math.max(0, (x * s) | 0)), Y = Math.min(H - 1, Math.max(0, (y * s) | 0)); return Y * W + X; };

  if (G.method === 'dither') {
    const cs = Math.max(0.5, G.pSize) * (1 + (G.spacing / 100) * 1.5), cols = Math.max(1, Math.round(REF / cs)), rows = Math.max(1, Math.round(RH / cs)), cw = REF / cols, chh = RH / rows;
    const V = new Float32Array(cols * rows), bias = (G.threshold - 50) / 100, bt = G.ditherType === 'blue' ? blueTile() : null, dens = G.density / 100;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const jj = at((i + 0.5) * cw, (j + 0.5) * chh); V[j * cols + i] = D[jj] * dens * (emit ? emit[jj] : 1); }
    const on = new Uint8Array(cols * rows);
    if (G.ditherType === 'fs') {
      const E2 = Float32Array.from(V);
      for (let j = 0; j < rows; j++) {
        const rev = j & 1;
        for (let t = 0; t < cols; t++) {
          const i = rev ? cols - 1 - t : t, p = j * cols + i, v = E2[p], b = v > 0.5 + bias ? 1 : 0, e = v - b, dx = rev ? -1 : 1;
          on[p] = b;
          if (i + dx >= 0 && i + dx < cols) E2[p + dx] += e * 7 / 16;
          if (j + 1 < rows) { if (i - dx >= 0 && i - dx < cols) E2[p + cols - dx] += e * 3 / 16; E2[p + cols] += e * 5 / 16; if (i + dx >= 0 && i + dx < cols) E2[p + cols + dx] += e / 16; }
        }
      }
    } else for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const p = j * cols + i, t = G.ditherType === 'random' ? rnd(p, G.seed * 17) : G.ditherType === 'ordered' ? BAYER[(j & 7) * 8 + (i & 7)] : bt[((j + G.seed * 7) & 63) * 64 + ((i + G.seed * 13) & 63)];
      on[p] = V[p] > t + bias ? 1 : 0;
    }
    const r = (Math.max(0.5, G.pSize) * s) / 2 / 0.886 * (G.shape === 'square' ? 1 : 1.13);
    for (let j = 0, p = 0; j < rows; j++) for (let i = 0; i < cols; i++, p++) {
      if (!on[p]) continue;
      const x = (i + 0.5) * cw, y = (j + 0.5) * chh, jj = at(x, y);
      const rr = r * (1 + sv * (rnd(p, 31) - 0.5) * 2), a = pa * (1 - ov * rnd(p, 32));
      place(p, x, y, rr, a, jj);
    }
    return;
  }

  if (G.method === 'cloud') {
    const sp = G.pSize * (0.8 + (G.spacing / 100) * 4), cols = Math.max(2, Math.floor(REF / sp)), rows = Math.max(2, Math.floor(RH / sp));
    const ya = (G.viewAngle * Math.PI) / 180, ta = (G.tilt * Math.PI) / 180, cya = Math.cos(ya), sya = Math.sin(ya), ct = Math.cos(ta), st = Math.sin(ta);
    const depth = (G.depth / 100) * 0.55 * REF, F0 = REF * (0.6 + 6 * (1 - G.perspective / 100) ** 2), cx = REF / 2, cy = RH / 2, dens = G.density / 100;
    for (let j = 0, p = 0; j < rows; j++) for (let i = 0; i < cols; i++, p++) {
      const x = (i + 0.5 + (rnd(p, 33) - 0.5) * 0.3) * (REF / cols), y = (j + 0.5 + (rnd(p, 34) - 0.5) * 0.3) * (RH / rows), jj = at(x, y);
      const dv = D[jj] * (emit ? emit[jj] : 1);
      if (dv < 0.02 || rnd(p, 35) > dens * (0.45 + dv)) continue;
      const z = (F.L[jj] - 0.5) * depth * (light ? 1 : -1);
      const X1 = (x - cx) * cya + z * sya, Z1 = -(x - cx) * sya + z * cya;
      const Y2 = (y - cy) * ct - Z1 * st, Z2 = (y - cy) * st + Z1 * ct;
      const k = G.perspective > 0 ? F0 / Math.max(F0 * 0.2, F0 - Z2) : 1;
      const r = ((G.pSize * s) / 2) * k * (1 + sv * (rnd(p, 31) - 0.5) * 2), a = pa * Math.min(1, 0.25 + (dv * 1.5) ** 0.6) * (1 - ov * rnd(p, 32));
      place(p, cx + X1 * k, cy + Y2 * k, r, a, jj);
    }
    return;
  }

  // Stipple: candidates kept where the density says so. When marks are smaller than a
  // pixel, only a share q of them is drawn, each standing in for 1/q (same coverage, less work).
  const C = candidates(G, RH, W * H), dpx = G.pSize * s, q = dpx < 0.75 ? Math.min(1, Math.max(0.1, (dpx / 0.75) ** 2, (3 * W * H) / C.n)) : 1, dens = G.density / 100;
  const wgt = C.wMul / q, stoch = G.dist === 'stochastic', clust = G.dist === 'cluster' ? fbmTile(G.seed + 21) : null;
  for (let i = 0; i < C.n; i++) {
    const x = C.X[i], y = C.Y[i], j = at(x, y);
    let dv = D[j];
    if (emit) dv *= emit[j];
    if (clust) dv *= clamp(0.8 + 0.9 * sampleL(clust, x / 5, y / 5), 0.05, 1.8);
    if (C.U[i] >= dv * dens * q) continue;
    let rad = (dpx / 2) * (1 + sv * (rnd(i, 31) - 0.5) * 2);
    if (E && det > 0) rad *= 1 - det * E[j] * 0.35;
    let a = pa * (1 - ov * rnd(i, 32));
    if (stoch) { rad *= 0.6 + 0.8 * Math.min(1, dv); a *= 0.55 + 0.45 * Math.min(1, dv); }
    place(i, x, y, rad, a, j, wgt);
  }
}

/* ---------- wave lines ---------- */

// Line field per pixel: P, the line phase (one unit per line), and gx, gy, its change per
// output pixel. Fixed and Patchwork: straight parallel lines, one direction per region.
// Contour: horizontal lines pushed up and down by the picture's brightness, so they bend
// around its forms like a scan.
const fieldCache = cache(3), underCache = cache(3);
function lineField(G, W, H, s, Lt, key) {
  return memo(fieldCache, key, () => {
    const n = W * H, P = new Float32Array(n), GX = new Float32Array(n), GY = new Float32Array(n), sp = Math.max(1, G.lineSpacing);
    if (G.lineDir === 'contour') {
      const b = blurF(Lt, W, H, Math.max(1, 10 * s)), K = (G.bend / 100) * 260 / sp;
      for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
        const dx = (b[i + (x < W - 1 ? 1 : 0)] - b[i - (x > 0 ? 1 : 0)]) / (x > 0 && x < W - 1 ? 2 : 1), dy = (b[i + (y < H - 1 ? W : 0)] - b[i - (y > 0 ? W : 0)]) / (y > 0 && y < H - 1 ? 2 : 1);
        P[i] = y / s / sp - K * b[i]; GX[i] = -K * dx; GY[i] = 1 / (s * sp) - K * dy;
      }
      return { P, GX, GY };
    }
    const fixed = G.lineDir === 'horizontal' ? 0 : G.lineDir === 'vertical' ? Math.PI / 2 : G.lineDir === 'angle' ? (-G.lineAngle * Math.PI) / 180 : null;
    const T = fbmTile(G.seed + 41), sc = (80 + G.patchScale * 10) / 32;
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
      const X = x / s, Y = y / s, a = fixed != null ? fixed : sampleL(T, X / sc, Y / sc) > 0 ? 0 : Math.PI / 2, c = Math.cos(a), sn = Math.sin(a);
      P[i] = (-X * sn + Y * c) / sp; GX[i] = -sn / (s * sp); GY[i] = c / (s * sp);
    }
    return { P, GX, GY };
  });
}
// Parallel wavy lines, broken into dashes by brightness, over a soft blurred glow.
function drawWaves(G, M, { W, H, s, D, Lt, emit, ph, I, inkAt, inkMono, k }) {
  const F = lineField(G, W, H, s, Lt, k('lines', [...toneSig, 'lineDir', 'lineAngle', 'patchScale', 'bend', 'lineSpacing', 'seed']));
  const under = G.underlay > 0 ? memo(underCache, k('under', [...toneSig, 'underlayBlur']), () => blurF(Lt, W, H, Math.max(1, G.underlayBlur * s))) : null;
  const sp = Math.max(1, G.lineSpacing), half = Math.max(0.3, (G.lineWidth * s) / 2), amp = G.waveAmp / sp, wl = Math.max(1, G.waveLen), zz = G.zigzag / 100;
  const len = Math.max(1, G.lineLength), brk = G.breakup / 100, dens = G.density / 100, pa = G.pOpacity / 100, ua = G.underlay / 100;
  const wave0 = I > 0 ? TAU * ph.f * Math.max(1, Math.round(G.speed)) : 0, seed = G.seed * 977, lim = half + 0.8, contour = G.lineDir === 'contour', irr = G.irregular / 100;
  for (let y = 0, i = 0; y < H; y++) {
    for (let x = 0; x < W; x++, i++) {
      let dv = D[i];
      if (emit) dv *= emit[i];
      const ink = inkAt ? inkAt(i, 0) : inkMono;
      if (under && under[i] > 0.004) M.over(i, under[i] ** 1.3 * ua * (emit ? emit[i] : 1), ink);
      if (dv <= 0.004) continue;
      const gx = F.GX[i], gy = F.GY[i], gm = Math.hypot(gx, gy) || 1e-6, u = contour ? x / s : (x * gy - y * gx) / gm / s; // distance along the line, reference units
      // Each dash gets its own wave phase and height (Irregularity), like a hand-drawn trace.
      const r0 = Math.round(F.P[i]), h0 = r0 * 7919 + seed, s0 = Math.floor(u / len + rnd(h0, 92) * 7), js = rnd(h0 + s0, 93);
      const w = (u / wl) * TAU + wave0 + irr * js * TAU, sw = Math.sin(w), wave = (sw * (1 - zz) + (2 / Math.PI) * Math.asin(sw) * zz) * (1 - irr * 0.6 * rnd(h0 + s0, 94));
      const vv = F.P[i] + amp * wave, row = Math.round(vv), d = Math.abs(vv - row) / gm;
      if (d > lim) continue;
      const line = clamp(half + 0.5 - d, 0, 1);
      // Dashes: each line is cut into segments (offset per line) that are kept whole or
      // dropped; brighter places keep more and close the gaps between them.
      const hk = row * 7919 + seed, t = u / len + rnd(hk, 92) * 7, i0 = Math.floor(t), f = t - i0;
      const keep = Math.min(1, dv * dens * 1.35) ** (0.5 + brk * 1.1);
      if (rnd(hk + i0, 91) >= keep) continue;
      const gap = (0.08 + brk * 0.3) * (1 - Math.min(1, dv * 1.1)), edge = Math.min(f, 1 - gap - f) * len * s;
      if (edge <= -0.5) continue;
      M.over(i, line * pa * clamp(edge + 0.5, 0, 1), ink);
    }
  }
}

/* ---------- bloom ---------- */

function bloomLayer(G, W, H, s, Lt, fk, k, gf, live) {
  const n = W * H;
  const base = memo(bloomCache, k('bloom', [...toneSig, 'bloomThresh', 'bloomSoft', 'bloomRadius', 'glowFalloff', 'lightDiff', 'ambient']), () => {
    const th = G.bloomThresh / 100, sw = (G.bloomSoft / 100) * 0.4 + 0.02, br = new Float32Array(n);
    for (let i = 0; i < n; i++) br[i] = smooth(th - sw, th + sw, Lt[i]) * Lt[i];
    const R = Math.max(1, G.bloomRadius * s), fall = G.glowFalloff / 100, w = [1, Math.exp(-fall * 1.4), Math.exp(-fall * 2.8)], ws = w[0] + w[1] + w[2];
    const b1 = blurF(br, W, H, R * 0.15), b2 = blurF(br, W, H, R * 0.4), b3 = blurF(br, W, H, R);
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = (b1[i] * w[0] + b2[i] * w[1] + b3[i] * w[2]) / ws;
    if (G.lightDiff > 0) { const b4 = blurF(br, W, H, R * 2.6), k4 = (G.lightDiff / 100) * 0.8; for (let i = 0; i < n; i++) out[i] += b4[i] * k4; }
    if (G.ambient > 0) { const b5 = blurF(Lt, W, H, Math.max(W, H) * 0.12), k5 = (G.ambient / 100) * 0.35; for (let i = 0; i < n; i++) out[i] += b5[i] * k5; }
    return out;
  });
  const out = new Float32Array(n), int = (G.bloomInt / 100) * 2.2, hl = G.highlight / 100;
  const amb = G.lightDiff > 0 || G.ambient > 0;
  if (G.bloomMode === 'soft' || G.bloomInt <= 0) for (let i = 0; i < n; i++) out[i] = base[i] * (G.bloomInt > 0 ? int : amb ? 1 : 0);
  else if (G.bloomMode === 'grainy') {
    const Tu = evenTile(G.seed + 5), [ox, oy] = live ? [Math.floor(rnd(gf, 71) * TN), Math.floor(rnd(gf, 72) * TN)] : [0, 0], gs = Math.max(0.5, G.bloomPSize * s), g = G.bloomGrain / 100;
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
      const L = base[i] * int, u = Tu[(((y / gs) | 0) + oy & TM) * TN + ((((x / gs) | 0) + ox) & TM)];
      const speck = u < L * 0.9 ? 0.55 + 0.45 * (1 - u / Math.max(1e-3, L * 0.9)) : 0;
      out[i] = L * (1 - g) * 0.8 + speck * g;
    }
  } else { // dust: separate soft motes, more where the glow is stronger
    const sp = Math.max(1.5, G.bloomPSize * 3.2), cols = Math.ceil(REF / sp), RH = (REF * H) / W, rows = Math.ceil(RH / sp), M = splatter(W, H, false), one = [1, 1, 1];
    for (let j = 0, p = 0; j < rows; j++) for (let i = 0; i < cols; i++, p++) {
      const x = (i + rnd(p, 81)) * sp, y = (j + rnd(p, 82)) * sp, X = Math.min(W - 1, (x * s) | 0), Y = Math.min(H - 1, (y * s) | 0), L = base[Y * W + X] * int;
      if (rnd(p + (live ? gf * 131 : 0), 83) > L * 0.8) continue;
      const r = (G.bloomPSize * s) * (0.5 + rnd(p, 84) * 1.2);
      if (r < 0.62) M.point(x * s, y * s, Math.min(1.5, Math.PI * r * r) * 0.9, one); else M.mark(x * s, y * s, r, 0.85, 'circle', 0, 0.8, one, null);
    }
    for (let i = 0; i < n; i++) out[i] = M.cov[i] + base[i] * int * 0.25;
  }
  if (hl > 0) for (let i = 0; i < n; i++) out[i] += smooth(0.72, 1, Lt[i]) * hl * 0.7;
  return out;
}

// TEXTURED GLASS: the picture seen through decorative patterned glass.
//
// Layers, in order: colour correction of the source -> glass displacement -> material
// (frost, blur, diffusion, light, tint) -> colour treatment (gradient map) -> grain.
// The glass geometry depends only on the pattern, the refraction settings and the output
// size, so it is worked out once into a displacement map and reused until one of those
// changes. Lengths are in reference units (frame width 1080).
import { REF, clamp, hash, cache, tileFromLattice } from './engine.js';
import { readSource } from './fracture.js';
import { blurRGBA } from './refract.js';

/* ---------- defaults and presets ---------- */

export const GLASS_DEFAULTS = {
  // pattern
  pattern: 'square', cellW: 32, cellH: 32, lockAspect: true, patternRot: 0, cornerRadius: 18, cellGap: 4, offsetX: 0, offsetY: 0, irregularity: 15, patternSeed: 1,
  // refraction
  strength: 60, dispX: 0, dispY: 0, thickness: 55, curvature: 45, magnification: 100, noise: 20, noiseScale: 40, edgeDistortion: 35, chroma: 8, mix: 100,
  // material
  material: 'clear', roughness: 35, frost: 20, frostScale: 30, blur: 0, diffusion: 10, bevel: 30, edgeHighlight: 45, shadow: 40, specular: 35, lightAngle: 135, lightPower: 60, tint: '#bff4f2', tintOpacity: 0,
  // grain
  grainType: 'film', grainAmount: 0, grainSize: 1.2, grainContrast: 50, grainDensity: 100, grainSoftness: 20, grainSeed: 1, grainHigh: 60, grainShadow: 100, textureOpacity: 100, grainBlend: 'overlay', grainAnimated: false,
  // colour
  colorMode: 'original', monoColor: '#159a96', duoShadow: '#031a1a', duoHigh: '#e5ffff', triShadow: '#031a1a', triMid: '#159a96', triHigh: '#e5ffff',
  stops: [{ pos: 0, color: '#031a1a' }, { pos: 0.5, color: '#159a96' }, { pos: 1, color: '#e5ffff' }], gradientStrength: 100,
  brightness: 0, contrast: 0, exposure: 0, gamma: 1, saturation: 0, hue: 0, temperature: 0, blackPoint: 0, whitePoint: 255, colorMix: 100,
  // motion
  glassMotion: 'none', motionAmount: 50, speed: 1, direction: 0, waveFreq: 3, motionScale: 50, phase: 0, rotationSpeed: 1, turbulence: 20, loopDur: 4, easing: 'inout', loopOut: 'seamless', motionSeed: 1,
};
export const GLASS_SECTIONS = {
  pattern: ['pattern', 'cellW', 'cellH', 'lockAspect', 'patternRot', 'cornerRadius', 'cellGap', 'offsetX', 'offsetY', 'irregularity', 'patternSeed'],
  refraction: ['strength', 'dispX', 'dispY', 'thickness', 'curvature', 'magnification', 'noise', 'noiseScale', 'edgeDistortion', 'chroma', 'mix'],
  material: ['material', 'roughness', 'frost', 'frostScale', 'blur', 'diffusion', 'bevel', 'edgeHighlight', 'shadow', 'specular', 'lightAngle', 'lightPower', 'tint', 'tintOpacity'],
  grain: ['grainType', 'grainAmount', 'grainSize', 'grainContrast', 'grainDensity', 'grainSoftness', 'grainSeed', 'grainHigh', 'grainShadow', 'textureOpacity', 'grainBlend', 'grainAnimated'],
  color: ['colorMode', 'monoColor', 'duoShadow', 'duoHigh', 'triShadow', 'triMid', 'triHigh', 'stops', 'gradientStrength', 'brightness', 'contrast', 'exposure', 'gamma', 'saturation', 'hue', 'temperature', 'blackPoint', 'whitePoint', 'colorMix'],
  motion: ['glassMotion', 'motionAmount', 'speed', 'direction', 'waveFreq', 'motionScale', 'phase', 'rotationSpeed', 'turbulence', 'loopDur', 'easing', 'loopOut', 'motionSeed'],
};
export const MATERIALS = {
  clear: { roughness: 8, frost: 0, frostScale: 20, blur: 0, diffusion: 0, bevel: 25, edgeHighlight: 45, shadow: 30, specular: 40, tintOpacity: 0 },
  frosted: { roughness: 20, frost: 60, frostScale: 30, blur: 2, diffusion: 25, bevel: 40, edgeHighlight: 55, shadow: 30, specular: 25, tintOpacity: 0 },
  rough: { roughness: 75, frost: 20, frostScale: 45, blur: 0, diffusion: 5, bevel: 30, edgeHighlight: 40, shadow: 45, specular: 30, tintOpacity: 0 },
  etched: { roughness: 30, frost: 80, frostScale: 14, blur: 3, diffusion: 35, bevel: 55, edgeHighlight: 70, shadow: 20, specular: 15, tintOpacity: 0 },
  vintage: { roughness: 35, frost: 15, frostScale: 30, blur: 1, diffusion: 20, bevel: 35, edgeHighlight: 35, shadow: 40, specular: 25, tint: '#f2d58a', tintOpacity: 22 },
  ice: { roughness: 45, frost: 35, frostScale: 60, blur: 1, diffusion: 15, bevel: 50, edgeHighlight: 85, shadow: 25, specular: 75, tint: '#dff6ff', tintOpacity: 18 },
};
export const GLASS_PRESETS = [
  ['clearBlock', 'Clear Block', { pattern: 'square', cellW: 44, cellH: 44, strength: 35, thickness: 40, curvature: 35, noise: 5, irregularity: 5, edgeDistortion: 15, chroma: 2, ...MATERIALS.clear, grainAmount: 0, colorMode: 'original' }],
  ['frostedGrid', 'Frosted Grid', { pattern: 'square', cellW: 36, cellH: 36, strength: 40, thickness: 45, curvature: 40, noise: 10, ...MATERIALS.frosted, grainAmount: 10, grainType: 'fine', colorMode: 'original' }],
  ['cyanGlass', 'Cyan Glass', { pattern: 'square', cellW: 32, cellH: 32, cornerRadius: 10, cellGap: 0, irregularity: 22, strength: 60, thickness: 55, curvature: 45, noise: 35, noiseScale: 30, edgeDistortion: 70, chroma: 8, roughness: 35, frost: 20, frostScale: 30, blur: 0, diffusion: 14, bevel: 30, edgeHighlight: 35, shadow: 18, specular: 22, lightPower: 45, tintOpacity: 0, grainType: 'film', grainAmount: 40, grainSize: 1.2, grainContrast: 60, grainBlend: 'overlay', contrast: 30, colorMode: 'tritone', triShadow: '#031a1a', triMid: '#159a96', triHigh: '#e5ffff', colorMix: 100 }],
  ['roughPrism', 'Rough Prism', { pattern: 'square', cellW: 28, cellH: 28, irregularity: 55, strength: 85, thickness: 70, curvature: 55, noise: 65, noiseScale: 25, edgeDistortion: 75, chroma: 30, ...MATERIALS.rough, grainAmount: 20, grainType: 'coarse', colorMode: 'original' }],
  ['iceGlass', 'Ice Glass', { pattern: 'irregular', cellW: 46, cellH: 46, irregularity: 70, strength: 55, thickness: 60, curvature: 60, noise: 70, noiseScale: 65, edgeDistortion: 50, chroma: 12, ...MATERIALS.ice, grainAmount: 10, grainType: 'fine', colorMode: 'original' }],
  ['vintageGlass', 'Vintage Glass', { pattern: 'rounded', cellW: 48, cellH: 48, cornerRadius: 45, strength: 45, thickness: 50, curvature: 55, noise: 30, edgeDistortion: 25, chroma: 4, ...MATERIALS.vintage, grainType: 'film', grainAmount: 35, grainSize: 1.6, temperature: 25, saturation: -20, colorMode: 'original' }],
];

/* ---------- helpers ---------- */

const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) || 0);
const EASE = { linear: (t) => t, in: (t) => t * t, out: (t) => 1 - (1 - t) ** 2, inout: (t) => t * t * (3 - 2 * t) };

const noiseCache = cache(6);
function noise(size, cells, seed) { // smooth noise in -1..1 on a square tile, two octaves
  return noiseCache(`${size}|${cells}|${seed}`, () => {
    const n = new Float32Array(size * size);
    tileFromLattice(cells, size, seed, n, (v) => (v - 0.5) * 1.4);
    tileFromLattice(cells * 2, size, seed + 1, n, (v, o) => clamp(o + (v - 0.5) * 0.7, -1, 1));
    return n;
  });
}
const N = 256, NM = N - 1;
const sampleN = (t, x, y) => { // bilinear, wraps
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, x0 = xi & NM, y0 = yi & NM, x1 = (x0 + 1) & NM, y1 = (y0 + 1) & NM;
  const a = t[y0 * N + x0], b = t[y0 * N + x1], c = t[y1 * N + x0], d = t[y1 * N + x1];
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
};

// Height of one glass cell over its local square -0.5..0.5, with its slope, as a table.
// Corner Radius rounds the dome, Lens Curvature sharpens it, Edge Bevel sets the rim.
const cellCache = cache(4);
function cellTable(G) {
  const key = [G.pattern, G.cornerRadius, G.curvature, G.bevel, G.cellGap].join();
  return cellCache(key, () => {
    const R = 96, h = new Float32Array(R * R), gx = new Float32Array(R * R), gy = new Float32Array(R * R), rim = new Float32Array(R * R);
    const ribbed = G.pattern === 'ribbed', gap = G.cellGap / 100;
    const pw = G.pattern === 'rounded' ? 2.2 : 2 + (1 - Math.min(1, G.cornerRadius / 50)) * 10;
    const curv2 = 1.6 + (1 - G.curvature / 100) * 4, rimW = 0.03 + (G.bevel / 100) * 0.3;
    const H = (lx, ly) => {
      const ax = Math.abs(lx) / (0.5 * (1 - gap)), ay = ribbed ? 0 : Math.abs(ly) / (0.5 * (1 - gap));
      if (ax >= 1 || ay >= 1) return [0, 1];
      const d = Math.pow(ax ** pw + ay ** pw, 1 / pw);
      if (d >= 1) return [0, 1];
      // A soft pillow: a product of two curves has no diagonal creases, unlike a pyramid.
      const dome = (1 - ax ** curv2) * (ribbed ? 1 : 1 - ay ** curv2);
      return [smooth(1, 1 - rimW, d) * (0.35 + 0.65 * dome), d];
    };
    const e = 1 / R;
    for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) {
      const lx = (i + 0.5) / R - 0.5, ly = (j + 0.5) / R - 0.5, p = j * R + i;
      const [v, d] = H(lx, ly);
      h[p] = v;
      gx[p] = (H(lx + e, ly)[0] - H(lx - e, ly)[0]) / (2 * e);
      gy[p] = (H(lx, ly + e)[0] - H(lx, ly - e)[0]) / (2 * e);
      rim[p] = smooth(0.7, 0.98, d) * (1 - smooth(0.98, 1.02, d)); // narrow band just inside the edge
    }
    return { R, h, gx, gy, rim };
  });
}

/* ---------- motion ---------- */

export function glassPhase(G, time) {
  const d = Math.max(0.2, G.loopDur), at = time / d + G.phase / 100;
  if (G.loopOut === 'once') return EASE[G.easing](clamp(time / d, 0, 1));
  const f = ((at % 1) + 1) % 1;
  if (G.loopOut === 'pingpong') return EASE[G.easing](1 - Math.abs(2 * f - 1));
  return f; // cycle and seamless: periodic motions close the loop by themselves
}

/* ---------- displacement map ---------- */

const mapCache = cache(2);
// For every output pixel: where to sample (dx, dy in output px), light (shade, spec) and
// how much glass covers it (k, 0 under a Glass Scan window).
function glassMap(G, W, H, RH, s, time, still) {
  const moving = still && G.glassMotion !== 'none';
  const t = moving ? glassPhase(G, time) : 0;
  const key = [W, H, RH.toFixed(2), ...GLASS_SECTIONS.pattern.map((k) => G[k]), ...GLASS_SECTIONS.refraction.map((k) => G[k]),
    G.roughness, G.frost, G.frostScale, G.bevel, G.edgeHighlight, G.shadow, G.specular, G.lightAngle, G.lightPower, moving ? [G.glassMotion, t, G.motionAmount, G.speed, G.direction, G.waveFreq, G.motionScale, G.rotationSpeed, G.turbulence, G.motionSeed] : ''].join('|');
  return mapCache(key, () => {
    const n = W * H, DX = new Float32Array(n), DY = new Float32Array(n), SH = new Float32Array(n), SP = new Float32Array(n), K = new Float32Array(n);
    const tab = cellTable(G), R = tab.R;
    let cw = G.cellW, ch = G.lockAspect ? G.cellW : G.cellH;
    let rot = (G.patternRot * Math.PI) / 180, ox = (G.offsetX / 100) * cw, oy = (G.offsetY / 100) * ch;
    let str = G.strength / 100, curvBoost = 1, mag = G.magnification / 100;
    const amt = G.motionAmount / 100, cycles = Math.max(1, Math.round(G.speed)), dir = (G.direction * Math.PI) / 180, mdx = Math.cos(dir), mdy = -Math.sin(dir);
    if (moving) {
      if (G.glassMotion === 'drift') { // whole cells per loop in each axis, so it closes seamlessly
        const span = Math.max(1, Math.round(amt * 8)) * cycles;
        ox += Math.round(mdx * span) * cw * t; oy += Math.round(mdy * span) * ch * t;
      } else if (G.glassMotion === 'rotate') rot += t * (Math.PI / 2) * Math.max(1, Math.round(G.rotationSpeed)) * cycles;
      else if (G.glassMotion === 'breathing') { const b = 0.5 - 0.5 * Math.cos(2 * Math.PI * t); curvBoost = 1 + amt * 1.2 * b; mag *= 1 + amt * 0.35 * (b - 0.5); }
    }
    const cs = Math.cos(rot), sn = Math.sin(rot), cx = REF / 2, cy = RH / 2, magK = 1 / mag - 1;
    const thick = 0.4 + 1.6 * (G.thickness / 100), cell = Math.min(cw, ch);
    const nzT = noise(N, 8, 500 + G.patternSeed), rgT = noise(N, 64, 520 + G.patternSeed), frT = noise(N, 128, 540 + G.patternSeed), lqT = noise(N, 6, 560 + G.motionSeed);
    const nScale = 20 + (G.noiseScale / 100) * 400, nAmt = (G.noise / 100) * cell * 0.35, rough = (G.roughness / 100) * 2.2, frost = (G.frost / 100) * (0.5 + (G.frostScale / 100) * 6);
    const edge = (G.edgeDistortion / 100) * cell * 0.22, irr = G.irregularity / 100, dispX = (G.dispX / 100) * cell * 0.5, dispY = (G.dispY / 100) * cell * 0.5;
    const la = (G.lightAngle * Math.PI) / 180, lx = Math.cos(la), ly = -Math.sin(la), lp = G.lightPower / 100;
    const hiK = G.edgeHighlight / 100, shK = G.shadow / 100, spK = G.specular / 100;
    const diamond = G.pattern === 'diamond', ribbed = G.pattern === 'ribbed', irregular = G.pattern === 'irregular';
    const wave = moving && G.glassMotion === 'wave', liquid = moving && G.glassMotion === 'liquid', scan = moving && G.glassMotion === 'scan';
    const mScale = 60 + (G.motionScale / 100) * 600, turb = G.turbulence / 100, wf = G.waveFreq / 4, seedP = 600 + G.patternSeed;
    let ci = NaN, cj = NaN, jx = 0, jy = 0; // last cell, so its seeded offsets are worked out once
    for (let y = 0, p = 0; y < H; y++) {
      const ry = (y + 0.5) / s - cy;
      for (let x = 0; x < W; x++, p++) {
        const rx = (x + 0.5) / s - cx;
        let u = rx * cs + ry * sn + ox, v = -rx * sn + ry * cs + oy;
        if (irregular || irr > 0) { // wobbly cell walls
          const w = irr * cell * (irregular ? 0.45 : 0.22);
          u += w * sampleN(nzT, (u / cell) * 2.1, (v / cell) * 2.1); v += w * sampleN(nzT, (v / cell) * 2.1 + 97, (u / cell) * 2.1 + 31);
        }
        let pu = u, pv = v;
        if (diamond) { pu = (u + v) * 0.7071; pv = (v - u) * 0.7071; }
        const i = Math.floor(pu / cw), j = ribbed ? 0 : Math.floor(pv / ch);
        let lu = pu / cw - i - 0.5, lv = ribbed ? 0 : pv / ch - j - 0.5;
        if (irr > 0 && !ribbed) {
          if (i !== ci || j !== cj) { ci = i; cj = j; jx = (hash(i, j, seedP) - 0.5) * irr * 0.18; jy = (hash(i, j, seedP + 1) - 0.5) * irr * 0.18; }
          lu = clamp(lu + jx, -0.5, 0.4999); lv = clamp(lv + jy, -0.5, 0.4999);
        }
        const ti = clamp(((lu + 0.5) * R) | 0, 0, R - 1), tj = clamp(((lv + 0.5) * R) | 0, 0, R - 1), q = tj * R + ti;
        let h = tab.h[q], gu = tab.gx[q] * curvBoost, gv = tab.gy[q] * curvBoost;
        const rimv = tab.rim[q];
        if (diamond) { const a = gu, b = gv; gu = (a - b) * 0.7071; gv = (a + b) * 0.7071; }
        let k = 1;
        if (scan) { // a clear band crosses the frame; inside it the glass does nothing
          const along = ((rx * mdx + ry * mdy) / (Math.abs(REF * mdx) + Math.abs(RH * mdy)) + 0.5), pos = t * 1.4 - 0.2, half = 0.06 + amt * 0.12;
          k = 1 - (1 - smooth(half, half + 0.03, Math.abs(along - pos)));
        }
        let st = str;
        if (wave) { const along = (rx * mdx + ry * mdy) / mScale; st *= 1 + amt * Math.sin(2 * Math.PI * (wf * along - cycles * t + turb * sampleN(nzT, rx / 90, ry / 90))); }
        // displacement in pattern space (reference px)
        const push = st * thick * cell * 0.3, rimPush = rimv * edge * st;
        let du = -gu * push - (lu < 0 ? -rimPush : rimPush), dv = -gv * push - (ribbed ? 0 : lv < 0 ? -rimPush : rimPush);
        if (h > 0 && magK) { du += lu * cw * magK; dv += ribbed ? 0 : lv * ch * magK; }
        du += h * dispX; dv += h * dispY;
        let nx = u, ny = v;
        if (liquid) { const a = 2 * Math.PI * t; nx += Math.cos(a) * mScale * 0.6; ny += Math.sin(a) * mScale * 0.6; }
        if (nAmt) { du += nAmt * st * sampleN(nzT, nx / nScale * 8, ny / nScale * 8); dv += nAmt * st * sampleN(nzT, ny / nScale * 8 + 50, nx / nScale * 8 + 50); }
        if (liquid) { const lq = amt * cell * 0.8; du += lq * sampleN(lqT, nx / mScale * 4, ny / mScale * 4); dv += lq * sampleN(lqT, ny / mScale * 4 + 33, nx / mScale * 4 + 17); }
        if (rough) { du += rough * sampleN(rgT, u / 4, v / 4); dv += rough * sampleN(rgT, v / 4 + 71, u / 4 + 29); }
        if (frost) { du += frost * sampleN(frT, u * 0.9, v * 0.9); dv += frost * sampleN(frT, v * 0.9 + 13, u * 0.9 + 57); }
        // back to frame space, output px
        DX[p] = (du * cs - dv * sn) * s * k; DY[p] = (du * sn + dv * cs) * s * k;
        // light: slope against the light direction, rim highlight and shadow, glints
        const fx = gu * cs - gv * sn, fy = gu * sn + gv * cs, raw = -(fx * lx + fy * ly), slope = raw / (1 + Math.abs(raw) * 0.35); // steep rims saturate instead of going black
        let shade = 1 + lp * 0.1 * slope * curvBoost;
        shade -= shK * rimv * Math.max(0, -slope) * 0.16;
        shade = 1 + (shade - 1) * k;
        SH[p] = shade;
        let gl = 1 - Math.abs(slope * 0.5 - 0.6); gl = gl > 0 ? gl * gl : 0; gl *= gl; gl = gl * gl * gl; // ^12, a tight glint
        SP[p] = k * (hiK * rimv * (slope > 0 ? slope : 0) * 0.55 + spK * gl * h * 0.5) * lp * 255;
        K[p] = k;
      }
    }
    return { DX, DY, SH, SP, K };
  });
}

/* ---------- colour ---------- */

const srcCache = cache(2);
// Colour correction of the source frame (layer 2). Cached per frame for still images.
function adjusted(src, W, H, G, frameKey) {
  const key = [frameKey, W, H, ...['brightness', 'contrast', 'exposure', 'gamma', 'saturation', 'hue', 'temperature', 'blackPoint', 'whitePoint'].map((k) => G[k])].join('|');
  const make = () => {
    const d = new Uint8ClampedArray(readSource(src, W, H, { black: 0, white: 255, mid: 1, invert: false }, false));
    const plain = !G.brightness && !G.contrast && !G.exposure && G.gamma === 1 && !G.saturation && !G.hue && !G.temperature && !G.blackPoint && G.whitePoint === 255;
    if (plain) return d;
    const ex = 2 ** (G.exposure / 50), con = 1 + G.contrast / 100, sat = 1 + G.saturation / 100, warm = G.temperature * 0.35, bri = G.brightness * 1.28, ig = 1 / G.gamma;
    const bp = G.blackPoint, range = Math.max(1, G.whitePoint - G.blackPoint);
    const a = (G.hue * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a);
    const m = [0.213 + c * 0.787 - sn * 0.213, 0.715 - c * 0.715 - sn * 0.715, 0.072 - c * 0.072 + sn * 0.928, 0.213 - c * 0.213 + sn * 0.143, 0.715 + c * 0.285 + sn * 0.14, 0.072 - c * 0.072 - sn * 0.283, 0.213 - c * 0.213 - sn * 0.787, 0.715 - c * 0.715 + sn * 0.715, 0.072 + c * 0.928 + sn * 0.072];
    const lut = new Float32Array(256);
    for (let i = 0; i < 256; i++) lut[i] = 255 * Math.pow(clamp((i - bp) / range, 0, 1), ig);
    for (let i = 0; i < d.length; i += 4) {
      let r = lut[d[i]] * ex + bri + warm, g = lut[d[i + 1]] * ex + bri, b = lut[d[i + 2]] * ex + bri - warm;
      r = (r - 128) * con + 128; g = (g - 128) * con + 128; b = (b - 128) * con + 128;
      const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = y + (r - y) * sat; g = y + (g - y) * sat; b = y + (b - y) * sat;
      if (G.hue) { const R = m[0] * r + m[1] * g + m[2] * b, Gg = m[3] * r + m[4] * g + m[5] * b, B = m[6] * r + m[7] * g + m[8] * b; r = R; g = Gg; b = B; }
      d[i] = r; d[i + 1] = g; d[i + 2] = b;
    }
    return d;
  };
  return frameKey ? srcCache(key, make) : make();
}

// Colour treatment (layer 5) as a 256-entry table on brightness.
export function gradientLut(G) {
  const lut = new Uint8Array(256 * 3);
  if (G.colorMode === 'original') return null;
  let stops;
  if (G.colorMode === 'grayscale') stops = [[0, [0, 0, 0]], [1, [255, 255, 255]]];
  else if (G.colorMode === 'mono') stops = [[0, [6, 6, 8]], [0.5, hexRgb(G.monoColor)], [1, [250, 250, 248]]];
  else if (G.colorMode === 'duotone') stops = [[0, hexRgb(G.duoShadow)], [1, hexRgb(G.duoHigh)]];
  else if (G.colorMode === 'tritone') stops = [[0, hexRgb(G.triShadow)], [0.5, hexRgb(G.triMid)], [1, hexRgb(G.triHigh)]];
  else stops = [...G.stops].sort((a, b) => a.pos - b.pos).map((s) => [s.pos, hexRgb(s.color)]);
  if (!stops.length) return null;
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let k = 0; while (k < stops.length - 1 && stops[k + 1][0] < t) k++;
    const a = stops[k], b = stops[Math.min(stops.length - 1, k + 1)], f = b[0] > a[0] ? clamp((t - a[0]) / (b[0] - a[0]), 0, 1) : 0;
    for (let c = 0; c < 3; c++) lut[i * 3 + c] = a[1][c] + (b[1][c] - a[1][c]) * (t <= stops[0][0] ? 0 : f);
  }
  return lut;
}

/* ---------- grain ---------- */

const grainCache = cache(4);
function grainTile(G) { // values -1..1 (0 = untouched), 256 grains square, periodic
  const key = [G.grainType, G.grainContrast, G.grainDensity, G.grainSoftness, G.grainSeed].join();
  return grainCache(key, () => {
    const T = new Float32Array(N * N), seed = 700 + G.grainSeed, type = G.grainType;
    const gauss = (i, j, k) => (hash(i, j, seed + k) + hash(i, j, seed + k + 1) + hash(i, j, seed + k + 2) - 1.5) / 0.5;
    const big = type === 'coarse' ? 3 : 1, clump = type === 'film' ? noise(N, 24, seed + 9) : null;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const p = j * N + i;
      let v;
      if (type === 'mono') v = hash(i, j, seed) * 2 - 1;
      else if (type === 'stipple') v = hash(i, j, seed) < (G.grainDensity / 100) * 0.25 ? -1 : 0;
      else if (type === 'photocopy') { const b = sampleN(noise(N, 40, seed + 3), i, j) + (hash(i, j, seed) - 0.5) * 0.9 + (hash(0, j, seed + 5) < 0.02 ? 0.6 : 0); v = b > 0.35 ? -1 : b < -0.45 ? 0.6 : 0; }
      else v = gauss(Math.floor(i / big), Math.floor(j / big), 0) * (clump ? 0.6 + 0.8 * Math.abs(clump[p]) : 1);
      if (type !== 'stipple' && hash(i, j, seed + 30) > G.grainDensity / 100) v = 0;
      T[p] = v;
    }
    const soft = Math.round((G.grainSoftness / 100) * 2.5);
    if (soft) { // soften by averaging neighbours, keeping the tile periodic
      const U = new Float32Array(T.length);
      for (let pass = 0; pass < soft; pass++) {
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) U[j * N + i] = (T[j * N + i] * 2 + T[j * N + ((i + 1) & NM)] + T[j * N + ((i - 1) & NM)] + T[((j + 1) & NM) * N + i] + T[((j - 1) & NM) * N + i]) / 6;
        T.set(U);
      }
      let m = 0; for (const v of T) m = Math.max(m, Math.abs(v)); if (m) for (let i = 0; i < T.length; i++) T[i] /= m;
    }
    const c = 0.4 + (G.grainContrast / 100) * 1.6;
    for (let i = 0; i < T.length; i++) T[i] = clamp(T[i] * c, -1, 1);
    return T;
  });
}

/* ---------- soft copies ---------- */

// A blurred copy at reduced size (blur hides the lost detail); sampled with scaled coords.
function softCopy(base, W, H, radius) {
  const f = Math.max(1, Math.floor(radius / 2)), w = Math.ceil(W / f), h = Math.ceil(H / f), d = new Uint8ClampedArray(w * h * 4);
  if (f === 1) d.set(base);
  else {
    const acc = new Float32Array(w * h * 4), cnt = new Float32Array(w * h), col = Int32Array.from({ length: W }, (_, x) => (x / f) | 0);
    for (let y = 0; y < H; y++) { const row = ((y / f) | 0) * w; for (let x = 0, p = y * W * 4; x < W; x++, p += 4) { const k = row + col[x], q = k * 4; acc[q] += base[p]; acc[q + 1] += base[p + 1]; acc[q + 2] += base[p + 2]; acc[q + 3] += base[p + 3]; cnt[k]++; } }
    for (let k = 0; k < cnt.length; k++) for (let c = 0; c < 4; c++) d[k * 4 + c] = acc[k * 4 + c] / cnt[k];
  }
  return { d: blurRGBA(d, w, h, radius / f), w, h, f };
}

/* ---------- render ---------- */

// opts.noDistort: colour treatment and grain only (used by Clear Window, Preserve Color).
export function renderGlass(ctx, W, H, src, G, { transparent = false, time = 0, still = false, noDistort = false, frameKey = null } = {}) {
  const s = W / REF, RH = (REF * src.h) / src.w, n = W * H;
  const base = adjusted(src, W, H, G, frameKey);
  const img = ctx.createImageData(W, H), o = img.data;
  const mix = noDistort ? 0 : G.mix / 100;

  if (mix > 0) {
    const M = glassMap(G, W, H, RH, s, time, still);
    // Blur Radius: sample a softened copy. Diffusion: mix in a much softer one (haze).
    const blurPx = (G.blur / 100) * 12 * s, soft = blurPx >= 0.5 ? softCopy(base, W, H, blurPx) : null;
    const look = soft ? soft.d : base, LW = soft ? soft.w : W, LH = soft ? soft.h : H, kf = soft ? 1 / soft.f : 1;
    const haze = G.diffusion > 0 ? softCopy(base, W, H, Math.max(2, 18 * s)) : null, dif = (G.diffusion / 100) * 0.6, hf = haze ? 1 / haze.f : 1;
    const ca = (G.chroma / 100) * 0.5, lmx = LW - 1.001, lmy = LH - 1.001;
    const tint = hexRgb(G.tint), to = G.tintOpacity / 100;
    const DX = M.DX, DY = M.DY, SH = M.SH, SP = M.SP, KK = M.K;
    const off = kf < 1 ? 0.5 : 0, pick = (v, k) => { v = v * kf - off; return v < 0 ? 0 : v > k ? k : v; };
    for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) {
      const dx = DX[p], dy = DY[p], q = p * 4;
      // bilinear sample of all four channels at the displaced position
      let sx = (x + dx) * kf - off, sy = (y + dy) * kf - off;
      sx = sx < 0 ? 0 : sx > lmx ? lmx : sx; sy = sy < 0 ? 0 : sy > lmy ? lmy : sy;
      const xi = sx | 0, yi = sy | 0, fx = sx - xi, fy = sy - yi, w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy, a0 = (yi * LW + xi) * 4, a1 = a0 + LW * 4;
      let r = look[a0] * w00 + look[a0 + 4] * w10 + look[a1] * w01 + look[a1 + 4] * w11;
      let g = look[a0 + 1] * w00 + look[a0 + 5] * w10 + look[a1 + 1] * w01 + look[a1 + 5] * w11;
      let b = look[a0 + 2] * w00 + look[a0 + 6] * w10 + look[a1 + 2] * w01 + look[a1 + 6] * w11;
      const A = look[a0 + 3] * w00 + look[a0 + 7] * w10 + look[a1 + 3] * w01 + look[a1 + 7] * w11;
      if (ca && (dx || dy)) { // red and blue bend a little more and less than green
        const rx = pick(x + dx * (1 + ca), lmx), ry = pick(y + dy * (1 + ca), lmy), bx = pick(x + dx * (1 - ca), lmx), by = pick(y + dy * (1 - ca), lmy);
        let ix = rx | 0, iy = ry | 0, u = rx - ix, v = ry - iy, c0 = (iy * LW + ix) * 4, c1 = c0 + LW * 4;
        let t = look[c0] + (look[c0 + 4] - look[c0]) * u, e = look[c1] + (look[c1 + 4] - look[c1]) * u; r = t + (e - t) * v;
        ix = bx | 0; iy = by | 0; u = bx - ix; v = by - iy; c0 = (iy * LW + ix) * 4 + 2; c1 = c0 + LW * 4;
        t = look[c0] + (look[c0 + 4] - look[c0]) * u; e = look[c1] + (look[c1 + 4] - look[c1]) * u; b = t + (e - t) * v;
      }
      if (haze) {
        const k = dif * KK[p], hx = Math.min(haze.w - 1, (x * hf) | 0), hy = Math.min(haze.h - 1, (y * hf) | 0), hq = (hy * haze.w + hx) * 4;
        r += (haze.d[hq] + 12 - r) * k; g += (haze.d[hq + 1] + 12 - g) * k; b += (haze.d[hq + 2] + 12 - b) * k;
      }
      const sh = SH[p], sp = SP[p];
      r = r * sh + sp; g = g * sh + sp; b = b * sh + sp;
      if (to) { const k = to * KK[p]; r += (r * tint[0] / 255 - r) * k + (tint[0] - 128) * k * 0.15; g += (g * tint[1] / 255 - g) * k + (tint[1] - 128) * k * 0.15; b += (b * tint[2] / 255 - b) * k + (tint[2] - 128) * k * 0.15; }
      // Effect Mix: 0 shows the corrected source, undistorted
      if (mix === 1) { o[q] = r; o[q + 1] = g; o[q + 2] = b; o[q + 3] = A; }
      else { o[q] = base[q] + (r - base[q]) * mix; o[q + 1] = base[q + 1] + (g - base[q + 1]) * mix; o[q + 2] = base[q + 2] + (b - base[q + 2]) * mix; o[q + 3] = base[q + 3] + (A - base[q + 3]) * mix; }
    }
  } else o.set(base);

  // Colour treatment
  const lut = gradientLut(G);
  if (lut) {
    const k = (G.colorMix / 100) * (G.colorMode === 'gradient' ? G.gradientStrength / 100 : 1);
    for (let q = 0; q < o.length; q += 4) {
      const l = Math.round(0.2126 * o[q] + 0.7152 * o[q + 1] + 0.0722 * o[q + 2]) * 3;
      o[q] += (lut[l] - o[q]) * k; o[q + 1] += (lut[l + 1] - o[q + 1]) * k; o[q + 2] += (lut[l + 2] - o[q + 2]) * k;
    }
  }

  // Grain (independent of the glass)
  if (G.grainAmount > 0) {
    const T = grainTile(G), step = 1 / Math.max(0.3, G.grainSize * s), a = (G.grainAmount / 100) * (G.textureOpacity / 100), hiW = G.grainHigh / 100, shW = G.grainShadow / 100;
    const shift = G.grainAnimated ? Math.floor(time * 24) : 0, sx = Math.floor(hash(shift, 1, 7) * N), sy = Math.floor(hash(shift, 2, 7) * N), mode = G.grainBlend;
    for (let y = 0; y < H; y++) {
      const row = ((Math.floor(y * step) + sy) & NM) * N;
      for (let x = 0, q = y * W * 4; x < W; x++, q += 4) {
        const v = T[row + ((Math.floor(x * step) + sx) & NM)];
        if (!v) continue;
        const L = (0.2126 * o[q] + 0.7152 * o[q + 1] + 0.0722 * o[q + 2]) / 255, w = a * (shW + (hiW - shW) * L), G2 = 0.5 + 0.5 * v;
        for (let c = 0; c < 3; c++) {
          const cv = o[q + c];
          let out;
          if (mode === 'multiply') out = cv * (1 - w + w * 2 * G2);
          else if (mode === 'screen') out = 255 - (255 - cv) * (1 - w + w * 2 * (1 - G2));
          else if (mode === 'overlay') { const ov = cv < 128 ? (2 * cv * G2) : 255 - 2 * (255 - cv) * (1 - G2); out = cv + (ov - cv) * w; }
          else if (mode === 'softlight') { const c1 = cv / 255, sl = (1 - 2 * G2) * c1 * c1 + 2 * G2 * c1; out = cv + (sl * 255 - cv) * w; }
          else out = cv + v * 110 * w;
          o[q + c] = out;
        }
      }
    }
  }

  if (!transparent) for (let q = 3; q < o.length; q += 4) if (o[q] < 255) { const k = o[q] / 255; o[q - 3] = 255 + (o[q - 3] - 255) * k; o[q - 2] = 255 + (o[q - 2] - 255) * k; o[q - 1] = 255 + (o[q - 1] - 255) * k; o[q] = 255; }
  ctx.putImageData(img, 0, 0);
}

// BRICK MOSAIC: the picture rebuilt from toy bricks seen straight from above.
//
// 1. Sample the frame on a cell grid (alpha-weighted average colour per cell).
// 2. Decide which cells are subject and which are background (alpha, colour key, scatter).
// 3. Lay bricks over the cells (1x1, 1x2, 2x1, 2x2, tiles) with a seeded, gap-free layout.
// 4. Colour each brick: adjustments first, then the colour mode, then variation.
// 5. Draw: background, soft shadows, then every brick from a cached lighting sprite.
// Sizes are in reference units (frame width 1080). Layout and motion depend only on the
// grid, the seed and the timeline, so video and loops stay steady.
import { REF, clamp, hash, cache } from './engine.js';
import { readSource } from './fracture.js';

/* ---------- colour ---------- */

const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
export function oklab(r, g, b) {
  const R = LIN[r | 0], G = LIN[g | 0], B = LIN[b | 0];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B), m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B), s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
export const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) || 0);
export const rgbHex = (c) => `#${c.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('')}`;
const lum = (c) => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;
const mixRgb = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const dist2 = (p, q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;

export const CLASSIC = ['#c91a09', '#0055bf', '#f2cd37', '#237841', '#fe8a18', '#f4f4f4', '#1b2a34', '#e4cd9e', '#583927', '#a0a5a9', '#6c6e68', '#9ba19d', '#5a93db', '#4b9f4a', '#923978', '#fc97ac', '#c4281c', '#ffffff', '#05131d', '#958a73'];

// Brightness, contrast, saturation, hue, temperature and gamma, in that order.
function adjuster(S) {
  const plain = !S.brightness && !S.contrast && !S.saturation && !S.hue && !S.temperature && S.gamma === 1;
  if (plain) return (c) => c;
  const k = (1 + S.contrast / 100), sat = 1 + S.saturation / 100, warm = S.temperature * 0.35, bri = S.brightness * 1.28, ig = 1 / S.gamma;
  const a = (S.hue * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a); // hue rotation matrix about the grey axis
  const m = [0.213 + cs * 0.787 - sn * 0.213, 0.715 - cs * 0.715 - sn * 0.715, 0.072 - cs * 0.072 + sn * 0.928,
    0.213 - cs * 0.213 + sn * 0.143, 0.715 + cs * 0.285 + sn * 0.14, 0.072 - cs * 0.072 - sn * 0.283,
    0.213 - cs * 0.213 - sn * 0.787, 0.715 - cs * 0.715 + sn * 0.715, 0.072 + cs * 0.928 + sn * 0.072];
  return ([r, g, b]) => {
    r += bri + warm; g += bri; b += bri - warm;
    r = (r - 128) * k + 128; g = (g - 128) * k + 128; b = (b - 128) * k + 128;
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    r = y + (r - y) * sat; g = y + (g - y) * sat; b = y + (b - y) * sat;
    if (S.hue) [r, g, b] = [m[0] * r + m[1] * g + m[2] * b, m[3] * r + m[4] * g + m[5] * b, m[6] * r + m[7] * g + m[8] * b];
    const f = (v) => 255 * Math.pow(clamp(v, 0, 255) / 255, ig);
    return [f(r), f(g), f(b)];
  };
}

// Perceptual k-means in OKLab, seeded so the same picture always gives the same palette.
export function kmeans(colors, weights, k, seed = 1) {
  const n = colors.length;
  if (!n) return [];
  k = Math.min(k, n);
  const lab = colors.map((c) => oklab(c[0], c[1], c[2])), cent = [];
  // k-means++ start, with a fixed random sequence
  cent.push(lab[Math.floor(hash(1, 1, seed) * n)].slice());
  const best = new Float64Array(n).fill(Infinity);
  for (let c = 1; c < k; c++) {
    let sum = 0;
    for (let i = 0; i < n; i++) { best[i] = Math.min(best[i], dist2(lab[i], cent[c - 1])); sum += best[i] * weights[i]; }
    let t = hash(c, 2, seed) * sum, i = 0;
    for (; i < n - 1; i++) { t -= best[i] * weights[i]; if (t <= 0) break; }
    cent.push(lab[i].slice());
  }
  const sums = cent.map(() => [0, 0, 0, 0, 0, 0, 0]), own = new Int32Array(n);
  for (let it = 0; it < 10; it++) {
    for (const s of sums) s.fill(0);
    for (let i = 0; i < n; i++) {
      let bi = 0, bd = Infinity;
      for (let c = 0; c < cent.length; c++) { const d = dist2(lab[i], cent[c]); if (d < bd) { bd = d; bi = c; } }
      own[i] = bi; const s = sums[bi], w = weights[i];
      s[0] += lab[i][0] * w; s[1] += lab[i][1] * w; s[2] += lab[i][2] * w; s[3] += colors[i][0] * w; s[4] += colors[i][1] * w; s[5] += colors[i][2] * w; s[6] += w;
    }
    for (let c = 0; c < cent.length; c++) if (sums[c][6]) cent[c] = [sums[c][0] / sums[c][6], sums[c][1] / sums[c][6], sums[c][2] / sums[c][6]];
  }
  return cent.map((_, c) => (sums[c][6] ? [sums[c][3] / sums[c][6], sums[c][4] / sums[c][6], sums[c][5] / sums[c][6]] : null)).filter(Boolean)
    .map((c, i) => ({ c, w: sums[i] ? sums[i][6] : 0 })).sort((a, b) => b.w - a.w).map((e) => e.c);
}

function nearest(lab, pal) {
  let bi = 0, bd = Infinity;
  for (let i = 0; i < pal.length; i++) { const d = dist2(lab, pal[i]); if (d < bd) { bd = d; bi = i; } }
  return [bi, bd];
}

/* ---------- sampling ---------- */

let probe, probeCtx;
function sampleCells(src, cols, rows) {
  const k = Math.max(1, Math.min(4, Math.floor(2400 / Math.max(cols, rows)))), w = cols * k, h = rows * k;
  if (!probe) { probe = document.createElement('canvas'); probeCtx = probe.getContext('2d', { willReadFrequently: true }); }
  if (probe.width !== w || probe.height !== h) { probe.width = w; probe.height = h; } else probeCtx.clearRect(0, 0, w, h);
  probeCtx.imageSmoothingQuality = 'high';
  probeCtx.drawImage(src.draw, 0, 0, w, h); // the grid spans the frame exactly
  const d = probeCtx.getImageData(0, 0, w, h).data, n = cols * rows, rgb = new Float32Array(n * 3), alpha = new Float32Array(n);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    let R = 0, G = 0, B = 0, A = 0;
    for (let y = 0; y < k; y++) for (let x = 0, p = ((r * k + y) * w + c * k) * 4; x < k; x++, p += 4) { const a = d[p + 3]; R += d[p] * a; G += d[p + 1] * a; B += d[p + 2] * a; A += a; }
    const i = r * cols + c;
    alpha[i] = A / (255 * k * k);
    if (A) { rgb[i * 3] = R / A; rgb[i * 3 + 1] = G / A; rgb[i * 3 + 2] = B / A; } // colour of the visible part only
  }
  return { rgb, alpha };
}

export function gridOf(S, src) {
  const RH = (REF * src.h) / src.w, cols = Math.max(1, Math.round(REF / S.brickSize)), rows = Math.max(1, Math.round(RH / S.brickSize));
  return { cols, rows, RH };
}

// Dominant colours of the picture as it looks after the colour adjustments.
export function extractColors(src, S, k) {
  const { cols, rows } = gridOf({ ...S, brickSize: Math.max(S.brickSize, 8) }, src), { rgb, alpha } = sampleCells(src, cols, rows), adj = adjuster(S);
  const colors = [], weights = [];
  for (let i = 0; i < cols * rows; i++) if (alpha[i] > 0.5) { colors.push(adj([rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]])); weights.push(1); }
  return kmeans(colors, weights, k, 7).map(rgbHex);
}

/* ---------- subject, background and scatter ---------- */

// kind per cell: 0 background, 1 subject brick, 2 scattered brick (takes a nearby subject colour)
function cellKinds(S, cols, rows, rgb, alpha) {
  const n = cols * rows, kind = new Uint8Array(n);
  const key = hexRgb(S.keyColor), keyLab = oklab(...key), tol = (S.keyTol / 100) * 0.35;
  for (let i = 0; i < n; i++) {
    let on = alpha[i] > 0.5;
    if (on && S.maskMode === 'color') {
      const far = Math.sqrt(dist2(oklab(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]), keyLab)) > tol;
      on = S.keyInvert ? !far : far;
    }
    if (S.maskMode === 'none') on = alpha[i] > 0.02;
    kind[i] = on ? 1 : 0;
  }
  const seed = 400 + S.scatterSeed, frag = S.fragment / 100, miss = S.missing / 100, amt = S.scatter / 100;
  if (!frag && !miss && !amt) return { kind, from: null };
  // Distance in cells to the other class, both ways, plus the nearest subject cell.
  const out = new Int32Array(n).fill(1e6), from = new Int32Array(n).fill(-1), inside = new Int32Array(n).fill(1e6), q = [];
  for (let i = 0; i < n; i++) if (kind[i]) { out[i] = 0; from[i] = i; q.push(i); }
  for (let h = 0; h < q.length; h++) {
    const i = q[h], c = i % cols, r = (i / cols) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = c + dx, y = r + dy;
      if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
      const j = y * cols + x;
      if (out[j] > out[i] + 1) { out[j] = out[i] + 1; from[j] = from[i]; q.push(j); }
    }
  }
  q.length = 0;
  for (let i = 0; i < n; i++) if (!kind[i]) { inside[i] = 0; q.push(i); }
  for (let h = 0; h < q.length; h++) {
    const i = q[h], c = i % cols, r = (i / cols) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = c + dx, y = r + dy;
      if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
      const j = y * cols + x;
      if (inside[j] > inside[i] + 1) { inside[j] = inside[i] + 1; q.push(j); }
    }
  }
  const reach = Math.max(1, S.scatterDist), dens = S.scatterDensity / 100;
  for (let i = 0; i < n; i++) {
    const c = i % cols, r = (i / cols) | 0, h1 = hash(c, r, seed), h2 = hash(c, r, seed + 1);
    if (kind[i]) {
      const edge = inside[i] <= 1 ? 0.85 : inside[i] === 2 ? 0.4 : inside[i] === 3 ? 0.12 : 0;
      if (h1 < frag * edge || h2 < miss * 0.5) kind[i] = 0;
    } else if (amt && out[i] <= reach && from[i] >= 0) {
      const fall = 1 - (out[i] - 1) / reach;
      if (h1 < amt * (0.25 + 0.75 * dens) * fall * fall) kind[i] = 2;
    }
  }
  return { kind, from };
}

/* ---------- layout ---------- */

// Pieces never overlap and every brick cell is covered. Pieces only join cells of one kind.
const layoutCache = cache(4);
function layout(S, cols, rows, kind, solidBg) {
  const sig = [cols, rows, S.brickType, S.seed, S.studDensity, solidBg, kindHash(kind)].join('|');
  return layoutCache(sig, () => {
    const n = cols * rows, taken = new Uint8Array(n), pieces = [], seed = 100 + S.seed, dens = S.studDensity / 100;
    const group = (i) => (kind[i] ? 1 : solidBg ? 3 : 0); // background bricks join only each other
    const free = (c, r, g) => c < cols && r < rows && !taken[r * cols + c] && group(r * cols + c) === g;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (taken[i] || !group(i)) continue;
      const g = group(i), h = hash(c, r, seed);
      let w = 1, ht = 1;
      if (S.brickType === 'rect') { if (free(c + 1, r, g)) w = 2; else if (free(c, r + 1, g)) ht = 2; }
      else if (S.brickType === 'mixed') {
        if (h < 0.25 && free(c + 1, r, g) && free(c, r + 1, g) && free(c + 1, r + 1, g)) { w = 2; ht = 2; }
        else if (h < 0.55 && free(c + 1, r, g)) w = 2;
        else if (h < 0.75 && free(c, r + 1, g)) ht = 2;
      } else if (S.brickType === 'mixedflat' && h < 0.18 && free(c + 1, r, g)) w = 2;
      for (let y = r; y < r + ht; y++) for (let x = c; x < c + w; x++) taken[y * cols + x] = 1;
      const stud = S.brickType !== 'flat' && hash(c, r, seed + 7) < dens;
      pieces.push({ c, r, w, h: ht, stud, g, id: pieces.length });
    }
    return pieces;
  });
}
function kindHash(kind) { let h = kind.length; for (let i = 0; i < kind.length; i++) h = (Math.imul(h, 31) + kind[i]) | 0; return h; }

/* ---------- lighting sprites ---------- */

// One sprite per brick shape and cell size: shading multiplier, specular light and
// coverage for every pixel of its cells, gap included.
const spriteCache = cache(24);
function sprite(pw, ph, stud, cw, chh, P) {
  const key = [pw, ph, stud, cw.toFixed(2), chh.toFixed(2), P.key].join('|');
  return spriteCache(key, () => {
    const sw = Math.max(1, Math.ceil(pw * cw)), sh = Math.max(1, Math.ceil(ph * chh)), cm = Math.min(cw, chh), n = sw * sh;
    const inset = (P.gap / 100) * cm / 2, bw = Math.max(0.7, (P.bevel / 100) * 0.18 * cm), rs = (P.studSize / 100) * cm / 2, hs = (P.studHeight / 100) * 0.85;
    const hx = (sw - 2 * inset) / 2, hy = (sh - 2 * inset) / 2, rr = Math.min((P.radius / 100) * cm, Math.max(0, Math.min(hx, hy) - 0.5));
    const lift = cm * (0.06 + 0.28 * (P.depth / 100)); // body height in px, for normals and shadows
    const H = new Float32Array(n), D = new Float32Array(n);
    const studs = [];
    if (stud) for (let j = 0; j < ph; j++) for (let i = 0; i < pw; i++) studs.push([(i + 0.5) * (sw / pw), (j + 0.5) * (sh / ph)]);
    const rim = Math.max(0.6, rs * 0.2);
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
      const qx = Math.abs(x + 0.5 - sw / 2) - (hx - rr), qy = Math.abs(y + 0.5 - sh / 2) - (hy - rr);
      const d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rr, p = y * sw + x;
      D[p] = d;
      if (d >= 0) continue;
      const t = Math.min(1, -d / bw);
      let h = 1 - (1 - t) * (1 - t);
      for (const [sx, sy] of studs) {
        const e = rs - Math.hypot(x + 0.5 - sx, y + 0.5 - sy);
        if (e > -1) h += hs * clamp(e / rim, 0, 1) ** 0.7;
      }
      H[p] = h;
    }
    const at = (x, y) => H[clamp(Math.round(y), 0, sh - 1) * sw + clamp(Math.round(x), 0, sw - 1)];
    const [lx, ly, lz] = P.light, flat = P.ambient + (1 - P.ambient) * lz;
    const hxv = lx, hyv = ly, hzv = lz + 1, hl = Math.hypot(hxv, hyv, hzv), Hx = hxv / hl, Hy = hyv / hl, Hz = hzv / hl;
    const shade = new Float32Array(n), spec = new Float32Array(n), alpha = new Float32Array(n);
    const flatSpec = Math.pow(Hz, P.exponent);
    const steps = Math.ceil(Math.max(rs * 1.6, bw * 2, 3)), tanE = lz / Math.max(0.05, Math.hypot(lx, ly)), soft = 0.4 + (P.softness / 100) * lift * 0.9;
    const skirt = P.gap > 0 ? clamp(0.35 + 0.65 * (P.depth / 100), 0, 1) : 0;
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
      const p = y * sw + x, d = D[p], h0 = H[p];
      // ambient occlusion: how much higher the surroundings are
      let ao = 0;
      const ar = Math.max(1, cm * 0.1);
      for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.2832, v = at(x + Math.cos(a) * ar, y + Math.sin(a) * ar) - h0; if (v > 0) ao += v; }
      ao = clamp(ao / 8 * 2.2, 0, 1) * P.ao;
      if (d < 0.5) { // body: lighting from the height field
        const gx = (at(x + 1, y) - at(x - 1, y)) * 0.5 * lift, gy = (at(x, y + 1) - at(x, y - 1)) * 0.5 * lift, nl = Math.hypot(gx, gy, 1);
        const nx = -gx / nl, ny = -gy / nl, nz = 1 / nl;
        const ndl = Math.max(0, nx * lx + ny * ly + nz * lz);
        let occl = 0; // studs and rims cast a short shadow along the light
        for (let t = 1; t <= steps; t++) {
          const rise = (at(x + lx / Math.hypot(lx, ly) * t, y + ly / Math.hypot(lx, ly) * t) - h0) * lift - t * tanE;
          if (rise > 0) occl = Math.max(occl, clamp(rise / soft, 0, 1));
        }
        let s = (P.ambient + (1 - P.ambient) * ndl) / flat;
        s = 1 + (s - 1) * P.intensity;
        s *= 1 - occl * P.shadow * 0.7;
        s *= 1 - ao * 0.45;
        const ndh = Math.max(0, nx * Hx + ny * Hy + nz * Hz);
        spec[p] = Math.max(0, Math.pow(ndh, P.exponent) - flatSpec * 0.6) * P.spec * (1 - occl * 0.8);
        shade[p] = s;
        alpha[p] = d < -0.5 ? 1 : 0.5 - d;
      }
      if (d > -0.5 && skirt) { // gap: the brick's side wall, lit on the side facing the light
        const gx = Math.sign(x + 0.5 - sw / 2) * (Math.abs(x + 0.5 - sw / 2) > hx - rr ? 1 : 0), gy = Math.sign(y + 0.5 - sh / 2) * (Math.abs(y + 0.5 - sh / 2) > hy - rr ? 1 : 0);
        const gl = Math.hypot(gx, gy) || 1, face = (gx * lx + gy * ly) / gl / Math.max(0.05, Math.hypot(lx, ly));
        const wall = (0.18 + 0.4 * Math.max(0, face)) * (1 - ao * 0.4);
        const body = alpha[p], a = body + (1 - body) * skirt;
        shade[p] = a ? (shade[p] * body + wall * (1 - body) * skirt) / a : 0;
        alpha[p] = a;
      }
    }
    return { sw, sh, shade, spec, alpha };
  });
}

/* ---------- motion ---------- */

const easeIO = (t) => t * t * (3 - 2 * t);
const EASE = { linear: (t) => t, inout: easeIO, out: (t) => 1 - (1 - t) ** 3 };

// Position in the loop, 0..1, for a timeline time.
export function brickPhase(S, time) {
  const d = Math.max(0.2, S.loopDur), at = time / d;
  if (S.loopOut === 'once') return clamp(at, 0, 1);
  const f = ((at % 1) + 1) % 1;
  if (S.loopOut === 'pingpong' || (S.loopOut === 'seamless' && (S.motion === 'build' || S.motion === 'break' || S.motion === 'flip'))) return 1 - Math.abs(2 * f - 1);
  return f;
}

// Per-piece movement: dx, dy (reference px), lift (0..1), sx, sy (scale), turn (radians),
// op (opacity), back (showing the underside).
function mover(S, cols, rows, cw, chh, time) {
  if (S.motion === 'none' || !S._still) return null;
  const p = brickPhase(S, time), amt = S.motionAmt / 100, ease = EASE[S.easing] || easeIO, seed = 900 + S.seed;
  const ox = S.motionOrigin.x * cols, oy = S.motionOrigin.y * rows, far = Math.hypot(Math.max(ox, cols - ox), Math.max(oy, rows - oy)) || 1;
  const dir = (S.direction * Math.PI) / 180, dx0 = Math.cos(dir), dy0 = -Math.sin(dir);
  const stag = S.stagger / 100, hold = (S.delay / 100) * 0.5, span = Math.max(0.12, 1 - hold - stag * 0.8), rnd = S.randomness / 100, spin = S.rotation / 100;
  const cycles = Math.max(1, Math.round(S.speed)), lightA0 = (S.lightAngle * Math.PI) / 180;
  return (pc) => {
    const cx = pc.c + pc.w / 2, cy = pc.r + pc.h / 2, h1 = hash(pc.c, pc.r, seed), h2 = hash(pc.c, pc.r, seed + 1), h3 = hash(pc.c, pc.r, seed + 2);
    const order = (1 - rnd) * (Math.hypot(cx - ox, cy - oy) / far) + rnd * h1;
    const local = ease(clamp((p - hold - order * (1 - hold - span)) / span, 0, 1));
    const m = { dx: 0, dy: 0, lift: 0, sx: 1, sy: 1, turn: 0, op: 1, back: false };
    if (S.motion === 'build' || S.motion === 'break') {
      const e = S.motion === 'build' ? 1 - local : local; // how far from home
      const go = e * amt * (S.motion === 'build' ? 420 : 520) * (0.5 + h3);
      if (S.motion === 'build') { // arriving from the Direction side
        m.dx = dx0 * go + (h2 - 0.5) * go * rnd; m.dy = dy0 * go + (h3 - 0.5) * go * rnd;
      } else { // flying out, away from Motion Origin
        const a = Math.atan2(cy - oy, cx - ox) + (h2 - 0.5) * (0.4 + rnd);
        m.dx = Math.cos(a) * go; m.dy = Math.sin(a) * go;
      }
      m.lift = e * amt; m.turn = e * spin * Math.PI * (h2 - 0.5) * 2;
      m.op = S.motion === 'build' ? clamp(local * 2.5, 0, 1) : clamp(1 - e * e * 1.1, 0, 1);
    } else if (S.motion === 'flip') {
      const a = (1 - local) * Math.PI * Math.max(0.05, spin);
      const c = Math.cos(a);
      if (h2 < 0.5) m.sx = Math.abs(c); else m.sy = Math.abs(c);
      m.back = c < 0; m.lift = Math.sin(a) * 0.5 * amt;
    } else if (S.motion === 'wave') {
      const along = ((cx - cols / 2) * dx0 + (cy - rows / 2) * dy0) / Math.max(cols, rows);
      m.lift = amt * (0.5 + 0.5 * Math.sin(6.2832 * (S.waveFreq * along - cycles * p)));
      m.dx = -Math.cos(lightA0) * m.lift * cw * 0.12; m.dy = Math.sin(lightA0) * m.lift * chh * 0.12; // raised bricks lean away from the light
    } else if (S.motion === 'floating') {
      const k = 1 + Math.floor(h1 * cycles * 2), ph = h2 * 6.2832;
      m.lift = amt * 0.9 * (0.5 + 0.5 * Math.sin(6.2832 * k * p + ph));
      m.dx = Math.sin(6.2832 * k * p + ph * 1.3) * amt * cw * 0.12; m.dy = Math.cos(6.2832 * k * p + ph) * amt * chh * 0.12;
    }
    return m;
  };
}

/* ---------- render ---------- */

const MAT = { classic: { gloss: 45, spec: 50 }, matte: { gloss: 12, spec: 14 }, glossy: { gloss: 85, spec: 85 } };
export const MATERIALS = MAT;
let grainTile = null;

export function renderBrick(ctx, W, H, src, S0, { transparent = false, time = 0, still = false } = {}) {
  const S = { ...S0, _still: still }, s = W / REF, { cols, rows, RH } = gridOf(S, src), cw = W / cols, chh = H / rows, n = cols * rows;
  const { rgb, alpha } = sampleCells(src, cols, rows);
  const solidBg = S.bgMode === 'bricks';
  const { kind, from } = cellKinds(S, cols, rows, rgb, alpha);
  const pieces = layout(S, cols, rows, kind, solidBg);

  // Colour per piece: average of its cells, adjusted, then mapped by the colour mode.
  const adj = adjuster(S), raw = new Array(pieces.length);
  for (const pc of pieces) {
    let R = 0, G = 0, B = 0, k = 0;
    for (let y = pc.r; y < pc.r + pc.h; y++) for (let x = pc.c; x < pc.c + pc.w; x++) {
      let i = y * cols + x;
      if (kind[i] === 2 && from) i = from[i];
      R += rgb[i * 3]; G += rgb[i * 3 + 1]; B += rgb[i * 3 + 2]; k++;
    }
    raw[pc.id] = pc.g === 3 ? hexRgb(S.bgColor) : adj([R / k, G / k, B / k]);
  }
  const mapped = colourMode(S, pieces, raw);
  const vary = S.variation / 100;

  const lightA = (S.lightAngle * Math.PI) / 180, elev = (clamp(S.elevation, 5, 89) * Math.PI) / 180;
  const P = {
    gap: S.gap, radius: S.radius, depth: S.depth, studSize: S.studSize, studHeight: S.studHeight, bevel: S.bevel,
    light: [Math.cos(lightA) * Math.cos(elev), -Math.sin(lightA) * Math.cos(elev), Math.sin(elev)],
    ambient: clamp(S.ambient / 100, 0, 0.95), intensity: S.lightPower / 100, shadow: S.shadow / 100, softness: S.softness, ao: S.ao / 100,
    exponent: 4 + (S.gloss / 100) ** 2 * 220, spec: (S.spec / 100) * (0.35 + 0.65 * S.gloss / 100),
  };
  P.key = [P.gap, P.radius, P.depth, P.studSize, P.studHeight, P.bevel, S.lightAngle, S.elevation, S.ambient, S.lightPower, S.shadow, S.softness, S.ao, S.gloss, S.spec].join(',');

  // Background layer
  const img = ctx.createImageData(W, H), o = img.data, o32 = new Uint32Array(o.buffer), clear = transparent || S.bgMode === 'transparent';
  if (clear) { /* leave every pixel transparent */ } else if (S.bgMode === 'image') o.set(readSource(src, W, H, { black: 0, white: 255, mid: 1, invert: false }, false));
  else if (S.bgMode === 'solid' || S.bgMode === 'bricks') { const [r, g, b] = hexRgb(S.bgColor), k = solidBg ? 0.45 : 1; for (let i = 0; i < o.length; i += 4) { o[i] = r * k; o[i + 1] = g * k; o[i + 2] = b * k; o[i + 3] = 255; } }

  const move = mover(S, cols, rows, cw / s, chh / s, time);
  const shown = pieces.map((pc) => ({ pc, m: move ? move(pc) : null })).filter((e) => !e.m || e.m.op > 0.01);
  if (move) shown.sort((a, b) => a.m.lift - b.m.lift);

  // Soft shadows of the bricks on whatever is under them
  const bare = move || kind.some((k) => k === 0); // any background showing?
  if (S.shadow > 0 && S.bgMode !== 'bricks' && bare) {
    const q = 3, bw = cols * q, bh = rows * q, sb = new Float32Array(bw * bh), len = (0.25 + 0.6 * S.depth / 100) / Math.tan(elev);
    for (const { pc, m } of shown) {
      const lift = m ? m.lift : 0, off = (len + lift * 1.6) * q, ox = -Math.cos(lightA) * off + (m ? (m.dx * s / cw) * q : 0), oy = Math.sin(lightA) * off + (m ? (m.dy * s / chh) * q : 0);
      const x0 = Math.round(pc.c * q + ox), y0 = Math.round(pc.r * q + oy), op = m ? m.op : 1;
      for (let y = Math.max(0, y0); y < Math.min(bh, y0 + pc.h * q); y++) for (let x = Math.max(0, x0); x < Math.min(bw, x0 + pc.w * q); x++) sb[y * bw + x] = Math.max(sb[y * bw + x], op);
    }
    const rad = Math.max(1, Math.round(1 + (S.softness / 100) * q * 1.6)), tmp = new Float32Array(bw * bh);
    for (let pass = 0; pass < 2; pass++) { box(sb, tmp, bw, bh, rad, 1); box(tmp, sb, bw, bh, rad, bw); }
    const k = (S.shadow / 100) * 0.7;
    for (let y = 0; y < H; y++) {
      const fy = clamp(((y + 0.5) / chh) * q - 0.5, 0, bh - 1.001), yi = fy | 0, v = fy - yi;
      for (let x = 0, p = y * W * 4; x < W; x++, p += 4) {
        const fx = clamp(((x + 0.5) / cw) * q - 0.5, 0, bw - 1.001), xi = fx | 0, u = fx - xi, a = yi * bw + xi;
        const t = sb[a] + (sb[a + 1] - sb[a]) * u, b = sb[a + bw] + (sb[a + bw + 1] - sb[a + bw]) * u, sh = (t + (b - t) * v) * k;
        if (sh < 0.004) continue;
        if (o[p + 3] === 0) { o[p + 3] = sh * 255; continue; } // transparent: a shadow you can lay over anything
        o[p] *= 1 - sh; o[p + 1] *= 1 - sh; o[p + 2] *= 1 - sh;
        if (o[p + 3] < 255) o[p + 3] = Math.max(o[p + 3], sh * 255);
      }
    }
  }

  // Bricks
  if (!grainTile) { grainTile = new Float32Array(64 * 64); for (let i = 0; i < grainTile.length; i++) grainTile[i] = hash(i & 63, i >> 6, 77) - 0.5; }
  const grain = (S.grain / 100) * 0.14;
  for (const { pc, m } of shown) {
    const spr = sprite(pc.w, pc.h, pc.stud && !(m && m.back), cw, chh, P);
    let col = mapped[pc.id];
    if (vary) { const f = 1 + (hash(pc.c, pc.r, 300 + S.seed) - 0.5) * vary * 0.5; col = [col[0] * f, col[1] * f, col[2] * f]; }
    if (m && m.back) col = [70, 70, 74];
    if (m && m.lift) { const f = 0.88 + m.lift * 0.34; col = [col[0] * f, col[1] * f, col[2] * f]; } // raised bricks catch more light
    const x0 = Math.round(pc.c * cw), y0 = Math.round(pc.r * chh), x1 = Math.round((pc.c + pc.w) * cw), y1 = Math.round((pc.r + pc.h) * chh);
    const dw = x1 - x0, dh = y1 - y0, ksx = spr.sw / dw, ksy = spr.sh / dh, op = m ? m.op : 1;
    const paint = (X, Y, u, v) => {
      const sp = v * spr.sw + u, a = spr.alpha[sp] * op;
      if (a <= 0.003) return;
      const p = (Y * W + X) * 4, gr = 1 + grainTile[((Y & 63) << 6) | (X & 63)] * grain, sh = spr.shade[sp] * gr, hi = spr.spec[sp] * 255;
      const r = col[0] * sh + hi, g = col[1] * sh + hi, b = col[2] * sh + hi;
      const A = o[p + 3] / 255;
      if (a >= 0.999 || A === 0) { o[p] = r; o[p + 1] = g; o[p + 2] = b; o[p + 3] = Math.max(o[p + 3], a * 255); if (A === 0 && a < 0.999) { /* straight alpha */ } return; }
      const t = a + A * (1 - a), w = a / t;
      o[p] += (r - o[p]) * w; o[p + 1] += (g - o[p + 1]) * w; o[p + 2] += (b - o[p + 2]) * w; o[p + 3] = t * 255;
    };
    if (!m || (!m.dx && !m.dy && m.sx === 1 && m.sy === 1 && !m.turn && !m.lift)) {
      // Brick in place: straight copy of its sprite, written four bytes at a time where opaque.
      const xa = Math.max(0, x0), xb = Math.min(W, x1), R0 = col[0], G0 = col[1], B0 = col[2];
      for (let Y = Math.max(0, y0); Y < Math.min(H, y1); Y++) {
        const row = Math.min(spr.sh - 1, ((Y - y0 + 0.5) * ksy) | 0) * spr.sw, gy = (Y & 63) << 6;
        for (let X = xa; X < xb; X++) {
          const sp = row + Math.min(spr.sw - 1, ((X - x0 + 0.5) * ksx) | 0), a = spr.alpha[sp] * op;
          if (a <= 0.003) continue;
          const p = Y * W + X;
          if (a < 0.999 || o[p * 4 + 3] < 255) { paint(X, Y, sp % spr.sw, (sp / spr.sw) | 0); continue; }
          const sh = spr.shade[sp] * (1 + grainTile[gy | (X & 63)] * grain), hi = spr.spec[sp] * 255;
          let rr = R0 * sh + hi, gg = G0 * sh + hi, bb = B0 * sh + hi;
          rr = rr > 255 ? 255 : rr; gg = gg > 255 ? 255 : gg; bb = bb > 255 ? 255 : bb;
          o32[p] = (255 << 24) | (bb << 16) | (gg << 8) | rr; // little-endian RGBA
        }
      }
      continue;
    }
    // Moving brick: map each output pixel back onto the sprite.
    const grow = 1 + m.lift * 0.16, sx = Math.max(0.02, m.sx) * grow, sy = Math.max(0.02, m.sy) * grow, cs = Math.cos(m.turn), sn = Math.sin(m.turn);
    const cx = (x0 + x1) / 2 + m.dx * s, cy = (y0 + y1) / 2 + m.dy * s, hw = (dw / 2) * sx, hh = (dh / 2) * sy, ext = Math.hypot(hw, hh) + 1;
    for (let Y = Math.max(0, Math.floor(cy - ext)); Y < Math.min(H, Math.ceil(cy + ext)); Y++) for (let X = Math.max(0, Math.floor(cx - ext)); X < Math.min(W, Math.ceil(cx + ext)); X++) {
      const rx = X + 0.5 - cx, ry = Y + 0.5 - cy, lx = (rx * cs + ry * sn) / sx, ly = (-rx * sn + ry * cs) / sy;
      const u = ((lx + dw / 2) * ksx) | 0, v = ((ly + dh / 2) * ksy) | 0;
      if (lx < -dw / 2 || ly < -dh / 2 || u < 0 || v < 0 || u >= spr.sw || v >= spr.sh) continue;
      paint(X, Y, u, v);
    }
  }
  ctx.putImageData(img, 0, 0);
}

function box(a, t, w, h, r, step) { // running mean along rows (step 1) or columns (step w)
  const lines = step === 1 ? h : w, len = step === 1 ? w : h, stride = step === 1 ? w : 1, d = 2 * r + 1;
  for (let l = 0; l < lines; l++) {
    const o = l * stride;
    let s = 0;
    for (let k = -r; k <= r; k++) s += a[o + clamp(k, 0, len - 1) * step];
    for (let k = 0; k < len; k++) {
      t[o + k * step] = s / d;
      s += a[o + clamp(k + r + 1, 0, len - 1) * step] - a[o + clamp(k - r, 0, len - 1) * step];
    }
  }
}

/* ---------- colour modes ---------- */

function colourMode(S, pieces, raw) {
  const mode = S.colorMode, strength = S.strength / 100;
  if (mode === 'original') return raw;
  const out = new Array(raw.length), subject = pieces.filter((p) => p.g !== 3);
  const blend = (i, c) => { out[i] = strength >= 1 ? c : mixRgb(raw[i], c, strength); };
  for (const p of pieces) if (p.g === 3) out[p.id] = raw[p.id]; // background bricks keep their colour

  if (mode === 'duotone' || mode === 'mono') {
    const a = hexRgb(S.duoShadow), b = hexRgb(S.duoHigh), base = hexRgb(S.monoBase), lv = Math.max(2, S.monoLevels);
    for (const p of subject) {
      let t = lum(raw[p.id]);
      if (mode === 'duotone') blend(p.id, mixRgb(a, b, t));
      else {
        t = Math.round(t * (lv - 1)) / (lv - 1);
        blend(p.id, t < 0.5 ? mixRgb([12, 12, 14], base, t * 2) : mixRgb(base, [250, 250, 248], (t - 0.5) * 2));
      }
    }
    return out;
  }
  if (mode === 'extract') { // each brick follows the swatch it is closest to, when close enough
    const sw = (S.extracted || []).map((e) => ({ from: hexRgb(e.from), to: hexRgb(e.to), lab: oklab(...hexRgb(e.from)) }));
    const tol = ((S.tolerance / 100) * 0.3) ** 2;
    for (const p of subject) {
      const c = raw[p.id];
      if (!sw.length) { out[p.id] = c; continue; }
      const [i, d] = nearest(oklab(...c), sw.map((e) => e.lab));
      if (d > tol) { out[p.id] = c; continue; }
      const e = sw[i]; // keep the brick's own light and shade relative to its swatch
      blend(p.id, [e.to[0] + (c[0] - e.from[0]) * 0.75, e.to[1] + (c[1] - e.from[1]) * 0.75, e.to[2] + (c[2] - e.from[2]) * 0.75].map((v) => clamp(v, 0, 255)));
    }
    return out;
  }
  let pal;
  if (mode === 'classic') pal = CLASSIC.map(hexRgb);
  else if (mode === 'custom') pal = (S.custom || []).map((e) => hexRgb(e.hex));
  else if (S.lockedPalette && S.lockedPalette.length) pal = S.lockedPalette.map(hexRgb); // locked: steady through a clip
  else pal = kmeans(subject.map((p) => raw[p.id]), subject.map((p) => p.w * p.h), S.paletteSize, 3);
  if (!pal.length) return raw;
  const labs = pal.map((c) => oklab(...c));
  for (const p of subject) blend(p.id, pal[nearest(oklab(...raw[p.id]), labs)[0]]);
  return out;
}

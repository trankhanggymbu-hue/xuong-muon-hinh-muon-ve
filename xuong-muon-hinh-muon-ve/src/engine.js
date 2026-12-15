// Rendering engine for the grid presets, plus helpers shared with fracture.js.
//
// Every preset runs the same steps: read frame -> distort -> sample a regular grid ->
// glitch -> levels -> marks -> finish. Marks are rasterised into one 8-bit coverage mask, which is
// then coloured over the background. All geometry is in "reference units" (frame width =
// 1080), so preview and export differ only in raster resolution.

export const REF = 1080;
const FONT = '"JetBrains Mono", ui-monospace, Menlo, Consolas, "DejaVu Sans Mono", monospace';

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/* ---------- deterministic noise ---------- */

export function hash(x, y, s) {
  let h = Math.imul(x + 1013, 374761393) ^ Math.imul(y + 1619, 668265263) ^ Math.imul(s + 31, 2147483647 - 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 2246822519 | 0);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
const ease = (t) => t * t * (3 - 2 * t);
export function valueNoise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), u = ease(x - xi), v = ease(y - yi);
  const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// Small keyed cache, oldest entry dropped first.
export function cache(limit) {
  const m = new Map();
  return (key, make) => {
    if (m.has(key)) { const v = m.get(key); m.delete(key); m.set(key, v); return v; }
    const v = make();
    m.set(key, v);
    if (m.size > limit) m.delete(m.keys().next().value);
    return v;
  };
}

export function tileFromLattice(n, size, seed, out, map) {
  const lat = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) lat[y * n + x] = hash(x, y, seed);
  const step = n / size, smooth = step < 1;
  for (let y = 0; y < size; y++) {
    const fy = y * step, y0 = Math.floor(fy) % n, y1 = (y0 + 1) % n, v = smooth ? ease(fy - Math.floor(fy)) : 0;
    for (let x = 0; x < size; x++) {
      const fx = x * step, x0 = Math.floor(fx) % n, x1 = (x0 + 1) % n, u = smooth ? ease(fx - Math.floor(fx)) : 0;
      const a = lat[y0 * n + x0], b = lat[y0 * n + x1], c = lat[y1 * n + x0], d = lat[y1 * n + x1];
      const t = a + (b - a) * u, w = c + (d - c) * u;
      out[y * size + x] = map(t + (w - t) * v, out[y * size + x]);
    }
  }
  return out;
}

// Paper grain: 32 levels, tiled every 512 reference px. Level 0 is a rare dark speck.
const grainCache = cache(4);
function grainTile(scale) {
  const size = clamp(Math.round(512 * scale), 64, 4096);
  return grainCache(size, () => {
    const g = new Uint8Array(size * size);
    tileFromLattice(512, size, 11, g, (v) => 1 + Math.round(v * 30));
    tileFromLattice(512, size, 23, g, (v, old) => (v > 0.9985 ? 0 : old));
    return { g, size };
  });
}

// Ink edge noise: features scale with the cell so dots look the same at any size.
const edgeCache = cache(4);
function edgeTile(cellPx) {
  // Power-of-two size so lookups wrap with a bit mask.
  const size = clamp(2 ** Math.round(Math.log2(20 * cellPx)), 64, 2048), lat = Math.max(4, Math.round((size * 2.4) / cellPx));
  return edgeCache(`${size}|${lat}`, () => {
    const n = new Float32Array(size * size);
    tileFromLattice(lat, size, 41, n, (v) => (v - 0.5) * 1.3);
    tileFromLattice(lat * 2, size, 43, n, (v, old) => clamp((old + (v - 0.5) * 0.7) * 1.7, -1, 1));
    return { n, size };
  });
}

/* ---------- scratch surfaces ---------- */

let sampleCanvas, sampleCtx;
function sampler(w, h) {
  if (!sampleCanvas) {
    sampleCanvas = document.createElement('canvas');
    sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
  }
  if (sampleCanvas.width !== w || sampleCanvas.height !== h) { sampleCanvas.width = w; sampleCanvas.height = h; }
  else sampleCtx.clearRect(0, 0, w, h);
  sampleCtx.imageSmoothingEnabled = true;
  sampleCtx.imageSmoothingQuality = 'high';
  return sampleCtx;
}

export const pools = {};
export function buf(name, Type, n) {
  let b = pools[name];
  if (!b || b.length < n || b.length > n * 4 + 65536) b = pools[name] = new Type(n);
  return b;
}

/* ---------- grid sampling ---------- */

export function gridFor(preset, S, w, h) {
  const cx = S.cell, cy = preset === 'char' ? (S.cell * S.rowSpacing) / 100 : S.cell;
  const RH = (REF * h) / w;
  const cols = Math.ceil(REF / cx - 1e-6), rows = Math.ceil(RH / cy - 1e-6);
  return { cx, cy, cols, rows, ox: (REF - cols * cx) / 2, oy: (RH - rows * cy) / 2, RH };
}

// Returns per-cell tone (0 black .. 1 white, after levels) and alpha.
function sampleGrid(src, g, S, smear, glitch) {
  const { cols, rows, cx, cy, ox, oy, RH } = g;
  let k = S.cell < 5 ? 3 : 4;
  k = Math.max(1, Math.min(k, Math.floor(8192 / Math.max(cols, rows))));
  const w = cols * k, h = rows * k;
  if (h > 16000) throw new Error('This frame is too tall for the current Cell Size. Increase Cell Size.');
  const ctx = sampler(w, h);
  ctx.drawImage(src.draw, (-ox / cx) * k, (-oy / cy) * k, (REF / cx) * k, (RH / cy) * k);
  const px = ctx.getImageData(0, 0, w, h).data; // the only readback of the source per frame

  const n = w * h, L = buf('L', Float32Array, n), A = buf('A', Float32Array, n);
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const a = px[j + 3] / 255;
    A[i] = a;
    L[i] = (px[j] * 0.2126 + px[j + 1] * 0.7152 + px[j + 2] * 0.0722) * a; // alpha-weighted
  }
  if (smear && smear.amount > 0) smearRows(L, A, w, h, k, smear, (-oy / cy) * k, (RH / cy) * k);

  if (glitch) glitchCells(L, A, w, k, g, glitch);

  const tone = buf('tone', Float32Array, cols * rows), alpha = buf('alpha', Float32Array, cols * rows);
  // Edge cells hang over the frame; normalise their alpha by the part that is inside it.
  const inX = 1 + Math.min(0, ox) / cx, inY = 1 + Math.min(0, oy) / cy, kk = k * k;
  const bp = S.black, range = Math.max(1, S.white - S.black), gamma = 1 / S.mid;
  for (let r = 0; r < rows; r++) {
    const fy = r === 0 || r === rows - 1 ? inY : 1;
    for (let c = 0; c < cols; c++) {
      let l = 0, a = 0;
      for (let y = 0; y < k; y++) {
        let i = (r * k + y) * w + c * k;
        for (let x = 0; x < k; x++, i++) { l += L[i]; a += A[i]; }
      }
      const q = r * cols + c;
      const fx = c === 0 || c === cols - 1 ? inX : 1;
      let t = a > 0.001 ? clamp((l / a - bp) / range, 0, 1) : 1;
      if (gamma !== 1) t = Math.pow(t, gamma); // higher Midtones = lighter middle greys
      if (S.invert) t = 1 - t;
      tone[q] = t;
      alpha[q] = Math.min(1, a / kk / (fx * fy));
    }
  }
  return { tone, alpha };
}

// Offsets and stretches horizontal bands of the source from `start` down to the bottom.
function smearRows(L, A, w, h, k, { amount, start }, top, imgH) {
  const y0 = Math.max(0, Math.round(top + start * imgH));
  const pl = buf('pl', Float64Array, w + 1), pa = buf('pa', Float64Array, w + 1);
  for (let y = y0; y < h; y++) {
    const row = Math.floor(y / k);
    const ramp = Math.min(1, (y - y0 + 1) / (imgH * 0.05));
    const m = amount * ramp;
    const drift = (valueNoise(row * 0.31, 3.5, 5) - 0.5) * 2, band = valueNoise(row * 0.5, 9.5, 7);
    const pull = band * band * band; // most rows barely move, a few are dragged a long way
    const shift = Math.round(drift * m * (0.02 + 0.3 * pull) * w);
    const len = Math.round(m * (0.004 + 0.34 * pull) * w);
    const o = y * w;
    pl[0] = pa[0] = 0;
    for (let x = 0; x < w; x++) { pl[x + 1] = pl[x] + L[o + x]; pa[x + 1] = pa[x] + A[o + x]; }
    for (let x = 0; x < w; x++) {
      const a = clamp(x - shift - len, 0, w - 1), b = clamp(x - shift + len + 1, a + 1, w);
      L[o + x] = (pl[b] - pl[a]) / (b - a);
      A[o + x] = (pa[b] - pa[a]) / (b - a);
    }
  }
}

/* ---------- glitch ---------- */

// Plans one glitch pattern. It depends only on the seed, the settings and the clip time,
// so a scrubbed frame, the live preview and the exported file all show the same thing.
function planGlitch(S, g, time) {
  const tick = S.glitchSpeed > 0 ? Math.floor(time * S.glitchSpeed + 1e-4) : 0;
  const amt = S.glitchShift / 100, key = S.glitchSeed * 101 + tick;
  const shift = new Int32Array(g.rows), hot = new Uint8Array(g.rows);
  for (let r = 0; r < g.rows && amt > 0; r++) {
    const y = (r + 0.5) * g.cy;
    for (const [size, odds, reach, salt] of [[S.glitchSlice, 0.2 + 0.4 * amt, 0.3, 71], [S.glitchSlice * 0.37, 0.12 + 0.2 * amt, 0.55, 79]]) {
      const b = Math.floor(y / size);
      if (hash(b, key, salt) > odds) continue;
      const d = (hash(b, key, salt + 1) - 0.5) * 2;
      shift[r] += Math.round(d * reach * amt * g.cols);
    }
    if (shift[r]) hot[r] = 1;
  }
  const blocks = [];
  for (let i = 0, n = Math.round((S.glitchBlocks / 100) * 22); i < n; i++) {
    const h = (j) => hash(i, key, 83 + j);
    const bw = Math.max(2, Math.round((0.05 + 0.3 * h(0) ** 2) * g.cols)), bh = Math.max(1, Math.round(((14 + 90 * h(1) ** 2) / g.cy)));
    blocks.push({ x: Math.floor(h(2) * g.cols - bw / 3), y: Math.floor(h(3) * g.rows), w: bw, h: bh, dx: Math.round((h(4) - 0.5) * 0.5 * g.cols), dy: Math.round((h(5) - 0.5) * 0.3 * g.rows), invert: h(6) < 0.28 });
  }
  return { shift, hot, blocks, split: S.glitchSplit };
}

// Moves whole cells, so displaced parts still land exactly on the dot grid.
function glitchCells(L, A, w, k, g, { shift, blocks }) {
  const n = w * g.rows * k, sL = buf('gL', Float32Array, n), sA = buf('gA', Float32Array, n);
  for (let y = 0; y < g.rows * k; y++) {
    const s = shift[Math.floor(y / k)] * k, o = y * w;
    if (!s) continue;
    const d = ((s % w) + w) % w;
    for (const [src, tmp] of [[L, sL], [A, sA]]) {
      tmp.set(src.subarray(o, o + w));
      src.set(tmp.subarray(0, w - d), o + d);
      src.set(tmp.subarray(w - d, w), o);
    }
  }
  if (!blocks.length) return;
  sL.set(L.subarray(0, n)); sA.set(A.subarray(0, n));
  for (const b of blocks) {
    for (let y = Math.max(0, b.y); y < Math.min(g.rows, b.y + b.h); y++) for (let x = Math.max(0, b.x); x < Math.min(g.cols, b.x + b.w); x++) {
      const fx = clamp(x + b.dx, 0, g.cols - 1), fy = clamp(y + b.dy, 0, g.rows - 1);
      for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) {
        const to = (y * k + j) * w + x * k + i, from = (fy * k + j) * w + fx * k + i;
        A[to] = sA[from];
        L[to] = b.invert ? 255 * sA[from] - sL[from] : sL[from];
      }
    }
  }
}

/* ---------- mark rasterisers (write into a w × h band that starts at row y0) ---------- */

// shape 0 = circle, 1 = rounded square. `lev` is optional per-mark intensity.
function rasterDots(mask, w, h, y0, scale, n, X, Y, R, lev, shape, rough, tile) {
  for (let i = 0; i < n; i++) {
    const r = R[i] * scale;
    if (r < 0.04) continue;
    const x = X[i] * scale, y = Y[i] * scale - y0;
    const amp = rough * r * 0.56, reach = r + amp + 1;
    if (y + reach < 0 || y - reach > h) continue;
    const xa = Math.max(0, Math.floor(x - reach)), xb = Math.min(w - 1, Math.ceil(x + reach));
    const ya = Math.max(0, Math.floor(y - reach)), yb = Math.min(h - 1, Math.ceil(y + reach));
    // Keep total ink right when a dot is smaller than a pixel.
    const small = r < 0.5 ? (3 * r * r) / ((r + 0.5) ** 3) : Math.min(1, (1.04 * r * r) / (r * r + 1 / 12));
    const gain = 255 * small * (lev ? lev[i] : 1);
    const inner = Math.max(0, r - amp - 0.5), inner2 = inner * inner, outer2 = (reach) * (reach);
    let tx = 0, ty = 0, tn, ts = 0, tm = 0;
    if (amp > 0) { tn = tile.n; ts = tile.size; tm = ts - 1; tx = Math.floor(hash(i, 7, 61) * ts); ty = Math.floor(hash(i, 9, 67) * ts); }
    const cr = r * 0.38, hb = r * 0.92 - cr;
    const ox = Math.floor(x) + tx, oy = Math.floor(y) + ty, k = gain / 255, solid = gain >= 254.5;
    for (let py = ya; py <= yb; py++) {
      const dy = py + 0.5 - y, o = py * w;
      if (shape === 1) {
        const ay = Math.abs(dy) - hb, my = ay > 0 ? ay : 0;
        for (let qx = xa; qx <= xb; qx++) {
          const ax = Math.abs(qx + 0.5 - x) - hb, mx = ax > 0 ? ax : 0;
          const a = cr + 0.5 - (Math.sqrt(mx * mx + my * my) + Math.min(0, Math.max(ax, ay)));
          if (a > 0) { const m = mask[o + qx]; mask[o + qx] = m + (255 - m) * (a > 1 ? 1 : a) * k + 0.5; }
        }
        continue;
      }
      const dy2 = dy * dy, left = outer2 - dy2;
      if (left <= 0) continue;
      const half = Math.sqrt(left), xs = Math.max(xa, Math.ceil(x - half - 0.5)), xe = Math.min(xb, Math.floor(x + half - 0.5));
      const row = amp > 0 ? ((oy - py) & tm) * ts : 0;
      for (let qx = xs; qx <= xe; qx++) {
        const m = mask[o + qx];
        if (m > 252) continue; // already solid ink
        const dx = qx + 0.5 - x, d2 = dx * dx + dy2;
        let a = 1;
        if (d2 > inner2) {
          a = r + 0.5 - Math.sqrt(d2);
          if (amp > 0) a += amp * tn[row + ((ox - qx) & tm)];
          if (a <= 0) continue;
          if (a > 1) a = 1;
        } else if (solid) { mask[o + qx] = 255; continue; }
        mask[o + qx] = m + (255 - m) * a * k + 0.5;
      }
    }
  }
}

function rasterRect(mask, w, h, y0, xa, ya, xb, yb) {
  ya -= y0; yb -= y0;
  const x0 = Math.max(0, Math.floor(xa)), x1 = Math.min(w, Math.ceil(xb));
  for (let y = Math.max(0, Math.floor(ya)); y < Math.min(h, Math.ceil(yb)); y++) {
    const cy = Math.min(y + 1, yb) - Math.max(y, ya);
    for (let x = x0; x < x1; x++) {
      const a = cy * (Math.min(x + 1, xb) - Math.max(x, xa)), i = y * w + x;
      mask[i] = Math.max(mask[i], a * 255);
    }
  }
}

/* ---------- glyphs ---------- */

let fontEpoch = 0;
export const fontsChanged = () => { fontEpoch++; };
export const uniqueChars = (s) => [...new Set(Array.from(s.replace(/[\r\n\t]/g, '')))];

// Draws every glyph once into a strip and reads it back in one call.
function glyphStrip(chars, fontPx) {
  const box = Math.max(4, Math.ceil(fontPx * 1.35));
  const perRow = Math.max(1, Math.floor(8000 / box));
  const c = document.createElement('canvas');
  c.width = box * Math.min(perRow, chars.length);
  c.height = box * Math.ceil(chars.length / perRow);
  const x = c.getContext('2d', { willReadFrequently: true });
  x.font = `700 ${fontPx}px ${FONT}`;
  x.textAlign = 'center';
  x.textBaseline = 'alphabetic';
  const at = chars.map((ch, i) => {
    const gx = (i % perRow) * box, gy = Math.floor(i / perRow) * box;
    x.save();
    x.beginPath(); x.rect(gx, gy, box, box); x.clip();
    x.fillText(ch, gx + box / 2, gy + box / 2 + fontPx * 0.35);
    x.restore();
    return [gx, gy];
  });
  return { box, data: x.getImageData(0, 0, c.width, c.height).data, stride: c.width, at };
}

// Order is measured at a size tied to the settings, never to the output resolution,
// so preview and export always agree on which glyph is darker.
const orderCache = cache(12);
export function glyphOrder(charset, fontRef) {
  return orderCache(`${fontEpoch}|${fontRef.toFixed(2)}|${charset}`, () => {
    const chars = uniqueChars(charset);
    if (!chars.length) chars.push(' ');
    const s = glyphStrip(chars, clamp(fontRef * 4, 16, 160));
    const list = chars.map((ch, i) => {
      let ink = 0;
      const [gx, gy] = s.at[i];
      for (let y = 0; y < s.box; y++) for (let x = 0; x < s.box; x++) ink += s.data[((gy + y) * s.stride + gx + x) * 4 + 3];
      return { ch, ink };
    }).sort((a, b) => a.ink - b.ink);
    const lo = list[0].ink, hi = list[list.length - 1].ink || 1, N = list.length;
    // Blend measured ink with rank so clusters of similar glyphs all get used.
    const pos = list.map((g, i) => (N === 1 ? 0 : 0.5 * ((g.ink - lo) / Math.max(1, hi - lo)) + 0.5 * (i / (N - 1))));
    return { chars: list.map((g) => g.ch), cuts: pos.slice(1).map((p, i) => (p + pos[i]) / 2) };
  });
}

const atlasCache = cache(4);
export function glyphAtlas(chars, fontPx) {
  return atlasCache(`${fontEpoch}|${fontPx.toFixed(2)}|${chars.join('')}`, () => {
    const s = glyphStrip(chars, fontPx);
    return chars.map((_, i) => {
      const [gx, gy] = s.at[i];
      let x0 = s.box, x1 = -1, y0 = s.box, y1 = -1;
      for (let y = 0; y < s.box; y++) for (let x = 0; x < s.box; x++) {
        if (s.data[((gy + y) * s.stride + gx + x) * 4 + 3]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      }
      if (x1 < 0) return null;
      const w = x1 - x0 + 1, h = y1 - y0 + 1, a = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = s.data[((gy + y0 + y) * s.stride + gx + x0 + x) * 4 + 3];
      return { a, w, h, dx: x0 - s.box / 2, dy: y0 - s.box / 2 };
    });
  });
}

export function stamp(mask, w, h, y0, g, cx, cy, gain = 1) {
  const x = Math.round(cx + g.dx), y = Math.round(cy + g.dy) - y0;
  for (let j = Math.max(0, -y); j < g.h && y + j < h; j++) {
    const o = (y + j) * w + x, s = j * g.w;
    for (let i = Math.max(0, -x); i < g.w && x + i < w; i++) {
      const a = g.a[s + i] * gain;
      if (a > mask[o + i]) mask[o + i] = a;
    }
  }
}

/* ---------- preset passes: each returns paint(mask, w, h, y0, scale) ---------- */

// Fades faint dots out just above the cutoff so they shrink away instead of popping.
const cutHighlights = (cov, cut) => (cut <= 0 ? cov : cov <= cut ? 0 : cov * Math.min(1, (cov - cut) / (cut * 0.6 + 0.02)));

function dotsPass(preset, S, g, { tone, alpha }) {
  const n = g.cols * g.rows, X = buf('X', Float32Array, n), Y = buf('Y', Float32Array, n), R = buf('R', Float32Array, n);
  const maxR = (S.cell * S.dotSize) / 200, cut = S.cutoff / 100, halftone = preset === 'halftone';
  const jit = halftone ? (S.jitter / 100) * S.cell : 0, vary = halftone ? S.variation / 100 : 0;
  for (let r = 0, i = 0; r < g.rows; r++) for (let c = 0; c < g.cols; c++, i++) {
    const cov = cutHighlights((1 - tone[i]) * alpha[i], cut);
    let rad = maxR * Math.sqrt(cov); // dot area, not radius, follows tone
    X[i] = g.ox + (c + 0.5) * g.cx;
    Y[i] = g.oy + (r + 0.5) * g.cy;
    if (halftone && rad > 0) {
      if (vary) {
        const cluster = valueNoise(c * 0.45, r * 0.45, 19) - 0.5, own = hash(c, r, 29) - 0.5;
        rad *= Math.max(0.12, 1 + vary * (own * 1.5 + cluster * 0.9));
      }
      if (jit) {
        const ang = hash(c, r, 31) * Math.PI * 2, d = Math.sqrt(hash(c, r, 37)) * jit;
        X[i] += Math.cos(ang) * d; Y[i] += Math.sin(ang) * d;
      }
    }
    R[i] = rad;
  }
  const rough = halftone ? 0 : S.rough / 100;
  return (mask, w, h, y0, scale) =>
    rasterDots(mask, w, h, y0, scale, n, X, Y, R, null, 0, rough, rough ? edgeTile(S.cell * scale) : null);
}

function charPass(S, g, { tone, alpha }, hold) {
  const { cols, rows } = g, n = cols * rows;
  const fontRef = (S.cell * S.fontSize) / 100, { chars, cuts } = glyphOrder(S.charset, fontRef), N = chars.length;
  const pick = new Int32Array(n), BAR = 1e6;
  const key = `${cols}x${rows}|${fontRef}|${S.charset}|${S.bars}`;
  const prev = hold && hold.key === key ? hold.pick : null;
  const bars = S.bars / 100, barAt = bars > 0 ? 1 - 0.7 * bars : 2, pad = 0.022;
  for (let i = 0; i < n; i++) {
    const cov = (1 - tone[i]) * alpha[i], was = prev ? prev[i] : -1;
    if (cov >= barAt - (was === BAR ? pad : 0)) { pick[i] = BAR; continue; }
    let lo = 0, hi = N - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (cov < cuts[m]) hi = m; else lo = m + 1; }
    // Threshold buffer: stay on the previous neighbour until the tone clearly leaves it.
    if (was === lo - 1 && cov - cuts[was] < pad) lo = was;
    else if (was === lo + 1 && cuts[lo] - cov < pad) lo = was;
    pick[i] = lo;
  }
  if (hold) { hold.key = key; hold.pick = pick.slice(); } // the buffer compares tones, before mixing

  // Random Mix: each cell may swap its glyph for another one up to `reach` steps lighter or
  // darker. Blank glyphs stay blank so highlights keep their shape. The choice depends on
  // the cell and the seed only, so it holds still across video frames.
  const mix = (S.charMix || 0) / 100, first = chars.findIndex((ch) => ch.trim() !== '');
  if (mix > 0 && first >= 0 && N - first > 1) {
    const span = N - 1 - first, reach = mix * span, seed = 977 + (S.charSeed || 1);
    for (let i = 0; i < n; i++) {
      const v = pick[i];
      if (v === BAR || v < first) continue;
      let j = v + Math.round((hash(i % cols, (i / cols) | 0, seed) * 2 - 1) * reach) - first;
      j = Math.abs(j) % (2 * span); // reflect at both ends
      pick[i] = first + (j > span ? 2 * span - j : j);
    }
  }

  return (mask, w, h, y0, scale) => {
    const glyphs = glyphAtlas(chars, fontRef * scale), pxH = g.cy * scale;
    const gap = Math.max(0.8, pxH * 0.11);
    for (let r = 0; r < rows; r++) {
      const top = (g.oy + r * g.cy) * scale, mid = top + pxH / 2;
      if (mid + fontRef * scale * 1.5 + pxH < y0 || mid - fontRef * scale * 1.5 - pxH > y0 + h) continue;
      for (let c = 0; c < cols; c++) {
        let v = pick[r * cols + c];
        if (v === BAR) {
          let e = c;
          while (e + 1 < cols && pick[r * cols + e + 1] === BAR) e++;
          if (e > c) {
            rasterRect(mask, w, h, y0, (g.ox + c * g.cx) * scale, top + gap / 2, (g.ox + (e + 1) * g.cx) * scale, top + pxH - gap / 2);
            c = e;
            continue;
          }
          v = N - 1; // a lone dark cell stays a glyph
        }
        if (glyphs[v]) stamp(mask, w, h, y0, glyphs[v], (g.ox + (c + 0.5) * g.cx) * scale, mid);
      }
    }
  };
}

export function boxBlur(a, t, w, h, r) {
  // One horizontal and one vertical running-sum pass, edges fade to dark.
  const d = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    let s = 0; const o = y * w;
    for (let x = 0; x < Math.min(r, w); x++) s += a[o + x];
    for (let x = 0; x < w; x++) { if (x + r < w) s += a[o + x + r]; if (x - r - 1 >= 0) s -= a[o + x - r - 1]; t[o + x] = s / d; }
  }
  const col = new Float32Array(w);
  for (let y = 0; y < Math.min(r, h); y++) for (let x = 0; x < w; x++) col[x] += t[y * w + x];
  for (let y = 0; y < h; y++) {
    const add = y + r < h ? (y + r) * w : -1, sub = y - r - 1 >= 0 ? (y - r - 1) * w : -1, o = y * w;
    for (let x = 0; x < w; x++) { if (add >= 0) col[x] += t[add + x]; if (sub >= 0) col[x] -= t[sub + x]; a[o + x] = col[x] / d; }
  }
}

function ledPass(S, g, { tone, alpha }) {
  const { cols, rows } = g, n = cols * rows;
  const X = buf('X', Float32Array, n), Y = buf('Y', Float32Array, n), R = buf('R', Float32Array, n), V = buf('V', Float32Array, n);
  const maxR = (S.cell * S.ledSize) / 200, shape = S.shape === 'square' ? 1 : 0;
  // The light layer lives at a few px per cell, independent of output resolution.
  const q = S.cell >= 14 ? 4 : S.cell >= 6 ? 3 : 2, bs = q / S.cell;
  const bw = cols * q, bh = rows * q, bn = bw * bh;
  const light = buf('light', Uint8Array, bn).subarray(0, bn);
  light.fill(0);
  const LX = buf('LX', Float32Array, n), LY = buf('LY', Float32Array, n);
  for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++, i++) {
    const v = tone[i] * alpha[i];
    X[i] = g.ox + (c + 0.5) * g.cx; Y[i] = g.oy + (r + 0.5) * g.cy;
    LX[i] = (c + 0.5) * g.cx; LY[i] = (r + 0.5) * g.cy;
    V[i] = v < 0.025 ? 0 : v;
    R[i] = V[i] ? maxR * (0.4 + 0.6 * Math.sqrt(v)) : 0;
  }

  const under = buf('under', Float32Array, bn).subarray(0, bn);
  under.fill(0);
  rasterDots(light, bw, bh, 0, bs, n, LX, LY, R, V, shape, 0, null);
  const amount = S.streak / 100, strength = S.glow / 100;
  let streak = null;
  if (amount > 0) {
    // Seed with the brighter marks, then drag them along the angle with doubling steps.
    streak = buf('streakA', Float32Array, bn).subarray(0, bn);
    for (let i = 0; i < bn; i++) streak[i] = clamp((light[i] / 255 - 0.22) / 0.5, 0, 1);
    const a = (S.angle * Math.PI) / 180, ux = Math.cos(a), uy = -Math.sin(a);
    const reach = (1 + amount * 9) * q; // trail length in light-layer px
    let tmp = buf('streakB', Float32Array, bn).subarray(0, bn);
    for (let d = 1; d < reach; d *= 2) {
      const keep = Math.exp((-1.5 * d) / reach), sx = ux * d, sy = uy * d;
      const fx = Math.floor(sx), fy = Math.floor(sy), u = sx - fx, v = sy - fy;
      const w00 = (1 - u) * (1 - v) * keep, w10 = u * (1 - v) * keep, w01 = (1 - u) * v * keep, w11 = u * v * keep;
      tmp.set(streak); // trails simply stop at the frame edge
      const xs = Math.max(0, -fx), xe = Math.min(bw, bw - 1 - fx), ye = Math.min(bh, bh - 1 - fy);
      for (let y = Math.max(0, -fy); y < ye; y++) {
        const o = y * bw;
        let p = (y + fy) * bw + xs + fx;
        for (let x = xs; x < xe; x++, p++) {
          const s = streak[p] * w00 + streak[p + 1] * w10 + streak[p + bw] * w01 + streak[p + bw + 1] * w11;
          if (s > tmp[o + x]) tmp[o + x] = s;
        }
      }
      [streak, tmp] = [tmp, streak];
    }
  }
  const streakGain = 0.22 + 0.75 * amount;
  if (strength > 0) {
    for (let i = 0; i < bn; i++) under[i] = light[i] / 255 + (streak ? streak[i] * streakGain * 0.5 : 0);
    const rad = Math.max(1, Math.round((S.glowRadius * bs) / 1.7)), t = buf('blur', Float32Array, bn);
    for (let p = 0; p < 3; p++) boxBlur(under, t, bw, bh, rad);
    // Soft shoulder: the glow never gets bright enough to swallow the gaps between LEDs.
    for (let i = 0; i < bn; i++) under[i] = 0.62 * (1 - Math.exp(-strength * 2.4 * Math.max(0, under[i])));
    // Nearby unlit LEDs catch a little of the glow, which keeps the lattice visible in the halo.
    for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++, i++) {
      const lit = under[(r * q + (q >> 1)) * bw + c * q + (q >> 1)] * 0.4;
      if (lit > V[i] && lit > 0.02) { V[i] = lit; R[i] = Math.max(R[i], maxR * 0.55); }
    }
  }
  if (streak) for (let i = 0; i < bn; i++) under[i] = 1 - (1 - under[i]) * (1 - Math.min(0.76, streak[i] * streakGain));
  const hasUnder = streak || strength > 0;

  return (mask, w, h, y0, scale) => {
    if (hasUnder) {
      // Bilinear upscale: blend two rows once, then step across.
      const st = bs / scale, x0 = -g.ox * bs - 0.5 + st / 2, line = new Float32Array(bw);
      const xi = new Int32Array(w), xu = new Float32Array(w);
      for (let x = 0; x < w; x++) { const fx = clamp(x * st + x0, 0, bw - 1.001); xi[x] = fx; xu[x] = fx - xi[x]; }
      for (let y = 0; y < h; y++) {
        const fy = clamp((y + y0) * st - g.oy * bs - 0.5 + st / 2, 0, bh - 1.001), yi = fy | 0, v = fy - yi, o = y * w, a = yi * bw;
        for (let x = 0; x < bw; x++) { const t = under[a + x] * 255; line[x] = t + (under[a + bw + x] * 255 - t) * v + 0.5; }
        for (let x = 0; x < w; x++) { const p = xi[x], t = line[p]; mask[o + x] = t + (line[p + 1] - t) * xu[x]; }
      }
    }
    rasterDots(mask, w, h, y0, scale, n, X, Y, R, V, shape, 0, null); // crisp cores on top
  };
}

/* ---------- colour ---------- */

export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const LE = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
export const pack = (r, g, b, a) => (LE ? ((a << 24) | (b << 16) | (g << 8) | r) : ((r << 24) | (g << 16) | (b << 8) | a)) >>> 0;

export function colourTable(fg, bg, grain, transparent) {
  const F = rgb(fg), B = rgb(bg), levels = grain > 0 && !transparent ? 32 : 1, t = new Uint32Array(levels * 256);
  for (let l = 0; l < levels; l++) {
    const d = levels === 1 ? 0 : l === 0 ? -95 * grain : (l / 31 - 0.5) * 46 * grain;
    for (let m = 0; m < 256; m++) {
      const a = m / 255, mix = (i) => Math.round(clamp(B[i] + d, 0, 255) * (1 - a) + F[i] * a);
      t[(l << 8) | m] = transparent ? pack(F[0], F[1], F[2], m) : pack(mix(0), mix(1), mix(2), 255);
    }
  }
  return t;
}

// Colour split: red reads the mask to the left and blue to the right, so it works for dark
// ink on paper and for light on black alike. Glitched slices split further than the rest.
function paintSplit(out, mask, W, h, y0, scale, table, tile, g, glitch, S, transparent) {
  const R = pack(255, 0, 0, 0), G = pack(0, 255, 0, 255), B = pack(0, 0, 255, 0), F = rgb(S.fg), P = rgb(S.bg);
  for (let y = 0; y < h; y++) {
    const row = clamp(Math.floor(((y + y0 + 0.5) / scale - g.oy) / g.cy), 0, g.rows - 1);
    const d = Math.round(glitch.split * scale * (glitch.hot[row] ? 1.6 : 0.5)), o = y * W;
    const t = tile ? ((y + y0) % tile.size) * tile.size : 0;
    for (let x = 0; x < W; x++) {
      const i = o + x, m = mask[i], a = x >= d ? mask[i - d] : m, b = x + d < W ? mask[i + d] : m; // no fringe at the frame edge
      if (transparent) {
        const top = Math.max(a, m, b);
        out[i] = top ? pack((P[0] * (top - a) + F[0] * a) / top, (P[1] * (top - m) + F[1] * m) / top, (P[2] * (top - b) + F[2] * b) / top, top) : 0;
      } else {
        const gr = tile ? tile.g[t + (x % tile.size)] << 8 : 0;
        out[i] = (table[gr | a] & R) | (table[gr | m] & G) | (table[gr | b] & B);
      }
    }
  }
}

/* ---------- entry point ---------- */

let raster = null; // reused between frames of the same size

// src: { draw: CanvasImageSource, w, h }. hold: glyph state kept between playback frames.
export function renderGrid(ctx, W, H, src, preset, S, { transparent = false, hold = null, time = 0 } = {}) {
  const g = gridFor(preset, S, src.w, src.h), scale = W / REF;
  const smear = preset === 'halftone' ? { amount: S.smear / 100, start: S.smearStart / 100 } : null;
  const glitch = S.glitch ? planGlitch(S, g, time) : null;
  const cells = sampleGrid(src, g, S, smear, glitch);
  const paint = preset === 'char' ? charPass(S, g, cells, hold) : preset === 'led' ? ledPass(S, g, cells) : dotsPass(preset, S, g, cells);

  const grain = preset === 'printed' && !transparent ? S.grain / 100 : 0;
  const table = colourTable(S.fg, S.bg, grain, transparent), tile = grain > 0 ? grainTile(scale) : null;

  // Large exports are painted in horizontal bands to keep memory flat.
  const band = Math.min(H, Math.max(64, Math.floor(6e6 / W)));
  if (!raster || raster.W !== W || raster.band !== band) {
    const img = ctx.createImageData(W, band);
    raster = { W, band, img, out: new Uint32Array(img.data.buffer), mask: new Uint8Array(W * band) };
  }
  const { img, out, mask } = raster;
  if (W * band > 5e6) raster = null; // do not hold on to export-sized buffers
  for (let y0 = 0; y0 < H; y0 += band) {
    const h = Math.min(band, H - y0);
    mask.fill(0);
    paint(mask, W, h, y0, scale);
    if (glitch && glitch.split > 0) paintSplit(out, mask, W, h, y0, scale, table, tile, g, glitch, S, transparent);
    else if (tile) {
      const { g: gr, size } = tile;
      for (let y = 0, i = 0; y < h; y++) {
        const o = ((y + y0) % size) * size;
        for (let x = 0; x < W; x += size) for (let p = o, e = o + Math.min(size, W - x); p < e; p++, i++) out[i] = table[(gr[p] << 8) | mask[i]];
      }
    } else for (let i = 0, n = W * h; i < n; i++) out[i] = table[mask[i]];
    ctx.putImageData(img, 0, y0, 0, 0, W, h);
  }
}

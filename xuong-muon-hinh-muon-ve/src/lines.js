// Line Screen — Rough Ink. Evenly spaced lines whose width follows the picture underneath:
// thin or broken in highlights, distinct in midtones, merging into solid ink in shadows.
// Every texture is fixed to the frame in reference units (width 1080), so it holds still
// across video frames and matches between preview and export.
import { REF, clamp, cache, tileFromLattice, colourTable } from './engine.js';

let probe, probeCtx;
const STEP = 1.5; // reference px per luminance sample

// Ink amount (0..1) on a reduced grid, after levels. Transparent pixels carry no ink.
function inkMap(src, S) {
  const w = Math.ceil(REF / STEP), h = Math.max(1, Math.ceil((REF * src.h) / src.w / STEP));
  if (!probe) { probe = document.createElement('canvas'); probeCtx = probe.getContext('2d', { willReadFrequently: true }); }
  if (probe.width !== w || probe.height !== h) { probe.width = w; probe.height = h; } else probeCtx.clearRect(0, 0, w, h);
  probeCtx.imageSmoothingQuality = 'high';
  probeCtx.drawImage(src.draw, 0, 0, w, h);
  const d = probeCtx.getImageData(0, 0, w, h).data, ink = new Float32Array(w * h);
  const bp = S.black, range = Math.max(1, S.white - S.black), gamma = 1 / S.mid;
  for (let i = 0, j = 0; i < ink.length; i++, j += 4) {
    const a = d[j + 3] / 255;
    if (!a) continue;
    let t = clamp(((d[j] * 0.2126 + d[j + 1] * 0.7152 + d[j + 2] * 0.0722) - bp) / range, 0, 1);
    if (gamma !== 1) t = Math.pow(t, gamma);
    if (S.invert) t = 1 - t;
    ink[i] = (1 - t) * a;
  }
  return { ink, w, h };
}

// Smooth noise in -1..1 laid on output pixels with features `feature` reference px wide.
// Its period is an exact number of features, so the pattern is the same at every scale.
const noiseCache = cache(6);
function noiseTile(feature, scale, seed) {
  const cells = 48, size = Math.max(16, Math.round(cells * feature * scale));
  return noiseCache(`${size}|${seed}`, () => {
    const n = new Float32Array(size * size);
    tileFromLattice(cells, size, seed, n, (v) => (v - 0.5) * 1.4);
    tileFromLattice(cells * 2, size, seed + 1, n, (v, o) => clamp(o + (v - 0.5) * 0.7, -1, 1));
    return { n, size };
  });
}

export function lineAngle(S) { return S.lineMode === 'horizontal' ? 0 : S.lineMode === 'vertical' ? 90 : S.angle; }

export function renderLines(ctx, W, H, src, S, { transparent = false } = {}) {
  const s = W / REF, RH = (REF * src.h) / src.w, map = inkMap(src, S);
  const phi = (lineAngle(S) * Math.PI) / 180, ax = Math.cos(phi), ay = -Math.sin(phi), nx = -ay, ny = ax; // along, across
  const cx = REF / 2, cy = RH / 2, sp = S.lineSpacing, maxHalf = (sp * S.lineWidth) / 200;
  const U = (Math.abs(REF * nx) + Math.abs(RH * ny)) / 2 + sp, V = (Math.abs(REF * ax) + Math.abs(RH * ay)) / 2 + 2;
  const k0 = Math.floor(-U / sp), lines = Math.ceil(U / sp) - k0 + 1, len = Math.ceil(2 * V * s) + 2;
  const cut = S.cutoff / 100;

  // Half-width of every line along its length, one value per output pixel of travel.
  const prof = new Float32Array(lines * len);
  for (let k = 0; k < lines; k++) {
    const u = (k0 + k) * sp, bx = cx + u * nx, by = cy + u * ny, row = k * len;
    for (let i = 0; i < len; i++) {
      const v = i / s - V, x = (bx + v * ax) / STEP - 0.5, y = (by + v * ay) / STEP - 0.5;
      if (x < -0.5 || y < -0.5 || x > map.w - 0.5 || y > map.h - 0.5) continue;
      const xi = clamp(Math.floor(x), 0, map.w - 2), yi = clamp(Math.floor(y), 0, map.h - 2), fx = clamp(x - xi, 0, 1), fy = clamp(y - yi, 0, 1), p = yi * map.w + xi;
      const a = map.ink[p] + (map.ink[p + 1] - map.ink[p]) * fx, b = map.ink[p + map.w] + (map.ink[p + map.w + 1] - map.ink[p + map.w]) * fx;
      let ink = a + (b - a) * fy;
      if (cut > 0) ink = ink <= cut ? 0 : ink * Math.min(1, (ink - cut) / (cut * 0.6 + 0.02)); // faint segments fade out
      prof[row + i] = ink * maxHalf * s;
    }
  }

  const rough = S.rough / 100, drop = S.dropout / 100;
  const bumps = rough > 0 ? noiseTile(Math.max(0.8, sp * 0.32), s, 811) : null, amp = rough * Math.max(0.6, sp * 0.24) * s;
  const holes = drop > 0 ? noiseTile(Math.max(0.7, sp * 0.13), s, 821) : null;
  const specks = drop > 0 ? noiseTile(Math.max(0.6, sp * 0.1), s, 831) : null;
  const gapAt = 1 - 0.32 * drop, speckAt = -1 + 0.2 * drop, near = sp * 0.55 * s;

  const img = ctx.createImageData(W, H), out = new Uint32Array(img.data.buffer), table = colourTable(S.fg, S.bg, 0, transparent);
  const du = nx / s, dv = ax / s, spPx = sp * s;
  for (let y = 0; y < H; y++) {
    const ry = (y + 0.5) / s - cy;
    let u = ((0.5 / s) - cx) * nx + ry * ny, v = ((0.5 / s) - cx) * ax + ry * ay;
    const ty = bumps ? (y % bumps.size) * bumps.size : 0, hy = holes ? (y % holes.size) * holes.size : 0, sy = specks ? (y % specks.size) * specks.size : 0;
    for (let x = 0, o = y * W; x < W; x++, o++, u += du, v += dv) {
      const t = u / sp - k0, k = Math.round(t), iv = Math.round((v + V) * s);
      let c = 0, edge = 1e9;
      for (let j = k - 1; j <= k + 1; j++) {
        if (j < 0 || j >= lines) continue;
        const half = prof[j * len + iv];
        if (!(half > 0)) continue;
        const d = Math.abs(t - j) * spPx, gap = half - d;
        if (gap > -edge) edge = -gap;
        let a = gap + 0.5;
        if (a > c) c = a;
      }
      // Rough edges: only pixels near an edge can change.
      if (bumps && edge < amp + 1 && edge > -amp - 1) {
        const a = -edge + 0.5 + amp * bumps.n[ty + (x % bumps.size)];
        c = a;
      }
      if (c > 1) c = 1;
      if (holes && c > 0 && holes.n[hy + (x % holes.size)] > gapAt) c *= clamp((1 - holes.n[hy + (x % holes.size)]) / (1 - gapAt) * 2 - 1, 0, 1);
      if (specks && c < 1 && edge < near && specks.n[sy + (x % specks.size)] < speckAt) c = 1;
      out[o] = table[c <= 0 ? 0 : (c * 255 + 0.5) | 0];
    }
  }
  ctx.putImageData(img, 0, 0);
}

// Scanline Glitch and Disintegration. Unlike the grid presets these keep the source pixels,
// so they work on a full-resolution copy of the frame. Sizes are in reference units (frame
// width = 1080), and every random choice comes from the seed and the clip time.
import { REF, clamp, pack, hash, valueNoise, cache, tileFromLattice, rgb, pools, buf, glyphOrder, glyphAtlas, stamp, boxBlur } from './engine.js';
import { melt, entropy } from './motion.js';

/* ---------- shared: read the frame, hold the output ---------- */

let readCanvas, readCtx;
export function readSource(src, W, H, S, mono) {
  if (!readCanvas) { readCanvas = document.createElement('canvas'); readCtx = readCanvas.getContext('2d', { willReadFrequently: true }); }
  if (readCanvas.width !== W || readCanvas.height !== H) { readCanvas.width = W; readCanvas.height = H; } else readCtx.clearRect(0, 0, W, H);
  readCtx.imageSmoothingQuality = 'high';
  readCtx.drawImage(src.draw, 0, 0, W, H);
  const d = readCtx.getImageData(0, 0, W, H).data;
  if (W * H > 5e6) readCanvas.width = readCanvas.height = 1; // release export-sized memory
  const plain = S.black === 0 && S.white === 255 && S.mid === 1 && !S.invert;
  if (plain && !mono) return d;
  const lut = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    const t = Math.pow(clamp((i - S.black) / Math.max(1, S.white - S.black), 0, 1), 1 / S.mid);
    lut[i] = Math.round((S.invert ? 1 - t : t) * 255);
  }
  if (mono) for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = lut[(d[i] * 54 + d[i + 1] * 183 + d[i + 2] * 19) >> 8];
  else for (let i = 0; i < d.length; i += 4) { d[i] = lut[d[i]]; d[i + 1] = lut[d[i + 1]]; d[i + 2] = lut[d[i + 2]]; }
  return d;
}

let held = null;
function output(ctx, W, H) {
  if (!held || held.width !== W || held.height !== H) held = ctx.createImageData(W, H);
  const img = held;
  if (W * H > 5e6) held = null;
  return img;
}

// Lays the pixels over the background, or leaves them as they are for transparent output.
function overBackground(o, bg) {
  const [r, g, b] = rgb(bg), u = new Uint32Array(o.buffer), full = pack(0, 0, 0, 255);
  for (let j = 0; j < u.length; j++) {
    if ((u[j] & full) === (full | 0)) continue;
    const i = j * 4, a = o[i + 3];
    if (a === 0) { o[i] = r; o[i + 1] = g; o[i + 2] = b; }
    else { const k = a / 255; o[i] = r + (o[i] - r) * k; o[i + 1] = g + (o[i + 1] - g) * k; o[i + 2] = b + (o[i + 2] - b) * k; }
    o[i + 3] = 255;
  }
}

export const compass = (deg) => { const a = (deg * Math.PI) / 180; return [Math.cos(a), -Math.sin(a)]; }; // 0 = right, 90 = up

/* ---------- Scanline Glitch ---------- */

export function renderScan(ctx, W, H, src, S, { transparent = false, time = 0 } = {}) {
  const s = W / REF, RH = (REF * src.h) / src.w;
  const base = readSource(src, W, H, S, S.mono), from = new Uint32Array(base.buffer, base.byteOffset, W * H);
  const img = output(ctx, W, H), to = new Uint32Array(img.data.buffer);
  to.set(from);

  const key = S.seed * 977 + (S.animate ? Math.floor(time * S.glitchRate + 1e-4) : 0);
  const rx = S.region.x * REF, rw = S.region.w * REF, end = (S.region.y + S.region.h) * RH;
  for (let i = 0, y = S.region.y * RH; y < end; i++) {
    const h = (j) => hash(i, key, 200 + j);
    const thick = h(0) < 0.14, top = y;
    y += S.sliceHeight * (thick ? 1.2 + 1.8 * h(1) : 0.16 + 0.5 * h(1)); // many thin slices, a few thick breaks
    if (h(2) > S.sliceDensity / 100) continue;
    const ya = Math.round(top * s), yb = Math.min(H, Math.max(ya + 1, Math.round(Math.min(y, end) * s)));
    const dir = S.shiftDir === 'left' ? -1 : S.shiftDir === 'right' ? 1 : h(3) < 0.5 ? -1 : 1;
    const shift = Math.round(dir * S.shiftDistance * (thick ? 0.2 + 0.5 * h(4) : 0.1 + 0.9 * h(4) ** 1.4) * s);
    const part = 0.45 + 0.55 * h(5), x0 = Math.round((rx + rw * (1 - part) * h(6)) * s), x1 = Math.round(x0 + rw * part * s);
    // Clip so both the copied and the redrawn strip stay inside the frame.
    const a = Math.max(0, x0, -shift), b = Math.min(W, x1, W - shift);
    if (shift && b > a) for (let r = ya; r < yb; r++) to.set(from.subarray(r * W + a, r * W + b), r * W + a + shift);

    // Smear: a sliver of the strip is stretched along the row.
    if (S.smear > 0 && h(7) < 0.55) {
      const len = Math.round(S.smear * (0.3 + 0.7 * h(8)) * s), sliver = Math.max(1, Math.min(len * 0.07, 9 * s));
      const at = Math.round((rx + rw * (0.12 + 0.76 * h(9))) * s), start = at + shift;
      for (let q = 0; q < len; q++) {
        const dx = start + dir * q;
        if (dx < 0 || dx >= W) break;
        const sx = clamp(Math.round(at + (dir * q * sliver) / len), 0, W - 1);
        for (let r = ya; r < yb; r++) to[r * W + dx] = from[r * W + sx];
      }
    }
  }

  const o = img.data;
  if (!transparent) overBackground(o, S.bg);
  if (S.scanlines > 0) {
    const k = S.scanlines / 100, period = 4 * s; // line coverage is exact, so it survives any preview size
    const inked = (v) => Math.floor(v / period) * period * 0.5 + Math.min(v % period, period * 0.5);
    for (let y = 0; y < H; y++) {
      const c = inked(y + 1) - inked(y), mul = 1 - 0.78 * k * c, add = 34 * k * (1 - c);
      for (let i = y * W * 4, e = i + W * 4; i < e; i += 4) { o[i] = o[i] * mul + add; o[i + 1] = o[i + 1] * mul + add; o[i + 2] = o[i + 2] * mul + add; }
    }
  }
  ctx.putImageData(img, 0, 0);
}

/* ---------- Disintegration ---------- */

// Progress (0..1) of an animated still. One loop lasts S.loopDur seconds; time 0 and time
// loopDur are the same frame in Ping-Pong, so exports stop one frame short of it.
export function stillProgress(S, time) {
  const at = (((time / S.loopDur) % 1) + 1) % 1, leg = S.loopOut === 'cycle' ? at : 1 - Math.abs(2 * at - 1);
  return (S.maxDissolve / 100) * (S.easing === 'linear' ? leg : 0.5 - 0.5 * Math.cos(Math.PI * leg));
}

// Progress (0..1) for a clip time. Without Animate Progress the slider value holds throughout.
export function progressAt(S, time, duration) {
  if (!S.animate || !duration) return S.progress / 100;
  const a = (S.animStart / 100) * duration, b = (S.animEnd / 100) * duration;
  const t = clamp((time - a) / Math.max(1e-3, b - a), 0, 1);
  return (S.animFrom + (S.animTo - S.animFrom) * t) / 100;
}

const erosionCache = cache(3);
function erosionTile(scale) { // one tile spans 1080 reference px; values spread over 0..1
  const size = clamp(2 ** Math.round(Math.log2(REF * scale)), 256, 2048);
  return erosionCache(size, () => {
    const n = new Float32Array(size * size);
    tileFromLattice(9, size, 301, n, (v) => v * 0.42);
    tileFromLattice(54, size, 302, n, (v, o) => o + v * 0.3);
    tileFromLattice(250, size, 303, n, (v, o) => clamp(0.5 + (o + v * 0.28 - 0.5) * 1.7, 0.015, 0.985));
    return { n, size, step: size / REF, mask: size - 1 };
  });
}
let flow = null;
export function flowTile() {
  if (!flow) {
    flow = new Float32Array(256 * 256);
    tileFromLattice(6, 256, 311, flow, (v) => (v - 0.5) * 1.5);
    tileFromLattice(17, 256, 312, flow, (v, o) => o + (v - 0.5) * 1.1);
  }
  return flow;
}
export const flowAt = (f, x, y) => f[((y * 0.237) & 255) * 256 + ((x * 0.237) & 255)];

function alphaBox(src) {
  const w = 96, h = Math.max(1, Math.min(400, Math.round((96 * src.h) / src.w))), c = alphaBox.c ||= document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(src.draw, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data;
  let l = w, r = -1, t = h, b = -1;
  for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) if (d[(y * w + i) * 4 + 3] > 12) { l = Math.min(l, i); r = Math.max(r, i); t = Math.min(t, y); b = Math.max(b, y); }
  return r < 0 ? null : { x: l / w, y: t / h, w: (r - l + 1) / w, h: (b - t + 1) / h };
}

function blend(o, i, r, g, b, a) { // source-over on straight alpha
  const A = o[i + 3];
  if (A === 255) { o[i] += (r - o[i]) * a; o[i + 1] += (g - o[i + 1]) * a; o[i + 2] += (b - o[i + 2]) * a; return; }
  const k = A / 255, t = a + k * (1 - a), w = a / t;
  o[i] += (r - o[i]) * w; o[i + 1] += (g - o[i + 1]) * w; o[i + 2] += (b - o[i + 2]) * w; o[i + 3] = Math.min(255, t * 255 + 0.5);
}

// Angle table (4096 steps per turn) and 64 chip outlines, shared by every mark.
const TURN = 4096, SIN = Float32Array.from({ length: TURN + TURN / 4 }, (_, i) => Math.sin((i / TURN) * 2 * Math.PI));
const toStep = TURN / (2 * Math.PI);
const CHIPS = Float32Array.from({ length: 64 * 6 }, (_, j) => {
  const v = j / 6 | 0, skew = hash(v, 1, 61), a = hash(v, 2, 61) * 6.283 + [0, 1.7 + skew, 3.3 + skew * 1.8][(j % 6) >> 1];
  return j & 1 ? Math.sin(a) : Math.cos(a);
});

// One irregular chip: a circle cut by three random edges.
function shard(o, W, H, x, y, r, cr, cg, cb, alpha, spin) {
  const reach = r * 1.15 + 0.6;
  const xa = Math.max(0, Math.floor(x - reach)), xb = Math.min(W - 1, Math.floor(x + reach)), ya = Math.max(0, Math.floor(y - reach)), yb = Math.min(H - 1, Math.floor(y + reach));
  if (xa > xb || ya > yb) return;
  const gain = alpha * (r < 0.5 ? (3 * r * r) / (r + 0.5) ** 3 : 1), v = (spin * 64 | 0) % 64 * 6;
  const c1 = CHIPS[v], s1 = CHIPS[v + 1], c2 = CHIPS[v + 2], s2 = CHIPS[v + 3], c3 = CHIPS[v + 4], s3 = CHIPS[v + 5], cut = r * 0.72, tiny = r < 0.9;
  const R = (tiny ? r : r * 1.15) + 0.5, out2 = R * R, in2 = R > 1 ? (R - 1) ** 2 : 0;
  for (let py = ya; py <= yb; py++) {
    const dy = py + 0.5 - y, dy2 = dy * dy;
    for (let px = xa; px <= xb; px++) {
      const dx = px + 0.5 - x, d2 = dx * dx + dy2;
      if (d2 >= out2) continue;
      let a = 1;
      if (!tiny) {
        const e1 = dx * c1 + dy * s1, e2 = dx * c2 + dy * s2, e3 = dx * c3 + dy * s3;
        a = cut + 0.5 - (e1 > e2 ? (e1 > e3 ? e1 : e3) : e2 > e3 ? e2 : e3);
        if (a <= 0) continue;
      }
      if (d2 > in2) { const q = R - Math.sqrt(d2); if (q < a) a = q; }
      a = (a > 1 ? 1 : a) * gain;
      const i = (py * W + px) * 4;
      if (o[i + 3] === 255) { const k = 1 - a; o[i] = o[i] * k + cr * a + 0.5; o[i + 1] = o[i + 1] * k + cg * a + 0.5; o[i + 2] = o[i + 2] * k + cb * a + 0.5; }
      else blend(o, i, cr, cg, cb, a);
    }
  }
}

export function renderDissolve(ctx, W, H, src, S, { transparent = false, time = 0, duration = 0, still = false } = {}) {
  const s = W / REF, RH = (REF * src.h) / src.w, P = still ? stillProgress(S, time) : progressAt(S, time, duration);
  const base = readSource(src, W, H, S, false), img = output(ctx, W, H), o = img.data;
  o.set(base);
  const box = S.regionMode === 'rect' ? S.region : S.regionMode === 'alpha' ? alphaBox(src) : { x: 0, y: 0, w: 1, h: 1 };
  if (P <= 0 || !box) {
    if (!transparent) overBackground(o, S.bg);
    ctx.putImageData(img, 0, 0);
    return;
  }

  // The front: t runs 0..1 across the region along Dissolve Direction. A spot breaks off
  // once (front - t) / soft passes its own threshold. Pixels and marks share that test.
  const rx = box.x * REF, ry = box.y * RH, rw = box.w * REF, rh = box.h * RH, mx = rx + rw / 2, my = ry + rh / 2;
  const [ux, uy] = compass(S.dissolveDir), ext = Math.abs(rw * ux) + Math.abs(rh * uy), wide = Math.abs(rw * uy) + Math.abs(rh * ux);
  const soft = Math.max(0.004, (S.softness / 100) * 0.8), front = P * (1 + soft);
  // Entropy spreads from a point instead, so its front is a circle around Dissolve Origin.
  const origin = { x: S.origin.x * REF, y: S.origin.y * RH };
  const widest = Math.max(1, Math.hypot(Math.max(Math.abs(rx - origin.x), Math.abs(rx + rw - origin.x)), Math.max(Math.abs(ry - origin.y), Math.abs(ry + rh - origin.y))));
  const tAt = S.motion === 'entropy' ? (x, y) => (Math.hypot(x - origin.x, y - origin.y) / widest) ** 0.62 : (x, y) => ((x - mx) * ux + (y - my) * uy) / ext + 0.5;
  const xa = Math.max(0, Math.round(rx * s)), xb = Math.min(W, Math.round((rx + rw) * s)), ya = Math.max(0, Math.round(ry * s)), yb = Math.min(H, Math.round((ry + rh) * s));
  const alphaAt = (x, y) => { const X = Math.floor(x * s), Y = Math.floor(y * s); return X < 0 || Y < 0 || X >= W || Y >= H ? -1 : (Y * W + X) * 4; };
  const late = Math.max(0, P - 0.85) / 0.15 * 0.3; // marks keep leaving after the last pixel has broken off
  const f = { ctx, W, H, s, RH, S, P, base, o, rx, ry, rw, rh, mx, my, ux, uy, ext, wide, soft, front, tAt, xa, xb, ya, yb, alphaAt, late, transparent, origin };
  if (S.motion === 'melt' || S.motion === 'entropy') {
    if (!transparent) overBackground(o, S.bg);
    if (S.motion === 'melt') melt(f); else entropy(f);
  } else if (S.mode === 'glyphs') glyphs(f); else dust(f);
  ctx.putImageData(img, 0, 0);
}

const markCache = cache(2);

// Small chips are drawn from ready-made coverage lists (64 outlines, 16 sizes, 4 sub-pixel
// positions) built on first use. Large ones and those at the frame edge are drawn directly.
const chipCache = cache(3);
export function chipPainter(o, W, H, maxR) {
  if (maxR > 14) return (x, y, r, R, G, B, a, spin) => shard(o, W, H, x, y, r, R, G, B, a, spin);
  const pad = Math.ceil(maxR * 1.15 + 1.6), n = pad * 2 + 1;
  const lists = chipCache(`${maxR.toFixed(3)}|${W}`, () => []);
  const build = (size, spin, fx, fy) => {
    const t = new Uint8Array(n * n * 4);
    for (let i = 3; i < t.length; i += 4) t[i] = 255;
    shard(t, n, n, pad + 0.25 + fx * 0.5, pad + 0.25 + fy * 0.5, ((size + 0.5) / 16) * maxR, 255, 255, 255, 1, (spin + 0.5) / 64);
    const at = [], cover = [];
    for (let i = 0; i < n * n; i++) if (t[i * 4]) { at.push((((i / n | 0) - pad) * W + (i % n) - pad) * 4); cover.push(t[i * 4] / 255); }
    return { at: Int32Array.from(at), cover: Float32Array.from(cover) };
  };
  return (x, y, r, R, G, B, a, spin) => {
    const X = Math.floor(x), Y = Math.floor(y);
    if (X < pad || Y < pad || X >= W - pad || Y >= H - pad) return shard(o, W, H, x, y, r, R, G, B, a, spin);
    const size = Math.min(15, (r / maxR) * 16 | 0), v = (spin * 64 | 0) & 63, fx = x - X < 0.5 ? 0 : 1, fy = y - Y < 0.5 ? 0 : 1;
    const { at, cover } = lists[(size * 64 + v) * 4 + fx * 2 + fy] ||= build(size, v, fx, fy), p = (Y * W + X) * 4;
    for (let k = 0; k < at.length; k++) {
      const i = p + at[k], c = cover[k] * a;
      if (o[i + 3] === 255) { const q = 1 - c; o[i] = o[i] * q + R * c + 0.5; o[i + 1] = o[i + 1] * q + G * c + 0.5; o[i + 2] = o[i + 2] * q + B * c + 0.5; }
      else blend(o, i, R, G, B, c);
    }
  };
}
export const SPAN = 0.5; // a mark lives while the front moves this share of the region

function dust({ W, H, s, S, base, o: pixels, rx, ry, rw, rh, mx, my, ux, uy, ext, wide, soft, front, tAt, xa, xb, ya, yb, alphaAt, late, transparent }) {
  const o = new Uint8Array(pixels.buffer); // same memory; plain bytes write faster than clamped ones
  const tile = erosionTile(s), { n, size, step, mask } = tile;
  const px = step / s, dt = ux / (s * ext * soft);
  if (!transparent) overBackground(o, S.bg);
  const u32 = new Uint32Array(o.buffer), hole = transparent ? 0 : pack(...rgb(S.bg), 255);
  for (let y = ya; y < yb; y++) {
    const row = (Math.floor((y + 0.5) * px) & mask) * size, at = y * W;
    const raw = (front - tAt((xa + 0.5) / s, (y + 0.5) / s)) / soft; // falls by dt per pixel
    // Split the row into gone, mixed and intact spans so only the mixed one needs noise.
    let a = xa, b = xb;
    if (Math.abs(dt) < 1e-9) { if (raw <= 0) continue; if (raw >= 1) { u32.fill(hole, at + xa, at + xb); continue; } }
    else {
      const one = xa + (raw - 1) / dt, zero = xa + raw / dt;
      a = clamp(Math.floor(Math.min(one, zero)), xa, xb); b = clamp(Math.ceil(Math.max(one, zero)) + 1, xa, xb);
      if (dt > 0) u32.fill(hole, at + xa, at + a); else u32.fill(hole, at + b, at + xb);
    }
    for (let x = a, v = raw - dt * (a - xa); x < b; x++, v -= dt) {
      if (v > 0 && (v >= 1 || v > n[row + (Math.floor((x + 0.5) * px) & mask)])) u32[at + x] = hole;
    }
  }

  const fl = flowTile(), turb = (S.turbulence / 100) * 2.6, aim = (S.driftDir * Math.PI) / 180, far = S.driftDistance, key = S.seed;
  const gap = 8.5 - 6.2 * Math.pow(S.dustDensity / 100, 0.75), cols = Math.ceil(rw / gap), rows = Math.ceil(rh / gap);
  // Everything about a mark that does not change over time is worked out once per setting.
  const { data: M, count: marks } = markCache([rx, ry, rw, rh, gap, key, soft, S.dissolveDir].join(), () => {
    const { n, size, step, mask } = erosionTile(1); // one fixed tile, so every resolution breaks off the same marks
    const M = new Float32Array(cols * rows * 7);
    let k = 0;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const bits = hash(c, r, key + 401) * 4294967296, more = hash(c, r, key + 404) * 4294967296;
      const x = rx + (c + 0.5 + (bits & 1023) / 1024 - 0.5) * gap, y = ry + (r + 0.5 + ((bits >>> 10) & 1023) / 1024 - 0.5) * gap;
      if (x < rx || y < ry || x >= rx + rw || y >= ry + rh) continue;
      M[k] = n[(Math.floor(y * step) & mask) * size + (Math.floor(x * step) & mask)] * soft + tAt(x, y); // breaks off when the front gets here
      M[k + 1] = x; M[k + 2] = y; M[k + 3] = (bits >>> 20) / 4096;
      const h = (more & 1023) / 1024;
      M[k + 4] = 0.12 + 0.88 * h * h; M[k + 5] = 0.35 + 0.65 * ((more >>> 10) & 1023) / 1024; M[k + 6] = (more >>> 20) / 4096;
      k += 7;
    }
    return { data: M, count: k };
  });
  const chip = chipPainter(o, W, H, S.dustSize * s);
  for (let m = 0; m < marks; m += 7) {
    const age = front - M[m];
    if (age <= 0 || age >= SPAN) continue;
    const life = (age + late) / SPAN;
    if (life >= 1 || M[m + 3] < life * 0.75) continue; // thins out as it drifts
    let x = M[m + 1], y = M[m + 2];
    const i = alphaAt(x, y);
    if (i < 0 || base[i + 3] < 24) continue;
    const stay = 1 - life, go = (far * (1 - stay * stay) * M[m + 4]) / 4;
    for (let k = 0; k < 4 && go > 0; k++) {
      const a = ((aim + turb * flowAt(fl, x, y)) * toStep) & (TURN - 1);
      x += SIN[a + TURN / 4] * go; y -= SIN[a] * go;
    }
    chip(x * s, y * s, S.dustSize * M[m + 5] * (1 - 0.45 * life) * s, base[i], base[i + 1], base[i + 2], (base[i + 3] / 255) * Math.sqrt(stay), M[m + 6]);
  }

  // Trails: a few marks leave a dotted, curving path from where they broke off.
  const count = Math.round((S.trails / 100) * 190), dot = Math.max(0.9, S.dustSize * 0.5);
  for (let t = 0; t < count; t++) {
    let i = -1, x = 0, y = 0;
    for (let k = 0; k < 4; k++) {
      const along = front - soft * (0.15 + 0.85 * hash(t, k, key + 411)) - 0.5, side = hash(t, k, key + 412) - 0.5;
      x = mx + ux * along * ext - uy * side * wide; y = my + uy * along * ext + ux * side * wide;
      if (x < rx || y < ry || x >= rx + rw || y >= ry + rh) continue;
      const j = alphaAt(x, y);
      if (j >= 0 && base[j + 3] > 120) { i = j; break; }
    }
    if (i < 0) continue;
    const len = far * (0.35 + 1.05 * hash(t, 1, key + 413)), steps = Math.min(700, Math.ceil(len / (dot * 0.8))), go = len / steps;
    const curl = (hash(t, 2, key + 414) - 0.5) * 0.9, fade = 1 - late * 2;
    for (let q = 0; q < steps; q++) {
      const u = q / steps, a = aim + turb * 0.9 * flowAt(fl, x, y) + curl * Math.sin(u * 5 + t) * (S.turbulence / 100);
      x += Math.cos(a) * go; y -= Math.sin(a) * go;
      const w = hash(t, q, key + 415);
      if (w < 0.15 + 0.5 * u) continue;
      const off = (w - 0.6) * dot * 2.2;
      chip((x + Math.sin(a) * off) * s, (y + Math.cos(a) * off) * s, dot * (1 - 0.55 * u) * s, base[i], base[i + 1], base[i + 2], 0.95 * (1 - u) ** 0.6 * fade, w);
    }
  }
}

function glyphs({ W, H, s, RH, S, base, o, rx, ry, rw, rh, soft, front, tAt, xa, xb, ya, yb, alphaAt, late, transparent }) {
  const fs = S.glyphSize, cw = fs * 0.64, ch = (fs * S.rowSpacing) / 100, cols = Math.ceil(REF / cw), rows = Math.ceil(RH / ch), key = S.seed;
  const inX = (x) => clamp(x, rx, rx + rw), inY = (y) => clamp(y, ry, ry + rh);
  const gone = new Uint8Array(cols * rows), runs = [];
  // Each row is cut into short runs. A run breaks off together, which makes broken rows.
  for (let r = 0; r < rows; r++) {
    const y = (r + 0.5) * ch;
    if (y + ch / 2 < ry || y - ch / 2 > ry + rh) continue;
    for (let c = 0; c < cols;) {
      const len = Math.min(cols - c, 2 + Math.floor(hash(c, r, key + 501) ** 2 * 10));
      const limit = clamp(0.5 * hash(c, r, key + 502) + 0.5 * valueNoise(c * 0.09, r * 0.16, key + 503), 0.015, 0.985);
      let any = false;
      for (let i = c; i < c + len; i++) if ((front - tAt(inX((i + 0.5) * cw), inY(y))) / soft > limit) { gone[r * cols + i] = 1; any = true; }
      if (any) runs.push({ r, c, len, limit });
      c += len;
    }
  }
  if (!transparent) overBackground(o, S.bg);
  const u32 = new Uint32Array(o.buffer), hole = transparent ? 0 : pack(...rgb(S.bg), 255);
  const edge = (c) => clamp(Math.round(c * cw * s), xa, xb);
  for (let y = ya; y < yb; y++) {
    const row = Math.min(rows - 1, Math.floor((y + 0.5) / s / ch)) * cols;
    for (let c = 0; c < cols; c++) {
      if (!gone[row + c]) continue;
      let e = c; while (e < cols && gone[row + e]) e++;
      const p = edge(c), q = e === cols ? xb : edge(e);
      if (q > p) u32.fill(hole, y * W + p, y * W + q);
      c = e;
    }
  }

  const pen = glyphPen({ W, H, s, RH, S, o });
  const [dx, dy] = compass(S.driftDir), stretch = 1 + (S.rowStretch / 100) * 3;
  for (const { r, c, len, limit } of runs) {
    const y = (r + 0.5) * ch, cx = inX((c + len / 2) * cw), age = Math.max(0, front - limit * soft - tAt(cx, inY(y)));
    const life = (age + late) / SPAN, pickMe = hash(c, r, key + 504);
    if (life >= 1 || pickMe > (S.glyphDensity / 100) * (1 - life * 0.75)) continue;
    const go = S.driftDistance * (1 - (1 - life) ** 2) * (0.1 + 0.9 * hash(c, r, key + 505));
    const ox = Math.round((dx * go) / cw) * cw, oy = Math.round((dy * go) / ch) * ch, gain = (1 - life) ** 0.8;
    const total = Math.round(len * stretch), lead = S.rowStretch ? Math.round((total - len) * (dx < -0.2 ? 1 : dx > 0.2 ? 0 : 0.5)) : 0;
    for (let i = 0; i < total; i++) { // stretching adds glyphs along the row; each one keeps its shape
      const at = c + Math.min(len - 1, Math.floor(i / stretch));
      if (!gone[r * cols + at]) continue;
      const sx = (at + 0.5) * cw;
      if (sx < rx || sx > rx + rw || y < ry || y > ry + rh) continue;
      const p = alphaAt(sx, y);
      if (p < 0 || base[p + 3] < 60) continue;
      const lum = (base[p] * 0.2126 + base[p + 1] * 0.7152 + base[p + 2] * 0.0722) / 255;
      pen.put((c + i - lead + 0.5) * cw + ox, y + oy, lum, gain, hash(at + i * 7, r, key + 506));
    }
  }
  pen.finish();
}

// Collects glyphs with tone, strength and glow, then lays them over the picture.
export function glyphPen({ W, H, s, RH, S, o }) {
  const fs = S.glyphSize, { chars, cuts } = glyphOrder(S.charset, fs), atlas = glyphAtlas(chars, fs * s);
  const mask = buf('glyphMask', Uint8Array, W * H); mask.fill(0);
  const gw = 270, gk = gw / REF, gh = Math.max(1, Math.ceil(RH * gk)), glow = new Float32Array(gw * gh), ink = fs * 0.64 * fs * gk * gk * 0.5;
  const put = (X, Y, lum, gain, vary) => { // position in reference units, brightness 0..1
    const tone = clamp(0.12 + 0.75 * lum + (vary - 0.5) * 0.35, 0, 1), amp = gain * (0.45 + 0.55 * lum);
    let g = 0; while (g < cuts.length && tone >= cuts[g]) g++;
    if (!atlas[g]) return;
    stamp(mask, W, H, 0, atlas[g], X * s, Y * s, amp);
    const bx = Math.floor(X * gk), by = Math.floor(Y * gk);
    if (bx >= 0 && by >= 0 && bx < gw && by < gh) glow[by * gw + bx] += amp * ink;
  };
  const finish = () => {
  const o8 = new Uint8Array(o.buffer), [R, G, B] = rgb(S.fg), lit = S.glowStrength / 100;
  if (lit > 0) {
    const tmp = new Float32Array(gw * gh), rad = Math.max(1, Math.round((S.glowRadius * gk) / 1.4));
    for (let k = 0; k < 3; k++) boxBlur(glow, tmp, gw, gh, rad);
    for (let i = 0; i < glow.length; i++) glow[i] = glow[i] < 0.003 ? 0 : 0.7 * (1 - Math.exp(-glow[i] * lit * 3));
    const st = gk / s, xi = new Int32Array(W), xu = new Float32Array(W);
    for (let x = 0; x < W; x++) { const v = clamp((x + 0.5) * st - 0.5, 0, gw - 1.001); xi[x] = v; xu[x] = v - xi[x]; }
    for (let y = 0; y < H; y++) {
      const v = clamp((y + 0.5) * st - 0.5, 0, Math.max(0, gh - 1.001)), yi = v | 0, q = v - yi, a = yi * gw, b = Math.min(gh - 1, yi + 1) * gw;
      let g0 = gw, g1 = -1; // only touch the part of the row that glows
      for (let i = 0; i < gw; i++) if (glow[a + i] || glow[b + i]) { if (g0 === gw) g0 = i; g1 = i; }
      if (g1 < 0) continue;
      const from = Math.max(0, Math.floor((g0 - 1) / st)), to = Math.min(W, Math.ceil((g1 + 2) / st));
      for (let x = from, i = (y * W + from) * 4; x < to; x++, i += 4) {
        const p = xi[x], u = xu[x], t = glow[a + p] + (glow[a + p + 1] - glow[a + p]) * u, e = glow[b + p] + (glow[b + p + 1] - glow[b + p]) * u, w = t + (e - t) * q;
        if (w <= 0.003) continue;
        if (o8[i + 3] === 255) { const k = 1 - w; o8[i] = o8[i] * k + R * w + 0.5; o8[i + 1] = o8[i + 1] * k + G * w + 0.5; o8[i + 2] = o8[i + 2] * k + B * w + 0.5; }
        else blend(o8, i, R, G, B, w);
      }
    }
  }
  for (let i = 0, j = 0, e = W * H; i < e; i++, j += 4) if (mask[i]) blend(o, j, R, G, B, mask[i] / 255); // crisp glyphs last
  if (W * H > 5e6) delete pools.glyphMask;
  };
  return { put, finish };
}

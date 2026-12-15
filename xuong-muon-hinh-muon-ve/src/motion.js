// Melt and Entropy: how a dissolving image moves. Both are pure functions of progress, the
// settings and the seed, so any timestamp can be drawn on its own and a Ping-Pong loop
// retraces its path exactly. Lengths are in reference units (frame width = 1080).
import { REF, clamp, hash, valueNoise, cache, pack, rgb, buf } from './engine.js';
import { SPAN, compass, chipPainter, glyphPen, flowTile, flowAt } from './fracture.js';

const smooth = (v) => { const t = v < 0 ? 0 : v > 1 ? 1 : v; return t * t * (3 - 2 * t); };
const limit = (v) => clamp(v, 0.015, 0.985);

/* ---------- Melt ---------- */

// The region is cut into lanes along the flow, and each lane into short pieces. A piece
// breaks off with the front, drawn first exactly where it came from, then its tip runs
// ahead of its root: the same few source pixels stretch into a strand, which thins, pinches
// into beads and lets them go.
export function melt({ W, H, s, RH, S, base, o: clamped, rx, ry, rw, rh, mx, my, soft, front, tAt, xa, xb, ya, yb, late, transparent }) {
  const o = new Uint8Array(clamped.buffer), u32 = new Uint32Array(o.buffer), from = new Uint32Array(base.buffer, base.byteOffset, W * H);
  const hole = transparent ? 0 : pack(...rgb(S.bg), 255), key = S.seed, text = S.mode === 'glyphs', fs = S.glyphSize;
  const [fx, fy] = compass(S.flowDir), gx = -fy, gy = fx; // along and across the flow
  const rowH = (fs * S.rowSpacing) / 100, piece = text ? rowH * 5 : 84;
  const halfA = (Math.abs(rw * fx) + Math.abs(rh * fy)) / 2, halfB = (Math.abs(rw * gx) + Math.abs(rh * gy)) / 2;
  // Strands have mixed widths, so thick ropes run beside thin threads. Glyph columns are even.
  const edges = [0], laneAt = new Uint16Array(Math.ceil(2 * halfB) + 2), scaleW = 1.35 - (S.dustDensity / 100) * 0.75;
  while (edges[edges.length - 1] < 2 * halfB) {
    const i = edges.length - 1, w = text ? Math.max(4, Math.round(fs * 0.8)) : Math.max(5, Math.round((9 + 62 * hash(i, 1, key + 600) ** 2.2) * scaleW));
    for (let b = edges[i]; b < Math.min(laneAt.length, edges[i] + w); b++) laneAt[b] = i;
    edges.push(edges[i] + w);
  }
  const lanes = edges.length - 1, pieces = Math.ceil((2 * halfA) / piece) + 2;
  const born = buf('meltBorn', Float32Array, lanes * pieces), phase = new Float32Array(lanes);
  for (let i = 0; i < lanes; i++) {
    const mid = (edges[i] + edges[i + 1]) / 2;
    phase[i] = hash(i, 3, key + 601) * piece;
    for (let j = 0; j < pieces; j++) {
      const a = -halfA + (j + 0.5) * piece - phase[i], b = mid - halfB;
      const cx = clamp(mx + a * fx + b * gx, rx, rx + rw), cy = clamp(my + a * fy + b * gy, ry, ry + rh);
      const n = limit(0.6 * valueNoise(mid / 120, a / 240, key + 602) + 0.28 * valueNoise(mid / 40, a / 200, key + 603) + 0.12 * hash(i, 5, key + 604));
      born[i * pieces + j] = tAt(cx, cy) + n * soft;
    }
  }

  // Remove every source pixel whose piece has broken off.
  for (let y = ya; y < yb; y++) {
    const wy = (y + 0.5) / s - my;
    let a = ((xa + 0.5) / s - mx) * fx + wy * fy + halfA, b = ((xa + 0.5) / s - mx) * gx + wy * gy + halfB;
    for (let x = xa, p = y * W + xa; x < xb; x++, p++, a += fx / s, b += gx / s) {
      const i = laneAt[b <= 0 ? 0 : Math.min(laneAt.length - 1, b | 0)], j = Math.max(0, Math.min(pieces - 1, ((a + phase[i]) / piece) | 0));
      if (front > born[i * pieces + j]) u32[p] = hole;
    }
  }

  const stick = S.viscosity / 100, drip = S.dripDensity / 100, fl = flowTile();
  const snag = 0.1 + 0.66 * stick; // age at which a strand starts to pinch
  const chip = text ? null : chipPainter(o, W, H, S.dustSize * s), pen = text ? glyphPen({ W, H, s, RH, S, o }) : null;
  const square = Math.abs(fx) < 0.01 || Math.abs(fy) < 0.01, step = square ? 1 : 0.7;
  const wrapX = rx * s, wrapY = ry * s, maxX = Math.min(W, (rx + rw) * s), maxY = Math.min(H, (ry + rh) * s);

  for (let j = pieces - 1; j >= 0; j--) for (let i = 0; i < lanes; i++) { // upper strands run over lower ones
    const age = (front - born[i * pieces + j] + 0) / SPAN;
    if (age <= 0) continue;
    const life = age + late / SPAN;
    if (life >= 1) continue;
    const h = (k) => hash(i, j, key + 610 + k);
    const lane = edges[i + 1] - edges[i], a0 = -halfA + j * piece - phase[i], b0 = (edges[i] + edges[i + 1]) / 2 - halfB;
    // Neighbouring lanes share most of their reach, so they move as one sheet with ragged tips.
    const sheet = valueNoise(b0 / 60 + 50, a0 / 260 + 50, key + 605), gain = 0.12 + 0.6 * sheet ** 1.5 + 0.45 * hash(i, 7, key + 609) ** 2;
    const reach = (S.stretch / 100) * 640 * gain, run = reach * life ** 1.5;
    const split = drip > 0 ? smooth((life - snag - 0.16 * h(1)) / 0.3) : 0;
    const root = run * (0.1 * life + 0.45 * split), long = piece + run - root;
    const beads = Math.max(1, Math.round(((piece + reach * 0.6) / (lane + 8)) * (0.08 + 0.42 * drip) * (0.7 + 0.6 * h(2))));
    const thin = (piece / long) ** ((0.62 - 0.34 * stick) * Math.min(1, life * 2.2)), end = 1 - smooth((life - 0.72) / 0.28), free = Math.min(1, run / lane);
    const sway = flowAt(fl, b0 + 2000, a0 + 2000) * run * 0.2, bend = h(4) * 6.28;
    const beadPhase = h(5) * 6.28;
    const half = (u, k) => { // half-width along the strand, u = 0 at the root, k = distance to the tip
      let w = (lane / 2) * thin * end;
      w *= 1 + free * (0.42 * Math.exp(-(((k - lane * 0.55) / (lane * 0.6)) ** 2)) - 0.22 * Math.sin(Math.PI * u));
      if (k < w) { const c = 1 - k / w, round = Math.sqrt(Math.max(0, 1 - c * c)); w *= 1 + (round - 1) * free; }
      if (split > 0) {
        const c = 0.5 - 0.5 * Math.cos(beadPhase + (u * beads + 0) * 6.2832), drop = Math.sqrt(Math.max(0, (c - 0.45 * split) / (1 - 0.45 * split)));
        w *= 1 + (drop * 1.25 - 1) * split;
        if (u < 0.08) w *= 1 - split * (1 - u / 0.08);
      }
      return w;
    };

    if (text) {
      if (h(6) > S.glyphDensity / 100) continue;
      const n = Math.max(1, Math.floor(long / rowH));
      for (let q = 0; q < n; q++) {
        const u = (q + 0.5) / n, w = half(u, long * (1 - u));
        if (w < lane * 0.17) continue;
        const a = a0 + u * piece, sx = mx + a * fx + b0 * gx, sy = my + a * fy + b0 * gy;
        const out = a0 + root + (q + 0.5) * (long / n), side = b0 + sway * u * u + Math.sin(bend + u * 4) * run * 0.012;
        if (sx < rx || sy < ry || sx >= rx + rw || sy >= ry + rh) continue;
        const p = (Math.floor(sy * s) * W + Math.floor(sx * s)) * 4;
        if (!(base[p + 3] > 60)) continue;
        pen.put(mx + out * fx + side * gx, my + out * fy + side * gy, (base[p] * 0.2126 + base[p + 1] * 0.7152 + base[p + 2] * 0.0722) / 255, end * (0.55 + 0.45 * Math.min(1, w / (lane * 0.4))), hash(i * 31 + q, j, key + 620));
      }
      continue;
    }

    const len = long * s, cut = (lane / 2) * s, alpha = Math.min(1, end * 1.6), wide = long > piece * 1.4;
    let colour = -1;
    for (let k = step * 0.5; k < len; k += step) {
      const u = k / len, w = half(u, long * (1 - u)) * s + 0.7 * (1 - free); // a hair wide at first, so lanes join without seams
      if (w < 0.25) continue;
      const a = (a0 + u * piece) * s, out = (a0 + root) * s + k, side = (b0 + sway * u * u + Math.sin(bend + u * 4) * run * 0.012) * s;
      const ox = mx * s + out * fx + side * gx, oy = my * s + out * fy + side * gy, ax = mx * s + a * fx + b0 * s * gx, ay = my * s + a * fy + b0 * s * gy;
      const squeeze = Math.min(1.6, cut / Math.max(0.5, w)), n = Math.ceil((w + 0.5) / step);
      for (let v = -n; v <= n; v++) {
        const d = v * step;
        let c = w + 0.5 - Math.abs(d);
        if (c <= 0) continue;
        c = (c > 1 ? 1 : c) * alpha;
        const X = Math.floor(ox + d * gx), Y = Math.floor(oy + d * gy);
        if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
        const px = ax + d * squeeze * gx, py = ay + d * squeeze * gy;
        if (px < wrapX || py < wrapY || px >= maxX || py >= maxY) continue;
        const p = Math.floor(py) * W + Math.floor(px), src = from[p];
        if (!base[p * 4 + 3]) continue;
        const q = Y * W + X;
        c *= base[p * 4 + 3] / 255;
        if (c > 0.996 && !wide) { u32[q] = src; continue; }
        // Stretched pixels are blended along the flow so strands stay smooth, not stepped.
        let z = p * 4, r = base[z], g = base[z + 1], bl = base[z + 2];
        if (wide) {
          const tx = px + fx, ty = py + fy;
          if (tx >= wrapX && ty >= wrapY && tx < maxX && ty < maxY) {
            const t = square ? (Math.abs(fx) > 0.5 ? (fx > 0 ? px - Math.floor(px) : 1 - px + Math.floor(px)) : (fy > 0 ? py - Math.floor(py) : 1 - py + Math.floor(py))) : 0.5;
            z = (Math.floor(ty) * W + Math.floor(tx)) * 4;
            if (base[z + 3] > 128) { r += (base[z] - r) * t; g += (base[z + 1] - g) * t; bl += (base[z + 2] - bl) * t; }
          }
        }
        const e = q * 4, A = o[e + 3] / 255, T = c + A * (1 - c), m = c / T;
        o[e] = o[e] + (r - o[e]) * m + 0.5; o[e + 1] = o[e + 1] + (g - o[e + 1]) * m + 0.5; o[e + 2] = o[e + 2] + (bl - o[e + 2]) * m + 0.5; o[e + 3] = Math.min(255, T * 255 + 0.5);
        if (v === 0) colour = p * 4;
      }
    }
    // Fine dust sheds from strands as they let go.
    if (colour < 0 || life < 0.12) continue;
    const grains = Math.floor((S.dustDensity / 100) * (1 + lane / 12) * 2 * h(7) + split * 3), [r, g, b] = [base[colour], base[colour + 1], base[colour + 2]];
    for (let q = 0; q < grains; q++) {
      const g1 = hash(i, j * 16 + q, key + 630), g2 = hash(i, j * 16 + q, key + 631), out = a0 + root + long * g1 + run * 0.35 * g2 * life, side = b0 + (g2 - 0.5) * (lane + run * 0.16);
      chip((mx + out * fx + side * gx) * s, (my + out * fy + side * gy) * s, S.dustSize * (0.3 + 0.6 * g1) * s * Math.min(1, life * 4), r, g, b, end, g2);
    }
  }
  if (pen) pen.finish();
}

/* ---------- Entropy ---------- */

// Every source pixel belongs to a small piece, pieces to a half cluster, half clusters to a
// cluster. They start out moving as one and separate level by level.
const cellCache = cache(1);
const FADE_SPAN = 0.55;

export function entropy({ W, H, s, RH, S, base, o: clamped, rx, ry, rw, rh, soft, front, tAt, xa, xb, ya, yb, late, transparent, origin }) {
  const o = new Uint8Array(clamped.buffer), u32 = new Uint32Array(o.buffer), from = new Uint32Array(base.buffer, base.byteOffset, W * H);
  const hole = transparent ? 0 : pack(...rgb(S.bg), 255), key = S.seed, text = S.mode === 'glyphs', fs = S.glyphSize, F = S.fragSize, fl = flowTile();
  const gw = text ? fs * 0.64 : Math.max(3.5, F / 4), gh = text ? (fs * S.rowSpacing) / 100 : gw;
  const cols = Math.ceil(REF / gw), rows = Math.ceil(RH / gh), N = cols * rows;

  // Which piece each pixel belongs to. Edges are warped so pieces look torn, not square.
  const cell = text ? null : cellCache([W, H, gw, xa, xb, ya, yb].join(), () => {
    const m = new Int32Array(W * H), wob = gw * 0.85, k = 13 / Math.sqrt(gw);
    for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) {
      const rxx = (x + 0.5) / s, ryy = (y + 0.5) / s;
      const c = ((rxx + wob * flowAt(fl, rxx * k, ryy * k)) / gw) | 0, r = ((ryy + wob * flowAt(fl, ryy * k + 3000, rxx * k + 1000)) / gh) | 0;
      m[y * W + x] = Math.max(0, Math.min(rows - 1, r)) * cols + Math.max(0, Math.min(cols - 1, c));
    }
    return m;
  });

  const spread = S.scatter / 100, swirl = (S.turbulence / 100) * 2.6, hold = S.cohesion / 100;
  const split1 = 0.04 + 0.5 * hold, split2 = 0.1 + 0.66 * hold, density = (text ? S.glyphDensity : S.dustDensity) / 100;
  const T = buf('entropyCells', Float32Array, N * 6); // state, cos, sin, x, y, size
  const pen = text ? glyphPen({ W, H, s, RH, S, o }) : null, chip = text ? null : chipPainter(o, W, H, Math.min(S.dustSize, gw * 0.7) * s);
  const late2 = late / FADE_SPAN, chips = [], done = new Map();

  const groupOf = (gx, gy) => { // shared motion of one cluster, worked out once
    const id = gy * 8192 + gx;
    let g = done.get(id);
    if (g) return g;
    const x = (gx + 0.5) * F, y = (gy + 0.5) * F, h = (k) => hash(gx, gy, key + 700 + k);
    const n = limit(0.45 * valueNoise(x / 130, y / 130, key + 701) + 0.2 * valueNoise(x / 50, y / 50, key + 702) + 0.35 * h(2));
    const age = (front - (tAt(clamp(x, rx, rx + rw), clamp(y, ry, ry + rh)) + n * soft)) / FADE_SPAN;
    if (age <= 0) g = { life: 0 };
    else {
      const life = age + late2, go = spread * 820 * life ** 1.75 * (0.4 + 0.6 * h(3)); // slow start, then it runs away
      const turn = swirl * (valueNoise(x / 170, y / 170, key + 703) - 0.5) * 2.2 * Math.min(1.2, life * 1.5);
      const aim = Math.atan2(y - origin.y, x - origin.x) + (h(4) - 0.5) * 0.5 + turn / 2, rot = (h(5) - 0.5) * 3 * life ** 1.4 * Math.min(1, spread * 2);
      g = { life, x, y, dx: Math.cos(aim) * go, dy: Math.sin(aim) * go, c: Math.cos(rot), s: Math.sin(rot), aim };
    }
    done.set(id, g);
    return g;
  };

  for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < cols; c++, i++) {
    const at = i * 6, x = (c + 0.5) * gw, y = (r + 0.5) * gh;
    T[at] = 0;
    if (x + gw < rx || y + gh < ry || x - gw > rx + rw || y - gh > ry + rh) continue;
    const wx = (valueNoise(x / (F * 1.1), y / (F * 1.1), key + 710) - 0.5) * F * 1.3, wy = (valueNoise(x / (F * 1.1), y / (F * 1.1), key + 711) - 0.5) * F * 1.3;
    const g = groupOf(Math.max(0, Math.floor((x + wx) / F)), Math.max(0, Math.floor((y + wy) / F)));
    if (!g.life) continue;
    T[at] = 1; // gone from its place
    if (g.life >= 1) continue;
    const life = g.life, hx = Math.floor((x + wx * 0.6) / (F / 2)), hy = Math.floor((y + wy * 0.6) / (F / 2));
    const own = (k) => hash(c, r, key + 720 + k), s1 = smooth((life - split1) / 0.4), s2 = smooth((life - split2) / 0.4);
    const a1 = g.aim + (hash(hx, hy, key + 712) - 0.5) * 3.4 + swirl * (hash(hx, hy, key + 713) - 0.5) * life, d1 = s1 * spread * 300 * life * (0.3 + 0.7 * hash(hx, hy, key + 714));
    const a2 = g.aim + (own(0) - 0.5) * 5.4 + swirl * 1.3 * (own(1) - 0.5) * life, d2 = s2 * spread * 420 * life * (0.15 + 0.85 * own(2) ** 2);
    const lx = x - g.x, ly = y - g.y, px = g.x + g.dx + lx * g.c - ly * g.s + Math.cos(a1) * d1 + Math.cos(a2) * d2, py = g.y + g.dy + lx * g.s + ly * g.c + Math.sin(a1) * d1 + Math.sin(a2) * d2;
    const keep = own(3) < density ? 1 : 1 - s2, size = (1 - 0.8 * smooth((life - 0.25) / 0.6)) * keep, fade = 1 - smooth((life - 0.6) / 0.4);
    if (size < 0.06) continue;
    if (text) {
      if (own(3) > density || x < rx || y < ry || x >= rx + rw || y >= ry + rh) continue;
      const p = (Math.min(H - 1, Math.floor(y * s)) * W + Math.min(W - 1, Math.floor(x * s))) * 4;
      if (base[p + 3] > 60) pen.put(px, py, (base[p] * 0.2126 + base[p + 1] * 0.7152 + base[p + 2] * 0.0722) / 255, fade, own(4));
      continue;
    }
    // Once a piece has worn down to dust size it is drawn as a single chip.
    if (size * gw * 0.5 < S.dustSize * 0.55 || life > 0.72) { chips.push(x, y, px, py, Math.min(S.dustSize, gw * 0.7) * (0.45 + 0.55 * own(5)) * Math.min(1, size * 3), fade, own(6)); continue; }
    T[at] = 2; T[at + 1] = g.c; T[at + 2] = g.s; T[at + 3] = px * s; T[at + 4] = py * s; T[at + 5] = size >= 0.99 ? 1e9 : (gw * 0.8 * size * s) ** 2;
  }

  if (text) {
    const edgeX = Array.from({ length: cols + 1 }, (_, c) => clamp(Math.round(c * gw * s), xa, xb));
    for (let y = ya; y < yb; y++) {
      const r = Math.min(rows - 1, Math.floor((y + 0.5) / s / gh)) * cols;
      for (let c = 0; c < cols; c++) if (T[(r + c) * 6] && edgeX[c + 1] > edgeX[c]) u32.fill(hole, y * W + edgeX[c], y * W + edgeX[c + 1]);
    }
    pen.finish();
    return;
  }
  for (let y = ya; y < yb; y++) for (let x = xa, p = y * W + xa; x < xb; x++, p++) if (T[cell[p] * 6]) u32[p] = hole;
  for (let y = ya; y < yb; y++) for (let x = xa, p = y * W + xa; x < xb; x++, p++) {
    const i = cell[p], at = i * 6;
    if (T[at] !== 2 || base[p * 4 + 3] < 128) continue;
    const dx = x + 0.5 - ((i % cols) + 0.5) * gw * s, dy = y + 0.5 - (((i / cols) | 0) + 0.5) * gh * s;
    if (dx * dx + dy * dy > T[at + 5]) continue;
    const c = T[at + 1], n = T[at + 2], X = Math.floor(T[at + 3] + dx * c - dy * n), Y = Math.floor(T[at + 4] + dx * n + dy * c);
    if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
    const q = Y * W + X;
    u32[q] = from[p];
    if ((n > 0.02 || n < -0.02) && X + 1 < W) u32[q + 1] = from[p]; // closes pinholes left by rotation
  }
  for (let k = 0; k < chips.length; k += 7) {
    const x = chips[k], y = chips[k + 1];
    if (x < rx || y < ry || x >= rx + rw || y >= ry + rh) continue;
    const p = (Math.min(H - 1, Math.floor(y * s)) * W + Math.min(W - 1, Math.floor(x * s))) * 4;
    if (base[p + 3] > 60) chip(chips[k + 2] * s, chips[k + 3] * s, chips[k + 4] * s, base[p], base[p + 1], base[p + 2], (chips[k + 5] * base[p + 3]) / 255, chips[k + 6]);
  }
}

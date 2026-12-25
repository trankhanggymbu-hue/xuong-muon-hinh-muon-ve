// LIQUID PAINT: the picture turns into wet oil paint that runs in waves.
//
// Colour is pulled along the flow by three fields: narrow pointed waves, long uneven drips
// and a slow swirl. Contour bands follow the brightness of the picture, like marbled paint,
// leaning to a warm and a cool colour in turn. Last, the paint gets a wet, raised surface.
// Eyes, nose and lips are looked for inside the face and stay clear; a brush corrects that.
// Every field lives on a grid in reference units (frame width 1080), so preview = export.
import { REF, clamp, cache } from './engine.js';
import { boxBlur } from './thermal.js';
import { strokeField } from './frost.js';
import { FINISH_DEFAULTS, load, clock, loopOf, finish, rnd, sm, hexRgb } from './finish.js';

export const LIQUID_DEFAULTS = {
  ...FINISH_DEFAULTS, look: 'portrait', seed: 1, dir: 'vertical', strokes: [], brushSize: 10, brushStrength: 100, showMask: false,
  keep: 90, keepSize: 50, calm: 35,
  wave: 45, waveW: 34, point: 55, uneven: 55, drip: 50, dripW: 40, swirl: 25,
  bands: 55, layers: 6, bandPull: 45, warm: '#ff5a2b', cool: '#c3e2ff', tint: 50, smooth: 50,
  gloss: 45, ridge: 45, saturation: 18, contrast: 12, motion: 'none', motionAmt: 50, loopDur: 4,
};
const { strokes, brushSize, brushStrength, showMask, ...b } = LIQUID_DEFAULTS; // looks leave the painting alone
export const LIQUID_LOOKS = [
  ['portrait', 'Melted Portrait', { ...b }],
  ['zigzag', 'Marble Waves', { ...b, look: 'zigzag', keep: 60, calm: 0, wave: 75, waveW: 46, point: 70, uneven: 35, drip: 25, bands: 85, layers: 10, bandPull: 70, tint: 60, warm: '#ff4a1c', cool: '#8fb4ff', saturation: 30 }],
  ['drips', 'Long Drips', { ...b, look: 'drips', calm: 20, wave: 15, waveW: 26, drip: 95, dripW: 30, swirl: 10, bands: 35, layers: 4, bandPull: 20, tint: 25, gloss: 60 }],
  ['silk', 'Soft Silk', { ...b, look: 'silk', wave: 40, waveW: 95, point: 10, uneven: 60, drip: 35, dripW: 110, swirl: 45, bands: 45, layers: 4, bandPull: 40, tint: 35, warm: '#ffb08a', cool: '#d9d4ff', smooth: 85, gloss: 25, ridge: 25, glow: 20, saturation: 5, contrast: 0 }],
  ['neon', 'Acid Oil', { ...b, look: 'neon', keep: 75, wave: 55, waveW: 40, drip: 55, swirl: 60, bands: 90, layers: 9, bandPull: 60, warm: '#ff1f8f', cool: '#38f0d0', tint: 80, gloss: 60, glow: 25, saturation: 35, contrast: 20 }],
  ['ink', 'Black Ink', { ...b, look: 'ink', wave: 50, waveW: 30, drip: 60, bands: 80, layers: 12, bandPull: 35, warm: '#0a0a0a', cool: '#ffffff', tint: 45, saturation: -100, contrast: 35, gloss: 35, grain: 8 }],
];
export const liquidTimeline = loopOf;

/* smooth 2-D noise, -1..1 */
const at = (x, y, k) => rnd((Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) | 0, k);
function noise(x, y, k) {
  const xi = Math.floor(x), yi = Math.floor(y); let u = x - xi, v = y - yi; u = u * u * u * (u * (u * 6 - 15) + 10); v = v * v * v * (v * (v * 6 - 15) + 10);
  const a = at(xi, yi, k), c = at(xi + 1, yi, k), e = at(xi, yi + 1, k), f = at(xi + 1, yi + 1, k);
  return (a + (c - a) * u + (e - a) * v + (a - c - e + f) * u * v) * 2 - 1;
}

// Where the face is and what is worth keeping in it: 0..1 on a w x h grid.
function features(d, W, H) {
  const w = 180, h = Math.max(2, Math.round((H * w) / W)), n = w * h, C = [0, 1, 2].map(() => new Float32Array(n)), cnt = new Float32Array(n);
  for (let y = 0; y < H; y++) { const r = Math.min(h - 1, ((y * h) / H) | 0) * w; for (let x = 0; x < W; x++) { const k = r + Math.min(w - 1, ((x * w) / W) | 0), q = (y * W + x) * 4; C[0][k] += d[q]; C[1][k] += d[q + 1]; C[2][k] += d[q + 2]; cnt[k]++; } }
  const skin = new Float32Array(n); let gray = 0;
  for (let i = 0; i < n; i++) {
    const m = cnt[i] || 1, r = (C[0][i] /= m), g = (C[1][i] /= m), bl = (C[2][i] /= m), Y = 0.3 * r + 0.59 * g + 0.11 * bl, cr = (r - Y) * 0.713, cb = (bl - Y) * 0.564;
    if (Math.max(r, g, bl) - Math.min(r, g, bl) < 12) gray++;
    skin[i] = Y > 45 && cr > 4 && cr < 60 && cb < 2 && cb > -52 && r > bl ? 1 : 0;
  }
  // the face is the largest upright box that is mostly skin, preferring the middle and top of
  // the frame. If there is too little skin colour (black and white, coloured light), mid and
  // bright tones stand in for it.
  const seek = (map) => {
    const I = new Float32Array((w + 1) * (h + 1)); for (let y = 0; y < h; y++) { let r = 0; for (let x = 0; x < w; x++) { r += map[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + r; } }
    const sum = (x0, y0, x1, y1) => I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]; let top = 0; const all = [];
    for (let r = 9; r <= w * 0.56; r = Math.ceil(r * 1.12)) { const q = Math.round(r * 1.3);
      for (let cy = Math.round(q * 0.6); cy < h - q * 0.6; cy += 3) for (let cx = Math.round(r * 0.7); cx <= w - r * 0.7; cx += 3) {
        const x0 = Math.max(0, cx - r), x1 = Math.min(w, cx + r), y0 = Math.max(0, cy - q), y1 = Math.min(h, cy + q), area = (x1 - x0) * (y1 - y0), v = (sum(x0, y0, x1, y1) - area * 0.6) * (1 - 0.35 * Math.abs(cx / w - 0.5) * 2) * (1 - 0.5 * clamp(cy / h - 0.35, 0, 1));
        if (v > 0) all.push([v, cx, cy, r, q]); if (v > top) top = v;
      } }
    if (top < n * 0.006) return null;
    // near ties: take the highest one, which leaves the neck out
    let best = null; for (const c of all) if (c[0] > top * 0.9 && (!best || c[2] - c[4] * 0.3 < best[2] - best[4] * 0.3)) best = c;
    return { cx: best[1], cy: best[2] + best[4] * 0.06, rx: best[3] * 1.08, ry: best[4] * 1.14 };
  };
  const tones = () => skin.map((_, i) => { const l = 0.3 * C[0][i] + 0.59 * C[1][i] + 0.11 * C[2][i]; return l > 95 && l < 246 ? 1 : 0; });
  const out = new Float32Array(n), face = (gray > n * 0.85 ? null : seek(skin)) || seek(tones());
  if (!face) return { m: out, w, h, face: null };
  const { cx, cy, rx, ry } = face;
  // inside it: dark or red marks with skin close above and below them. Eyes, brows, nostrils and
  // lips are low and wide; a fringe or a beard runs on, so it is left out. (Vertical closing.)
  const G1 = C[1], R = Math.max(2, Math.round(rx * 0.3)), up = new Float32Array(n), cl = new Float32Array(n);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) { let v = 0; for (let k = -R; k <= R; k++) { const yy = clamp(y + k, 0, h - 1); v = Math.max(v, G1[yy * w + x]); } up[y * w + x] = v; }
    for (let y = 0; y < h; y++) { let v = 1e9; for (let k = -R; k <= R; k++) { const yy = clamp(y + k, 0, h - 1); v = Math.min(v, up[yy * w + x]); } cl[y * w + x] = v; }
  }
  const hx = Math.max(1, Math.round(rx * 0.16)), wide1 = new Float32Array(n);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const e = Math.hypot((x - cx) / rx, (y - cy) / ry); out[i] = (cl[i] - G1[i]) * (1 - sm(0.68, 0.98, e)); }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 0; for (let k = -hx; k <= hx; k++) v += out[y * w + clamp(x + k, 0, w - 1)]; wide1[y * w + x] = v / (2 * hx + 1); }
  // eyes and mouth are judged apart, so strong lips do not hide pale eyes
  const spread = boxBlur(wide1, w, h, Math.max(1, rx * 0.06)), peak = (y0, y1) => { const v = spread.slice(clamp(y0, 0, h) * w, clamp(y1, 0, h) * w).filter((k) => k > 0.5).sort(); return Math.max(7, v.length ? v[Math.floor(v.length * 0.95)] : 7); };
  const mid = Math.round(cy + ry * 0.08), hiE = peak(0, mid), hiM = peak(mid, h);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const g = sm(-0.12, 0.12, (y - mid) / ry), low = 1 - 0.8 * sm(0.62, 0.8, (y - cy) / ry); out[i] = Math.min(1, spread[i] / (hiE + (hiM - hiE) * g)) * low; }
  return { m: out, w, h, face };
}
const faces = cache(4);

export function renderLiquid(ctx, W, H, src, G, { transparent = false, time = 0, duration = 0, frameKey = null, preview = false } = {}) {
  const s = W / REF, n = W * H, d = load(src, W, H), img = ctx.createImageData(W, H), o = img.data, K = G.seed * 7919, TAU = Math.PI * 2;
  const { ph, step, moving } = clock(G, time, duration, 12), amt = G.motionAmt / 100;
  const cs = Math.cos(TAU * ph), sn = Math.sin(TAU * ph), sway = G.motion === 'sway' ? amt : 0, run = G.motion === 'run' ? ph * Math.max(1, Math.round(1 + amt * 3)) : 0;
  const power = G.motion === 'melt' ? 1 - amt * (0.5 + 0.5 * cs) : 1;
  const vert = G.dir !== 'horizontal', CELL = 4, gw = Math.ceil(REF / CELL) + 2, gh = Math.ceil(H / s / CELL) + 2, gn = gw * gh;

  /* how freely the paint runs, per grid cell */
  const F = frameKey == null ? features(d, W, H) : faces(`${frameKey}|${W}x${H}`, () => features(d, W, H));
  const soft = boxBlur(F.m, F.w, F.h, 1 + (G.keepSize / 100) * 4), lowE = 0.42 - (G.keepSize / 100) * 0.38, keep = G.keep / 100, calm = G.calm / 100;
  const st = (G.strokes || []).filter((x) => x.t === 'clear' || x.t === 'flow').map((x) => ({ ...x, m: x.t === 'clear' ? 1 : -1 })), P = st.length ? strokeField(st, gw, gh) : null;
  let free = new Float32Array(gn);
  for (let y = 0, i = 0; y < gh; y++) for (let x = 0; x < gw; x++, i++) {
    const u = clamp((x * CELL) / REF, 0, 1), v = clamp((y * CELL * s) / H, 0, 1), fx = u * F.w, fy = v * F.h, j = Math.min(F.h - 1, fy | 0) * F.w + Math.min(F.w - 1, fx | 0);
    let k = keep * sm(lowE, lowE + 0.3, soft[j] * 1.7);
    if (F.face) { const e = Math.hypot((fx - F.face.cx) / F.face.rx, (fy - F.face.cy) / F.face.ry); k = Math.max(k, calm * (1 - sm(0.45, 1.15, e))); }
    if (P) { const p = P[i]; k = p > 0 ? k + (1 - k) * p : k * (1 + p); }
    free[i] = 1 - k;
  }
  free = boxBlur(free, gw, gh, 4);

  /* pull along the flow, sideways swirl and a slow drift of the bands */
  const D = new Float32Array(gn), E = new Float32Array(gn), Q = new Float32Array(gn);
  const wA = (G.wave / 100) ** 1.2 * 115, wW = Math.max(4, G.waveW), un = G.uneven / 100, sharp = 1 + (G.point / 100) * 1.8, dA = (G.drip / 100) ** 1.3 * 420, dW = Math.max(6, G.dripW), sA = (G.swirl / 100) * 60;
  for (let y = 0, i = 0; y < gh; y++) for (let x = 0; x < gw; x++, i++) {
    const a = (vert ? x : y) * CELL, l = (vert ? y : x) * CELL, f = free[i] * power;
    // waves: uneven spacing, crests narrower than troughs, heights that change from one to the next
    const phase = a / wW + noise(a / (wW * 3.1), l / 900, K + 1) * 0.9 * un + noise(a / 260, l / 330, K + 2) * 0.55 * un + sway * 0.35 * Math.sin(TAU * ph + l / 210);
    const c = 0.5 + 0.5 * Math.cos(TAU * phase), high = 1 + un * 0.95 * noise(phase * 0.83 + 7, l / 260, K + 3);
    const w = (c ** sharp - 0.42) * high * wA;
    // drips: noise that is narrow across the flow and very long along it
    const q = noise(a / dW + sway * 0.25 * cs, l / 520 + sway * 0.12 * sn, K + 4) * 0.7 + noise(a / (dW * 0.45), l / 300 + sway * 0.12 * cs, K + 5) * 0.3, dr = Math.sign(q) * Math.abs(q) ** 0.85 * dA * (0.6 + 0.5 * noise(a / 210, l / 700, K + 6));
    D[i] = (w + dr) * f;
    E[i] = (noise(a / 46 + sway * 0.4 * cs, l / 120 + sway * 0.4 * sn, K + 7) * 0.6 + noise(a / 120, l / 260, K + 8)) * sA * f;
    Q[i] = noise(a / 90 + sway * 0.3 * sn, l / 210 + sway * 0.3 * cs, K + 9) * 0.9;
  }

  /* smoothed copies: paint has no pores, and bands need a calm brightness to follow */
  const rP = (0.6 + (G.smooth / 100) * 9) * s, ch = [0, 1, 2].map((c) => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = d[i * 4 + c]; return a; }), pt = ch.map((a) => boxBlur(a, W, H, rP)), al = new Float32Array(n); let holes = false;
  for (let i = 0; i < n; i++) { al[i] = d[i * 4 + 3]; if (al[i] < 255) holes = true; }
  const lm = new Float32Array(n); for (let i = 0; i < n; i++) lm[i] = (0.3 * ch[0][i] + 0.59 * ch[1][i] + 0.11 * ch[2][i]) / 255;
  const calmL = boxBlur(lm, W, H, 17 * s);
  // where brightness jumps, bands would crowd into a flicker of hairlines: keep only as many as can be drawn
  const thin = new Float32Array(n), limit = 0.13 * Math.min(1, s * 2);
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) thin[i] = 1 - 0.92 * sm(limit, limit * 2, (Math.hypot(calmL[y * W + Math.min(W - 1, x + 1)] - calmL[y * W + Math.max(0, x - 1)], calmL[Math.min(H - 1, y + 1) * W + x] - calmL[Math.max(0, y - 1) * W + x]) / 2) * s * G.layers * 1.25);
  const X = (v) => (v < 0 ? -v : v), fold = (v, m) => { v = X(v); if (v > m) { v = 2 * m - v; if (v < 0) v = 0; } return v; }; // mirror past the frame, so edges never smear
  const get = (a, x, y) => { const xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi, i = yi * W + xi, r = xi < W - 1 ? 1 : 0, dn = yi < H - 1 ? W : 0; return (a[i] * (1 - fx) + a[i + r] * fx) * (1 - fy) + (a[i + dn] * (1 - fx) + a[i + dn + r] * fx) * fy; };
  const warm = hexRgb(G.warm), cool = hexRgb(G.cool), bands = G.bands / 100, tint = (G.tint / 100) * 0.8, layers = G.layers, pull = (G.bandPull / 100) * 95 * s, hgt = new Float32Array(n), fr = new Float32Array(n);
  const k = 1 / (s * CELL); let r0 = 0, g0 = 0, b0 = 0, a0 = 0, h0 = 0;
  for (let y = 0, i = 0; y < H; y++) {
    const gy = (y + 0.5) * k, yi = Math.min(gh - 2, gy | 0), fy = gy - yi;
    for (let x = 0; x < W; x++, i++) for (let z = 0; z < 2; z++) { // two samples per pixel keep steep waves smooth
      const x2 = x + (z ? 0.25 : -0.25), y2 = y + (z ? 0.25 : -0.25);
      const gx = (x + 0.5) * k, xi = Math.min(gw - 2, gx | 0), fx = gx - xi, g = yi * gw + xi, a = (1 - fx) * (1 - fy), bb = fx * (1 - fy), c = (1 - fx) * fy, e = fx * fy;
      const along = (D[g] * a + D[g + 1] * bb + D[g + gw] * c + D[g + gw + 1] * e) * s, side = (E[g] * a + E[g + 1] * bb + E[g + gw] * c + E[g + gw + 1] * e) * s, f = (free[g] * a + free[g + 1] * bb + free[g + gw] * c + free[g + gw + 1] * e) * power, dq = Q[g] * a + Q[g + 1] * bb + Q[g + gw] * c + Q[g + gw + 1] * e;
      let px = fold(x2 + (vert ? side : along), W - 1), py = fold(y2 + (vert ? along : side), H - 1);
      // bands of paint: rings around bright and dark areas, carried by the same waves
      const l0 = get(calmL, px, py), pos = (vert ? py : px) / s, t = l0 * layers * 1.25 + dq + (pos / 1350) * layers * 0.8 - run;
      const wv = Math.cos(TAU * t) * get(thin, px, py);
      const band = f * bands, off = wv * pull * band;
      if (vert) py = fold(py + off, H - 1); else px = fold(px + off, W - 1);
      const m = Math.min(1, f * 1.6), q = i * 4;
      let r = get(ch[0], px, py), gg = get(ch[1], px, py), bl = get(ch[2], px, py);
      if (m > 0.01) { r += (get(pt[0], px, py) - r) * m; gg += (get(pt[1], px, py) - gg) * m; bl += (get(pt[2], px, py) - bl) * m; }
      const lu = (0.3 * r + 0.59 * gg + 0.11 * bl) / 255;
      if (band > 0.003) {
        // crests lean cool and light, troughs lean warm; near-black paint keeps thin bright lines only
        const sat = Math.min(1, (Math.max(r, gg, bl) - Math.min(r, gg, bl)) / 70), up = sm(0.1, 0.75, wv), dn = sm(0.05, 0.85, -wv), body = 0.12 + 0.88 * sm(0.06, 0.45, lu), A1 = up * band * tint * body, A2 = dn * band * tint * body * (0.35 + 0.55 * sat), lift = 0.35 + 0.65 * lu;
        r += (cool[0] * lift + r * (1 - lift) - r) * A1; gg += (cool[1] * lift + gg * (1 - lift) - gg) * A1; bl += (cool[2] * lift + bl * (1 - lift) - bl) * A1;
        const w1 = 0.25 + 0.95 * lu; r += (warm[0] * w1 - r) * A2; gg += (warm[1] * w1 - gg) * A2; bl += (warm[2] * w1 - bl) * A2;
        const edge = (wv * 0.5) * band * 26 * body; r += edge; gg += edge; bl += edge;
      }
      const A = holes ? get(al, px, py) : 255, H1 = lu * 1.1 + wv * 0.32 * bands;
      if (!z) { r0 = r; g0 = gg; b0 = bl; a0 = A; h0 = H1; } else { o[q] = (r + r0) / 2; o[q + 1] = (gg + g0) / 2; o[q + 2] = (bl + b0) / 2; o[q + 3] = (A + a0) / 2; hgt[i] = (H1 + h0) / 2; fr[i] = f; }
    }
  }

  /* wet surface: light from the upper left over the raised paint */
  const gloss = G.gloss / 100, ridge = G.ridge / 100;
  if (gloss || ridge) {
    const hs = boxBlur(hgt, W, H, Math.max(0.6, 1.6 * s)), r1 = Math.max(1, Math.round(1.5 * s)), kk = 5.5 / (r1 / s);
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
      const f = 0.25 + 0.75 * Math.min(1, fr[i] * 1.3), dx = (hs[y * W + Math.min(W - 1, x + r1)] - hs[y * W + Math.max(0, x - r1)]) * kk, dy = (hs[Math.min(H - 1, y + r1) * W + x] - hs[Math.max(0, y - r1) * W + x]) * kk;
      const inv = 1 / Math.sqrt(1 + dx * dx + dy * dy), dif = (dx * 0.45 + dy * 0.65) * inv, gx = dx * 3.2, gy = dy * 3.2, sp = Math.max(0, (gx * 0.3 + gy * 0.5 + 0.81) / Math.sqrt(1 + gx * gx + gy * gy)), q = i * 4;
      const add = dif * ridge * 62 * f, hi = sp ** 26 * gloss * 120 * f;
      o[q] = o[q] + add + hi; o[q + 1] = o[q + 1] + add + hi; o[q + 2] = o[q + 2] + add * 0.9 + hi;
    }
  }
  if (!transparent) for (let i = 3; i < o.length; i += 4) o[i] = 255;
  finish(o, d, W, H, G, moving ? step : 0);
  if (preview && G.showMask) for (let i = 0, q = 0; i < n; i++, q += 4) { const c = (1 - fr[i]) * 0.6; o[q] += (61 - o[q]) * c; o[q + 1] += (220 - o[q + 1]) * c; o[q + 2] += (132 - o[q + 2]) * c; }
  ctx.putImageData(img, 0, 0);
}

// PIXEL COLLAGE: square pixels of many sizes on one shared grid.
//
// The frame starts as big squares. A square splits in four, again and again, where the
// picture is busy or matters (faces, hands, whatever is painted as Fine), so a person stays
// readable while the backdrop breaks into large, half-clear blocks over a blurred copy.
// Pixels can cover everything, only the subject or only the backdrop, and small ones can
// break loose along the outline. Sizes are in reference units (frame width 1080).
import { REF, clamp, cache } from './engine.js';
import { readSource } from './fracture.js';
import { boxBlur } from './thermal.js';
import { strokeField } from './frost.js';
import { findSubject, sampleSubject } from './subject.js';
import { FINISH_DEFAULTS, clock, loopOf, finish, rnd, sm } from './finish.js';

export const COLLAGE_DEFAULTS = {
  ...FINISH_DEFAULTS, look: 'portrait', seed: 1,
  area: 'all', grow: 0, outline: 0, smart: true, strokes: [], brushSize: 8, brushStrength: 100, showMask: false,
  fine: 6, steps: 5, detail: 55, subjectFine: 75, chaos: 45,
  under: 'blur', underBlur: 45, seeThrough: 70, texture: 12, tone: 30, crisp: 35, lines: 12, scatter: 45, reach: 35,
  saturation: 10, contrast: 6, motion: 'none', motionAmt: 50, loopDur: 4,
};
const { strokes, brushSize, brushStrength, showMask, ...b } = COLLAGE_DEFAULTS; // looks leave the painting alone
export const COLLAGE_LOOKS = [
  ['portrait', 'Soft Collage', { ...b }],
  ['mixed', 'Mixed Blocks', { ...b, look: 'mixed', fine: 7.5, steps: 4, detail: 38, subjectFine: 35, chaos: 65, seeThrough: 25, underBlur: 20, tone: 45, texture: 5, lines: 30, scatter: 15, saturation: 0 }],
  ['person', 'Pixel Person', { ...b, look: 'person', area: 'subject', under: 'photo', fine: 9, steps: 3, detail: 30, subjectFine: 10, chaos: 70, seeThrough: 0, tone: 45, crisp: 60, texture: 0, lines: 0, scatter: 0, outline: 1 }],
  ['world', 'Pixel World', { ...b, look: 'world', area: 'background', under: 'photo', fine: 12, steps: 4, detail: 45, chaos: 60, seeThrough: 15, tone: 40, texture: 0, lines: 10, scatter: 30, reach: 25 }],
  ['burst', 'Pixel Burst', { ...b, look: 'burst', fine: 9, steps: 4, detail: 60, subjectFine: 65, chaos: 40, underBlur: 80, seeThrough: 90, scatter: 100, reach: 85, glow: 20, saturation: 18 }],
  ['low', 'Low Resolution', { ...b, look: 'low', fine: 15, steps: 3, detail: 55, subjectFine: 40, chaos: 25, seeThrough: 0, tone: 15, crisp: 70, texture: 0, lines: 0, scatter: 0, contrast: 15, saturation: 20 }],
];
export const collageTimeline = loopOf;

const subjects = cache(4);
const L2 = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2.2), enc = (v) => 255 * clamp(v, 0, 1) ** (1 / 2.2);

export function renderCollage(ctx, W, H, src, G, { transparent = false, time = 0, duration = 0, frameKey = null, preview = false } = {}) {
  const s = W / REF, n = W * H, d = readSource(src, W, H, { black: 0, white: 255, mid: 1, invert: false }, false), img = ctx.createImageData(W, H), o = img.data;
  const alpha = new Uint8Array(n);
  for (let i = 0, q = 0; i < n; i++, q += 4) { const a = d[q + 3]; alpha[i] = a; if (a < 255) { d[q] *= a / 255; d[q + 1] *= a / 255; d[q + 2] *= a / 255; } }
  const { ph, step, moving } = clock(G, time, duration, 8), amt = G.motionAmt / 100, TAU = Math.PI * 2, K = G.seed * 7919;
  const L = Math.max(1, Math.round(G.steps)), cell = Math.max(1, G.fine * s), big = 1 << (L - 1);
  const cols = Math.ceil(Math.ceil(W / cell - 1e-6) / big) * big, rows = Math.ceil(Math.ceil(H / cell - 1e-6) / big) * big, vc = Math.ceil(W / cell - 1e-6), vr = Math.ceil(H / cell - 1e-6);

  /* one entry per smallest pixel, then sums for every larger size */
  const st = G.strokes || [], list = (up, down) => st.filter((x) => x.t === up || x.t === down).map((x) => ({ ...x, m: x.t === up ? 1 : -1 })), pick = (up, down) => { const l = list(up, down); return l.length ? strokeField(l, vc, vr) : null; };
  // Smart brush: strokes are hints, and the area grows from them to the outline by itself
  const hints = G.smart && G.area !== 'all' ? (G.area === 'subject' ? list('pixel', 'photo') : list('photo', 'pixel')).map((x) => ({ ...x, r: x.r * 0.45, a: 1 })) : [];
  const make = () => findSubject(d, W, H, alpha, G.grow, hints.length ? (w, h) => strokeField(hints, w, h) : null);
  const sub = frameKey == null ? make() : subjects(`${frameKey}|${W}x${H}|${G.grow}|${JSON.stringify(hints)}`, make);
  const pArea = G.smart && G.area !== 'all' ? null : pick('pixel', 'photo'), pSize = pick('fine', 'big'), paint = (v, p) => (p > 0 ? v + (1 - v) * p : v * (1 + p));
  const F = 9, lvls = [new Float32Array(cols * rows * F)]; // r g b (light), squares, area mask, importance, alpha, count, brightness
  const base = lvls[0];
  for (let y = 0; y < H; y++) { const r = Math.min(vr - 1, Math.floor((y + 0.5) / cell)); for (let x = 0; x < W; x++) { const k = (r * cols + Math.min(vc - 1, Math.floor((x + 0.5) / cell))) * F, i = y * W + x, q = i * 4, R = L2[d[q]], g = L2[d[q + 1]], bl = L2[d[q + 2]], v = (0.3 * d[q] + 0.59 * d[q + 1] + 0.11 * d[q + 2]) / 255; base[k] += R; base[k + 1] += g; base[k + 2] += bl; base[k + 3] += v * v; base[k + 8] += v; base[k + 6] += alpha[i] / 255; base[k + 7]++; } }
  const Sj = new Float32Array(vc * vr), Ar = new Float32Array(vc * vr);
  for (let r = 0; r < vr; r++) for (let c = 0; c < vc; c++) {
    const i = r * vc + c, k = (r * cols + c) * F, m = clamp(sampleSubject(sub, ((c + 0.5) * cell) / W, ((r + 0.5) * cell) / H), 0, 1), cn = base[k + 7];
    let a = G.area === 'all' ? 1 : G.area === 'subject' ? m : 1 - m, imp = m * (G.subjectFine / 100);
    if (pArea) a = paint(a, pArea[i]); if (pSize) imp = paint(imp, pSize[i]) + (pSize[i] > 0 ? pSize[i] * 1.6 : 0);
    Sj[i] = m; Ar[i] = a; base[k + 4] = a * cn; base[k + 5] = (pSize && pSize[i] < 0 ? imp + pSize[i] * 1.2 : imp) * cn;
  }
  for (let l = 1; l < L; l++) {
    const pw = cols >> (l - 1), cw = cols >> l, ch = rows >> l, P = lvls[l - 1], Q = new Float32Array(cw * ch * F);
    for (let r = 0; r < ch; r++) for (let c = 0; c < cw; c++) for (let j = 0; j < 4; j++) { const p = ((r * 2 + (j >> 1)) * pw + c * 2 + (j & 1)) * F, q = (r * cw + c) * F; for (let f = 0; f < F; f++) Q[q + f] += P[p + f]; }
    lvls.push(Q);
  }

  /* what lies under the pixels */
  if (G.under === 'blur') {
    const r = (4 + (G.underBlur / 100) * 90) * s;
    for (let c = 0; c < 3; c++) { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = L2[d[i * 4 + c]]; const f = boxBlur(a, W, H, r); for (let i = 0; i < n; i++) o[i * 4 + c] = enc(f[i]); }
  } else o.set(d);
  for (let i = 0; i < n; i++) o[i * 4 + 3] = alpha[i];
  const cover = new Float32Array(n); // where the effect applies, for blending and see-through export

  /* split and paint */
  const X = (c) => Math.min(W, Math.round(c * cell)), Yy = (r) => Math.min(H, Math.round(r * cell));
  const tone = G.tone / 100, tex = (G.texture / 100) * 0.7, crisp = G.crisp / 100, see = G.seeThrough / 100, ln = G.lines / 100, lw = Math.max(1, Math.round(1.1 * s)), det = (G.detail / 100) * 1.7, chaos = G.chaos / 100, outline = Math.min(L - 1, Math.round(G.outline));
  const focus = G.motion === 'resolve' ? 1 - amt * (0.5 + 0.5 * Math.cos(TAU * ph)) : 1, turns = Math.max(1, Math.round(Math.max(1, G.loopDur) * 2));
  // each square keeps its own random numbers; Shuffle re-rolls them one at a time through the loop
  const roll = (id, k) => { if (G.motion !== 'shuffle' || rnd(id, 77) > amt) return rnd(id, K + k); const t = Math.floor((duration > 0 ? time * 2 : ph * turns) + rnd(id, 78)); return rnd(id, K + k + (duration > 0 ? t : t % turns) * 1009); };
  const col = (Q, k) => { const c = Q[k + 7] || 1; return [Q[k] / c, Q[k + 1] / c, Q[k + 2] / c]; };
  const square = (l, c, r, rgb, a, id) => {
    const z = 1 << l, x0 = X(c * z), x1 = X((c + 1) * z), y0 = Yy(r * z), y1 = Yy((r + 1) * z);
    if (x1 <= x0 || y1 <= y0) return;
    let R = enc(rgb[0]), g = enc(rgb[1]), bl = enc(rgb[2]);
    let j = (roll(id, 5) - 0.5) * tone * 60; if (G.motion === 'flicker') j += (rnd(id, K + 6 + step * 97) - 0.5) * amt * 40;
    const w = (roll(id, 7) - 0.5) * tone * 16; R += j + w; g += j; bl += j - w;
    const edges = ln && x1 - x0 > lw * 3;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const i = y * W + x, q = i * 4; let cr = R, cg = g, cb = bl;
      if (tex) { cr += (d[q] - cr) * tex; cg += (d[q + 1] - cg) * tex; cb += (d[q + 2] - cb) * tex; }
      if (edges) { const e = x < x0 + lw || y < y0 + lw ? 34 : x >= x1 - lw || y >= y1 - lw ? -42 : 0; if (e) { cr += e * ln; cg += e * ln; cb += e * ln; } }
      o[q] += (cr - o[q]) * a; o[q + 1] += (cg - o[q + 1]) * a; o[q + 2] += (cb - o[q + 2]) * a; o[q + 3] = 255; cover[i] = 1;
    }
  };
  const walk = (l, c, r) => {
    const w = cols >> l, Q = lvls[l], k = (r * w + c) * F, cn = Q[k + 7]; if (!cn) return;
    const area = Q[k + 4] / cn, al = Q[k + 6] / cn; if (area < 0.02 || al < 0.02) return;
    const id = (Math.imul(c + 1, 73856093) ^ Math.imul(r + 1, 19349663) ^ Math.imul(l + 1, 83492791)) | 0, edge = (area < 0.98 || al < 0.98) && l > outline;
    if (l > 0) {
      const dev = Math.sqrt(Math.max(0, Q[k + 3] / cn - (Q[k + 8] / cn) ** 2)), imp = Q[k + 5] / cn;
      const want = (dev * 3 * det + imp * (0.08 + 0.42 * l)) * focus, u = 0.42 + (roll(id, 1) - 0.5) * (0.12 + chaos * 1.3);
      if (edge || want > u) { for (let j = 0; j < 4; j++) walk(l - 1, c * 2 + (j & 1), r * 2 + (j >> 1)); return; }
    }
    if (area < 0.5 || al < 0.45) return;
    const m = col(Q, k);
    if (crisp && l > 0) { const z = 1 << l, p = (Math.min(vr - 1, r * z + (z >> 1)) * cols + Math.min(vc - 1, c * z + (z >> 1))) * F, t = col(base, p); if (base[p + 6] > base[p + 7] * 0.6) for (let j = 0; j < 3; j++) m[j] += (t[j] - m[j]) * crisp; }
    // big blocks away from the subject may be half clear, so the blurred picture glows through
    const free = 1 - clamp((Q[k + 5] / cn) * 1.4, 0, 1), a = 1 - see * free * (L > 1 ? 0.35 + (0.65 * l) / (L - 1) : 1) * (0.25 + 0.75 * roll(id, 3));
    square(l, c, r, m, clamp(a, 0, 1), id);
  };
  for (let r = 0; r < rows / big; r++) for (let c = 0; c < cols / big; c++) walk(L - 1, c, r);

  /* pixels that break loose along the outline */
  const loose = (G.scatter / 100) ** 1.2, reach = 1 + (G.reach / 100) ** 1.4 * 150 / Math.max(3, G.fine);
  if (loose) {
    const E = G.area === 'all' ? Sj : Ar, near = boxBlur(Float32Array.from(E), vc, vr, Math.max(1, reach * 0.8));
    for (let r = 0; r < vr; r++) for (let c = 0; c < vc; c++) {
      const i = r * vc + c, e = near[i]; if (e < 0.03 || e > 0.92) continue;
      const id = hidden(c, r), z = rnd(id, K + 41) < 0.16 ? 1 : 0, out = E[i] < 0.5, wob = G.motion === 'flicker' || G.motion === 'shuffle' ? roll(id, 42) : rnd(id, K + 42);
      if (wob > loose * (out ? e * 1.1 : (1 - e) * 0.35)) continue;
      const a = rnd(id, K + 43) * TAU, q = rnd(id, K + 44) ** 0.7 * reach * 1.6, sc = clamp(Math.round(c + Math.cos(a) * q), 0, vc - 1), sr = clamp(Math.round(r + Math.sin(a) * q), 0, vr - 1);
      if (E[sr * vc + sc] > 0.5 === !out) continue; // carry colour across the outline only
      const p = (sr * cols + sc) * F; if (base[p + 6] < base[p + 7] * 0.6) continue;
      square(z && L > 1 ? 1 : 0, z && L > 1 ? c >> 1 : c, z && L > 1 ? r >> 1 : r, col(base, p), 1, id);
    }
  }
  if (transparent) { if (G.area !== 'all' || pArea) for (let i = 0; i < n; i++) o[i * 4 + 3] = cover[i] ? 255 : 0; } else for (let i = 3; i < o.length; i += 4) o[i] = 255;
  finish(o, d, W, H, G, moving ? step : 0, cover);
  if (preview && G.showMask) for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) { // red: photo kept, green: fine pixels
    const j = Math.min(vr - 1, Math.floor(y / cell)) * vc + Math.min(vc - 1, Math.floor(x / cell)), k = (Math.floor(j / vc) * cols + (j % vc)) * F, q = i * 4, off = 1 - Ar[j], f = clamp(base[k + 5] / (base[k + 7] || 1), 0, 1) * (1 - off);
    o[q] += (255 - o[q]) * off * 0.5; o[q + 1] += (60 - o[q + 1]) * off * 0.5 + (230 - o[q + 1]) * f * 0.45; o[q + 2] *= 1 - 0.45 * Math.max(off, f);
  }
  ctx.putImageData(img, 0, 0);
}
const hidden = (c, r) => (Math.imul(c + 11, 73856093) ^ Math.imul(r + 5, 19349663)) | 0;

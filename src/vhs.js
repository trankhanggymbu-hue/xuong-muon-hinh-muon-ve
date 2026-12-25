// VHS: worn video tape.
//
// The picture is split into brightness and colour as a recorder does: brightness is softened
// and re-sharpened with a little ringing, colour is smeared and arrives late. Lines then
// wobble and tear, the three guns drift apart, and tape noise, tracking bands and dropouts
// go on top. Every random choice belongs to a step of the loop, so loops close.
import { REF, clamp } from './engine.js';
import { FINISH_DEFAULTS, load, clock, loopOf, finish, rnd, sm } from './finish.js';

export const VHS_DEFAULTS = {
  ...FINISH_DEFAULTS, look: 'worn', split: 68, splitAngle: 0, bleed: 45, soft: 30, ringing: 35, ghost: 15,
  wobble: 25, jitter: 20, tear: 15, tracking: 0, trackPos: 82, trackSize: 12, noise: 40, noiseSize: 2, chroma: 25, dropouts: 15, scan: 35, scanGap: 4, osd: false, seed: 1,
  glow: 18, glowSize: 30, glowFrom: 50, saturation: 25, contrast: 12, vignette: 25, motion: 'none', motionAmt: 60, loopDur: 4,
};
const b = { ...VHS_DEFAULTS };
export const VHS_LOOKS = [
  ['worn', 'Worn Tape', { ...b }],
  ['music', 'Music Video', { ...b, look: 'music', split: 88, bleed: 60, soft: 20, ghost: 30, wobble: 35, jitter: 10, tear: 5, noise: 25, chroma: 15, dropouts: 5, scan: 25, glow: 45, glowSize: 50, saturation: 55, contrast: 20 }],
  ['home', 'Home Movie', { ...b, look: 'home', split: 18, bleed: 55, soft: 50, ringing: 50, ghost: 10, wobble: 15, jitter: 8, tear: 0, noise: 30, chroma: 35, dropouts: 8, scan: 15, osd: true, saturation: -8, contrast: -8, brightness: 6, glow: 25, vignette: 15 }],
  ['tracking', 'Bad Tracking', { ...b, look: 'tracking', split: 50, wobble: 45, jitter: 45, tear: 60, tracking: 85, trackPos: 74, trackSize: 20, noise: 55, chroma: 45, dropouts: 55 }],
  ['neon', 'Night Neon', { ...b, look: 'neon', split: 60, bleed: 80, soft: 25, wobble: 20, jitter: 5, tear: 0, noise: 30, dropouts: 0, scan: 50, scanGap: 5, glow: 70, glowSize: 60, glowFrom: 35, saturation: 60, contrast: 30, vignette: 50 }],
  ['copy', 'Third Copy', { ...b, look: 'copy', split: 35, bleed: 90, soft: 75, ringing: 80, ghost: 55, wobble: 40, jitter: 30, tear: 25, tracking: 35, trackPos: 95, trackSize: 8, noise: 70, noiseSize: 3, chroma: 60, dropouts: 30, scan: 30, saturation: -35, contrast: -5, brightness: 4, glow: 10 }],
];
export const vhsTimeline = loopOf;

// one-line box blur, run twice for a smooth falloff
function rowBlur(a, W, H, r) {
  r = Math.round(r); if (r < 1) return a;
  const t = new Float32Array(W), d = 2 * r + 1;
  for (let y = 0; y < H; y++) for (let p = 0; p < 2; p++) {
    const o = y * W; let s = 0;
    for (let k = -r; k <= r; k++) s += a[o + clamp(k, 0, W - 1)];
    for (let x = 0; x < W; x++) { t[x] = s / d; s += a[o + Math.min(W - 1, x + r + 1)] - a[o + Math.max(0, x - r)]; }
    a.set(t, o);
  }
  return a;
}

export function renderVhs(ctx, W, H, src, G, { transparent = false, time = 0, duration = 0 } = {}) {
  const s = W / REF, n = W * H, d = load(src, W, H), img = ctx.createImageData(W, H), o = img.data, RH = H / s;
  const { ph, step, moving } = clock(G, time, duration, 15), amt = moving ? G.motionAmt / 100 : 1, TAU = Math.PI * 2, K = G.seed * 7919 + step * 10473;
  const Y = new Float32Array(n), I = new Float32Array(n), Q = new Float32Array(n);
  for (let i = 0, q = 0; i < n; i++, q += 4) { const r = d[q], g = d[q + 1], bl = d[q + 2]; Y[i] = 0.299 * r + 0.587 * g + 0.114 * bl; I[i] = 0.596 * r - 0.274 * g - 0.322 * bl; Q[i] = 0.211 * r - 0.523 * g + 0.312 * bl; }
  const softR = (G.soft / 100) * 5 * s, bl = G.bleed / 100, ring = G.ringing / 100;
  rowBlur(Y, W, H, softR);
  if (ring) { const wide = rowBlur(Float32Array.from(Y), W, H, Math.max(1, 5 * s)); for (let i = 0; i < n; i++) { const e = Y[i] - wide[i]; Y[i] += clamp(e * ring * 1.3, -45, 45); } }
  rowBlur(I, W, H, bl * 16 * s); rowBlur(Q, W, H, bl * 20 * s);
  const late = Math.round(bl * 9 * s), B = new Float32Array(n * 3), gh = (G.ghost / 100) * 0.45, gd = Math.round(26 * s);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { // back to colour, with a faint echo of the brightness
    const i = y * W + x, c = y * W + Math.max(0, x - late), v = Y[i] + (gh ? (Y[y * W + Math.max(0, x - gd)] - Y[i]) * gh * 0.6 : 0), ii = I[c], qq = Q[c], p = i * 3;
    B[p] = v + 0.956 * ii + 0.621 * qq; B[p + 1] = v - 0.272 * ii - 0.647 * qq; B[p + 2] = v - 1.106 * ii + 1.703 * qq;
  }
  const sp = (G.split / 100) ** 1.3 * 26 * s, sa = (G.splitAngle * Math.PI) / 180, sx = Math.cos(sa) * sp, sy = Math.sin(sa) * sp;
  const wob = (G.wobble / 100) * 9 * s, jit = (G.jitter / 100) ** 1.5 * 14 * s, tearA = G.tear / 100, trk = G.tracking / 100, half = (G.trackSize / 100) * 0.5;
  const roll = G.motion === 'roll', tc = roll ? (G.trackPos / 100 + ph) % 1 : G.trackPos / 100, swing = G.motion === 'drift' ? 1 + amt * 0.7 * Math.sin(TAU * ph) : 1;
  const nz = (G.noise / 100) * 60, cn = (G.chroma / 100) * 60, nh = Math.max(0.6, G.noiseSize * 0.9), nw = Math.max(0.6, G.noiseSize * 2.2), scan = (G.scan / 100) * 0.55, lineH = 2.4;
  const at = (ch, x, y) => { x = x < 0 ? 0 : x > W - 1.001 ? W - 1.001 : x; const yi = clamp(Math.round(y), 0, H - 1), x0 = x | 0, f = x - x0, p = (yi * W + x0) * 3 + ch; return B[p] + (B[p + 3] - B[p]) * f; };
  const alphaAt = (x, y) => d[(clamp(Math.round(y), 0, H - 1) * W + clamp(Math.round(x), 0, W - 1)) * 4 + 3];
  for (let y = 0; y < H; y++) {
    const yr = y / s, v = yr / RH, ln = Math.floor(yr / lineH), blk = Math.floor(yr / 26);
    // slow sway, per-line shiver, and now and then a torn group of lines
    let off = wob * amt * (Math.sin(v * 9 + TAU * ph + G.seed) * 0.6 + Math.sin(v * 31 - TAU * 2 * ph) * 0.25 + Math.sin(v * 83 + TAU * 3 * ph) * 0.15);
    off += jit * (rnd(ln, K + 1) - 0.5) * (0.4 + 0.6 * rnd(blk, K + 2));
    if (tearA && rnd(blk, K + 3) < tearA * 0.22) { const u = (yr / 26) % 1; off += (rnd(blk, K + 4) - 0.5) * 150 * s * tearA * Math.sin(Math.PI * u) ** 2; }
    let dist = Math.abs(v - tc); if (roll) dist = Math.min(dist, 1 - dist);
    const band = trk && half ? trk * (1 - sm(half * 0.45, half, dist)) : 0;
    if (band) off += band * (70 * Math.sin((v - tc) * 40) + 46 * (rnd(ln, K + 5) - 0.5)) * s;
    const nl = Math.floor(yr / nh), sl = 1 - scan * (0.5 + 0.5 * Math.cos((TAU * yr) / Math.max(1.5, G.scanGap))), flick = 1 + (rnd(1, K + 6) - 0.5) * 0.05 * (moving ? amt : 0);
    // dropouts: short white scratches with a fading tail
    const dropHere = rnd(ln, K + 7) < ((G.dropouts / 100) ** 1.5 * 0.05 + band * 0.35), dx0 = rnd(ln, K + 8) * W, dl = (15 + rnd(ln, K + 9) * 170) * s * (1 + band);
    for (let x = 0; x < W; x++) {
      const q = (y * W + x) * 4, X = x - off, sw = sx * swing, sv = sy * swing;
      let r = at(0, X - sw, y - sv), g = at(1, X, y), bb = at(2, X + sw, y + sv);
      const cellx = Math.floor(x / s / nw), ni = cellx + nl * 4099, e = (rnd(ni, K + 10) + rnd(ni, K + 11) - 1) * nz * (1 + band * 2.2);
      const L = clamp((0.3 * r + 0.59 * g + 0.11 * bb) / 255, 0, 1), w = 1.15 - 0.55 * L; // noise sits in the shadows, as on tape
      if (cn) { const ci = Math.floor(x / s / (nw * 3)) + Math.floor(yr / (nh * 2.4)) * 4099, c1 = (rnd(ci, K + 12) - 0.5) * cn, c2 = (rnd(ci, K + 13) - 0.5) * cn; r += c1; g -= (c1 + c2) * 0.3; bb += c2; }
      r = (r + e * w) * sl * flick; g = (g + e * w) * sl * flick; bb = (bb + e * w) * sl * flick;
      if (band) { const m = band * 0.45, l = (0.3 * r + 0.59 * g + 0.11 * bb); r += (l + 14 - r) * m; g += (l + 14 - g) * m; bb += (l + 20 - bb) * m; }
      if (dropHere) { const t = (x - dx0) / dl; if (t >= 0 && t < 1) { const k = (1 - t) ** 1.5 * 200 * (0.55 + 0.45 * rnd(ni, K + 14)); r += k; g += k; bb += k; } }
      o[q] = r; o[q + 1] = g; o[q + 2] = bb;
      o[q + 3] = transparent ? Math.max(alphaAt(X - sw, y - sv), alphaAt(X, y), alphaAt(X + sw, y + sv)) : 255;
    }
  }
  finish(o, d, W, H, G, step);
  ctx.putImageData(img, 0, 0);
  if (G.osd) drawText(ctx, W, H, s, moving || duration ? time : 0);
}
function drawText(ctx, W, H, s, time) {
  const f = 40 * s, sec = Math.floor(time), two = (v) => String(v).padStart(2, '0');
  ctx.save(); ctx.font = `700 ${f}px ui-monospace, Menlo, Consolas, monospace`; ctx.textBaseline = 'top';
  const put = (t, x, y, al) => { ctx.textAlign = al; for (const [c, dx] of [['rgba(255,40,60,.6)', -2.4], ['rgba(40,120,255,.6)', 2.4], ['rgba(245,248,240,.93)', 0]]) { ctx.fillStyle = c; ctx.fillText(t, x + dx * s, y); } };
  put('PLAY', 58 * s, 54 * s, 'left');
  ctx.fillStyle = 'rgba(245,248,240,.93)'; const px = 58 * s + ctx.measureText('PLAY ').width; ctx.beginPath(); ctx.moveTo(px, 57 * s); ctx.lineTo(px + 26 * s, 71 * s); ctx.lineTo(px, 85 * s); ctx.fill();
  put('SP', 58 * s, H - 96 * s, 'left'); put(`0:${two(Math.floor(sec / 60) % 60)}:${two(sec % 60)}`, W - 58 * s, H - 96 * s, 'right');
  ctx.restore();
}

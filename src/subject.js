// Finds the main subject without any model: how hard is it to reach a pixel from the edge
// of the frame without crossing a change of colour? (Minimum barrier distance.) A smooth
// backdrop is reached easily, even with a gradient; a person is walled off by their outline,
// so plain clothing inside it still counts. A cut-out picture simply uses its transparency.
import { clamp } from './engine.js';
import { boxBlur } from './thermal.js';

// d: RGBA of a W x H frame, `a`: its alpha before flattening (or null). Returns w x h values 0..1.
// `marks(w, h)`, if given, returns painted hints: above 0 is subject, below 0 is backdrop.
export function findSubject(d, W, H, alpha, grow = 0, marks = null) {
  const w = Math.min(200, W), h = Math.max(2, Math.round((H * w) / W)), n = w * h, C = [0, 1, 2].map(() => new Float32Array(n)), A = new Float32Array(n), cnt = new Uint32Array(n);
  for (let y = 0; y < H; y++) { const r = Math.min(h - 1, ((y * h) / H) | 0) * w; for (let x = 0; x < W; x++) { const k = r + Math.min(w - 1, ((x * w) / W) | 0), i = y * W + x, q = i * 4; C[0][k] += d[q]; C[1][k] += d[q + 1]; C[2][k] += d[q + 2]; A[k] += alpha ? alpha[i] : 255; cnt[k]++; } }
  let x0 = w, y0 = h, x1 = -1, y1 = -1, clear = 0, seen = 0;
  for (let i = 0; i < n; i++) { for (const c of C) c[i] /= cnt[i] || 1; A[i] /= (cnt[i] || 1) * 255; if (A[i] > 0.05) { const x = i % w, y = (i / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
  if (x1 < 0) return { m: A, w, h };
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { seen++; if (A[y * w + x] < 0.9) clear++; }
  const bias = grow / 100;
  if (clear > seen * 0.03) return { m: boxBlur(A, w, h, 1).map((v) => clamp(v + bias * 0.45, 0, 1)), w, h }; // holes, not just canvas margins

  // distance from a set of starting pixels, summed over the three colours
  const planes = C.map((c) => boxBlur(c, w, h, 1.2)), reach = (seeds) => {
    const D = new Float32Array(n);
    for (const I of planes) {
      const hi = Float32Array.from(I), lo = Float32Array.from(I), B = new Float32Array(n).fill(1e9);
      for (let i = 0; i < n; i++) if (seeds[i]) B[i] = 0;
      const relax = (i, j) => { if (B[j] >= 1e9) return; const u = Math.max(hi[j], I[i]), l = Math.min(lo[j], I[i]), b = u - l; if (b < B[i]) { B[i] = b; hi[i] = u; lo[i] = l; } };
      for (let p = 0; p < 6; p++) {
        if (p % 2 === 0) { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * w + x; if (y > y0) relax(i, i - w); if (x > x0) relax(i, i - 1); } }
        else for (let y = y1; y >= y0; y--) for (let x = x1; x >= x0; x--) { const i = y * w + x; if (y < y1) relax(i, i + w); if (x < x1) relax(i, i + 1); }
      }
      for (let i = 0; i < n; i++) D[i] += B[i] >= 1e9 ? 0 : B[i];
    }
    return D;
  };
  // the backdrop starts from the top and sides (people usually stand on the bottom edge) and
  // from anything painted as backdrop; paint on the subject wins over the frame edge
  const mark = marks ? marks(w, h) : null, back = new Uint8Array(n), front = new Uint8Array(n); let any = false;
  for (let x = x0; x <= x1; x++) back[y0 * w + x] = 1;
  for (let y = y0; y < y0 + (y1 - y0) * 0.72; y++) { back[y * w + x0] = 1; back[y * w + x1] = 1; }
  if (mark) for (let i = 0; i < n; i++) { if (mark[i] > 0.4) { front[i] = 1; back[i] = 0; any = true; } else if (mark[i] < -0.4) back[i] = 1; }
  const D = reach(back);
  if (any) { // both sides are known: every pixel joins the one it reaches more easily
    const E = reach(front), m = new Float32Array(n), far = (seeds) => { // plain distance, so a tie goes to the nearer stroke
      const q = new Float32Array(n); for (let i = 0; i < n; i++) q[i] = seeds[i] ? 0 : 1e6;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (x) q[i] = Math.min(q[i], q[i - 1] + 1); if (y) { q[i] = Math.min(q[i], q[i - w] + 1); if (x) q[i] = Math.min(q[i], q[i - w - 1] + 1.4); if (x < w - 1) q[i] = Math.min(q[i], q[i - w + 1] + 1.4); } }
      for (let y = h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--) { const i = y * w + x; if (x < w - 1) q[i] = Math.min(q[i], q[i + 1] + 1); if (y < h - 1) { q[i] = Math.min(q[i], q[i + w] + 1); if (x) q[i] = Math.min(q[i], q[i + w - 1] + 1.4); if (x < w - 1) q[i] = Math.min(q[i], q[i + w + 1] + 1.4); } }
      return q;
    }, near = far(front), away = far(back), k = 160 / w;
    for (let i = 0; i < n; i++) m[i] = front[i] ? 1 : back[i] ? 0 : clamp(0.5 + (D[i] - E[i] + (Math.min(60, away[i]) * 0.5 - near[i]) * k + bias * 60) / 24, 0, 1);
    // keep only what is joined to a stroke on the subject
    const kept = new Uint8Array(n), stack = []; for (let i = 0; i < n; i++) if (front[i]) { kept[i] = 1; stack.push(i); }
    while (stack.length) { const i = stack.pop(), x = i % w; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && !kept[j] && m[j] > 0.5) { kept[j] = 1; stack.push(j); } }
    for (let i = 0; i < n; i++) if (!kept[i]) m[i] = Math.min(m[i], 0.45);
    return { m: boxBlur(shrink(m, w, h), w, h, 1), w, h };
  }
  // past a clear difference, more difference says little: a lit floor must not hide a dark coat
  for (let i = 0; i < n; i++) D[i] = 1 - Math.exp(-D[i] / 55);
  // split the distances in two where the groups differ most (Otsu), then soften
  let top = 0.05; for (const v of D) if (v > top) top = v;
  const hist = new Float32Array(128); let all = 0, sum = 0;
  for (const v of D) { const b = Math.min(127, ((v / top) * 127) | 0); hist[b]++; all++; sum += b; }
  let best = -1, th = 40, n0 = 0, s0 = 0;
  for (let b = 0; b < 127; b++) { n0 += hist[b]; s0 += b * hist[b]; const n1 = all - n0; if (!n0 || !n1) continue; const v = n0 * n1 * (s0 / n0 - (sum - s0) / n1) ** 2; if (v > best) { best = v; th = b; } }
  const t = clamp((th / 127) * (1 - bias * 0.85), 0.02, 0.98) * top, soft = top * 0.05;
  const m = new Float32Array(n); for (let i = 0; i < n; i++) m[i] = clamp(0.5 + (D[i] - t) / (2 * soft), 0, 1);
  return { m: boxBlur(shrink(m, w, h), w, h, 1), w, h };
}
// pull the outline in by one step, so no rim of backdrop comes along
function shrink(m, w, h) {
  const o = new Float32Array(m.length);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) o[i] = Math.min(m[i], x ? m[i - 1] : 1, x < w - 1 ? m[i + 1] : 1, y ? m[i - w] : 1, y < h - 1 ? m[i + w] : 1);
  return o;
}
export function sampleSubject(S, u, v) { // u, v 0..1
  const x = clamp(u * S.w - 0.5, 0, S.w - 1.001), y = clamp(v * S.h - 0.5, 0, S.h - 1.001), xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi, i = yi * S.w + xi, m = S.m;
  return (m[i] * (1 - fx) + m[i + 1] * fx) * (1 - fy) + (m[i + S.w] * (1 - fx) + m[i + S.w + 1] * fx) * fy;
}

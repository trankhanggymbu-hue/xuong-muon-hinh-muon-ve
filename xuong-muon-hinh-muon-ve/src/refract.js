// Refraction & Displacement: Prism Grid, Vertical Slice and Fluted Glass. One sampler
// reads the source; each mode only decides where every output pixel looks. All lengths
// are in reference units (frame width 1080) and turn with Angle while the picture stays
// upright. Seeded variation depends on tile or strip numbers only, so video holds still.
import { REF, clamp, hash } from './engine.js';
import { readSource } from './fracture.js';
import { renderGlass } from './glass.js';

let MU = 0, MV = 0; // where map() last pointed; set without allocating
const smooth = (t) => { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };

// Three box passes per axis: close to a gaussian, cost independent of radius.
export function blurRGBA(src, W, H, r) {
  if (r < 0.5) return src;
  const a = new Float32Array(W * H * 4), b = new Float32Array(W * H * 4), rad = Math.max(1, Math.round(r / 1.7));
  for (let i = 0; i < a.length; i++) a[i] = src[i];
  const pass = (from, to, n, m, step, line) => {
    const d = 2 * rad + 1;
    for (let l = 0; l < m; l++) for (let c = 0; c < 4; c++) {
      const o = l * line + c;
      let s = from[o] * (rad + 1);
      for (let k = 1; k <= rad; k++) s += from[o + Math.min(n - 1, k) * step];
      for (let k = 0; k < n; k++) {
        to[o + k * step] = s / d;
        s += from[o + Math.min(n - 1, k + rad + 1) * step] - from[o + Math.max(0, k - rad) * step];
      }
    }
  };
  for (let p = 0; p < 3; p++) { pass(a, b, W, H, 4, W * 4); pass(b, a, H, W, W * 4, 4); }
  return new Uint8ClampedArray(a);
}

export function renderRefract(ctx, W, H, src, S, options = {}) {
  if (S.mode === 'textured') return renderGlass(ctx, W, H, src, S.textured, options);
  const { transparent = false, noDistort = false } = options;
  const M = S[S.mode], s = W / REF, RH = (REF * src.h) / src.w, amt = M.amount / 100;
  const base = readSource(src, W, H, S, false);
  // Softness: blur a reduced copy (blur hides the lost detail) and sample from that.
  let look = base, LW = W, LH = H;
  const radius = S.mode === 'fluted' ? (M.softness / 100) * M.ribWidth * 0.12 * s : 0;
  if (radius >= 0.5) {
    const f = Math.max(1, Math.round(radius / 1.6));
    LW = Math.ceil(W / f); LH = Math.ceil(H / f);
    const small = readSource(src, LW, LH, S, false); // the browser scales it down; levels apply as usual
    look = blurRGBA(small, LW, LH, radius / f);
  }
  const kx = LW / W, ky = LH / H, lmx = LW - 1, lmy = LH - 1;
  const img = ctx.createImageData(W, H), o32 = new Uint32Array(img.data.buffer), mix = M.mix / 100;
  const [BR, BG, BB] = [1, 3, 5].map((i) => parseInt(S.bg.slice(i, i + 2), 16)), opaque = !transparent;
  const th = (M.angle * Math.PI) / 180, co = Math.cos(th), si = Math.sin(th), cx = REF / 2, cy = RH / 2;
  const key = 1907;

  // map(u, v) -> source position (u', v') in the turned frame, reference units
  let map, tileU = () => 0, tileV = () => 0;
  if (S.mode === 'prism') {
    const tw = M.tileW, tH = M.tileH, refr = amt * (M.refraction / 100), pull = 0.3 * refr, grab = 1 + 2.4 * refr, bend = 1.6 * amt * (M.warp / 100), jit = M.jitter / 100;
    const ou = (M.center.x * REF - cx) * co + (M.center.y * RH - cy) * si, ov = -(M.center.x * REF - cx) * si + (M.center.y * RH - cy) * co;
    // Lens inside a tile: magnifies the middle, compresses the rim, keeps the edges fixed.
    const LUT = 2048, curve = Float32Array.from({ length: LUT + 1 }, (_, i) => { const l = i / LUT - 0.5; return bend ? Math.sign(l) * 0.5 * Math.pow(Math.abs(2 * l), 1 + bend) : l; });
    const lens = (l) => curve[((l + 0.5) * LUT + 0.5) | 0];
    let ti = NaN, tj = NaN, tu = 0, tv = 0; // last tile, so the seeded numbers are worked out once per tile
    tileU = (i, j) => i * tw - pull * (i * tw - ou) + jit * (hash(i, j, key) - 0.5) * tw * 0.9;
    tileV = (i, j) => j * tH - pull * (j * tH - ov) + jit * (hash(i, j, key + 1) - 0.5) * tH * 0.9;
    map = (u, v) => {
      const i = Math.floor(u / tw + 0.5), j = Math.floor(v / tH + 0.5), uc = i * tw, vc = j * tH;
      const lu = (u - uc) / tw, lv = (v - vc) / tH;
      // Each tile squeezes a patch `grab` times its own size, nudged toward the centre, so
      // neighbouring tiles overlap and features repeat across rows and columns.
      if (i !== ti || j !== tj) { ti = i; tj = j; tu = uc - pull * (uc - ou) + jit * (hash(i, j, key) - 0.5) * tw * 0.9; tv = vc - pull * (vc - ov) + jit * (hash(i, j, key + 1) - 0.5) * tH * 0.9; }
      const pu = tu, pv = tv;
      { MU = pu + lens(lu) * tw * grab; MV = pv + lens(lv) * tH * grab; return; }
    };
  } else if (S.mode === 'slice') {
    const w = M.sliceWidth, fu = (M.focus.x * REF - cx) * co + (M.focus.y * RH - cy) * si, band = M.focusWidth / 2, fade = Math.max(1, M.feather), jit = M.jitter / 100;
    let si2 = NaN, g = 0, push = 0, pull = 1, anchor = 0; // per strip, worked out once
    map = (u, v) => {
      const i = Math.floor(u / w);
      if (i !== si2) {
        si2 = i;
        g = 1 - smooth((Math.abs((i + 0.5) * w - fu) - band) / fade);
        const r1 = hash(i, 3, key) * 2 - 1, r2 = hash(i, 4, key), r3 = hash(i, 5, key);
        push = amt * M.shift * g * ((1 - jit) + jit * r1 * 1.6); // neighbours drift apart as Jitter rises
        pull = 1 + amt * (M.stretch / 100) * 3 * g * ((1 - jit) * 0.6 + jit * r2 * 1.4); // more = longer smear
        anchor = (r3 - 0.5) * RH * 0.5;
      }
      if (g <= 0) { MU = u; MV = v; return; }
      { MU = u; MV = anchor + (v - anchor) / pull - push; return; }
    };
  } else {
    const rib = M.ribWidth, c = Math.min(0.95, amt * (M.curvature / 100)), a = 1 - 1.6 * c, b = 4 * (1 + 1.2 * c) - 4 * a, ax = amt * (M.stretch / 100), phase = (M.phase / 100) * rib;
    let ri = NaN, rg = 1;
    map = (u, v) => {
      const t = (u + phase) / rib, i = Math.floor(t + 0.5), l = t - i; // l: -0.5..0.5 across the rib
      // Nonlinear curve: a magnified, flipped middle and compressed edges that overlap neighbours.
      const su = (i + a * l + b * l * l * l) * rib - phase;
      if (i !== ri) { ri = i; rg = 0.55 + 0.9 * hash(i, 6, key); }
      const q = Math.abs(2 * l), e = ax * (0.15 + 0.85 * q * q * q) * rg * 4;
      { MU = su; MV = v / (1 + e); return; } // stretched about the frame centre: long tapered streaks at rib edges
    };
  }

  // At 0° every mapping splits into a part per column and a part per row (plus one offset
  // per tile), so most of the work is done once per column or row instead of per pixel.
  const MUc = new Float32Array(W), A = new Float32Array(W), B = new Float32Array(W), Pr = new Float32Array(H);
  const TI = new Int32Array(W), TJ = new Int32Array(H);
  let TU = null, TV = null, NI = 1;
  if (th === 0) {
    for (let x = 0; x < W; x++) { map((x + 0.5) / s - cx, 0); MUc[x] = MU; const m0 = MV; map((x + 0.5) / s - cx, 1); A[x] = MV - m0; B[x] = m0; }
    if (S.mode === 'prism') { // tile offsets live in TU/TV; columns and rows keep only the lens part
      const tw = M.tileW, tH = M.tileH, i0 = Math.floor(-cx / tw + 0.5), j0 = Math.floor(-cy / tH + 0.5);
      NI = Math.floor((REF - cx) / tw + 0.5) - i0 + 1;
      const NJ = Math.floor((RH - cy) / tH + 0.5) - j0 + 1;
      TU = new Float32Array(NI * NJ); TV = new Float32Array(NI * NJ);
      for (let x = 0; x < W; x++) { const u = (x + 0.5) / s - cx, ii = Math.floor(u / tw + 0.5); TI[x] = ii - i0; map(u, ii * 0 + Math.floor(0 / tH + 0.5) * tH); MUc[x] = MU - tileU(ii, 0); A[x] = 0; B[x] = 0; }
      for (let y = 0; y < H; y++) { const v = (y + 0.5) / s - cy, jj = Math.floor(v / tH + 0.5); TJ[y] = jj - j0; map(0, v); Pr[y] = MV - tileV(Math.floor(0 / tw + 0.5), jj); }
      for (let jj = 0; jj < NJ; jj++) for (let ii = 0; ii < NI; ii++) { TU[jj * NI + ii] = tileU(ii + i0, jj + j0); TV[jj * NI + ii] = tileV(ii + i0, jj + j0); }
    }
    for (let y = 0; y < H; y++) {
      const v = (y + 0.5) / s - cy, tr = TJ[y] * NI, pr = Pr[y];
      for (let x = 0, q = y * W * 4; x < W; x++, q += 4) {
        let mu = MUc[x], mv = A[x] * v + B[x] + pr;
        if (TU) { const t = tr + TI[x]; mu += TU[t]; mv += TV[t]; }
        let sx = (cx + mu) * s * kx - 0.5, sy = (cy + mv) * s * ky - 0.5;
        sx = sx < 0 ? 0 : sx > lmx ? lmx : sx; sy = sy < 0 ? 0 : sy > lmy ? lmy : sy;
        const x0 = Math.min(lmx - 1, sx | 0), y0 = Math.min(lmy - 1, sy | 0), fx = sx - x0, fy = sy - y0;
        const p = (y0 * LW + x0) * 4, n = p + LW * 4;
        const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
        let r = look[p] * w00 + look[p + 4] * w10 + look[n] * w01 + look[n + 4] * w11;
        let g = look[p + 1] * w00 + look[p + 5] * w10 + look[n + 1] * w01 + look[n + 5] * w11;
        let b = look[p + 2] * w00 + look[p + 6] * w10 + look[n + 2] * w01 + look[n + 6] * w11;
        let a = look[p + 3] * w00 + look[p + 7] * w10 + look[n + 3] * w01 + look[n + 7] * w11;
        if (mix !== 1) { r = base[q] + (r - base[q]) * mix; g = base[q + 1] + (g - base[q + 1]) * mix; b = base[q + 2] + (b - base[q + 2]) * mix; a = base[q + 3] + (a - base[q + 3]) * mix; }
        if (opaque && a < 254.5) { const k = a / 255; r = BR + (r - BR) * k; g = BG + (g - BG) * k; b = BB + (b - BB) * k; a = 255; }
        o32[q >> 2] = ((a + 0.5) << 24) | ((b + 0.5) << 16) | ((g + 0.5) << 8) | (r + 0.5); // little-endian RGBA
      }
    }
  } else {
  for (let y = 0; y < H; y++) {
    const ry = (y + 0.5) / s - cy;
    for (let x = 0, q = y * W * 4; x < W; x++, q += 4) {
      const rx = (x + 0.5) / s - cx;
      map(rx * co + ry * si, -rx * si + ry * co);
      const mu = MU, mv = MV;
      let sx = (cx + mu * co - mv * si) * s * kx - 0.5, sy = (cy + mu * si + mv * co) * s * ky - 0.5;
      sx = sx < 0 ? 0 : sx > lmx ? lmx : sx; sy = sy < 0 ? 0 : sy > lmy ? lmy : sy;
      const x0 = Math.min(lmx - 1, sx | 0), y0 = Math.min(lmy - 1, sy | 0), fx = sx - x0, fy = sy - y0;
      const p = (y0 * LW + x0) * 4, n = p + LW * 4;
      const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
      let r = look[p] * w00 + look[p + 4] * w10 + look[n] * w01 + look[n + 4] * w11;
      let g = look[p + 1] * w00 + look[p + 5] * w10 + look[n + 1] * w01 + look[n + 5] * w11;
      let b = look[p + 2] * w00 + look[p + 6] * w10 + look[n + 2] * w01 + look[n + 6] * w11;
      let a = look[p + 3] * w00 + look[p + 7] * w10 + look[n + 3] * w01 + look[n + 7] * w11;
      if (mix !== 1) { r = base[q] + (r - base[q]) * mix; g = base[q + 1] + (g - base[q + 1]) * mix; b = base[q + 2] + (b - base[q + 2]) * mix; a = base[q + 3] + (a - base[q + 3]) * mix; }
      if (opaque && a < 254.5) { const k = a / 255; r = BR + (r - BR) * k; g = BG + (g - BG) * k; b = BB + (b - BB) * k; a = 255; }
      o32[q >> 2] = ((a + 0.5) << 24) | ((b + 0.5) << 16) | ((g + 0.5) << 8) | (r + 0.5); // little-endian RGBA
    }
  }
  }
  ctx.putImageData(img, 0, 0);
}

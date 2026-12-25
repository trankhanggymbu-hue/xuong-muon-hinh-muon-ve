// One entry point for live preview, PNG and video export.
import { renderGrid } from './engine.js';
import { renderScan, renderDissolve } from './fracture.js';
import { renderLines } from './lines.js';
import { renderRefract } from './refract.js';
import { renderBrick } from './brick.js';
import { renderGlass } from './glass.js';
import { renderGrain, grainMarks } from './grain.js';
import { renderThermal } from './thermal.js';
import { renderFrost } from './frost.js';
import { renderBitmap } from './bitmap.js';
import { renderDatamosh } from './datamosh.js';
import { renderShatter } from './shatter.js';
import { renderStretch } from './stretch.js';
import { renderVhs } from './vhs.js';
import { renderCopier } from './copier.js';
import { renderSymbols } from './symbols.js';
import { renderLiquid } from './liquid.js';
import { renderCollage } from './collage.js';
import { applyMotionFX, mfxOn } from './motionfx.js';
import { readSource } from './fracture.js';
import { maskField, composite, decorate } from './masks.js';
import { REF } from './engine.js';

// Clear Window (masks.js) is applied here, after any effect, so every effect gets it.
// options.win: the window settings; options.decor: draw borders and marks (default true).
const ids = new WeakMap(); let idn = 0;
const frameId = (draw) => { if (!draw || typeof draw !== 'object') return null; if (!ids.has(draw)) ids.set(draw, ++idn); return ids.get(draw); };

export function renderEffect(ctx, W, H, src, preset, S, options = {}) {
  // Video frames reuse one canvas, so only stills (no duration) may be cached by picture.
  const opts = { ...options, frameKey: src.draw instanceof HTMLVideoElement || (options.duration || 0) > 0 ? null : frameId(src.draw) };
  const win = options.win, s = W / REF, time = options.time || 0;
  const M = win ? maskField(win, W, H, time, s) : null;
  // Grain Field can let its marks cross the window edge: they are emitted only where the
  // effect applies, then laid over the uncovered picture too.
  const G = preset === 'grain' ? S[S.look] : null;
  let emit = null;
  if (M && G && G.spill && G.mix > 0) {
    const ins = win.inside / 100, out = win.outside / 100;
    emit = new Float32Array(M.length);
    for (let i = 0; i < M.length; i++) emit[i] = M[i] * ins + (1 - M[i]) * out;
  }
  drawEffect(ctx, W, H, src, preset, S, emit ? { ...opts, emit } : opts);
  if (mfxOn(preset, S)) applyMotionFX(ctx, W, H, S.mfx, time, (options.duration || 0) > 0);
  if (M) {
    const fx = ctx.getImageData(0, 0, W, H);
    // Base layer: the source as it is, or (Preserve Color) the effect's colour treatment
    // without its distortion, where the effect has one.
    let base;
    if (win.behavior === 'preserve' && preset === 'refract' && S.mode === 'textured') {
      const c = surface(W, H);
      renderGlass(c.getContext('2d'), W, H, src, S.textured, { ...opts, noDistort: true });
      base = c.getContext('2d').getImageData(0, 0, W, H).data;
    } else base = readSource(src, W, H, { black: 0, white: 255, mid: 1, invert: false }, false);
    composite(fx.data, base, M, win);
    const marks = emit && grainMarks();
    if (marks) spill(fx.data, marks, emit, G.mix / 100);
    ctx.putImageData(fx, 0, 0);
  }
  if (win && options.decor !== false) decorate(ctx, win, W, H, time, s);
}
let spare;
const surface = (W, H) => { spare ||= document.createElement('canvas'); if (spare.width !== W || spare.height !== H) { spare.width = W; spare.height = H; } return spare; };

// Marks that drifted onto the picture outside the effect, laid over it.
function spill(o, m, k, mix) {
  for (let i = 0, q = 0; i < k.length; i++, q += 4) {
    const w = 1 - k[i];
    if (w <= 0 || !m.cov[i]) continue;
    const c = m.cov[i] * w * mix, f = w * mix;
    const r = m.R ? m.R[i] * f : m.ink[0] * c, g = m.R ? m.G[i] * f : m.ink[1] * c, b = m.R ? m.B[i] * f : m.ink[2] * c;
    o[q] = o[q] * (1 - c) + r * 255; o[q + 1] = o[q + 1] * (1 - c) + g * 255; o[q + 2] = o[q + 2] * (1 - c) + b * 255; o[q + 3] = Math.max(o[q + 3], c * 255);
  }
}

// Grain Field can be combined with Refraction and Scanline Glitch. Those layers use the
// settings from their own effects (S.links), scaled by the strengths set in Grain Field,
// and run before the grain (distort the picture) or after it (distort the grain).
const layers = [];
const layer = (i, W, H) => { const c = (layers[i] ||= document.createElement('canvas')); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } return c; };
function refractFor(R, G) {
  const mode = G.fxRefractMode, a = G.fxRefractAmt / 100, k = G.fxRefractScale / 100, M = { ...R[mode] };
  if (mode === 'textured') { M.strength *= a; M.edgeDistortion *= a; M.chroma *= a; M.cellW *= k; M.cellH *= k; }
  else {
    M.amount *= a;
    if (mode === 'prism') { M.tileW *= k; M.tileH *= k; }
    if (mode === 'slice') { M.sliceWidth *= k; M.shift *= a; }
    if (mode === 'fluted') M.ribWidth *= k;
  }
  return { ...R, black: 0, white: 255, mid: 1, invert: false, mode, [mode]: M };
}
function glitchFor(X, G) {
  const a = G.fxGlitchAmt / 100;
  return { ...X, black: 0, white: 255, mid: 1, invert: false, mono: false, region: { x: 0, y: 0, w: 1, h: 1 }, sliceDensity: Math.min(100, X.sliceDensity * a * 1.2),
    shiftDistance: X.shiftDistance * (0.3 + 0.7 * a), smear: X.smear * a, scanlines: X.scanlines * a, animate: G.fxGlitchAnim, glitchRate: X.glitchRate || 8 };
}
function renderGrainCombo(ctx, W, H, src, S, options) {
  const G = S[S.look], L = S.links || {};
  const R = G.fxRefract && L.refract ? refractFor(L.refract, G) : null, X = G.fxGlitch && L.scan ? glitchFor(L.scan, G) : null;
  if (!R && !X) return renderGrain(ctx, W, H, src, G, options);
  const time = options.time || 0;
  const distort = (from) => {
    let cur = from;
    if (R) { const c = layer(0, W, H); renderRefract(c.getContext('2d'), W, H, cur, R, { ...options, emit: null, transparent: true }); cur = { draw: c, w: from.w, h: from.h }; }
    if (X) { const c = layer(1, W, H); renderScan(c.getContext('2d'), W, H, cur, X, { transparent: true, time }); cur = { draw: c, w: from.w, h: from.h }; }
    return cur;
  };
  if (G.fxOrder !== 'after') {
    // The distorted picture is cached like a still as long as it cannot change with time.
    // A moving glitch only changes glitchRate times a second, so frames in between reuse it.
    const glass = R && R.mode === 'textured' && R.textured.glassMotion !== 'none';
    const step = glass ? time.toFixed(3) : X && X.animate ? Math.floor(time * X.glitchRate + 1e-4) : '';
    const key = options.frameKey == null ? null : `${options.frameKey}|fx|${JSON.stringify([R && R[R.mode], R && R.mode, X && [X.sliceDensity, X.shiftDistance, X.smear, X.scanlines, X.seed, X.shiftDir, X.sliceHeight]])}|${step}`;
    return renderGrain(ctx, W, H, distort(src), G, { ...options, frameKey: key });
  }
  const c = layer(2, W, H);
  renderGrain(c.getContext('2d'), W, H, src, G, { ...options, emit: null }); // marks move afterwards, so none cross a window edge
  const out = distort({ draw: c, w: src.w, h: src.h });
  ctx.clearRect(0, 0, W, H);
  ctx.drawImage(out.draw, 0, 0);
}

function drawEffect(ctx, W, H, src, preset, S, options) {
  if (preset === 'grain') return renderGrainCombo(ctx, W, H, src, S, options);
  if (preset === 'thermal') return renderThermal(ctx, W, H, src, S, options);
  if (preset === 'frost') return renderFrost(ctx, W, H, src, S, options);
  if (preset === 'bitmap') return renderBitmap(ctx, W, H, src, S, options);
  if (preset === 'datamosh') return renderDatamosh(ctx, W, H, src, S, options);
  if (preset === 'shatter') return renderShatter(ctx, W, H, src, S, options);
  if (preset === 'stretch') return renderStretch(ctx, W, H, src, S, options);
  if (preset === 'vhs') return renderVhs(ctx, W, H, src, S, options);
  if (preset === 'copier') return renderCopier(ctx, W, H, src, S, options);
  if (preset === 'liquid') return renderLiquid(ctx, W, H, src, S, options);
  if (preset === 'collage') return renderCollage(ctx, W, H, src, S, options);
  if (preset === 'symbols') return renderSymbols(ctx, W, H, src, S, options);
  if (preset === 'brick') return renderBrick(ctx, W, H, src, S, options);
  if (preset === 'refract') return renderRefract(ctx, W, H, src, S, options);
  if (preset === 'lines') return renderLines(ctx, W, H, src, S, options);
  if (preset === 'scan') return renderScan(ctx, W, H, src, S, options);
  if (preset === 'dissolve') return renderDissolve(ctx, W, H, src, S, options);
  return renderGrid(ctx, W, H, src, preset, S, options);
}

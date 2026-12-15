// One entry point for live preview, PNG and video export.
import { renderGrid } from './engine.js';
import { renderScan, renderDissolve } from './fracture.js';
import { renderLines } from './lines.js';
import { renderRefract } from './refract.js';
import { renderBrick } from './brick.js';
import { renderGlass } from './glass.js';
import { renderGrain, grainMarks } from './grain.js';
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

function drawEffect(ctx, W, H, src, preset, S, options) {
  if (preset === 'grain') return renderGrain(ctx, W, H, src, S[S.look], options);
  if (preset === 'brick') return renderBrick(ctx, W, H, src, S, options);
  if (preset === 'refract') return renderRefract(ctx, W, H, src, S, options);
  if (preset === 'lines') return renderLines(ctx, W, H, src, S, options);
  if (preset === 'scan') return renderScan(ctx, W, H, src, S, options);
  if (preset === 'dissolve') return renderDissolve(ctx, W, H, src, S, options);
  return renderGrid(ctx, W, H, src, preset, S, options);
}

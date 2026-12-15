// One entry point for live preview, PNG and video export.
import { renderGrid } from './engine.js';
import { renderScan, renderDissolve } from './fracture.js';
import { renderLines } from './lines.js';
import { renderRefract } from './refract.js';
import { renderBrick } from './brick.js';
import { renderGlass } from './glass.js';
import { readSource } from './fracture.js';
import { maskField, composite, decorate } from './masks.js';
import { REF } from './engine.js';

// Clear Window (masks.js) is applied here, after any effect, so every effect gets it.
// options.win: the window settings; options.decor: draw borders and marks (default true).
const ids = new WeakMap(); let idn = 0;
const frameId = (draw) => { if (!draw || typeof draw !== 'object') return null; if (!ids.has(draw)) ids.set(draw, ++idn); return ids.get(draw); };

export function renderEffect(ctx, W, H, src, preset, S, options = {}) {
  const opts = { ...options, frameKey: src.draw instanceof HTMLVideoElement ? null : frameId(src.draw) };
  drawEffect(ctx, W, H, src, preset, S, opts);
  const win = options.win, s = W / REF, time = options.time || 0;
  const M = win ? maskField(win, W, H, time, s) : null;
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
    ctx.putImageData(fx, 0, 0);
  }
  if (win && options.decor !== false) decorate(ctx, win, W, H, time, s);
}
let spare;
const surface = (W, H) => { spare ||= document.createElement('canvas'); if (spare.width !== W || spare.height !== H) { spare.width = W; spare.height = H; } return spare; };

function drawEffect(ctx, W, H, src, preset, S, options) {
  if (preset === 'brick') return renderBrick(ctx, W, H, src, S, options);
  if (preset === 'refract') return renderRefract(ctx, W, H, src, S, options);
  if (preset === 'lines') return renderLines(ctx, W, H, src, S, options);
  if (preset === 'scan') return renderScan(ctx, W, H, src, S, options);
  if (preset === 'dissolve') return renderDissolve(ctx, W, H, src, S, options);
  return renderGrid(ctx, W, H, src, preset, S, options);
}

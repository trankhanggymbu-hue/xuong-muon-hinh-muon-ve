// CLEAR WINDOW: masks shared by every effect. Each mask is a shape in frame coordinates
// (centre x, y and size w, h as fractions of the frame, rotation in degrees). Polygon and
// brush masks keep their points inside that box (-0.5..0.5), so moving, resizing and
// rotating work the same for every shape. Masks can be keyframed on the timeline.
import { REF, clamp } from './engine.js';

export const SHAPES = [['rect', 'Rectangle'], ['rounded', 'Rounded'], ['square', 'Square'], ['circle', 'Circle'], ['ellipse', 'Ellipse'], ['polygon', 'Polygon'], ['brush', 'Brush']];
export const ANIMATED = ['x', 'y', 'w', 'h', 'rot', 'feather', 'opacity', 'thick'];
export const WINDOW_DEFAULTS = { enabled: true, behavior: 'reveal', inside: 0, outside: 100, invert: false, decorExport: true, dur: 4, masks: [], sel: null };

let nextId = 1;
export function newMask(shape, frameAspect, extra = {}) {
  const sq = shape === 'square' || shape === 'circle';
  const w = shape === 'rect' || shape === 'rounded' ? 0.6 : 0.36;
  return {
    id: `m${Date.now().toString(36)}${nextId++}`, shape, x: 0.5, y: 0.35, w, h: sq ? w * frameAspect : shape === 'rect' || shape === 'rounded' ? 0.1 : 0.22,
    rot: 0, radius: shape === 'rounded' ? 30 : 0, feather: 0, opacity: 100, combine: 'add', points: null, brush: 6,
    border: { on: true, color: '#111111', thick: 2, opacity: 100, style: 'solid', pos: 'center' },
    overlay: { cross: true, brackets: false, reg: false, plus: false, size: 22, color: '#111111', opacity: 100, ox: 0, oy: 0 },
    keys: [], ...extra,
  };
}

const EASE = { linear: (t) => t, in: (t) => t * t, out: (t) => 1 - (1 - t) ** 2, inout: (t) => t * t * (3 - 2 * t) };
// A mask's properties at a time: keyframes override its own values once it has any.
export function maskAt(m, time) {
  const k = m.keys;
  const base = { x: m.x, y: m.y, w: m.w, h: m.h, rot: m.rot, feather: m.feather, opacity: m.opacity, thick: m.border.thick };
  if (!k || !k.length) return base;
  const s = [...k].sort((a, b) => a.t - b.t);
  if (time <= s[0].t) return { ...base, ...pick(s[0]) };
  if (time >= s[s.length - 1].t) return { ...base, ...pick(s[s.length - 1]) };
  let i = 0; while (s[i + 1].t < time) i++;
  const a = s[i], b = s[i + 1], f = (EASE[b.ease] || EASE.linear)((time - a.t) / Math.max(1e-6, b.t - a.t));
  const out = { ...base };
  for (const p of ANIMATED) out[p] = a[p] + (b[p] - a[p]) * f;
  return out;
}
const pick = (k) => Object.fromEntries(ANIMATED.map((p) => [p, k[p]]));
export const animated = (win) => win.enabled && win.masks.some((m) => m.keys && m.keys.length);

// Shape outline on a 2D context, in output pixels.
function trace(x, m, a, W, H, fresh = true) {
  const cx = a.x * W, cy = a.y * H, w = Math.max(1, a.w * W), h = Math.max(1, a.h * H);
  x.save();
  x.translate(cx, cy); x.rotate((a.rot * Math.PI) / 180);
  if (fresh) x.beginPath();
  if (m.shape === 'circle' || m.shape === 'ellipse') x.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
  else if ((m.shape === 'polygon' || m.shape === 'brush') && m.points && m.points.length) {
    const sx = (a.w * W) , sy = (a.h * H);
    m.points.forEach(([px, py], i) => (i ? x.lineTo(px * sx, py * sy) : x.moveTo(px * sx, py * sy)));
    if (m.shape === 'polygon') x.closePath();
  } else {
    const r = m.shape === 'rounded' ? Math.min(w, h) * 0.5 * (m.radius / 50) : (m.radius / 50) * Math.min(w, h) * 0.5;
    if (x.roundRect) x.roundRect(-w / 2, -h / 2, w, h, r); else x.rect(-w / 2, -h / 2, w, h);
  }
  x.restore();
}

let mc, mx;
// Combined mask, 0..1 per pixel (1 = inside the clear window), or null when there is none.
export function maskField(win, W, H, time, s) {
  if (!win || !win.enabled || !win.masks.length) return null;
  if (!mc) { mc = document.createElement('canvas'); mx = mc.getContext('2d', { willReadFrequently: true }); }
  if (mc.width !== W || mc.height !== H) { mc.width = W; mc.height = H; }
  const M = new Float32Array(W * H);
  let first = true;
  for (const m of win.masks) {
    const a = maskAt(m, time);
    mx.clearRect(0, 0, W, H);
    mx.fillStyle = '#fff'; mx.strokeStyle = '#fff';
    trace(mx, m, a, W, H);
    if (m.shape === 'brush') { mx.lineWidth = Math.max(1, (m.brush / 100) * REF * s); mx.lineCap = mx.lineJoin = 'round'; mx.stroke(); }
    else mx.fill();
    const d = mx.getImageData(0, 0, W, H).data, f = new Float32Array(W * H);
    for (let i = 0; i < f.length; i++) f[i] = d[i * 4 + 3] / 255;
    const r = Math.round((a.feather / 100) * 120 * s); // feather in reference px, up to 120
    if (r > 0) feather(f, W, H, r);
    const op = clamp(a.opacity / 100, 0, 1);
    for (let i = 0; i < f.length; i++) {
      const v = f[i] * op;
      if (first || m.combine === 'add') M[i] = first ? v : Math.max(M[i], v);
      else if (m.combine === 'subtract') M[i] *= 1 - v;
      else M[i] = Math.min(M[i], v); // intersect
    }
    first = false;
  }
  if (win.invert) for (let i = 0; i < M.length; i++) M[i] = 1 - M[i];
  return M;
}

function feather(a, w, h, r) { // three running-mean passes each way, close to a gaussian
  const t = new Float32Array(a.length), rad = Math.max(1, Math.round(r / 1.7)), d = 2 * rad + 1;
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < h; y++) { let s = 0; const o = y * w; for (let k = -rad; k <= rad; k++) s += a[o + clamp(k, 0, w - 1)]; for (let x = 0; x < w; x++) { t[o + x] = s / d; s += a[o + clamp(x + rad + 1, 0, w - 1)] - a[o + clamp(x - rad, 0, w - 1)]; } }
    for (let x = 0; x < w; x++) { let s = 0; for (let k = -rad; k <= rad; k++) s += t[clamp(k, 0, h - 1) * w + x]; for (let y = 0; y < h; y++) { a[y * w + x] = s / d; s += t[clamp(y + rad + 1, 0, h - 1) * w + x] - t[clamp(y - rad, 0, h - 1) * w + x]; } }
  }
}

// Blend the effect over the base layer through the mask: amount = M*inside + (1-M)*outside.
export function composite(effect, base, M, win) {
  const ins = win.inside / 100, out = win.outside / 100;
  for (let i = 0, q = 0; i < M.length; i++, q += 4) {
    const k = M[i] * ins + (1 - M[i]) * out;
    if (k >= 1) continue;
    effect[q] = base[q] + (effect[q] - base[q]) * k; effect[q + 1] = base[q + 1] + (effect[q + 1] - base[q + 1]) * k;
    effect[q + 2] = base[q + 2] + (effect[q + 2] - base[q + 2]) * k; effect[q + 3] = base[q + 3] + (effect[q + 3] - base[q + 3]) * k;
  }
}

// Borders and graphic marks, drawn into the artwork itself.
export function decorate(ctx, win, W, H, time, s) {
  if (!win || !win.enabled) return;
  for (const m of win.masks) {
    const a = maskAt(m, time), B = m.border, O = m.overlay;
    if (B.on && a.thick > 0 && m.shape !== 'brush') {
      const t = Math.max(0.5, a.thick * s);
      ctx.save();
      ctx.globalAlpha = B.opacity / 100; ctx.strokeStyle = B.color; ctx.lineWidth = B.pos === 'center' ? t : t * 2;
      ctx.setLineDash(B.style === 'dashed' ? [t * 4, t * 2.5] : B.style === 'dotted' ? [0.01, t * 2.2] : []);
      ctx.lineCap = B.style === 'dotted' ? 'round' : 'butt';
      // Inner and outer borders: stroke twice as wide and keep one half of it.
      if (B.pos === 'inner') { trace(ctx, m, a, W, H); ctx.clip(); }
      else if (B.pos === 'outer') { ctx.beginPath(); ctx.rect(-W, -H, W * 3, H * 3); trace(ctx, m, a, W, H, false); ctx.clip('evenodd'); }
      trace(ctx, m, a, W, H);
      ctx.stroke();
      ctx.restore();
    }
    if (O.cross || O.brackets || O.reg || O.plus) {
      const size = O.size * s, lw = Math.max(1, 1.6 * s);
      ctx.save();
      ctx.globalAlpha = O.opacity / 100; ctx.strokeStyle = O.color; ctx.lineWidth = lw; ctx.lineCap = 'butt';
      ctx.translate(a.x * W, a.y * H); ctx.rotate((a.rot * Math.PI) / 180);
      const hw = (a.w * W) / 2, hh = (a.h * H) / 2, ox = (O.ox / 100) * hw, oy = (O.oy / 100) * hh;
      const plus = (x, y, r) => { ctx.beginPath(); ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); ctx.moveTo(x, y - r); ctx.lineTo(x, y + r); ctx.stroke(); };
      if (O.cross) plus(ox, oy, size);
      if (O.brackets) for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        ctx.beginPath(); ctx.moveTo(sx * hw, sy * hh + -sy * size); ctx.lineTo(sx * hw, sy * hh); ctx.lineTo(sx * hw + -sx * size, sy * hh); ctx.stroke();
      }
      if (O.reg) for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const x = sx * (hw + size * 0.9), y = sy * (hh + size * 0.9);
        ctx.beginPath(); ctx.arc(x, y, size * 0.4, 0, Math.PI * 2); ctx.stroke(); plus(x, y, size * 0.7);
      }
      if (O.plus) for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) plus(sx * (hw - size * 0.8), sy * (hh - size * 0.8), size * 0.35);
      ctx.restore();
    }
  }
}

// Settings for Frosted Silhouette, and the brush layer that paints sharp and blurred areas
// straight onto the preview.
import { useEffect, useRef, useState } from 'react';
import { FROST_DEFAULTS, FROST_LOOKS, FROST_SECTIONS } from './frost.js';
import { Fold, Buttons } from './glassPanel.jsx';
import { renderEffect } from './render.js';

const pct = (v) => `${Math.round(v)}%`, pxi = (v) => `${Math.round(v)} px`, signed = (v) => (v > 0 ? `+${v}` : `${v}`);
const r4 = (v) => Math.round(v * 10000) / 10000;

/* ---------- brush layer over the preview ---------- */

const FROST_TOOLS = {
  sharp: { m: 1, color: '#3ddc84', text: 'Painting sharp areas: drag over what touches the glass.' },
  blur: { m: -1, color: '#ff3427', text: 'Painting blur: drag over what should stay behind the glass.' },
};
// Brush shortcuts while painting: [ and ] resize, Esc stops, Cmd/Ctrl+Z undoes a stroke.
export function useBrushKeys(S, setMany, tool, setTool) {
  const live = useRef(); live.current = { S, setMany };
  useEffect(() => {
    if (!tool) return;
    const k = (e) => {
      const { S: s, setMany: sm } = live.current;
      if (e.target.closest && e.target.closest('input,textarea')) return;
      if (e.key === 'Escape') setTool(null);
      else if (e.key === '[' || e.key === ']') sm({ brushSize: Math.min(30, Math.max(1, s.brushSize + (e.key === ']' ? 1 : -1))) });
      else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && s.strokes && s.strokes.length) { e.preventDefault(); sm({ strokes: s.strokes.slice(0, -1) }); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [tool]);
}

export function FrostPaint({ S, setMany, tool, setTool, frame, tools = FROST_TOOLS }) {
  const [pts, setPtsState] = useState([]), [cur, setCur] = useState(null), painting = useRef(false), line = useRef([]);
  const setPts = (f) => { line.current = typeof f === 'function' ? f(line.current) : f; setPtsState(line.current); }; // the ref keeps every point, however fast they arrive
  const norm = (e) => { const r = frame.current.getBoundingClientRect(); return [r4(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))), r4(Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)))]; };
  const commit = (p) => { if (p.length) setMany({ strokes: [...(S.strokes || []), { m: tools[tool].m, t: tool, r: S.brushSize, a: S.brushStrength / 100, p }] }); setPts([]); };
  const box = frame.current ? frame.current.getBoundingClientRect() : { width: 1, height: 1 };
  const vw = 1000, vh = (1000 * box.height) / Math.max(1, box.width), w = (S.brushSize / 100) * vw;
  const color = tools[tool].color;
  return <div className="draw-pad frost-pad" style={{ boxShadow: `inset 0 0 0 2px ${color}` }}
    onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); painting.current = true; setPts([norm(e)]); }}
    onPointerMove={(e) => {
      const p = norm(e); setCur(p);
      if (painting.current) setPts((l) => { const q = l[l.length - 1]; return q && Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.003 ? l : [...l, p]; });
    }}
    onPointerUp={() => { if (painting.current) { painting.current = false; commit(line.current); } }}
    onPointerCancel={() => { painting.current = false; setPts([]); }}
    onPointerLeave={() => setCur(null)}>
    <svg viewBox={`0 0 ${vw} ${vh}`} preserveAspectRatio="none" aria-hidden="true">
      {pts.length > 0 && <path d={`M${pts.map(([x, y]) => `${x * vw} ${y * vh}`).join('L')}${pts.length === 1 ? 'l0.1 0' : ''}`}
        style={{ fill: 'none', stroke: color, strokeOpacity: 0.45, strokeWidth: w, strokeLinecap: 'round', strokeLinejoin: 'round' }} />}
      {cur && <circle cx={cur[0] * vw} cy={cur[1] * vh} r={w / 2} style={{ fill: 'none', stroke: '#fff', strokeWidth: 1.5 }} vectorEffect="non-scaling-stroke" />}
    </svg>
    <p>{tools[tool].text} [ and ] change the brush size, Esc stops painting.
      <button onClick={() => setTool(null)} onPointerDown={(e) => e.stopPropagation()}>Done</button></p>
  </div>;
}

/* ---------- settings ---------- */

function LookCard({ name, values, frame, active, onPick }) {
  const ref = useRef(null);
  useEffect(() => {
    const f = frame();
    if (!f || !ref.current) return;
    const W = 120, H = Math.max(40, Math.round((W * f.h) / f.w));
    ref.current.width = W; ref.current.height = H;
    const t = setTimeout(() => { try { renderEffect(ref.current.getContext('2d'), W, H, f, 'frost', { ...FROST_DEFAULTS, ...values }, {}); } catch { /* a thumbnail is never worth an error */ } }, 30);
    return () => clearTimeout(t);
  }, [frame, values]);
  return <button className="preset-card" aria-pressed={active} onClick={onPick}><canvas ref={ref} aria-hidden="true" /><span>{name}</span></button>;
}

export function FrostPanel({ S, set, setMany, resetKeys, frame, isVideo, slider, check, swatch, srcKey, tool, setTool }) {
  const sl = (list) => list.map(([k, label, min, max, step, fmt, dis]) => slider(k, label, min, max, step, fmt, dis));
  const getFrame = useRef(null); getFrame.current = frame;
  const stable = useRef(() => getFrame.current()).current;
  const [thumbs, setThumbs] = useState(0);
  useEffect(() => { setThumbs((n) => n + 1); }, [srcKey]);
  const strokes = S.strokes || [], auto = S.sharpSource !== 'none';
  useBrushKeys(S, setMany, tool, setTool);

  return <>
    <Fold title="Presets" open>
      <div className="preset-grid">
        {FROST_LOOKS.map(([id, name, v]) => <LookCard key={id + thumbs} name={name} values={{ ...v, strokes }} frame={stable} active={S.look === id} onPick={() => setMany(structuredClone(v))} />)}
      </div>
      <p className="hint">Presets keep your painted areas.</p>
    </Fold>

    <Fold title="Sharp Areas" open onReset={() => resetKeys(FROST_SECTIONS.sharp)}>
      <p className="hint">Sharp areas look pressed against the glass; everything else fades behind it. Start from the picture, then paint to add or remove.</p>
      <Buttons label="Automatic Sharp Areas" value={S.sharpSource} onChange={(v) => set('sharpSource', v)} options={[['dark', 'Darkest Tones'], ['bright', 'Brightest Tones'], ['none', 'None (Paint Only)']]} />
      {sl([['sharpLevel', 'Tone Level', 2, 90, 1, pct, !auto], ['sharpRange', 'Transition', 1, 50, 1, pct, !auto], ['sharpAuto', 'Automatic Strength', 0, 100, 1, pct, !auto]])}
      <div className="opt"><span>Paint on the Preview</span><div className="sizes paint-tools" role="group" aria-label="Paint on the preview">
        <button aria-pressed={tool === 'sharp'} onClick={() => setTool(tool === 'sharp' ? null : 'sharp')}>Paint Sharp</button>
        <button aria-pressed={tool === 'blur'} onClick={() => setTool(tool === 'blur' ? null : 'blur')}>Paint Blur</button>
      </div></div>
      {sl([['brushSize', 'Brush Size', 1, 30, 0.5, (v) => `${(+v).toFixed(1)}% of width`], ['brushStrength', 'Brush Strength', 5, 100, 1, pct], ['feather', 'Edge Softness', 0, 100, 1, pct]])}
      <div className="row-btns">
        <button onClick={() => setMany({ strokes: strokes.slice(0, -1) })} disabled={!strokes.length}>Undo Stroke</button>
        <button onClick={() => setMany({ strokes: [] })} disabled={!strokes.length}>Clear Painting</button>
      </div>
      <p className="hint">{strokes.length ? `${strokes.length} painted stroke${strokes.length > 1 ? 's' : ''}.` : 'Nothing painted yet.'} Lower Brush Strength for a half-sharp touch.</p>
      {check('f-showMask', 'Show Sharp Areas (preview only)', S.showMask, (v) => set('showMask', v))}
    </Fold>

    <Fold title="Glass" open onReset={() => resetKeys(FROST_SECTIONS.glass)}>
      <Buttons label="Glass Type" cols={2} value={S.texture} onChange={(v) => set('texture', v)} options={[['smooth', 'Smooth Frosted'], ['pebbled', 'Pebbled']]} />
      {sl([['blur', 'Blur Behind Glass', 4, 140, 1, pxi], ['contactBlur', 'Blur on Sharp Areas', 0, 30, 0.5, (v) => `${(+v).toFixed(1)} px`],
        ['pebble', 'Texture Strength', 0, 100, 1, pct, S.texture !== 'pebbled'], ['pebbleSize', 'Texture Size', 1, 10, 0.5, (v) => `${(+v).toFixed(1)}`, S.texture !== 'pebbled'],
        ['haze', 'Haze', 0, 100, 1, pct]])}
      <div className="swatches">{swatch('hazeColor', 'Haze Color')}</div>
    </Fold>

    <Fold title="Tone" onReset={() => resetKeys(FROST_SECTIONS.tone)}>
      {sl([['mono', 'Black and White', 0, 100, 1, pct], ['tintAmt', 'Tint Strength', 0, 100, 1, pct]])}
      <div className="swatches">{swatch('tint', 'Tint Color')}</div>
      {sl([['contact', 'Contact Depth', 0, 100, 1, pct], ['brightness', 'Brightness', -100, 100, 1, signed], ['contrast', 'Contrast', -100, 100, 1, signed],
        ['vignette', 'Vignette', 0, 100, 1, pct], ['grain', 'Grain', 0, 100, 1, pct]])}
      <p className="hint">Contact Depth darkens and sharpens what touches the glass, like the fingertips in a misted window.</p>
    </Fold>

    <Fold title="Motion" open={S.motion !== 'none'} onReset={() => resetKeys(FROST_SECTIONS.motion)}>
      <Buttons label="Motion" cols={2} value={S.motion} onChange={(v) => set('motion', v)} options={[['none', 'Still'], ['breathe', 'Breathing Fog'], ['press', 'Press and Pull Back'], ['drift', 'Sliding Glass']]} />
      {S.motion !== 'none' && sl([['motionAmt', 'Motion Strength', 0, 100, 1, pct], ['loopDur', 'Loop Length', 1, 12, 0.5, (v) => `${(+v).toFixed(1)} s`]])}
      {S.motion === 'drift' && S.texture !== 'pebbled' && <p className="hint">Sliding Glass moves the glass texture: choose Pebbled under Glass Type to see it.</p>}
      {isVideo && <p className="hint">On a video, the motion runs with the clip.</p>}
    </Fold>
    <button className="reset" onClick={() => setMany({ ...structuredClone(FROST_DEFAULTS), strokes })}>Reset All Frosted Silhouette (Keeps Painting)</button>
  </>;
}

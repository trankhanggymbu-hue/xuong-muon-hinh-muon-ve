// CLEAR WINDOW interface: the settings panel and the editing layer over the preview.
import { useEffect, useRef, useState } from 'react';
import { SHAPES, ANIMATED, newMask, maskAt } from './masks.js';
import { Fold, Buttons } from './glassPanel.jsx';

const pct = (v) => `${v}%`, deg = (v) => `${v}°`;
const round = (v) => Math.round(v * 10000) / 10000;

// Changes a mask. Once a mask has keyframes, changes to animated values are written into
// the keyframe at the current time (created if there is none), like auto-keying.
export function patchMask(win, id, patch, time) {
  return {
    ...win, masks: win.masks.map((m) => {
      if (m.id !== id) return m;
      const animatedPatch = Object.keys(patch).some((k) => ANIMATED.includes(k));
      if (!m.keys.length || !animatedPatch) {
        const next = { ...m, ...patch };
        if ('thick' in patch) next.border = { ...m.border, thick: patch.thick };
        return next;
      }
      const t = round(time), keys = [...m.keys], i = keys.findIndex((k) => Math.abs(k.t - t) < 0.02);
      const now = { ...maskAt(m, t), ...Object.fromEntries(Object.entries(patch).filter(([k]) => ANIMATED.includes(k))) };
      const key = { t, ease: i >= 0 ? keys[i].ease : 'inout', ...now };
      if (i >= 0) keys[i] = key; else keys.push(key);
      const rest = Object.fromEntries(Object.entries(patch).filter(([k]) => !ANIMATED.includes(k)));
      return { ...m, ...rest, keys: keys.sort((a, b) => a.t - b.t) };
    }),
  };
}

// Records the window as it is now into a keyframe at this time (replacing one already there).
export function addKey(win, id, time) {
  const t = round(time);
  return { ...win, masks: win.masks.map((m) => {
    if (m.id !== id) return m;
    const keep = m.keys.filter((k) => Math.abs(k.t - t) >= 0.02), old = m.keys.find((k) => Math.abs(k.t - t) < 0.02);
    return { ...m, keys: [...keep, { t, ease: old ? old.ease : 'inout', ...maskAt(m, t) }].sort((a, b) => a.t - b.t) };
  }) };
}

/* ---------- editing layer over the preview ---------- */

const HANDLES = [['nw', -1, -1], ['n', 0, -1], ['ne', 1, -1], ['e', 1, 0], ['se', 1, 1], ['s', 0, 1], ['sw', -1, 1], ['w', -1, 0]];

export function MaskLayer({ win, setWin, time, frame, drawing, setDrawing }) {
  const grab = useRef(null), [pts, setPts] = useState([]), painting = useRef(false);
  const size = () => frame.current.getBoundingClientRect();
  const select = (id) => setWin((w) => ({ ...w, sel: id }));
  const edit = (id, patch) => setWin((w) => patchMask(w, id, patch, time));

  // Drawing a polygon (click points, double-click or Enter to finish) or a brush stroke.
  const finish = (points, shape) => {
    if (points.length < (shape === 'polygon' ? 3 : 2)) { setDrawing(null); setPts([]); return; }
    const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), w = Math.max(0.01, x1 - x0), h = Math.max(0.01, y1 - y0), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const m = newMask(shape, 1, { x: cx, y: cy, w, h, points: points.map(([x, y]) => [round((x - cx) / w), round((y - cy) / h)]) });
    setWin((wv) => ({ ...wv, enabled: true, masks: [...wv.masks, m], sel: m.id }));
    setDrawing(null); setPts([]);
  };
  useEffect(() => {
    if (!drawing) return;
    const k = (e) => { if (e.key === 'Escape') { setDrawing(null); setPts([]); } if (e.key === 'Enter' && drawing === 'polygon') finish(pts, 'polygon'); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [drawing, pts]);
  const norm = (e) => { const r = size(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]; };

  const down = (e, m, a, kind) => {
    e.stopPropagation(); e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    select(m.id);
    grab.current = { kind, id: m.id, x: e.clientX, y: e.clientY, a, square: m.shape === 'square' || m.shape === 'circle' };
  };
  const move = (e) => {
    const g = grab.current;
    if (!g || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const r = size(), dx = e.clientX - g.x, dy = e.clientY - g.y, a = g.a, rad = (a.rot * Math.PI) / 180, c = Math.cos(rad), s = Math.sin(rad);
    if (g.kind === 'move') return edit(g.id, { x: round(a.x + dx / r.width), y: round(a.y + dy / r.height) });
    if (g.kind === 'rotate') {
      const cx = r.left + a.x * r.width, cy = r.top + a.y * r.height;
      let ang = (Math.atan2(e.clientY - cy, e.clientX - cx) * 180) / Math.PI + 90;
      if (e.shiftKey) ang = Math.round(ang / 15) * 15;
      return edit(g.id, { rot: Math.round(((ang + 540) % 360) - 180) });
    }
    const [, sx, sy] = HANDLES.find(([k]) => k === g.kind), lu = dx * c + dy * s, lv = -dx * s + dy * c; // pointer travel in the mask's own axes
    let w = a.w * r.width + sx * lu, h = a.h * r.height + sy * lv;
    if (g.square) { const side = Math.max(sx ? w : 0, sy ? h : 0, 8); w = h = side; }
    w = Math.max(8, w); h = Math.max(8, h);
    const gu = sx * (w - a.w * r.width) / 2, gv = sy * (h - a.h * r.height) / 2; // centre follows the dragged side
    edit(g.id, { w: round(w / r.width), h: round(h / r.height), x: round(a.x + (gu * c - gv * s) / r.width), y: round(a.y + (gu * s + gv * c) / r.height) });
  };
  const up = () => { grab.current = null; };

  return <div className="masks-layer">
    {win.masks.map((m) => {
      const a = maskAt(m, time), on = win.sel === m.id;
      const style = { left: `${a.x * 100}%`, top: `${a.y * 100}%`, width: `${a.w * 100}%`, height: `${a.h * 100}%`, transform: `translate(-50%,-50%) rotate(${a.rot}deg)` };
      const oval = m.shape === 'circle' || m.shape === 'ellipse';
      return <div key={m.id} className={`mask-box${on ? ' on' : ''}${oval ? ' round' : ''}`} style={style} tabIndex="0" role="group"
        aria-label={`Clear window ${win.masks.indexOf(m) + 1}. Arrow keys move it.`}
        onPointerDown={(e) => down(e, m, a, 'move')} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onKeyDown={(e) => { const d = { ArrowLeft: [-0.005, 0], ArrowRight: [0.005, 0], ArrowUp: [0, -0.005], ArrowDown: [0, 0.005] }[e.key]; if (d) { e.preventDefault(); edit(m.id, { x: round(a.x + d[0]), y: round(a.y + d[1]) }); } }}>
        {(m.shape === 'polygon' || m.shape === 'brush') && m.points && <svg viewBox="-0.5 -0.5 1 1" preserveAspectRatio="none" aria-hidden="true">
          <path d={`M${m.points.map((p) => p.join(' ')).join('L')}${m.shape === 'polygon' ? 'Z' : ''}`} vectorEffect="non-scaling-stroke" />
        </svg>}
        {on && <>{HANDLES.map(([k, sx, sy]) => <i key={k} className="h" style={{ left: `${50 + sx * 50}%`, top: `${50 + sy * 50}%` }} onPointerDown={(e) => down(e, m, a, k)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />)}
          <i className="rot" onPointerDown={(e) => down(e, m, a, 'rotate')} onPointerMove={move} onPointerUp={up} onPointerCancel={up} title="Drag to rotate. Hold Shift for 15° steps." /></>}
      </div>;
    })}
    {drawing && <div className="draw-pad"
      onPointerDown={(e) => { const p = norm(e); if (drawing === 'brush') { e.currentTarget.setPointerCapture(e.pointerId); painting.current = true; setPts([p]); } else setPts((l) => [...l, p]); }}
      onPointerMove={(e) => { if (drawing === 'brush' && painting.current) { const p = norm(e); setPts((l) => { const q = l[l.length - 1]; return q && Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.004 ? l : [...l, p]; }); } }}
      onPointerUp={() => { if (drawing === 'brush' && painting.current) { painting.current = false; finish(pts, 'brush'); } }}
      onDoubleClick={() => drawing === 'polygon' && finish(pts.slice(0, -1).length >= 3 ? pts.slice(0, -1) : pts, 'polygon')}>
      <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true"><path d={pts.length ? `M${pts.map((p) => p.join(' ')).join('L')}` : ''} vectorEffect="non-scaling-stroke" /></svg>
      <p>{drawing === 'polygon' ? `Click to add points (${pts.length}). Double-click or Enter to finish, Esc to cancel.` : 'Drag to paint. Release to finish, Esc to cancel.'}</p>
    </div>}
  </div>;
}

/* ---------- settings panel ---------- */

export function WindowPanel({ win, setWin, time, slider, check, isVideo, aspect, drawing, setDrawing, preserveWorks, tl, maskOnlyTimeline }) {
  const m = win.masks.find((x) => x.id === win.sel), a = m ? maskAt(m, time) : null;
  const setW = (patch) => setWin((w) => ({ ...w, ...patch }));
  const edit = (patch) => setWin((w) => patchMask(w, m.id, patch, time));
  const setBorder = (patch) => setWin((w) => ({ ...w, masks: w.masks.map((x) => (x.id === m.id ? { ...x, border: { ...x.border, ...patch } } : x)) }));
  const setOverlay = (patch) => setWin((w) => ({ ...w, masks: w.masks.map((x) => (x.id === m.id ? { ...x, overlay: { ...x.overlay, ...patch } } : x)) }));
  const add = (shape) => {
    if (shape === 'polygon' || shape === 'brush') return setDrawing(drawing === shape ? null : shape);
    const mk = newMask(shape, aspect);
    setWin((w) => ({ ...w, enabled: true, masks: [...w.masks, mk], sel: mk.id }));
  };
  const behave = (b) => setW({ behavior: b, ...(b === 'inside' ? { inside: 100, outside: 0 } : { inside: 0, outside: 100 }) });
  const s = (k, label, min, max, step, fmt, value, onSet) => slider(`win-${k}`, label, min, max, step, fmt, value, onSet);
  const keyAt = m && m.keys.find((k) => Math.abs(k.t - time) < 0.02);

  return <Fold title="Clear Window" open={win.masks.length > 0}>
    {check('win-on', 'Use Clear Window', win.enabled, (v) => setW({ enabled: v }))}
    <Buttons label="Behavior" value={win.behavior} onChange={behave} options={[['reveal', 'Reveal Original'], ['preserve', 'Preserve Color'], ['inside', 'Effect Inside']]} />
    {win.behavior === 'preserve' && !preserveWorks && <p className="hint">This effect has no separate colour treatment, so its window shows the original picture.</p>}
    {s('inside', 'Effect Strength Inside', 0, 100, 1, pct, win.inside, (v) => setW({ inside: v }))}
    {s('outside', 'Effect Strength Outside', 0, 100, 1, pct, win.outside, (v) => setW({ outside: v }))}
    {check('win-invert', 'Invert Mask', win.invert, (v) => setW({ invert: v }))}
    {check('win-decor', 'Borders and Marks in Export', win.decorExport, (v) => setW({ decorExport: v }))}

    <div className="opt"><span>Add a Window</span><div className="sizes" style={{ gridTemplateColumns: 'repeat(4,minmax(0,1fr))' }}>
      {SHAPES.map(([k, t]) => <button key={k} aria-pressed={drawing === k} onClick={() => add(k)}>{k === 'polygon' || k === 'brush' ? (drawing === k ? 'Drawing…' : `Draw ${t}`) : t}</button>)}
    </div></div>
    {win.masks.length > 0 && <ul className="mask-list">
      {win.masks.map((x, i) => <li key={x.id} className={x.id === win.sel ? 'on' : ''}>
        <button className="pick" onClick={() => setW({ sel: x.id })}>{i + 1}. {SHAPES.find(([k]) => k === x.shape)[1]}{x.keys.length ? ` · ${x.keys.length} keys` : ''}</button>
        <select aria-label="Combine" value={x.combine} disabled={i === 0} onChange={(e) => setWin((w) => ({ ...w, masks: w.masks.map((y) => (y.id === x.id ? { ...y, combine: e.target.value } : y)) }))}>
          <option value="add">Add</option><option value="subtract">Subtract</option><option value="intersect">Intersect</option>
        </select>
        <button aria-label="Duplicate" onClick={() => { const c = { ...structuredClone(x), id: newMask(x.shape, 1).id, x: Math.min(0.95, x.x + 0.03), y: Math.min(0.95, x.y + 0.03) }; setWin((w) => ({ ...w, masks: [...w.masks, c], sel: c.id })); }}>Copy</button>
        <button aria-label="Delete" onClick={() => setWin((w) => ({ ...w, masks: w.masks.filter((y) => y.id !== x.id), sel: w.sel === x.id ? null : w.sel }))}>×</button>
      </li>)}
    </ul>}
    {!win.masks.length && <p className="hint">Add a window to show the picture without the effect there, like a clear pane in the glass.</p>}

    {m && <>
      <h3>Window {win.masks.indexOf(m) + 1}</h3>
      <Buttons label="Shape" cols={4} value={m.shape} onChange={(v) => edit({ shape: v, ...(v === 'square' || v === 'circle' ? { h: a.w * aspect } : {}), ...(v === 'rounded' && !m.radius ? { radius: 30 } : {}) })} options={SHAPES.filter(([k]) => (m.points ? true : k !== 'polygon' && k !== 'brush'))} />
      {s('x', 'Position X', 0, 100, 0.1, pct, Math.round(a.x * 1000) / 10, (v) => edit({ x: v / 100 }))}
      {s('y', 'Position Y', 0, 100, 0.1, pct, Math.round(a.y * 1000) / 10, (v) => edit({ y: v / 100 }))}
      {s('w', 'Width', 1, 150, 0.1, pct, Math.round(a.w * 1000) / 10, (v) => edit(m.shape === 'square' || m.shape === 'circle' ? { w: v / 100, h: (v / 100) * aspect } : { w: v / 100 }))}
      {s('h', 'Height', 1, 150, 0.1, pct, Math.round(a.h * 1000) / 10, (v) => edit(m.shape === 'square' || m.shape === 'circle' ? { h: v / 100, w: v / 100 / aspect } : { h: v / 100 }))}
      {s('rot', 'Rotation', -180, 180, 1, deg, Math.round(a.rot), (v) => edit({ rot: v }))}
      {(m.shape === 'rect' || m.shape === 'rounded' || m.shape === 'square') && s('radius', 'Corner Radius', 0, 50, 1, pct, m.radius, (v) => edit({ radius: v }))}
      {m.shape === 'brush' && s('brush', 'Brush Size', 1, 30, 0.5, pct, m.brush, (v) => edit({ brush: v }))}
      {s('feather', 'Feather', 0, 100, 1, pct, Math.round(a.feather), (v) => edit({ feather: v }))}
      {s('opacity', 'Opacity', 0, 100, 1, pct, Math.round(a.opacity), (v) => edit({ opacity: v }))}

      <h3>Border</h3>
      {check('b-on', 'Show Border', m.border.on, (v) => setBorder({ on: v }))}
      {m.border.on && <>
        <div className="swatches"><label className="swatch" htmlFor="b-color"><input id="b-color" type="color" value={m.border.color} onChange={(e) => setBorder({ color: e.target.value })} /><span><b>Border Color</b><small className="num">{m.border.color}</small></span></label></div>
        {s('thick', 'Border Thickness', 0, 20, 0.5, (v) => `${v} px`, Math.round(a.thick * 10) / 10, (v) => edit({ thick: v }))}
        {s('b-op', 'Border Opacity', 0, 100, 1, pct, m.border.opacity, (v) => setBorder({ opacity: v }))}
        <Buttons label="Line" value={m.border.style} onChange={(v) => setBorder({ style: v })} options={[['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted']]} />
        <Buttons label="Position" value={m.border.pos} onChange={(v) => setBorder({ pos: v })} options={[['inner', 'Inner'], ['center', 'Center'], ['outer', 'Outer']]} />
        {m.shape === 'brush' && <p className="hint">Brush windows have no border.</p>}
      </>}

      <h3>Marks</h3>
      <div className="checks">
        {check('o-cross', 'Center Crosshair', m.overlay.cross, (v) => setOverlay({ cross: v }))}
        {check('o-brackets', 'Corner Brackets', m.overlay.brackets, (v) => setOverlay({ brackets: v }))}
        {check('o-reg', 'Registration Marks', m.overlay.reg, (v) => setOverlay({ reg: v }))}
        {check('o-plus', 'Small Plus Signs', m.overlay.plus, (v) => setOverlay({ plus: v }))}
      </div>
      {(m.overlay.cross || m.overlay.brackets || m.overlay.reg || m.overlay.plus) && <>
        <div className="swatches"><label className="swatch" htmlFor="o-color"><input id="o-color" type="color" value={m.overlay.color} onChange={(e) => setOverlay({ color: e.target.value })} /><span><b>Mark Color</b><small className="num">{m.overlay.color}</small></span></label></div>
        {s('o-size', 'Mark Size', 4, 120, 1, (v) => `${v} px`, m.overlay.size, (v) => setOverlay({ size: v }))}
        {s('o-op', 'Mark Opacity', 0, 100, 1, pct, m.overlay.opacity, (v) => setOverlay({ opacity: v }))}
        {s('o-x', 'Mark Position X', -100, 100, 1, pct, m.overlay.ox, (v) => setOverlay({ ox: v }))}
        {s('o-y', 'Mark Position Y', -100, 100, 1, pct, m.overlay.oy, (v) => setOverlay({ oy: v }))}
      </>}

      <h3>Animation</h3>
      <p className="hint">{m.keys.length ? `Keyframes at ${m.keys.map((k) => `${k.t.toFixed(2)} s`).join(', ')}. Changing the window now edits the keyframe at the current time.` : 'Add a keyframe, move the timeline, then change the window to animate it.'}</p>
      <div className="pair">
        <button onClick={() => setWin((w) => addKey(w, m.id, time))}>{keyAt ? 'Update Keyframe' : `Add Keyframe at ${time.toFixed(2)} s`}</button>
        <button disabled={!keyAt} onClick={() => setWin((w) => ({ ...w, masks: w.masks.map((x) => (x.id === m.id ? { ...x, keys: x.keys.filter((k) => k !== keyAt) } : x)) }))}>Delete Keyframe</button>
      </div>
      {keyAt && <Buttons label="Ease into this keyframe" cols={4} value={keyAt.ease} onChange={(v) => setWin((w) => ({ ...w, masks: w.masks.map((x) => (x.id === m.id ? { ...x, keys: x.keys.map((k) => (k === keyAt ? { ...k, ease: v } : k)) } : x)) }))} options={[['linear', 'Linear'], ['in', 'Ease In'], ['out', 'Ease Out'], ['inout', 'In-Out']]} />}
      {m.keys.length > 0 && <button className="reset" onClick={() => setWin((w) => ({ ...w, masks: w.masks.map((x) => (x.id === m.id ? { ...x, ...maskAt(x, time), border: { ...x.border, thick: maskAt(x, time).thick }, keys: [] } : x)) }))}>Remove Animation</button>}
      {!isVideo && maskOnlyTimeline && s('dur', 'Animation Length', 1, 15, 0.5, (v) => `${v.toFixed(1)} s`, win.dur, (v) => setW({ dur: v }))}
      {!isVideo && !maskOnlyTimeline && m.keys.length > 0 && <p className="hint">The timeline follows the effect's own motion ({tl.toFixed(1)} s).</p>}
    </>}
  </Fold>;
}

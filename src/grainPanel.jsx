// Settings for Grain Field: seven looks, each fully editable, in sections that reset one at a time.
import { useEffect, useMemo, useRef, useState } from 'react';
import { GRAIN_LOOKS, GRAIN_SECTIONS, LOOKS, COLOR_SETS, curveLut } from './grain.js';
import { Fold, Buttons, GradientEditor } from './glassPanel.jsx';
import { renderEffect } from './render.js';

const pct = (v) => `${Math.round(v)}%`, deg = (v) => `${Math.round(v)}°`, signed = (v) => (v > 0 ? `+${Math.round(v)}` : `${Math.round(v)}`);
const px1 = (v) => `${(+v).toFixed(v < 10 ? 2 : 1).replace(/\.?0+$/, '')} px`, pxi = (v) => `${Math.round(v)} px`, sec = (v) => `${(+v).toFixed(1)} s`;

// Look cards drawn by the real renderer from the picture on screen.
function LookCard({ id, name, frame, active, onPick }) {
  const ref = useRef(null);
  useEffect(() => {
    const f = frame();
    if (!f || !ref.current) return;
    const W = 120, H = Math.max(40, Math.round((W * f.h) / f.w));
    ref.current.width = W; ref.current.height = H;
    const id2 = setTimeout(() => { try { renderEffect(ref.current.getContext('2d'), W, H, f, 'grain', { look: id, [id]: GRAIN_LOOKS[id] }, {}); } catch { /* a thumbnail is never worth an error */ } }, 30);
    return () => clearTimeout(id2);
  }, [frame, id]);
  return <button className="preset-card" aria-pressed={active} onClick={onPick}><canvas ref={ref} aria-hidden="true" /><span>{name}</span></button>;
}

// Colour picker with an editable HEX field.
function HexSwatch({ id, label, value, onChange }) {
  const [draft, setDraft] = useState(null);
  const done = () => { if (draft !== null) { const v = draft.trim().replace('#', ''); if (/^[0-9a-f]{6}$/i.test(v)) onChange(`#${v.toLowerCase()}`); else if (/^[0-9a-f]{3}$/i.test(v)) onChange(`#${v.split('').map((c) => c + c).join('').toLowerCase()}`); } setDraft(null); };
  return <div className="swatch hexsw">
    <input id={id} type="color" value={value} aria-label={label} onChange={(e) => onChange(e.target.value)} />
    <span><b>{label}</b><input className="hex num" aria-label={`${label}, HEX`} value={draft ?? value} spellCheck="false"
      onChange={(e) => setDraft(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setDraft(null); e.currentTarget.blur(); } }} /></span>
  </div>;
}

// Curve editor: click to add a point, drag to move, double-click a middle point to remove it.
function CurveEditor({ value, onChange, label }) {
  const box = useRef(null), drag = useRef(null), [sel, setSel] = useState(-1);
  const pts = value, Z = 200;
  const path = useMemo(() => { const l = curveLut(pts, 65); return Array.from(l, (v, i) => `${i ? 'L' : 'M'}${(i / 64) * Z} ${Z - v * Z}`).join(' '); }, [pts]);
  const at = (e) => { const r = box.current.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height))]; };
  const move = (i, [x, y]) => {
    const order = [...pts].map((p, j) => [p, j]).sort((a, b) => a[0][0] - b[0][0]).map(([, j]) => j), rank = order.indexOf(i);
    const lo = rank > 0 ? pts[order[rank - 1]][0] + 0.01 : 0, hi = rank < order.length - 1 ? pts[order[rank + 1]][0] - 0.01 : 1;
    const end = rank === 0 || rank === order.length - 1;
    onChange(pts.map((p, j) => (j === i ? [end ? p[0] : Math.min(hi, Math.max(lo, x)), y] : p)));
  };
  return <div className="curve">
    <svg ref={box} viewBox={`0 0 ${Z} ${Z}`} role="group" aria-label={`${label}. Click to add a point, drag to move, double-click to remove.`}
      onPointerDown={(e) => {
        if (e.target.tagName === 'circle') return;
        const p = at(e), next = [...pts, p];
        onChange(next); setSel(next.length - 1); drag.current = next.length - 1; e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => { if (drag.current != null && e.buttons) move(drag.current, at(e)); }}
      onPointerUp={() => { drag.current = null; }}>
      {[0.25, 0.5, 0.75].map((g) => <g key={g}><line x1={g * Z} x2={g * Z} y1="0" y2={Z} /><line y1={g * Z} y2={g * Z} x1="0" x2={Z} /></g>)}
      <line className="diag" x1="0" y1={Z} x2={Z} y2="0" />
      <path d={path} />
      {pts.map((p, i) => <circle key={i} cx={p[0] * Z} cy={Z - p[1] * Z} r={i === sel ? 7 : 5.5} className={i === sel ? 'on' : ''} tabIndex="0"
        aria-label={`Point ${i + 1}: in ${Math.round(p[0] * 100)}, out ${Math.round(p[1] * 100)}`}
        onPointerDown={(e) => { e.stopPropagation(); setSel(i); drag.current = i; box.current.setPointerCapture(e.pointerId); }}
        onDoubleClick={() => { const sorted = [...pts].sort((a, b) => a[0] - b[0]); if (p !== sorted[0] && p !== sorted[sorted.length - 1] && pts.length > 2) { onChange(pts.filter((_, j) => j !== i)); setSel(-1); } }}
        onKeyDown={(e) => { const d = { ArrowUp: [0, 0.01], ArrowDown: [0, -0.01], ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0] }[e.key]; if (d) { e.preventDefault(); move(i, [p[0] + d[0], Math.min(1, Math.max(0, p[1] + d[1]))]); } if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); e.currentTarget.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); } }} />)}
    </svg>
    <button className="reset" onClick={() => { onChange([[0, 0], [1, 1]]); setSel(-1); }}>Reset Curve</button>
  </div>;
}

// The few settings that matter for each look; everything else waits behind Show All Settings.
const ESSENTIALS = {
  stipple: { hint: 'Black dots on paper: denser dots make darker tones.', sliders: [['pSize', 'Dot Size', 0.25, 6, 0.05, px1], ['density', 'Dot Density', 0, 100, 1, pct], ['contrast', 'Contrast', -100, 100, 1, signed], ['shadowDensity', 'Shadow Density', 0, 200, 1, pct], ['detail', 'Detail', 0, 100, 1, pct]], colors: [['particleColor', 'Ink'], ['bgColor', 'Paper']] },
  dither: { hint: 'Two tones only, like a photocopy. Threshold moves the black and white split.', choice: ['ditherType', 'Dithering', [['blue', 'Blue Noise'], ['random', 'Random'], ['ordered', 'Ordered'], ['fs', 'Floyd–Steinberg']], 2], sliders: [['pSize', 'Cell Size', 0.5, 8, 0.1, px1], ['threshold', 'Threshold', 0, 100, 1, pct], ['contrast', 'Contrast', -100, 100, 1, signed], ['brightness', 'Brightness', -100, 100, 1, signed]], colors: [['particleColor', 'Ink'], ['bgColor', 'Paper']] },
  bloom: { hint: 'Bright areas glow, and the glow breaks into fine specks of light.', sliders: [['bloomInt', 'Glow Intensity', 0, 100, 1, pct], ['bloomRadius', 'Glow Radius', 0, 200, 1, pxi], ['bloomThresh', 'Glow Threshold', 0, 100, 1, pct], ['bloomGrain', 'Glow Grain', 0, 100, 1, pct], ['noise', 'Film Grain', 0, 100, 1, pct], ['halation', 'Halation', 0, 100, 1, pct]], colors: [['bloomColor', 'Glow Color']] },
  cloud: { hint: 'Separate points; brighter areas come forward like a 3D scan.', sliders: [['pSize', 'Point Size', 0.5, 8, 0.1, px1], ['spacing', 'Point Spacing', 0, 100, 1, pct], ['depth', 'Depth', 0, 100, 1, pct], ['viewAngle', 'Viewing Angle', -60, 60, 1, deg], ['tilt', 'Tilt', -45, 45, 1, deg], ['perspective', 'Perspective', 0, 100, 1, pct]], colors: [['particleColor', 'Points'], ['bgColor', 'Background']] },
  dust: { hint: 'The subject breaks into drifting dust that scatters past its edges.', choice: ['dirMode', 'Scatter Direction', [['all', 'All'], ['up', 'Up'], ['right', 'Right'], ['left', 'Left'], ['down', 'Down']], 5], sliders: [['pSize', 'Dust Size', 0.25, 6, 0.05, px1], ['density', 'Density', 0, 100, 1, pct], ['edgeScatter', 'Scatter', 0, 100, 1, pct], ['scatterDist', 'Scatter Distance', 0, 400, 1, pxi], ['turbulence', 'Turbulence', 0, 100, 1, pct], ['diffAmount', 'Haze', 0, 100, 1, pct]], colors: [['particleColor', 'Dust'], ['bgColor', 'Background']] },
  analog: { hint: 'A dark, amplified photo under dense fine grain.', choice: ['response', 'Grain Type', [['fine', 'Fine Film'], ['electronic', 'Electronic'], ['hybrid', 'Hybrid']], 3], sliders: [['gain', 'Signal Gain', 0, 36, 0.5, (v) => `${(+v).toFixed(1)} dB`], ['noise', 'Grain Amount', 0, 100, 1, pct], ['grainSize', 'Grain Size', 0.25, 5, 0.05, px1], ['blackLift', 'Black Lift', 0, 100, 1, pct], ['softness', 'Softness', 0, 100, 1, pct], ['hDiffusion', 'Highlight Glow', 0, 100, 1, pct], ['halation', 'Halation', 0, 100, 1, pct]], colors: [['bgColor', 'Shadow Tone']] },
  signal: { hint: 'Fine wavy line fragments over a soft glow; lines turn with the regions of the picture.', choice: ['lineDir', 'Line Direction', [['contour', 'Contour'], ['patch', 'Patchwork'], ['horizontal', 'Horizontal'], ['vertical', 'Vertical']], 2], sliders: [['lineSpacing', 'Line Spacing', 2, 24, 0.5, px1], ['lineWidth', 'Line Width', 0.3, 6, 0.1, px1], ['lineLength', 'Dash Length', 2, 200, 1, pxi], ['waveAmp', 'Wave Height', 0, 10, 0.1, px1], ['waveLen', 'Wavelength', 2, 60, 0.5, px1], ['breakup', 'Breakup', 0, 100, 1, pct], ['underlay', 'Soft Glow', 0, 100, 1, pct]], colors: [['particleColor', 'Lines'], ['bgColor', 'Background']] },
  ghost: { hint: 'The subject made of tiny lights floating in the dark.', sliders: [['pSize', 'Particle Size', 0.25, 6, 0.05, px1], ['density', 'Particle Density', 0, 100, 1, pct], ['edgeScatter', 'Edge Scatter', 0, 100, 1, pct], ['diffAmount', 'Glow Spread', 0, 100, 1, pct], ['bloomInt', 'Bloom', 0, 100, 1, pct], ['bgGrain', 'Background Grain', 0, 100, 1, pct]], colors: [['particleColor', 'Particles'], ['bgColor', 'Background']] },
};

// Ready-made motions: each sets a motion style and its settings in one click.
export const MOTION_PRESETS = [
  ['still', 'Still', { motion: 'none' }],
  ['living', 'Living Grain', { motion: 'noise', motionInt: 15, dur: 4, loopOut: 'seamless', grainOnly: true, refresh: 24, correlation: 30 }],
  ['rising', 'Rising Dust', { motion: 'drift', mDir: 90, mDist: 40, randomness: 30, mSoft: 50, motionInt: 14, dur: 6, loopOut: 'seamless' }],
  ['float', 'Floating Drift', { motion: 'drift', mDir: 0, mDist: 60, randomness: 60, mSoft: 60, motionInt: 18, dur: 8, loopOut: 'seamless' }],
  ['breathe', 'Breathing Glow', { motion: 'breathing', expand: 25, freq: 1, densVar: 25, motionInt: 35, dur: 5, loopOut: 'seamless' }],
  ['swirl', 'Swirling Smoke', { motion: 'turbulence', flowStrength: 45, flowScale: 45, swirl: 40, evolve: 1, motionInt: 35, dur: 6, loopOut: 'seamless' }],
  ['flicker', 'Flicker', { motion: 'flicker', flickAmt: 50, flickSpeed: 3, brightVar: 40, persistence: 35, motionInt: 45, dur: 4, loopOut: 'seamless' }],
  ['evaporate', 'Evaporate', { motion: 'evaporation', evapProg: 80, mDir: 90, evapDist: 160, lifetime: 50, fadeOut: 60, motionInt: 60, dur: 6, loopOut: 'pingpong' }],
  ['assemble', 'Assemble', { motion: 'magnetic', attract: 60, attractRadius: 180, overshoot: 25, damping: 50, assembly: 50, motionInt: 60, dur: 6, loopOut: 'pingpong' }],
];
const motionPresetOf = (G) => G.motionPreset || (G.motion === 'drift' ? (G.mDir === 90 ? 'rising' : 'float') : (MOTION_PRESETS.find(([, , v]) => v.motion === G.motion) || MOTION_PRESETS[0])[0]);

// One-click combinations of the extra layers.
const COMBOS = [
  ['none', 'Grain Only', { fxRefract: false, fxGlitch: false }],
  ['fluted', 'Fluted Glass + Grain', { fxRefract: true, fxRefractMode: 'fluted', fxRefractAmt: 70, fxRefractScale: 100, fxGlitch: false, fxOrder: 'before' }],
  ['textured', 'Glass Tiles + Grain', { fxRefract: true, fxRefractMode: 'textured', fxRefractAmt: 80, fxRefractScale: 120, fxGlitch: false, fxOrder: 'before' }],
  ['glitch', 'Glitched Grain', { fxRefract: false, fxGlitch: true, fxGlitchAmt: 55, fxGlitchAnim: true, fxOrder: 'after' }],
  ['slice', 'Torn Slices + Glitch', { fxRefract: true, fxRefractMode: 'slice', fxRefractAmt: 60, fxRefractScale: 100, fxGlitch: true, fxGlitchAmt: 40, fxGlitchAnim: true, fxOrder: 'before' }],
  ['prism', 'Prism + Grain', { fxRefract: true, fxRefractMode: 'prism', fxRefractAmt: 60, fxRefractScale: 140, fxGlitch: false, fxOrder: 'before' }],
];
const comboOf = (G) => (COMBOS.find(([, , v]) => Object.entries(v).every(([k, x]) => G[k] === x)) || [null])[0];

export function GrainPanel({ look, G, setLook, set, setMany, resetKeys, resetAll, frame, isVideo, slider, check, srcKey, quality, setQuality, newSeed }) {
  const sl = (list) => list.map(([k, label, min, max, step, fmt, dis]) => slider(k, label, min, max, step, fmt, dis));
  const getFrame = useRef(null); getFrame.current = frame;
  const stable = useRef(() => getFrame.current()).current;
  const [thumbs, setThumbs] = useState(0);
  useEffect(() => { setThumbs((n) => n + 1); }, [srcKey]);
  const [curveOf, setCurveOf] = useState('toneCurve');
  const sw = (k, label, pre = 'g') => <HexSwatch key={pre + k} id={`${pre}-${k}`} label={label} value={G[k]} onChange={(v) => set(k, v)} />;
  const analog = G.mix < 100, parts = G.mix > 0, m = G.motion, name = LOOKS.find(([id]) => id === look)[1];
  const [all, setAll] = useState(false), E = ESSENTIALS[look];
  const glow = G.bloomInt > 0 || G.lightDiff > 0 || G.ambient > 0;
  const tinted = G.colorMode !== 'original' || G.hue || G.saturation || G.temperature;

  return <>
    <Fold title="Presets" open>
      <div className="preset-grid">
        {LOOKS.map(([id, label]) => <LookCard key={id + thumbs} id={id} name={label} frame={stable} active={look === id} onPick={() => setLook(id)} />)}
      </div>
      <p className="hint">{E.hint}</p>
    </Fold>

    {!all && <Fold title={`Adjust ${name}`} open onReset={() => resetKeys([...E.sliders.map(([k]) => k), ...E.colors.map(([k]) => k), ...(E.choice ? [E.choice[0]] : []), 'effectMix'])}>
      {E.choice && <Buttons label={E.choice[1]} cols={E.choice[3]} value={G[E.choice[0]]} onChange={(v) => set(E.choice[0], v)} options={E.choice[2]} />}
      {sl(E.sliders)}
      {E.colors.length > 0 && <div className="swatches">{E.colors.map(([k, label]) => sw(k, label, 'e'))}</div>}
      {slider('effectMix', 'Effect Strength', 0, 100, 1, pct)}
    </Fold>}

    <Fold title="Combine" open={G.fxRefract || G.fxGlitch} onReset={() => resetKeys(GRAIN_SECTIONS.combine)}>
      <div className="opt"><span>Quick Combos</span><div className="sizes" style={{ gridTemplateColumns: 'repeat(2,minmax(0,1fr))' }} role="group" aria-label="Quick combos">
        {COMBOS.map(([id, label, v]) => <button key={id} aria-pressed={comboOf(G) === id} onClick={() => setMany(v)}>{label}</button>)}
      </div></div>
      {check('g-fxRefract', 'Add Refraction', G.fxRefract, (v) => set('fxRefract', v))}
      {G.fxRefract && <>
        <Buttons label="Refraction Style" cols={2} value={G.fxRefractMode} onChange={(v) => set('fxRefractMode', v)} options={[['prism', 'Prism Grid'], ['slice', 'Vertical Slice'], ['fluted', 'Fluted Glass'], ['textured', 'Textured Glass']]} />
        {sl([['fxRefractAmt', 'Refraction Strength', 0, 150, 1, pct], ['fxRefractScale', 'Pattern Size', 25, 300, 1, pct]])}
      </>}
      {check('g-fxGlitch', 'Add Glitch', G.fxGlitch, (v) => set('fxGlitch', v))}
      {G.fxGlitch && <>
        {slider('fxGlitchAmt', 'Glitch Strength', 0, 100, 1, pct)}
        {check('g-fxGlitchAnim', 'Animate Glitch', G.fxGlitchAnim, (v) => set('fxGlitchAnim', v))}
        {G.fxGlitchAnim && G.motion === 'none' && !isVideo && <p className="hint">Pick a motion preset below to see the glitch move.</p>}
      </>}
      {(G.fxRefract || G.fxGlitch) && <>
        <Buttons label="Order" cols={2} value={G.fxOrder} onChange={(v) => set('fxOrder', v)} options={[['before', 'Distort, then Grain'], ['after', 'Grain, then Distort']]} />
        <p className="hint">{G.fxOrder === 'after' ? 'The finished grain is bent and torn, so particles and grain break along the glass or glitch lines.' : 'The picture is bent or torn first, then rebuilt as grain, so the grain itself stays clean.'} Finer settings (angle, colour split, smear) come from the Refraction & Displacement and Scanline Glitch effects.</p>
      </>}
    </Fold>

    <Fold title="Motion" open={motionPresetOf(G) !== 'still'}>
      <div className="opt"><span>Motion Preset</span><div className="sizes" style={{ gridTemplateColumns: 'repeat(3,minmax(0,1fr))' }} role="group" aria-label="Motion preset">
        {MOTION_PRESETS.map(([id, label, v]) => <button key={id} aria-pressed={motionPresetOf(G) === id} onClick={() => setMany({ ...v, motionPreset: id })}>{label}</button>)}
      </div></div>
      {isVideo && <p className="hint">On a video, the motion repeats every loop and the grain refreshes with the clip.</p>}
      {G.motion !== 'none' && <>
        {sl([['motionInt', 'Motion Strength', 0, 100, 1, pct], ['dur', 'Loop Length', 1, 15, 0.5, sec]])}
        <Buttons label="Loop" value={G.loopOut} onChange={(v) => set('loopOut', v)} options={[['seamless', 'Seamless Loop'], ['pingpong', 'Ping-Pong'], ['once', 'Play Once']]} />
        <p className="hint">Press Play under the preview to watch it. Export MP4 records the loop.</p>
      </>}
    </Fold>

    <div className="showall">{check('g-all', 'Show All Settings', all, setAll)}</div>
    {all && <>
    <Fold title="Rendering" open onReset={() => resetKeys(['mix', 'effectMix'])}>
      {sl([['mix', 'Analog / Particle Mix', 0, 100, 1, (v) => (v <= 0 ? 'Analog' : v >= 100 ? 'Particles' : `${Math.round(v)}% particles`)], ['effectMix', 'Effect Mix', 0, 100, 1, pct]])}
      <p className="hint">{G.mix <= 0 ? 'Analog: the continuous picture with amplified grain.' : G.mix >= 100 ? 'Particles: the subject is rebuilt only from separate marks.' : 'Hybrid: the analog picture and the particle rebuild, blended.'}</p>
    </Fold>

    {analog && <Fold title="Analog Signal" open={look === 'analog' || look === 'bloom'} onReset={() => resetKeys(GRAIN_SECTIONS.analog)}>
      {sl([['gain', 'Signal Gain', 0, 36, 0.5, (v) => `${(+v).toFixed(1)} dB`], ['exposure', 'Exposure', -4, 4, 0.1, (v) => `${v > 0 ? '+' : ''}${(+v).toFixed(1)} stops`], ['noise', 'Noise Intensity', 0, 100, 1, pct],
        ['grainSize', 'Fine Grain Size', 0.25, 5, 0.05, px1], ['roughness', 'Grain Roughness', 0, 100, 1, pct], ['grainContrast', 'Grain Contrast', 0, 100, 1, pct], ['clustering', 'Grain Clustering', 0, 100, 1, pct],
        ['blackLift', 'Black Lift', 0, 100, 1, pct], ['shadowNoise', 'Shadow Noise', 0, 100, 1, pct], ['midNoise', 'Midtone Noise', 0, 100, 1, pct], ['highNoise', 'Highlight Noise', 0, 100, 1, pct],
        ['rolloff', 'Highlight Roll-Off', 0, 100, 1, pct], ['softness', 'Optical Softness', 0, 100, 1, pct], ['hDiffusion', 'Highlight Diffusion', 0, 100, 1, pct],
        ['halation', 'Halation Strength', 0, 100, 1, pct], ['halRadius', 'Halation Radius', 0, 150, 1, pxi], ['stability', 'Signal Stability', 0, 100, 1, pct]])}
      {G.colorMode === 'original' ? slider('monoAmt', 'Monochrome Amount', 0, 100, 1, pct) : <p className="hint">Monochrome Amount applies with Original Color. The current color mode is already a single ink.</p>}
      <Buttons label="Grain Response" value={G.response} onChange={(v) => set('response', v)} options={[['fine', 'Fine Film'], ['electronic', 'Electronic High Gain'], ['hybrid', 'Hybrid Analog']]} />
      <Buttons label="Film Response" value={G.film} onChange={(v) => set('film', v)} options={[['linear', 'Linear'], ['soft', 'Soft Contrast'], ['high', 'High Contrast'], ['faded', 'Faded Blacks'], ['crushed', 'Crushed Blacks'], ['custom', 'Custom Curve']]} />
      {G.film === 'custom' && <CurveEditor label="Film response curve" value={G.filmCurve} onChange={(v) => set('filmCurve', v)} />}
      <div className="swatches">{sw('halColor', 'Halation Color', 'a')}</div>
      <p className="hint">Signal Gain amplifies the picture and its noise, with a soft shoulder so highlights roll off instead of clipping. Noise Intensity adds new grain on top.</p>
    </Fold>}

    {parts && <Fold title="Particle Settings" open={G.mix >= 50} onReset={() => resetKeys(GRAIN_SECTIONS.particles.filter((k) => k !== 'mix' && k !== 'effectMix'))}>
      <Buttons label="Reconstruction" cols={2} value={G.method} onChange={(v) => set('method', v)} options={[['stipple', 'Stipple'], ['dither', 'Dither Grid'], ['cloud', 'Point Cloud'], ['waves', 'Wave Lines']]} />
      {G.method === 'waves' && <>
        <Buttons label="Line Direction" cols={3} value={G.lineDir} onChange={(v) => set('lineDir', v)} options={[['patch', 'Patchwork'], ['contour', 'Contour'], ['horizontal', 'Horizontal'], ['vertical', 'Vertical'], ['angle', 'Custom Angle']]} />
        {sl([['lineAngle', 'Line Angle', -90, 90, 1, deg, G.lineDir !== 'angle'], ['patchScale', 'Patch Size', 0, 100, 1, pct, G.lineDir !== 'patch'], ['bend', 'Contour Bend', 0, 100, 1, pct, G.lineDir !== 'contour'], ['lineSpacing', 'Line Spacing', 2, 24, 0.5, px1], ['lineWidth', 'Line Width', 0.3, 6, 0.1, px1],
          ['lineLength', 'Dash Length', 2, 200, 1, pxi], ['waveAmp', 'Wave Height', 0, 10, 0.1, px1], ['waveLen', 'Wavelength', 2, 60, 0.5, px1], ['zigzag', 'Zigzag', 0, 100, 1, pct], ['irregular', 'Irregularity', 0, 100, 1, pct], ['breakup', 'Breakup', 0, 100, 1, pct],
          ['underlay', 'Soft Glow', 0, 100, 1, pct], ['underlayBlur', 'Glow Blur', 1, 80, 1, pxi, !G.underlay], ['density', 'Line Density', 0, 100, 1, pct], ['pOpacity', 'Line Opacity', 0, 100, 1, pct]])}
        <p className="hint">Brighter areas keep long, unbroken lines; darker areas break them into short fragments. Motion presets make the waves travel along the lines.</p>
      </>}
      {G.method !== 'waves' && <>
      {sl([['pSize', G.method === 'dither' ? 'Particle (Cell) Size' : 'Particle Size', 0.25, 15, 0.05, px1], ['density', 'Particle Density', 0, 100, 1, pct], ['pOpacity', 'Particle Opacity', 0, 100, 1, pct],
        ['spacing', 'Particle Spacing', 0, 100, 1, pct], ['sizeVar', 'Size Variation', 0, 100, 1, pct], ['opVar', 'Opacity Variation', 0, 100, 1, pct], ['pSoft', 'Particle Softness', 0, 100, 1, pct],
        ...(G.method === 'stipple' ? [['pCluster', 'Particle Clustering', 0, 100, 1, pct]] : []), ['detail', 'Detail Preservation', 0, 100, 1, pct]])}
      <Buttons label="Particle Shape" value={G.shape} onChange={(v) => set('shape', v)} options={[['circle', 'Circle'], ['square', 'Square'], ['diamond', 'Diamond'], ['line', 'Short Line'], ['dust', 'Irregular Dust'], ['glyph', 'Character']]} />
      {G.shape === 'glyph' && <div><label htmlFor="g-glyph">Custom Character</label><input id="g-glyph" className="text num" maxLength={2} value={G.glyph} spellCheck="false" onChange={(e) => set('glyph', e.target.value || '+')} /></div>}
      {G.method === 'stipple' && <Buttons label="Distribution" value={G.dist} onChange={(v) => set('dist', v)} options={[['uniform', 'Uniform Random'], ['blue', 'Blue Noise'], ['jitter', 'Jittered Grid'], ['cluster', 'Clustered Noise'], ['stochastic', 'Stochastic']]} />}
      {G.method === 'dither' && <><Buttons label="Dithering" cols={2} value={G.ditherType} onChange={(v) => set('ditherType', v)} options={[['random', 'Random'], ['blue', 'Blue Noise'], ['ordered', 'Ordered'], ['fs', 'Floyd–Steinberg']]} />
        <p className="hint">Threshold in Tone moves the black and white split.</p></>}
      {G.method === 'cloud' && sl([['depth', 'Depth Strength', 0, 100, 1, pct], ['perspective', 'Perspective', 0, 100, 1, pct], ['viewAngle', 'Viewing Angle', -60, 60, 1, deg], ['tilt', 'Tilt', -45, 45, 1, deg]])}
      {G.method === 'cloud' && <p className="hint">Brighter areas come forward: luminance is used as pseudo-depth.</p>}
      </>}
      {check('g-invertLum', 'Invert Luminance', G.invertLum, (v) => set('invertLum', v))}
      <button className="reset" onClick={() => newSeed('seed')}>New Random Seed</button>
    </Fold>}

    <Fold title="Tone" onReset={() => resetKeys(GRAIN_SECTIONS.tone.concat(analog ? [] : ['exposure']))}>
      {!analog && slider('exposure', 'Exposure', -4, 4, 0.1, (v) => `${v > 0 ? '+' : ''}${(+v).toFixed(1)} stops`)}
      {sl([['brightness', 'Brightness', -100, 100, 1, signed], ['contrast', 'Contrast', -100, 100, 1, signed], ['gamma', 'Gamma', 0.3, 3, 0.05, (v) => (+v).toFixed(2)],
        ['blackPoint', 'Black Point', 0, 254, 1, String], ['whitePoint', 'White Point', 1, 255, 1, String], ['threshold', 'Threshold', 0, 100, 1, pct],
        ...(parts ? [['shadowDensity', 'Shadow Density', 0, 200, 1, pct], ['midDensity', 'Midtone Density', 0, 200, 1, pct], ['highDensity', 'Highlight Density', 0, 200, 1, pct], ['sensitivity', 'Luminance Sensitivity', 0, 100, 1, pct]] : [])])}
      {check('g-invert', 'Invert', G.invert, (v) => set('invert', v))}
      <Buttons label="Curve" cols={2} value={curveOf} onChange={setCurveOf} options={[['toneCurve', 'Tone Curve'], ['densityCurve', 'Luminance → Density']]} />
      <CurveEditor key={curveOf} label={curveOf === 'toneCurve' ? 'Tone curve' : 'Luminance to particle density curve'} value={G[curveOf]} onChange={(v) => set(curveOf, v)} />
      <p className="hint">{curveOf === 'toneCurve' ? 'The tone curve shapes the picture for both layers.' : 'This curve maps luminance to how many particles a spot emits, without changing the analog layer.'}</p>
    </Fold>

    <Fold title="Diffusion" onReset={() => resetKeys(GRAIN_SECTIONS.diffusion)}>
      {sl([['diffAmount', 'Diffusion Amount', 0, 100, 1, pct], ['diffRadius', 'Diffusion Radius', 0, 200, 1, pxi, !G.diffAmount], ['edgeScatter', 'Edge Scatter', 0, 100, 1, pct], ['scatterDist', 'Scatter Distance', 0, 400, 1, pxi, !G.edgeScatter],
        ['scatterDensity', 'Scatter Density', 0, 100, 1, pct, !G.edgeScatter]])}
      <Buttons label="Distribution Direction" cols={4} value={G.dirMode} onChange={(v) => set('dirMode', v)} options={[['all', 'All'], ['up', 'Upward'], ['down', 'Downward'], ['left', 'Left'], ['right', 'Right'], ['radial', 'Radial'], ['custom', 'Custom Angle']]} />
      {sl([['direction', 'Direction', 0, 360, 1, deg, G.dirMode !== 'custom' || !G.edgeScatter], ['dirBias', 'Directional Bias', 0, 100, 1, pct, G.dirMode === 'all' || !G.edgeScatter], ['turbulence', 'Turbulence', 0, 100, 1, pct, !G.edgeScatter], ['noiseScale', 'Noise Scale', 0, 100, 1, pct, !G.edgeScatter && !G.dissolve],
        ['falloff', 'Particle Falloff', 0, 100, 1, pct, !G.edgeScatter], ['dissolve', 'Dissolve Amount', 0, 100, 1, pct], ['dissolveSoft', 'Dissolve Softness', 0, 100, 1, pct, !G.dissolve]])}
      {!G.edgeScatter && <p className="hint">Direction, bias, turbulence and falloff shape the scatter; raise Edge Scatter to use them.</p>}
      <p className="hint">{G.dirMode === 'radial' ? 'Drag the target on the preview to place the emission origin.' : 'Edge Scatter throws particles off the subject’s edges; Diffusion spreads emission past the silhouette, thinning with distance.'}</p>
      {!parts && <p className="hint">Scatter moves particles. Raise Analog / Particle Mix to see it; Dissolve and Diffusion still apply.</p>}
    </Fold>

    <Fold title="Light & Bloom" onReset={() => resetKeys(GRAIN_SECTIONS.bloom)}>
      <Buttons label="Bloom Mode" value={G.bloomMode} onChange={(v) => set('bloomMode', v)} options={[['soft', 'Soft Bloom'], ['grainy', 'Grainy Bloom'], ['dust', 'Dust Bloom']]} />
      {sl([['bloomInt', 'Bloom Intensity', 0, 100, 1, pct], ['bloomRadius', 'Bloom Radius', 0, 200, 1, pxi, !glow], ['bloomThresh', 'Bloom Threshold', 0, 100, 1, pct, !glow], ['bloomSoft', 'Bloom Softness', 0, 100, 1, pct, !glow],
        ['bloomGrain', G.bloomMode === 'soft' ? 'Bloom Grain Density (grainy modes)' : 'Bloom Grain Density', 0, 100, 1, pct, G.bloomMode === 'soft' || !G.bloomInt], ['bloomPSize', 'Bloom Particle Size', 0.5, 6, 0.1, px1, G.bloomMode === 'soft' || !G.bloomInt],
        ['glowFalloff', 'Glow Falloff', 0, 100, 1, pct, !glow], ['highlight', 'Highlight Strength', 0, 100, 1, pct], ['lightDiff', 'Light Diffusion', 0, 100, 1, pct], ['ambient', 'Ambient Glow', 0, 100, 1, pct]])}
      {!glow && <p className="hint">Raise Bloom Intensity or Light Diffusion to shape the glow.</p>}
      <div className="swatches">{sw('bloomColor', 'Bloom Color', 'l')}</div>
      <p className="hint">Grainy Bloom turns the glow into fine specks; Bloom Grain Density blends smooth optical glow (0%) with granular light (100%).</p>
    </Fold>

    <Fold title="Background" onReset={() => resetKeys(GRAIN_SECTIONS.background)}>
      <Buttons label="Background" value={G.bgMode} onChange={(v) => set('bgMode', v)} options={[['original', 'Original'], ['solid', 'Solid Color'], ['transparent', 'Transparent'], ['gradient', 'Gradient'], ['texture', 'Textured']]} />
      {G.bgMode !== 'original' && G.bgMode !== 'transparent' && <div className="swatches">{sw('bgColor', G.bgMode === 'gradient' ? 'Top Color' : 'Background Color', 'b')}{G.bgMode === 'gradient' && sw('bgColor2', 'Bottom Color', 'b')}</div>}
      {G.bgMode === 'transparent' && <p className="hint">Exports a PNG with transparency: particles and grain keep their own alpha.</p>}
      {sl([['bgGrain', 'Background Grain', 0, 100, 1, pct, G.bgMode === 'transparent'], ['bgGrainSize', 'Grain Size', 0.25, 5, 0.05, px1, G.bgMode === 'transparent' || !G.bgGrain], ['bgGrainContrast', 'Grain Contrast', 0, 100, 1, pct, G.bgMode === 'transparent' || (!G.bgGrain && G.bgMode !== 'texture')],
        ['bgGrainOpacity', 'Grain Opacity', 0, 100, 1, pct, G.bgMode === 'transparent' || !G.bgGrain], ['vignette', 'Vignette', 0, 100, 1, pct], ['vignetteSoft', 'Vignette Softness', 0, 100, 1, pct, !G.vignette],
        ...(G.bgMode === 'original' ? [['bgBlur', 'Background Blur', 0, 100, 1, pct]] : [])])}
      <p className="hint">Background grain sits only where the subject leaves the background showing.</p>
    </Fold>

    <Fold title="Color" onReset={() => resetKeys(GRAIN_SECTIONS.color)} resetLabel="Reset Color">
      <Buttons label="Color Mode" value={G.colorMode} onChange={(v) => set('colorMode', v)} options={[['original', 'Original Color'], ['bw', 'Black & White'], ['mono', 'Monochrome'], ['duotone', 'Duotone'], ['tritone', 'Tritone'], ['gradient', 'Gradient Map']]} />
      <div className="opt"><span>Color Presets</span><div className="sizes chipset" role="group" aria-label="Color presets">
        {COLOR_SETS.map(([id, label, v]) => <button key={id} onClick={() => setMany(v)}>{label}</button>)}
      </div></div>
      <div className="swatches">
        {sw('particleColor', 'Particle Color')}{sw('bgColor', 'Background Color')}{sw('bloomColor', 'Bloom Color')}{sw('halColor', 'Halation Color')}
        {sw('shadowColor', 'Shadow Color')}{sw('midColor', 'Midtone Color')}{sw('highColor', 'Highlight Color')}
      </div>
      <p className="hint">{{ original: 'Each particle keeps the colour sampled from the source.', bw: 'Neutral black and white.', mono: 'Particle Color is the ink; Background Color the ground.', duotone: 'Shadow and Highlight Colors map the final tones.', tritone: 'Shadow, Midtone and Highlight Colors map the final tones.', gradient: 'The gradient below maps the final tones.' }[G.colorMode]}</p>
      {G.colorMode === 'gradient' && <><GradientEditor G={G} set={set} />{slider('gradientStrength', 'Gradient Intensity', 0, 100, 1, pct)}</>}
      {sl([['hue', 'Hue Rotation', -180, 180, 1, deg], ['saturation', 'Saturation', -100, 100, 1, signed], ['temperature', 'Temperature', -100, 100, 1, signed], ['colorVar', 'Color Variation', 0, 100, 1, pct], ['colorMix', 'Color Mix', 0, 100, 1, pct, !tinted]])}
      {!tinted && <p className="hint">Color Mix fades a color treatment; with Original Color it applies once Hue, Saturation or Temperature changes.</p>}
    </Fold>

    <Fold title="Mask" onReset={() => resetKeys(['spill'])}>
      {check('g-spill', 'Particles Can Leave the Window', G.spill, (v) => set('spill', v))}
      <p className="hint">Windows are drawn in Clear Window near the top of this panel. Use Effect Inside to grain only a region, Reveal Original to protect a face, and Feather for soft edges. With this switch on, particles emitted inside the effect can drift over the protected picture.</p>
    </Fold>

    {m !== 'none' && <Fold title="Motion Details" onReset={() => setMany({ ...Object.fromEntries(GRAIN_SECTIONS.motion.filter((k) => k !== 'keys').map((k) => [k, GRAIN_LOOKS[look][k]])), ...(MOTION_PRESETS.find(([id]) => id === motionPresetOf(G))?.[2] || {}) })}>
      {sl([['speed', 'Speed', 1, 4, 1, (v) => `${v}× per loop`], ['phaseOff', 'Phase Offset', 0, 95, 1, pct]])}
      <Buttons label="Easing" cols={4} value={G.easing} onChange={(v) => set('easing', v)} options={[['linear', 'Linear'], ['in', 'Ease In'], ['out', 'Ease Out'], ['inout', 'In-Out']]} />
      {check('g-grainLive', 'Animate Grain', G.grainLive, (v) => set('grainLive', v))}
      {m === 'drift' && sl([['mDir', 'Direction', 0, 360, 1, deg], ['mDist', 'Distance', 0, 200, 1, pxi], ['randomness', 'Randomness', 0, 100, 1, pct], ['mSoft', 'Motion Softness', 0, 100, 1, pct]])}
      {m === 'breathing' && <>{sl([['expand', 'Expansion Amount', 0, 100, 1, pct], ['freq', 'Frequency', 1, 6, 1, (v) => `${v}× per loop`], ['densVar', 'Density Variation', 0, 100, 1, pct]])}<p className="hint">Drag the target on the preview to set the Motion Center.</p></>}
      {m === 'turbulence' && sl([['flowStrength', 'Flow Strength', 0, 100, 1, pct], ['flowScale', 'Flow Scale', 0, 100, 1, pct], ['mDir', 'Direction', 0, 360, 1, deg], ['swirl', 'Swirl Amount', 0, 100, 1, pct], ['evolve', 'Evolution Speed', 1, 4, 1, (v) => `${v}× per loop`]])}
      {m === 'flicker' && sl([['flickAmt', 'Flicker Amount', 0, 100, 1, pct], ['flickSpeed', 'Flicker Speed', 1, 12, 1, (v) => `${v}× per loop`], ['brightVar', 'Brightness Variation', 0, 100, 1, pct], ['persistence', 'Particle Persistence', 0, 100, 1, pct]])}
      {m === 'evaporation' && sl([['evapProg', 'Evaporation Progress', 0, 100, 1, pct], ['mDir', 'Direction', 0, 360, 1, deg], ['dissolveSpeed', 'Dissolve Speed', 0, 100, 1, pct], ['lifetime', 'Particle Lifetime', 0, 100, 1, pct],
        ['evapDist', 'Distance', 0, 400, 1, pxi], ['evapTurb', 'Turbulence', 0, 100, 1, pct], ['fadeOut', 'Fade Out', 0, 100, 1, pct]])}
      {m === 'magnetic' && sl([['attract', 'Attraction Strength', 0, 100, 1, pct], ['attractRadius', 'Attraction Radius', 0, 400, 1, pxi], ['assembly', 'Assembly Speed', 0, 100, 1, pct], ['overshoot', 'Overshoot', 0, 100, 1, pct], ['damping', 'Damping', 0, 100, 1, pct]])}
      {m === 'noise' && <>{sl([['evoSpeed', 'Noise Evolution Speed', 1, 6, 1, (v) => `${v}× per loop`], ['correlation', 'Temporal Correlation', 0, 100, 1, pct], ['grainPersist', 'Grain Persistence', 0, 100, 1, pct],
        ['fluctuation', 'Signal Fluctuation', 0, 100, 1, pct], ['expFlicker', 'Exposure Flicker', 0, 100, 1, pct], ['refresh', 'Noise Refresh Rate', 1, 60, 1, (v) => `${v} / s`], ['jitter', 'Film Jitter', 0, 100, 1, pct, G.grainOnly], ['weave', 'Gate Weave', 0, 100, 1, pct, G.grainOnly]])}
        {check('g-grainOnly', 'Animate Only the Grain Layer', G.grainOnly, (v) => set('grainOnly', v))}
        <p className="hint">{G.grainOnly ? 'The picture stays fixed; only the grain moves. Turn this off to use Film Jitter and Gate Weave.' : 'Jitter and weave move the whole frame, like film in a projector gate.'}</p></>}
      {m !== 'none' && m !== 'noise' && G.mix <= 0 && <p className="hint">This motion moves particles. Raise Analog / Particle Mix to see it; the grain still evolves.</p>}
      <button className="reset" onClick={() => newSeed('motionSeed')}>New Motion Seed</button>
    </Fold>}
    </>}

    <Fold title="Export" onReset={() => setMany({ bgMode: GRAIN_LOOKS[look].bgMode, bloomAlpha: true })} resetLabel="Reset Export">
      {check('g-transparent', 'Transparent PNG', G.bgMode === 'transparent', (v) => set('bgMode', v ? 'transparent' : GRAIN_LOOKS[look].bgMode === 'transparent' ? 'solid' : GRAIN_LOOKS[look].bgMode))}
      {check('g-bloomAlpha', 'Keep Bloom in Transparency', G.bloomAlpha, (v) => set('bloomAlpha', v))}
      <div className="opt"><label htmlFor="g-quality">Video Quality</label>
        <select id="g-quality" value={quality} onChange={(e) => setQuality(e.target.value)}>
          <option value="standard">Standard, smaller file</option><option value="high">High, keeps fine grain</option><option value="max">Maximum bitrate</option>
        </select></div>
      <p className="hint">Export PNG saves the current frame at full resolution. With motion, Export MP4 records whole loops at 24, 30 or 60 fps using the same renderer as the preview, so grain and particle density match at any size.</p>
    </Fold>
    <button className="reset" onClick={resetAll}>Reset All {name}</button>
  </>;
}

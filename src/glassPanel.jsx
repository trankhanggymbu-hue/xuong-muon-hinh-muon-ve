// Settings for Textured Glass, in collapsible sections that reset one at a time.
import { useEffect, useRef, useState } from 'react';
import { GLASS_DEFAULTS, GLASS_PRESETS, GLASS_SECTIONS, MATERIALS } from './glass.js';
import { renderEffect } from './render.js';

const pct = (v) => `${v}%`, deg = (v) => `${v}°`, px = (v) => `${v} px`, signed = (v) => (v > 0 ? `+${v}` : `${v}`);
const STORE = 'xuong.glass.gradients';
const loadSaved = () => { try { return JSON.parse(localStorage.getItem(STORE) || '[]'); } catch { return []; } };
const storeSaved = (l) => { try { localStorage.setItem(STORE, JSON.stringify(l)); return true; } catch { return false; } };

export function Fold({ title, open, onReset, resetLabel = 'Reset Section', children }) {
  return (
    <details className="fold" open={open}>
      <summary>{title}</summary>
      <div className="fold-body">{children}{onReset && <button className="reset" onClick={onReset}>{resetLabel}</button>}</div>
    </details>
  );
}
export function Buttons({ label, options, value, onChange, cols = 3 }) {
  return <div className="opt"><span>{label}</span><div className="sizes" style={{ gridTemplateColumns: `repeat(${cols},minmax(0,1fr))` }} role="group" aria-label={label}>
    {options.map(([v, t]) => <button key={v} aria-pressed={value === v} onClick={() => onChange(v)}>{t}</button>)}
  </div></div>;
}

// Preset cards drawn by the real renderer from the picture on screen.
function PresetCard({ id, name, values, frame, onPick, active }) {
  const ref = useRef(null);
  useEffect(() => {
    const f = frame();
    if (!f || !ref.current) return;
    const W = 120, H = Math.max(40, Math.round((W * f.h) / f.w));
    ref.current.width = W; ref.current.height = H;
    try { renderEffect(ref.current.getContext('2d'), W, H, f, 'refract', { mode: 'textured', textured: { ...GLASS_DEFAULTS, ...values } }, {}); } catch { /* a thumbnail is never worth an error */ }
  }, [frame, values]);
  return <button className="preset-card" aria-pressed={active} onClick={onPick}><canvas ref={ref} aria-hidden="true" /><span>{name}</span></button>;
}

// Gradient map editor: drag stops along the bar, click the bar to add one.
export function GradientEditor({ G, set }) {
  const [sel, setSel] = useState(0), bar = useRef(null), drag = useRef(null);
  const [saved, setSaved] = useState(loadSaved), [name, setName] = useState(''), [note, setNote] = useState('');
  const stops = G.stops, at = (e) => Math.min(1, Math.max(0, (e.clientX - bar.current.getBoundingClientRect().left) / bar.current.getBoundingClientRect().width));
  const sorted = [...stops].map((s, i) => ({ ...s, i })).sort((a, b) => a.pos - b.pos);
  const css = `linear-gradient(90deg, ${sorted.map((s) => `${s.color} ${(s.pos * 100).toFixed(1)}%`).join(', ')})`;
  const update = (i, patch) => set('stops', stops.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const cur = stops[Math.min(sel, stops.length - 1)];
  return <div className="gradient">
    <div className="gbar" ref={bar} style={{ background: css }} onPointerDown={(e) => {
      if (e.target !== bar.current) return;
      const pos = at(e), near = sorted.reduce((a, b) => (Math.abs(b.pos - pos) < Math.abs(a.pos - pos) ? b : a));
      set('stops', [...stops, { pos, color: near.color }]); setSel(stops.length);
    }}>
      {stops.map((s, i) => <i key={i} role="slider" tabIndex="0" aria-label={`Stop ${i + 1} at ${Math.round(s.pos * 100)}%`} aria-valuenow={Math.round(s.pos * 100)} aria-valuemin="0" aria-valuemax="100"
        className={i === sel ? 'on' : ''} style={{ left: `${s.pos * 100}%`, background: s.color }}
        onPointerDown={(e) => { e.stopPropagation(); setSel(i); e.currentTarget.setPointerCapture(e.pointerId); drag.current = i; }}
        onPointerMove={(e) => { if (drag.current === i && e.currentTarget.hasPointerCapture(e.pointerId)) update(i, { pos: at(e) }); }}
        onPointerUp={() => { drag.current = null; }}
        onKeyDown={(e) => { const d = { ArrowLeft: -0.01, ArrowRight: 0.01 }[e.key]; if (d) { e.preventDefault(); update(i, { pos: Math.min(1, Math.max(0, s.pos + d)) }); } }} />)}
    </div>
    {cur && <div className="stop-row">
      <input type="color" aria-label="Stop colour" value={cur.color} onChange={(e) => update(Math.min(sel, stops.length - 1), { color: e.target.value })} />
      <input className="text num hex" aria-label="Stop HEX" defaultValue={cur.color} key={cur.color + sel} onBlur={(e) => { const v = e.target.value.trim(); if (/^#?[0-9a-f]{6}$/i.test(v)) update(Math.min(sel, stops.length - 1), { color: `#${v.replace('#', '').toLowerCase()}` }); }} />
      <span className="num">{Math.round(cur.pos * 100)}%</span>
      <button disabled={stops.length <= 2} onClick={() => { set('stops', stops.filter((_, j) => j !== sel)); setSel(0); }}>Remove</button>
    </div>}
    <div className="pair">
      <button onClick={() => set('stops', stops.map((s) => ({ ...s, pos: 1 - s.pos })))}>Reverse</button>
      <button onClick={() => { const p = 0.5; set('stops', [...stops, { pos: p, color: '#ffffff' }]); setSel(stops.length); }}>Add Stop</button>
    </div>
    <div className="pair save">
      <input className="text" aria-label="Gradient name" placeholder="Gradient name" value={name} onChange={(e) => setName(e.target.value)} />
      <button onClick={() => { const label = name.trim() || `Gradient ${saved.length + 1}`, list = [...saved.filter((g) => g.name !== label), { name: label, stops }]; setSaved(list); setName(''); setNote(storeSaved(list) ? `Saved “${label}”.` : 'Saved for this visit only.'); }}>Save Gradient</button>
    </div>
    {saved.length > 0 && <div className="chips-row">{saved.map((g) => <button key={g.name} title={`Load ${g.name}`} onClick={() => set('stops', g.stops)} style={{ background: `linear-gradient(90deg, ${[...g.stops].sort((a, b) => a.pos - b.pos).map((s) => `${s.color} ${s.pos * 100}%`).join(', ')})` }}><span>{g.name}</span></button>)}</div>}
    {note && <p className="hint">{note}</p>}
  </div>;
}

export function GlassPanel({ G, set, setMany, resetKeys, resetAll, frame, isVideo, slider, check, swatch, newSeed, srcKey }) {
  const sliders = (list) => list.map(([k, label, min, max, step, fmt]) => slider(k, label, min, max, step, fmt));
  const presetFrame = useRef(frame); presetFrame.current = frame;
  const [thumbs, setThumbs] = useState(0);
  useEffect(() => { setThumbs((n) => n + 1); }, [srcKey]);
  const getFrame = useRef(() => presetFrame.current()).current;
  return <>
    <Fold title="Presets" open>
      <div className="preset-grid">
        {GLASS_PRESETS.map(([id, name, values]) => <PresetCard key={id + thumbs} id={id} name={name} values={values} frame={getFrame} active={false}
          onPick={() => setMany({ ...GLASS_DEFAULTS, ...values })} />)}
      </div>
      <p className="hint">Presets set every glass setting. Everything stays editable afterwards.</p>
    </Fold>

    <Fold title="Glass Pattern" open onReset={() => resetKeys(GLASS_SECTIONS.pattern)}>
      <Buttons label="Pattern Type" value={G.pattern} onChange={(v) => set('pattern', v)} options={[['square', 'Square'], ['rect', 'Rectangular'], ['diamond', 'Diamond'], ['ribbed', 'Ribbed'], ['rounded', 'Rounded'], ['irregular', 'Irregular'], ['mirror', 'Mirror Tiles'], ['wired', 'Wired'], ['rolled', 'Rolled']]} />
      {slider('cellW', 'Cell Width', 4, 200, 1, px)}
      {slider('cellH', 'Cell Height', 4, 200, 1, px, G.lockAspect)}
      {check('lockAspect', 'Lock Aspect Ratio', G.lockAspect, (v) => setMany(v ? { lockAspect: true, cellH: G.cellW } : { lockAspect: false }))}
      {sliders([['patternRot', 'Pattern Rotation', 0, 360, 1, deg], ['cornerRadius', 'Corner Radius', 0, 50, 1, pct], ['cellGap', 'Cell Gap', 0, 20, 1, pct],
        ['offsetX', 'Pattern Offset X', -100, 100, 1, pct], ['offsetY', 'Pattern Offset Y', -100, 100, 1, pct], ['irregularity', 'Pattern Irregularity', 0, 100, 1, pct]])}
      {G.pattern === 'mirror' && sliders([['tileTilt', 'Tile Tilt', 0, 100, 1, pct], ['strayTiles', 'Stray Tiles', 0, 60, 1, pct], ['missingTiles', 'Missing Tiles', 0, 40, 1, pct], ['ripple', 'Ripple Strength', 0, 100, 1, pct], ['rippleArea', 'Ripple Area', 0, 100, 1, pct],
        ['bow', 'Wall Curve', -100, 100, 1, signed], ['panelEvery', 'Tiles per Panel', 0, 20, 1, (v) => (v ? String(v) : 'Off')], ['pins', 'Pin Dots', 0, 100, 1, pct]])}
      {G.pattern === 'wired' && sliders([['lenses', 'Lenses per Square', 1, 8, 1, String], ['repeatX', 'Repeat Sideways', 0, 100, 1, pct], ['repeatY', 'Repeat Up and Down', 0, 100, 1, pct], ['wireWave', 'Wire Waviness', 0, 100, 1, pct], ['wireShine', 'Wire Shine', 0, 100, 1, pct]])}
      {G.pattern === 'rolled' && sliders([['pebbleBend', 'Pebble Bend', 0, 100, 1, pct], ['pebbleVary', 'Pebble Variation', 0, 100, 1, pct], ['sideShade', 'Dark Sides', 0, 100, 1, pct]])}
      {(G.pattern === 'mirror' || G.pattern === 'wired') && <>
        {slider('lineWidth', G.pattern === 'wired' ? 'Wire Thickness' : 'Joint Width', 0, 100, 1, pct)}
        <div className="swatches">{swatch('lineColor', G.pattern === 'wired' ? 'Wire Color' : 'Joint Color')}</div>
      </>}
      <button className="reset" onClick={() => newSeed('patternSeed')}>New Random Seed</button>
    </Fold>

    <Fold title="Refraction" open onReset={() => resetKeys(GLASS_SECTIONS.refraction)}>
      {sliders([['strength', 'Refraction Strength', 0, 100, 1, pct], ['dispX', 'Displacement X', -100, 100, 1, signed], ['dispY', 'Displacement Y', -100, 100, 1, signed],
        ['thickness', 'Glass Thickness', 0, 100, 1, pct], ['curvature', 'Lens Curvature', 0, 100, 1, pct], ['magnification', 'Magnification', 50, 200, 1, pct],
        ['noise', 'Distortion Noise', 0, 100, 1, pct], ['noiseScale', 'Noise Scale', 0, 100, 1, pct], ['edgeDistortion', 'Edge Distortion', 0, 100, 1, pct],
        ['chroma', 'Chromatic Aberration', 0, 100, 1, pct], ['mix', 'Effect Mix', 0, 100, 1, pct]])}
    </Fold>

    <Fold title="Material" onReset={() => resetKeys(GLASS_SECTIONS.material)}>
      <Buttons label="Material" value={G.material} onChange={(v) => setMany({ material: v, ...MATERIALS[v] })} options={[['clear', 'Clear'], ['frosted', 'Frosted'], ['rough', 'Rough'], ['etched', 'Etched'], ['vintage', 'Vintage'], ['ice', 'Ice']]} />
      {sliders([['roughness', 'Surface Roughness', 0, 100, 1, pct], ['frost', 'Frost Amount', 0, 100, 1, pct], ['frostScale', 'Frost Scale', 0, 100, 1, pct], ['blur', 'Blur Radius', 0, 100, 1, pct],
        ['diffusion', 'Diffusion', 0, 100, 1, pct], ['bevel', 'Edge Bevel', 0, 100, 1, pct], ['edgeHighlight', 'Edge Highlight', 0, 100, 1, pct], ['shadow', 'Shadow Strength', 0, 100, 1, pct],
        ['specular', 'Specular Intensity', 0, 100, 1, pct], ['lightAngle', 'Light Angle', 0, 360, 1, deg], ['lightPower', 'Light Intensity', 0, 200, 1, pct]])}
      <div className="swatches">{swatch('tint', 'Glass Tint')}</div>
      {slider('tintOpacity', 'Tint Opacity', 0, 100, 1, pct)}
    </Fold>

    <Fold title="Grain & Texture" onReset={() => resetKeys(GLASS_SECTIONS.grain)}>
      <Buttons label="Grain Type" value={G.grainType} onChange={(v) => set('grainType', v)} options={[['fine', 'Fine'], ['film', 'Film'], ['coarse', 'Coarse'], ['photocopy', 'Photocopy'], ['stipple', 'Stipple'], ['mono', 'Mono Noise']]} />
      {sliders([['grainAmount', 'Grain Amount', 0, 100, 1, pct], ['grainSize', 'Grain Size', 0.5, 6, 0.1, (v) => `${v.toFixed(1)} px`], ['grainContrast', 'Grain Contrast', 0, 100, 1, pct], ['grainDensity', 'Grain Density', 0, 100, 1, pct],
        ['grainSoftness', 'Grain Softness', 0, 100, 1, pct], ['grainHigh', 'Highlight Grain', 0, 100, 1, pct], ['grainShadow', 'Shadow Grain', 0, 100, 1, pct], ['textureOpacity', 'Texture Opacity', 0, 100, 1, pct]])}
      <Buttons label="Blend Mode" value={G.grainBlend} onChange={(v) => set('grainBlend', v)} options={[['normal', 'Normal'], ['multiply', 'Multiply'], ['screen', 'Screen'], ['overlay', 'Overlay'], ['softlight', 'Soft Light']]} />
      {check('grainAnimated', 'Animated Grain', G.grainAnimated, (v) => set('grainAnimated', v))}
      <p className="hint">{G.grainAnimated ? 'Grain changes 24 times a second on videos and animated stills.' : 'Grain stays fixed to the frame, so video playback does not flicker.'}</p>
      <button className="reset" onClick={() => newSeed('grainSeed')}>New Grain Seed</button>
    </Fold>

    <Fold title="Color" onReset={() => resetKeys(GLASS_SECTIONS.color)} resetLabel="Reset Color">
      <Buttons label="Color Mode" value={G.colorMode} onChange={(v) => set('colorMode', v)} options={[['original', 'Original'], ['grayscale', 'Grayscale'], ['mono', 'Monochrome'], ['duotone', 'Duotone'], ['tritone', 'Tritone'], ['gradient', 'Gradient Map']]} />
      <button className="reset" onClick={() => setMany({ colorMode: 'tritone', triShadow: '#031a1a', triMid: '#159a96', triHigh: '#e5ffff', contrast: 30, colorMix: 100 })}>Apply CYAN GLASS Colors</button>
      {G.colorMode === 'mono' && <div className="swatches">{swatch('monoColor', 'Base Color')}</div>}
      {G.colorMode === 'duotone' && <div className="swatches">{swatch('duoShadow', 'Shadows')}{swatch('duoHigh', 'Highlights')}</div>}
      {G.colorMode === 'tritone' && <div className="swatches three">{swatch('triShadow', 'Shadows')}{swatch('triMid', 'Midtones')}{swatch('triHigh', 'Highlights')}</div>}
      {G.colorMode === 'gradient' && <><GradientEditor G={G} set={set} />{slider('gradientStrength', 'Gradient Strength', 0, 100, 1, pct)}</>}
      {sliders([['brightness', 'Brightness', -100, 100, 1, signed], ['contrast', 'Contrast', -100, 100, 1, signed], ['exposure', 'Exposure', -100, 100, 1, signed], ['gamma', 'Gamma', 0.4, 2.5, 0.05, (v) => v.toFixed(2)],
        ['saturation', 'Saturation', -100, 100, 1, signed], ['hue', 'Hue Rotation', -180, 180, 1, deg], ['temperature', 'Temperature', -100, 100, 1, signed],
        ['blackPoint', 'Black Point', 0, 254, 1, String], ['whitePoint', 'White Point', 1, 255, 1, String], ['colorMix', 'Color Mix', 0, 100, 1, pct]])}
    </Fold>

    <Fold title="Motion" open={G.glassMotion !== 'none'} onReset={() => resetKeys(GLASS_SECTIONS.motion)}>
      <Buttons label="Motion" value={G.glassMotion} onChange={(v) => set('glassMotion', v)} options={[['none', 'None'], ['drift', 'Glass Drift'], ['wave', 'Refraction Wave'], ['liquid', 'Liquid Glass'], ['breathing', 'Breathing'], ['rotate', 'Rotating Grid'], ['scan', 'Glass Scan']]} />
      {!isVideo && ['mirror', 'wired', 'rolled'].includes(G.pattern) && ['drift', 'rotate'].includes(G.glassMotion) && <p className="hint">This glass sways and returns, so its loop closes.</p>}
      {isVideo && <p className="hint">Motion animates still images. With a video the glass stays still over the clip.</p>}
      {!isVideo && G.glassMotion !== 'none' && <>
        {sliders([['motionAmount', 'Motion Amount', 0, 100, 1, pct], ['speed', 'Speed', 1, 4, 1, (v) => `${v}× per loop`], ['direction', 'Direction', 0, 360, 5, deg], ['waveFreq', 'Wave Frequency', 1, 12, 1, String],
          ['motionScale', 'Motion Scale', 0, 100, 1, pct], ['phase', 'Phase', 0, 100, 1, pct], ['rotationSpeed', 'Rotation Speed', 1, 8, 1, (v) => `${v * 90}° per loop`], ['turbulence', 'Turbulence', 0, 100, 1, pct], ['loopDur', 'Duration', 1, 15, 0.5, (v) => `${v.toFixed(1)} s`]])}
        <Buttons label="Easing" cols={4} value={G.easing} onChange={(v) => set('easing', v)} options={[['linear', 'Linear'], ['in', 'Ease In'], ['out', 'Ease Out'], ['inout', 'In-Out']]} />
        <Buttons label="Loop" cols={2} value={G.loopOut} onChange={(v) => set('loopOut', v)} options={[['seamless', 'Seamless Loop'], ['pingpong', 'Ping-Pong'], ['cycle', 'Cycle'], ['once', 'Play Once']]} />
        <p className="hint">{{ seamless: 'Every motion is periodic, so the last frame flows into the first.', pingpong: 'Plays forward, then back.', cycle: 'Restarts each loop.', once: 'Plays one time and holds.' }[G.loopOut]}</p>
        <button className="reset" onClick={() => newSeed('motionSeed')}>New Motion Seed</button>
      </>}
    </Fold>
    <button className="reset" onClick={resetAll}>Reset All Textured Glass</button>
  </>;
}

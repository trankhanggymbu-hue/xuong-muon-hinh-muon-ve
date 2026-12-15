// Settings for BRICK MOSAIC, in collapsible sections that each reset on their own.
import { useState } from 'react';
import { CLASSIC, MATERIALS, extractColors, rgbHex, hexRgb } from './brick.js';

export const BRICK_DEFAULTS = {
  brickSize: 18, gap: 6, radius: 10, depth: 60, studSize: 58, studHeight: 55, studDensity: 70, bevel: 50, seed: 1, brickType: 'mixedflat',
  colorMode: 'original', paletteSize: 12, lockPalette: false, lockedPalette: null, extractCount: 8, extracted: [], tolerance: 35,
  custom: ['#c91a09', '#f2cd37', '#0055bf', '#237841', '#f4f4f4', '#1b2a34'].map((hex) => ({ hex, locked: false })),
  duoShadow: '#1b2a6b', duoHigh: '#ffd27a', monoBase: '#d0302b', monoLevels: 6,
  brightness: 0, contrast: 0, saturation: 0, hue: 0, temperature: 0, gamma: 1, variation: 8, strength: 100,
  material: 'classic', lightAngle: 135, elevation: 45, lightPower: 100, ambient: 40, shadow: 60, softness: 50, ao: 50, gloss: 45, spec: 50, grain: 15,
  bgMode: 'solid', bgColor: '#2f6fe0', maskMode: 'alpha', keyColor: '#ffffff', keyTol: 25, keyInvert: false,
  scatter: 0, scatterDist: 3, scatterDensity: 50, fragment: 0, missing: 0, scatterSeed: 1,
  motion: 'none', motionAmt: 60, speed: 1, direction: 270, delay: 0, stagger: 60, randomness: 30, waveFreq: 2, rotation: 100,
  loopDur: 4, loopOut: 'pingpong', easing: 'inout', motionOrigin: { x: 0.5, y: 0.5 },
};
export const SECTIONS = {
  bricks: ['brickSize', 'gap', 'radius', 'depth', 'studSize', 'studHeight', 'studDensity', 'bevel', 'seed', 'brickType'],
  mode: ['colorMode', 'paletteSize', 'lockPalette', 'lockedPalette', 'extractCount', 'extracted', 'tolerance', 'custom', 'duoShadow', 'duoHigh', 'monoBase', 'monoLevels'],
  adjust: ['brightness', 'contrast', 'saturation', 'hue', 'temperature', 'gamma', 'variation', 'strength'],
  light: ['material', 'lightAngle', 'elevation', 'lightPower', 'ambient', 'shadow', 'softness', 'ao', 'gloss', 'spec', 'grain'],
  ground: ['bgMode', 'bgColor', 'maskMode', 'keyColor', 'keyTol', 'keyInvert', 'scatter', 'scatterDist', 'scatterDensity', 'fragment', 'missing', 'scatterSeed'],
  motion: ['motion', 'motionAmt', 'speed', 'direction', 'delay', 'stagger', 'randomness', 'waveFreq', 'rotation', 'loopDur', 'loopOut', 'easing', 'motionOrigin'],
};

const pct = (v) => `${v}%`, deg = (v) => `${v}°`, signed = (v) => (v > 0 ? `+${v}` : `${v}`);
const STORE = 'xuong.brick.palettes';
const loadSaved = () => { try { return JSON.parse(localStorage.getItem(STORE) || '[]'); } catch { return []; } };
const storeSaved = (list) => { try { localStorage.setItem(STORE, JSON.stringify(list)); return true; } catch { return false; } };
const validHex = (v) => /^#?[0-9a-f]{6}$/i.test(v.trim());
const normHex = (v) => `#${v.trim().replace('#', '').toLowerCase()}`;

function Fold({ title, open, onReset, resetLabel = 'Reset', children }) {
  return (
    <details className="fold" open={open}>
      <summary>{title}</summary>
      <div className="fold-body">
        {children}
        <button className="reset" onClick={onReset}>{resetLabel}</button>
      </div>
    </details>
  );
}

function Buttons({ label, options, value, onChange, cols = 3 }) {
  return <div className="opt"><span>{label}</span><div className="sizes" style={{ gridTemplateColumns: `repeat(${cols},minmax(0,1fr))` }} role="group" aria-label={label}>
    {options.map(([v, t]) => <button key={v} aria-pressed={value === v} onClick={() => onChange(v)}>{t}</button>)}
  </div></div>;
}

function HexField({ value, onCommit, disabled, label }) {
  const [draft, setDraft] = useState(null);
  const done = () => { if (draft !== null && validHex(draft)) onCommit(normHex(draft)); setDraft(null); };
  return <input className="text num hex" aria-label={label} value={draft ?? value} disabled={disabled} spellCheck="false"
    onChange={(e) => setDraft(e.target.value.slice(0, 7))} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') done(); }} />;
}

const Chips = ({ colors }) => <div className="chips">{colors.map((c, i) => <i key={i} style={{ background: c }} title={c} />)}</div>;

export function BrickPanel({ S, set, setMany, resetKeys, frame, isVideo, slider, check, swatch, guideToggle, picking, startPick, newSeed }) {
  const [saved, setSaved] = useState(loadSaved);
  const [name, setName] = useState('');
  const [chosen, setChosen] = useState('');
  const [note, setNote] = useState('');
  const sliders = (list) => list.map(([k, label, min, max, step, fmt]) => slider(k, label, min, max, step, fmt));
  const custom = S.custom || [];
  const editCustom = (i, patch) => set('custom', custom.map((e, j) => (j === i ? { ...e, ...patch } : e)));
  const moveCustom = (i, d) => { const j = i + d; if (j < 0 || j >= custom.length) return; const next = custom.slice(); [next[i], next[j]] = [next[j], next[i]]; set('custom', next); };
  const extract = () => {
    const f = frame();
    if (!f) return;
    set('extracted', extractColors(f, S, S.extractCount).map((hex) => ({ from: hex, to: hex })));
  };
  const lock = (on) => {
    const f = frame();
    setMany({ lockPalette: on, lockedPalette: on && f ? extractColors(f, S, S.paletteSize) : null });
  };
  const save = () => {
    const label = name.trim() || `Palette ${saved.length + 1}`, list = [...saved.filter((p) => p.name !== label), { name: label, colors: custom.map((e) => e.hex) }];
    setSaved(list); setName(''); setChosen(label);
    setNote(storeSaved(list) ? `Saved “${label}”.` : 'Saved for this visit only: this browser blocks storage.');
  };
  const still = !isVideo;

  return <>
    <Fold title="Brick Settings" open onReset={() => resetKeys(SECTIONS.bricks)}>
      <Buttons label="Brick Type" cols={2} value={S.brickType} onChange={(v) => set('brickType', v)} options={[['classic', 'Classic 1x1'], ['rect', 'Rectangular 1x2'], ['mixed', 'Mixed Bricks'], ['flat', 'Flat Tiles'], ['mixedflat', 'Studs + Flat Tiles']]} />
      {sliders([['brickSize', 'Brick Size', 4, 100, 1, (v) => `${v} px`], ['gap', 'Brick Gap', 0, 25, 1, pct], ['radius', 'Corner Radius', 0, 30, 1, pct], ['depth', 'Brick Depth', 0, 100, 1, pct],
        ['studSize', 'Stud Size', 10, 85, 1, pct], ['studHeight', 'Stud Height', 0, 100, 1, pct], ['studDensity', 'Stud Density', 0, 100, 1, pct], ['bevel', 'Bevel Strength', 0, 100, 1, pct]])}
      {S.brickType === 'flat' && <p className="hint">Flat Tiles have no studs, so Stud Density has no effect.</p>}
      <button className="reset" onClick={() => newSeed('seed')}>New Brick Layout</button>
    </Fold>

    <Fold title="Color Mode" open onReset={() => resetKeys(SECTIONS.mode)}>
      <Buttons label="Mode" cols={2} value={S.colorMode} onChange={(v) => set('colorMode', v)} options={[['original', 'Original Color'], ['limited', 'Limited Palette'], ['classic', 'Classic Bricks'], ['custom', 'Custom Palette'], ['extract', 'Extract Palette'], ['duotone', 'Duotone'], ['mono', 'Monochrome']]} />
      {S.colorMode === 'original' && <p className="hint">Each brick takes the average colour of the picture under it, with no palette.</p>}
      {S.colorMode === 'limited' && <>
        {slider('paletteSize', 'Colors', 2, 64, 1, String)}
        {check('lockPalette', isVideo ? 'Lock Palette for the Clip' : 'Lock Palette', S.lockPalette, lock)}
        <p className="hint">{S.lockPalette ? 'Locked to the colours of the frame shown when you locked it.' : isVideo ? 'Lock the palette to stop colours shifting between frames.' : 'Colours are picked from the image each time it changes.'}</p>
        {S.lockedPalette && <Chips colors={S.lockedPalette} />}
      </>}
      {S.colorMode === 'classic' && <Chips colors={CLASSIC} />}
      {S.colorMode === 'custom' && <>
        <ul className="palette">
          {custom.map((e, i) => <li key={i}>
            <input type="color" aria-label={`Colour ${i + 1}`} value={e.hex} disabled={e.locked} onChange={(ev) => editCustom(i, { hex: ev.target.value })} />
            <HexField label={`Colour ${i + 1} HEX`} value={e.hex} disabled={e.locked} onCommit={(hex) => editCustom(i, { hex })} />
            <button aria-label="Move up" onClick={() => moveCustom(i, -1)} disabled={i === 0}>↑</button>
            <button aria-label="Move down" onClick={() => moveCustom(i, 1)} disabled={i === custom.length - 1}>↓</button>
            <button aria-pressed={e.locked} onClick={() => editCustom(i, { locked: !e.locked })}>{e.locked ? 'Locked' : 'Lock'}</button>
            <button aria-label="Remove" onClick={() => set('custom', custom.filter((_, j) => j !== i))} disabled={e.locked || custom.length <= 1}>×</button>
          </li>)}
        </ul>
        <button className="reset" onClick={() => set('custom', [...custom, { hex: rgbHex(hexRgb(custom[custom.length - 1]?.hex || '#888888').map((v) => 255 - v)), locked: false }])} disabled={custom.length >= 64}>Add Color</button>
        <div className="pair save">
          <input className="text" aria-label="Palette name" placeholder="Palette name" value={name} onChange={(e) => setName(e.target.value)} />
          <button onClick={save}>Save Palette</button>
        </div>
        {saved.length > 0 && <div className="pair save">
          <select aria-label="Saved palettes" value={chosen} onChange={(e) => setChosen(e.target.value)}>
            <option value="">Saved palettes…</option>
            {saved.map((p) => <option key={p.name} value={p.name}>{p.name} ({p.colors.length})</option>)}
          </select>
          <div className="pair">
            <button disabled={!chosen} onClick={() => { const p = saved.find((x) => x.name === chosen); if (p) set('custom', p.colors.map((hex) => ({ hex, locked: false }))); }}>Load</button>
            <button disabled={!chosen} onClick={() => { const list = saved.filter((x) => x.name !== chosen); setSaved(list); storeSaved(list); setChosen(''); }}>Delete</button>
          </div>
        </div>}
        {note && <p className="hint">{note}</p>}
      </>}
      {S.colorMode === 'extract' && <>
        {slider('extractCount', 'Colors to Extract', 2, 24, 1, String)}
        <button className="reset main" onClick={extract}>Extract Palette</button>
        {S.extracted.length ? <>
          <p className="hint">Change a swatch to recolour only the bricks that matched it.</p>
          <ul className="palette">
            {S.extracted.map((e, i) => <li key={i}>
              <i className="was" style={{ background: e.from }} title={`Found ${e.from}`} />
              <span className="arrow">→</span>
              <input type="color" aria-label={`Replace ${e.from}`} value={e.to} onChange={(ev) => set('extracted', S.extracted.map((x, j) => (j === i ? { ...x, to: ev.target.value } : x)))} />
              <HexField label={`Replacement for ${e.from}`} value={e.to} onCommit={(to) => set('extracted', S.extracted.map((x, j) => (j === i ? { ...x, to } : x)))} />
              <button disabled={e.to === e.from} onClick={() => set('extracted', S.extracted.map((x, j) => (j === i ? { ...x, to: x.from } : x)))}>Undo</button>
            </li>)}
          </ul>
          {slider('tolerance', 'Color Tolerance', 0, 100, 1, pct)}
        </> : <p className="hint">Press Extract Palette to find the main colours of the picture.</p>}
      </>}
      {S.colorMode === 'duotone' && <div className="swatches">{swatch('duoShadow', 'Shadows')}{swatch('duoHigh', 'Highlights')}</div>}
      {S.colorMode === 'mono' && <>{<div className="swatches">{swatch('monoBase', 'Base Color')}</div>}{slider('monoLevels', 'Brightness Levels', 2, 16, 1, String)}</>}
    </Fold>

    <Fold title="Color Adjustments" onReset={() => resetKeys(SECTIONS.adjust)} resetLabel="Reset Color">
      {sliders([['brightness', 'Brightness', -100, 100, 1, signed], ['contrast', 'Contrast', -100, 100, 1, signed], ['saturation', 'Saturation', -100, 100, 1, signed], ['hue', 'Hue Rotation', -180, 180, 1, deg],
        ['temperature', 'Temperature', -100, 100, 1, signed], ['gamma', 'Gamma', 0.4, 2.5, 0.05, (v) => v.toFixed(2)], ['variation', 'Color Variation', 0, 100, 1, pct], ['strength', 'Palette Strength', 0, 100, 1, pct]])}
    </Fold>

    <Fold title="Material & Lighting" onReset={() => resetKeys(SECTIONS.light)}>
      <Buttons label="Material" value={S.material} onChange={(v) => setMany({ material: v, ...MATERIALS[v] })} options={[['classic', 'Classic'], ['matte', 'Matte'], ['glossy', 'Glossy']]} />
      {sliders([['lightAngle', 'Light Angle', 0, 360, 1, deg], ['elevation', 'Light Elevation', 5, 85, 1, deg], ['lightPower', 'Light Intensity', 0, 200, 1, pct], ['ambient', 'Ambient Light', 0, 90, 1, pct],
        ['shadow', 'Shadow Strength', 0, 100, 1, pct], ['softness', 'Shadow Softness', 0, 100, 1, pct], ['ao', 'Ambient Occlusion', 0, 100, 1, pct], ['gloss', 'Glossiness', 0, 100, 1, pct], ['spec', 'Specular Highlights', 0, 100, 1, pct], ['grain', 'Surface Grain', 0, 100, 1, pct]])}
    </Fold>

    <Fold title="Background & Scatter" onReset={() => resetKeys(SECTIONS.ground)}>
      <Buttons label="Background" cols={2} value={S.bgMode} onChange={(v) => set('bgMode', v)} options={[['image', 'Original Image'], ['solid', 'Solid Color'], ['transparent', 'Transparent PNG'], ['bricks', 'Brick Background']]} />
      {(S.bgMode === 'solid' || S.bgMode === 'bricks') && <div className="swatches">{swatch('bgColor', 'Background')}</div>}
      <Buttons label="Subject" value={S.maskMode} onChange={(v) => set('maskMode', v)} options={[['alpha', 'Image Alpha'], ['color', 'Color Select'], ['none', 'Whole Frame']]} />
      <p className="hint">{S.maskMode === 'alpha' ? 'Transparent parts of the file become background. Opaque photos are all subject; use Color Select to pick out their background.' : S.maskMode === 'color' ? 'Bricks matching the key colour become background, which keeps it clean.' : 'Every cell becomes a brick.'}</p>
      {S.maskMode === 'color' && <>
        <div className="swatches">{swatch('keyColor', 'Key Color')}<button aria-pressed={picking} onClick={startPick}>{picking ? 'Click the preview…' : 'Pick from Preview'}</button></div>
        {slider('keyTol', 'Key Tolerance', 0, 100, 1, pct)}
        {check('keyInvert', 'Invert Selection', S.keyInvert, (v) => set('keyInvert', v))}
      </>}
      {sliders([['scatter', 'Scatter Amount', 0, 100, 1, pct], ['scatterDist', 'Scatter Distance', 1, 12, 1, (v) => `${v} bricks`], ['scatterDensity', 'Scatter Density', 0, 100, 1, pct], ['fragment', 'Edge Fragmentation', 0, 100, 1, pct], ['missing', 'Missing Bricks', 0, 100, 1, pct]])}
      {(S.scatter || S.fragment || S.missing) ? <button className="reset" onClick={() => newSeed('scatterSeed')}>New Scatter Pattern</button> : null}
    </Fold>

    <Fold title="Motion" open={S.motion !== 'none'} onReset={() => resetKeys(SECTIONS.motion)}>
      <Buttons label="Motion" value={S.motion} onChange={(v) => set('motion', v)} options={[['none', 'None'], ['build', 'Build Up'], ['break', 'Break Apart'], ['wave', 'Wave'], ['flip', 'Flip'], ['floating', 'Floating']]} />
      {!still && <p className="hint">Motion animates still images. With a video, the bricks follow the clip.</p>}
      {still && S.motion !== 'none' && <>
        {sliders([['motionAmt', 'Motion Intensity', 0, 100, 1, pct], ['speed', 'Speed', 1, 4, 1, (v) => `${v}× per loop`], ['direction', 'Direction', 0, 360, 5, deg], ['delay', 'Delay', 0, 100, 1, pct],
          ['stagger', 'Stagger', 0, 100, 1, pct], ['randomness', 'Randomness', 0, 100, 1, pct], ['waveFreq', 'Wave Frequency', 1, 8, 1, String], ['rotation', 'Rotation Amount', 0, 100, 1, pct], ['loopDur', 'Duration', 1, 15, 0.5, (v) => `${v.toFixed(1)} s`]])}
        <Buttons label="Loop" cols={2} value={S.loopOut} onChange={(v) => set('loopOut', v)} options={[['cycle', 'Cycle'], ['pingpong', 'Ping-Pong'], ['seamless', 'Seamless Loop'], ['once', 'Play Once']]} />
        <p className="hint">{{ cycle: 'Restarts at the end of each loop, with a visible cut.', pingpong: 'Plays forward, then back, so it loops without a jump.', seamless: S.motion === 'wave' || S.motion === 'floating' ? 'Wave and Floating repeat exactly, so the loop has no seam.' : 'Build, Break and Flip loop seamlessly by returning, like Ping-Pong.', once: 'Plays one time and holds the last frame.' }[S.loopOut]}</p>
        <Buttons label="Easing" value={S.easing} onChange={(v) => set('easing', v)} options={[['linear', 'Linear'], ['inout', 'Ease In-Out'], ['out', 'Ease Out']]} />
        {(S.motion === 'build' || S.motion === 'break' || S.motion === 'flip') && <><p className="hint">Drag the target on the preview to move Motion Origin.</p>{guideToggle}</>}
      </>}
    </Fold>
  </>;
}

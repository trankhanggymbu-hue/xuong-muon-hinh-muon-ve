// Settings for Datamosh: looks, the kind of mosh, colour, grain and noise, motion.
import { useEffect, useRef, useState } from 'react';
import { DATAMOSH_DEFAULTS, DATAMOSH_LOOKS, DATAMOSH_SECTIONS } from './datamosh.js';
import { Fold, Buttons } from './glassPanel.jsx';
import { renderEffect } from './render.js';

const pct = (v) => `${Math.round(v)}%`, pxi = (v) => `${Math.round(v)} px`, signed = (v) => (v > 0 ? `+${v}` : `${v}`);

function LookCard({ name, values, frame, active, onPick }) {
  const ref = useRef(null);
  useEffect(() => {
    const f = frame();
    if (!f || !ref.current) return;
    const W = 120, H = Math.max(40, Math.round((W * f.h) / f.w));
    ref.current.width = W; ref.current.height = H;
    const t = setTimeout(() => { try { renderEffect(ref.current.getContext('2d'), W, H, f, 'datamosh', { ...DATAMOSH_DEFAULTS, ...values }, {}); } catch { /* a thumbnail is never worth an error */ } }, 30);
    return () => clearTimeout(t);
  }, [frame, values]);
  return <button className="preset-card" aria-pressed={active} onClick={onPick}><canvas ref={ref} aria-hidden="true" /><span>{name}</span></button>;
}

export function DatamoshPanel({ S, set, setMany, resetKeys, frame, isVideo, slider, check, swatch, srcKey }) {
  const sl = (list) => list.map(([k, label, min, max, step, fmt, dis]) => slider(k, label, min, max, step, fmt, dis));
  const getFrame = useRef(null); getFrame.current = frame;
  const stable = useRef(() => getFrame.current()).current;
  const [thumbs, setThumbs] = useState(0);
  useEffect(() => { setThumbs((n) => n + 1); }, [srcKey]);
  const duo = S.colorMode === 'duotone';

  return <>
    <Fold title="Presets" open>
      <div className="preset-grid">
        {DATAMOSH_LOOKS.map(([id, name, v]) => <LookCard key={id + thumbs} name={name} values={v} frame={stable} active={S.look === id} onPick={() => setMany(structuredClone(v))} />)}
      </div>
    </Fold>

    <Fold title="Mosh" open onReset={() => resetKeys(DATAMOSH_SECTIONS.mosh)}>
      <Buttons label="Kind" cols={2} value={S.mode} onChange={(v) => set('mode', v)} options={[['fragment', 'Fragment Tear'], ['slip', 'Slip'], ['melt', 'Melt'], ['block', 'Macroblock']]} />
      {sl([['amount', 'Amount', 0, 100, 1, pct]])}
      <Buttons label="Where" cols={3} value={S.focus} onChange={(v) => set('focus', v)} options={[['subject', 'On the Subject'], ['center', 'Centre'], ['all', 'Everywhere']]} />
      {S.mode === 'fragment' && sl([['fragH', 'Fragment Height', 1, 40, 1, pxi], ['fragLen', 'Fragment Length', 4, 200, 1, pxi], ['shift', 'Shift Distance', 0, 100, 1, pct]])}
      {S.mode === 'slip' && sl([['sliceH', 'Band Height', 6, 300, 1, pxi], ['density', 'Band Density', 0, 100, 1, pct]])}
      {S.mode === 'melt' && <>
        {sl([['meltLen', 'Melt Length', 0, 100, 1, pct]])}
        <Buttons label="Melt Direction" cols={3} value={S.meltDir} onChange={(v) => set('meltDir', v)} options={[['right', 'Right'], ['left', 'Left'], ['both', 'Both']]} />
        {sl([['bleed', 'Color Bleed', 0, 100, 1, pct], ['wobble', 'Streakiness', 0, 100, 1, pct]])}
      </>}
      {S.mode === 'block' && sl([['blockSize', 'Block Size', 4, 64, 1, pxi], ['repeat', 'Misplaced Blocks', 0, 100, 1, pct], ['rainbow', 'Rainbow Bars', 0, 100, 1, pct], ['blackBlocks', 'Black Blocks', 0, 100, 1, pct]])}
      <button className="reset" onClick={() => set('seed', 1 + Math.floor(Math.random() * 99999))}>New Random Pattern</button>
      <p className="hint">On the Subject keeps the damage on whatever stands out from the frame's edges, like a face against a plain background.</p>
    </Fold>

    <Fold title="Color" open={duo} onReset={() => resetKeys(DATAMOSH_SECTIONS.color)}>
      <Buttons label="Color Mode" cols={2} value={S.colorMode} onChange={(v) => set('colorMode', v)} options={[['original', 'Original Colors'], ['duotone', 'Duotone']]} />
      {duo && <><div className="swatches">{swatch('dark', 'Shadows')}{swatch('light', 'Highlights')}</div>{sl([['duoMix', 'Duotone Strength', 0, 100, 1, pct]])}</>}
      {sl([['hue', 'Hue Shift', -180, 180, 1, (v) => `${v}°`], ['saturation', 'Saturation', -100, 100, 1, signed], ['contrast', 'Contrast', -100, 100, 1, signed], ['brightness', 'Brightness', -100, 100, 1, signed], ['rgbSplit', 'RGB Split', 0, 30, 0.5, (v) => `${(+v).toFixed(1)} px`]])}
    </Fold>

    <Fold title="Export" open={S.transparent}>
      {check('dm-transparent', 'Transparent PNG Background', S.transparent, (v) => set('transparent', v))}
      <p className="hint">For a picture with a see-through background, like a cut-out person: the see-through parts move with the damage and stay see-through in PNG. Black blocks and rainbow bars stay solid.</p>
    </Fold>

    <Fold title="Grain and Noise" open onReset={() => resetKeys(DATAMOSH_SECTIONS.grain)}>
      {sl([['grain', 'Grain', 0, 100, 1, pct], ['grainSize', 'Grain Size', 0.5, 5, 0.1, (v) => `${(+v).toFixed(1)} px`], ['colorNoise', 'Color Noise', 0, 100, 1, pct], ['dust', 'Dust and Dropouts', 0, 100, 1, pct]])}
    </Fold>

    <Fold title="Motion" open={S.animate} onReset={() => resetKeys(DATAMOSH_SECTIONS.motion)}>
      {check('dm-animate', 'Animate', S.animate, (v) => set('animate', v))}
      {(S.animate || isVideo) && sl([['rate', 'Changes per Second', 1, 30, 1, String]])}
      {S.animate && !isVideo && sl([['loopDur', 'Loop Length', 1, 12, 0.5, (v) => `${(+v).toFixed(1)} s`]])}
      <p className="hint">{isVideo ? 'On a video the damage changes with the clip.' : 'The damage reshuffles several times a second and grain moves. The loop closes seamlessly.'}</p>
    </Fold>
    <button className="reset" onClick={() => setMany(structuredClone(DATAMOSH_DEFAULTS))}>Reset All Datamosh</button>
  </>;
}

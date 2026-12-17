// Settings for Thermal Vision: looks, heat, palette, detection boxes, motion.
import { useEffect, useRef, useState } from 'react';
import { THERMAL_DEFAULTS, THERMAL_LOOKS, THERMAL_SECTIONS, PALETTES } from './thermal.js';
import { Fold, Buttons, GradientEditor } from './glassPanel.jsx';
import { renderEffect } from './render.js';

const pct = (v) => `${Math.round(v)}%`, deg = (v) => `${Math.round(v)}°`, px = (v) => `${(+v).toFixed(1)} px`, pxi = (v) => `${Math.round(v)} px`;

function LookCard({ name, values, frame, active, onPick }) {
  const ref = useRef(null);
  useEffect(() => {
    const f = frame();
    if (!f || !ref.current) return;
    const W = 120, H = Math.max(40, Math.round((W * f.h) / f.w));
    ref.current.width = W; ref.current.height = H;
    const t = setTimeout(() => { try { renderEffect(ref.current.getContext('2d'), W, H, f, 'thermal', { ...THERMAL_DEFAULTS, ...values, scanLines: 0 }, {}); } catch { /* a thumbnail is never worth an error */ } }, 30);
    return () => clearTimeout(t);
  }, [frame, values]);
  return <button className="preset-card" aria-pressed={active} onClick={onPick}><canvas ref={ref} aria-hidden="true" /><span>{name}</span></button>;
}

export function ThermalPanel({ S, set, setMany, resetKeys, frame, isVideo, slider, check, swatch, srcKey }) {
  const sl = (list) => list.map(([k, label, min, max, step, fmt, dis]) => slider(k, label, min, max, step, fmt, dis));
  const getFrame = useRef(null); getFrame.current = frame;
  const stable = useRef(() => getFrame.current()).current;
  const [thumbs, setThumbs] = useState(0);
  useEffect(() => { setThumbs((n) => n + 1); }, [srcKey]);
  const active = THERMAL_LOOKS.find(([, , v]) => v.palette === S.palette && v.boxes === S.boxes)?.[0];
  return <>
    <Fold title="Presets" open>
      <div className="preset-grid">
        {THERMAL_LOOKS.map(([id, name, v]) => <LookCard key={id + thumbs} name={name} values={v} frame={stable} active={active === id} onPick={() => setMany(structuredClone(v))} />)}
      </div>
      <p className="hint">Heat is read from the picture. On an ordinary photo, choose which tones count as hot under Heat Source.</p>
    </Fold>

    <Fold title="Heat" open onReset={() => resetKeys(THERMAL_SECTIONS.heat)}>
      <Buttons label="Heat Source" cols={2} value={S.heatSource} onChange={(v) => set('heatSource', v)} options={[['bright', 'Bright Is Hot'], ['dark', 'Dark Is Hot'], ['mid', 'Mid-tones Hot'], ['local', 'Subjects (Contrast)']]} />
      {sl([['coldPoint', 'Cold Point', 0, 95, 1, pct], ['hotPoint', 'Hot Point', 5, 100, 1, pct], ['contrast', 'Contrast', -100, 100, 1, (v) => (v > 0 ? `+${v}` : `${v}`)],
        ['smoothing', 'Smoothing', 0, 100, 1, pct], ['halo', 'Heat Halo', 0, 100, 1, pct], ['haloRadius', 'Halo Radius', 2, 150, 1, pxi, !S.halo],
        ['grain', 'Sensor Grain', 0, 100, 1, pct], ['grainSize', 'Grain Size', 0.5, 5, 0.1, px, !S.grain], ['posterize', 'Heat Bands', 0, 16, 1, (v) => (v > 1 ? `${v} bands` : 'Smooth')], ['filmGrain', 'Film Grain', 0, 100, 1, pct]])}
    </Fold>

    <Fold title="Palette" onReset={() => resetKeys(THERMAL_SECTIONS.palette)}>
      <Buttons label="Thermal Palette" value={S.palette} onChange={(v) => setMany({ palette: v, stops: PALETTES[v].map(([pos, color]) => ({ pos, color })) })}
        options={[['crowd', 'Crowd'], ['ironbow', 'Ironbow'], ['rainbow', 'Rainbow'], ['whitehot', 'White Hot'], ['night', 'Night Vision'], ['arctic', 'Arctic']]} />
      {check('t-reverse', 'Reverse Palette', S.reverse, (v) => set('reverse', v))}
      <GradientEditor G={S} set={set} />
      <p className="hint">Drag the stops to edit the palette; click the bar to add a stop.</p>
    </Fold>

    <Fold title="Detection Boxes" open={S.boxes} onReset={() => resetKeys(THERMAL_SECTIONS.boxes)}>
      {check('t-boxes', 'Show Boxes', S.boxes, (v) => set('boxes', v))}
      {sl([['boxThreshold', 'Sensitivity (Heat Level)', 20, 98, 1, pct, !S.boxes], ['boxMin', 'Minimum Size', 0, 50, 1, (v) => `${(v / 10).toFixed(1)}% of frame`, !S.boxes], ['boxMax', 'Maximum Boxes', 1, 20, 1, String, !S.boxes],
        ['boxPad', 'Padding', 0, 40, 1, pct, !S.boxes], ['boxWidth', 'Line Width', 0.5, 6, 0.1, px, !S.boxes], ['boxGlow', 'Glow', 0, 100, 1, pct, !S.boxes]])}
      {check('t-labels', 'Labels', S.labels, (v) => set('labels', v))}
      {S.labels && <div><label htmlFor="t-labelText">Label Text</label><input id="t-labelText" className="text num" maxLength={16} value={S.labelText} spellCheck="false" onChange={(e) => set('labelText', e.target.value.toUpperCase())} /></div>}
      <div className="swatches">{swatch('boxColor', 'Box Color')}{swatch('scanColor', 'Scan Line Color')}</div>
      {sl([['scanLines', 'Scan Lines', 0, 6, 1, String], ['scanAngle', 'Scan Angle', -80, 80, 1, deg, !S.scanLines]])}
      <p className="hint">Boxes follow the hottest areas above the sensitivity, largest first. Lower the sensitivity to box more of the picture.</p>
    </Fold>

    <Fold title="Motion" open={S.animate}>
      {check('t-animate', 'Animate', S.animate, (v) => set('animate', v))}
      {isVideo && <p className="hint">On a video, grain refreshes with the clip.</p>}
      {S.animate && sl([['loopDur', 'Loop Length', 1, 12, 0.5, (v) => `${(+v).toFixed(1)} s`], ['flicker', 'Flicker and Jitter', 0, 100, 1, pct]])}
      {S.animate && <p className="hint">Sensor grain refreshes, heat flickers and boxes drift slightly. The loop closes seamlessly.</p>}
    </Fold>
    <button className="reset" onClick={() => setMany(structuredClone(THERMAL_DEFAULTS))}>Reset All Thermal Vision</button>
  </>;
}

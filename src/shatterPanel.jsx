// Settings for Shatter: looks, subject, shards, streaks, background, extras, colour, grain, motion.
import { useEffect, useRef, useState } from 'react';
import { SHATTER_DEFAULTS, SHATTER_LOOKS, SHATTER_SECTIONS } from './shatter.js';
import { Fold, Buttons } from './glassPanel.jsx';
import { renderEffect } from './render.js';

const pct = (v) => `${Math.round(v)}%`, pxi = (v) => `${Math.round(v)} px`, signed = (v) => (v > 0 ? `+${v}` : `${v}`), px1 = (v) => `${(+v).toFixed(1)} px`;

function LookCard({ name, values, frame, active, onPick }) {
  const ref = useRef(null);
  useEffect(() => {
    const f = frame();
    if (!f || !ref.current) return;
    const W = 120, H = Math.max(40, Math.round((W * f.h) / f.w));
    ref.current.width = W; ref.current.height = H;
    const t = setTimeout(() => { try { renderEffect(ref.current.getContext('2d'), W, H, f, 'shatter', { ...SHATTER_DEFAULTS, ...values }, {}); } catch { /* a thumbnail is never worth an error */ } }, 30);
    return () => clearTimeout(t);
  }, [frame, values]);
  return <button className="preset-card" aria-pressed={active} onClick={onPick}><canvas ref={ref} aria-hidden="true" /><span>{name}</span></button>;
}

export function ShatterPanel({ S, set, setMany, resetKeys, frame, isVideo, slider, check, swatch, srcKey }) {
  const sl = (list) => list.map(([k, label, min, max, step, fmt, dis]) => slider(k, label, min, max, step, fmt, dis));
  const getFrame = useRef(null); getFrame.current = frame;
  const stable = useRef(() => getFrame.current()).current;
  const [thumbs, setThumbs] = useState(0);
  useEffect(() => { setThumbs((n) => n + 1); }, [srcKey]);
  const liquid = S.bg === 'liquid';

  return <>
    <Fold title="Presets" open>
      <div className="preset-grid">
        {SHATTER_LOOKS.map(([id, name, v]) => <LookCard key={id + thumbs} name={name} values={v} frame={stable} active={S.look === id} onPick={() => setMany(structuredClone(v))} />)}
      </div>
    </Fold>

    <Fold title="Subject" onReset={() => resetKeys(SHATTER_SECTIONS.subject)}>
      <Buttons label="Find the Subject" cols={2} value={S.focus} onChange={(v) => set('focus', v)} options={[['subject', 'What Stands Out'], ['center', 'Centre of the Frame']]} />
      {sl([['grow', 'Subject Size', -100, 100, 1, signed]])}
      {check('sh-showMask', 'Show Subject (preview only)', S.showMask, (v) => set('showMask', v))}
      <p className="hint">The subject is guessed from what differs from the background. If it spills onto a busy background, choose Centre of the Frame.</p>
    </Fold>

    <Fold title="Shards" open onReset={() => resetKeys(SHATTER_SECTIONS.shards)}>
      <Buttons label="Where" cols={3} value={S.where} onChange={(v) => set('where', v)} options={[['subject', 'On the Subject'], ['edge', 'Around the Edge'], ['all', 'Everywhere']]} />
      <Buttons label="Direction" cols={2} value={S.dirMode} onChange={(v) => set('dirMode', v)} options={[['angle', 'One Direction'], ['outward', 'Outward']]} />
      {sl([
        ['angle', 'Angle', -180, 180, 1, (v) => `${v}°`, S.dirMode === 'outward'],
        ['lean', 'Lean to One Side', 0, 100, 1, pct], ['shards', 'Shards', 0, 100, 1, pct], ['shardSize', 'Shard Size', 10, 200, 1, pxi], ['stretch', 'Stretch', 0, 100, 1, pct],
        ['scatter', 'Scatter Distance', 0, 100, 1, pct], ['spread', 'Spread', 0, 100, 1, pct], ['debris', 'Small Debris', 0, 100, 1, pct],
        ['gaps', 'Missing Pieces', 0, 100, 1, pct], ['edgeGlow', 'Edge Glow', 0, 100, 1, pct], ['sheen', 'Glass Sheen', 0, 100, 1, pct], ['prism', 'Prism Split', 0, 20, 0.5, px1],
      ])}
      <button className="reset" onClick={() => set('seed', 1 + Math.floor(Math.random() * 99999))}>New Random Pattern</button>
    </Fold>

    <Fold title="Rainbow Streaks" open onReset={() => resetKeys(SHATTER_SECTIONS.streaks)}>
      {sl([['streaks', 'Streaks', 0, 100, 1, pct], ['streakLen', 'Length', 0, 100, 1, pct], ['streakH', 'Thickness', 1, 30, 1, pxi], ['rainbow', 'Rainbow Color', 0, 100, 1, pct]])}
    </Fold>

    <Fold title="Background" open onReset={() => resetKeys(SHATTER_SECTIONS.bg)}>
      <Buttons label="Background" cols={3} value={S.bg} onChange={(v) => set('bg', v)} options={[['keep', 'Keep'], ['darken', 'Darken'], ['liquid', 'Liquid Chrome']]} />
      {S.bg !== 'keep' && sl([['bgKeep', 'Original Shows Through', 0, 100, 1, pct]])}
      {liquid && <>
        <div className="swatches">{swatch('liq1', 'Color 1')}{swatch('liq2', 'Color 2')}{swatch('liq3', 'Color 3')}{swatch('liqDark', 'Dark')}</div>
        {sl([['liqScale', 'Swirl Size', 0, 100, 1, pct], ['liqBands', 'Ripples', 0, 100, 1, pct], ['liqGloss', 'Gloss', 0, 100, 1, pct]])}
      </>}
    </Fold>

    <Fold title="Blocks, Frames and Scanlines" open onReset={() => resetKeys(SHATTER_SECTIONS.extras)}>
      {sl([['pixBlocks', 'Pixel Blocks', 0, 100, 1, pct], ['pixSize', 'Block Size', 4, 60, 1, pxi, !S.pixBlocks],
        ['frames', 'Frames and Lines', 0, 100, 1, pct], ['hudText', 'Readout Text', 0, 100, 1, pct],
        ['scan', 'Scanlines', 0, 100, 1, pct], ['scanGap', 'Scanline Spacing', 2, 16, 0.5, px1, !S.scan]])}
    </Fold>

    <Fold title="Color" onReset={() => resetKeys(SHATTER_SECTIONS.color)}>
      <Buttons label="Color Mode" cols={3} value={S.colorMode} onChange={(v) => set('colorMode', v)} options={[['original', 'Original'], ['tint', 'Tint'], ['duotone', 'Duotone']]} />
      {S.colorMode === 'tint' && <><div className="swatches">{swatch('tint', 'Tint')}</div>{sl([['tintAmt', 'Tint Strength', 0, 100, 1, pct]])}</>}
      {S.colorMode === 'duotone' && <><div className="swatches">{swatch('dark', 'Shadows')}{swatch('light', 'Highlights')}</div>{sl([['duoMix', 'Duotone Strength', 0, 100, 1, pct]])}</>}
      {sl([['hue', 'Hue Shift', -180, 180, 1, (v) => `${v}°`], ['saturation', 'Saturation', -100, 100, 1, signed], ['contrast', 'Contrast', -100, 100, 1, signed], ['brightness', 'Brightness', -100, 100, 1, signed], ['rgbSplit', 'RGB Split', 0, 30, 0.5, px1]])}
    </Fold>

    <Fold title="Export" open={S.transparent}>
      {check('sh-transparent', 'Transparent PNG Background', S.transparent, (v) => set('transparent', v))}
      <p className="hint">For a picture with a see-through background: the shards carry the see-through parts with them. Liquid Chrome fills the background, and streaks stay solid.</p>
    </Fold>

    <Fold title="Grain and Noise" onReset={() => resetKeys(SHATTER_SECTIONS.grain)}>
      {sl([['grain', 'Grain', 0, 100, 1, pct], ['grainSize', 'Grain Size', 0.5, 5, 0.1, px1], ['colorNoise', 'Color Noise', 0, 100, 1, pct], ['dust', 'Dust and Dropouts', 0, 100, 1, pct]])}
    </Fold>

    <Fold title="Motion" open={S.animate} onReset={() => resetKeys(SHATTER_SECTIONS.motion)}>
      {check('sh-animate', 'Animate', S.animate, (v) => set('animate', v))}
      {(S.animate || isVideo) && sl([['drift', 'Shard Drift', 0, 100, 1, pct], ['flow', 'Liquid Flow', 0, 100, 1, pct], ['rate', 'Streak Changes per Second', 1, 30, 1, String]])}
      {S.animate && !isVideo && sl([['loopDur', 'Loop Length', 1, 12, 0.5, (v) => `${(+v).toFixed(1)} s`]])}
      <p className="hint">Shards drift back and forth, the liquid flows and streaks reshuffle. The loop closes seamlessly.</p>
    </Fold>
    <button className="reset" onClick={() => setMany(structuredClone(SHATTER_DEFAULTS))}>Reset All Shatter</button>
  </>;
}

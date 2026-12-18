// Settings for Bitmap: looks, pixels and dithering, palette, tone, glow, motion.
import { useEffect, useRef, useState } from 'react';
import { BITMAP_DEFAULTS, BITMAP_LOOKS, BITMAP_SECTIONS, DITHERS } from './bitmap.js';
import { Fold, Buttons } from './glassPanel.jsx';
import { renderEffect } from './render.js';

const pct = (v) => `${Math.round(v)}%`, signed = (v) => (v > 0 ? `+${v}` : `${v}`);

function LookCard({ name, values, frame, active, onPick }) {
  const ref = useRef(null);
  useEffect(() => {
    const f = frame();
    if (!f || !ref.current) return;
    const W = 120, H = Math.max(40, Math.round((W * f.h) / f.w));
    ref.current.width = W; ref.current.height = H;
    // thumbnails are tiny, so their pixels are drawn larger to stay readable
    const t = setTimeout(() => { try { renderEffect(ref.current.getContext('2d'), W, H, f, 'bitmap', { ...BITMAP_DEFAULTS, ...values, pixelSize: Math.max(values.pixelSize, 24) }, {}); } catch { /* a thumbnail is never worth an error */ } }, 30);
    return () => clearTimeout(t);
  }, [frame, values]);
  return <button className="preset-card" aria-pressed={active} onClick={onPick}><canvas ref={ref} aria-hidden="true" /><span>{name}</span></button>;
}

export function BitmapPanel({ S, set, setMany, resetKeys, frame, isVideo, slider, check, swatch, srcKey }) {
  const sl = (list) => list.map(([k, label, min, max, step, fmt, dis]) => slider(k, label, min, max, step, fmt, dis));
  const getFrame = useRef(null); getFrame.current = frame;
  const stable = useRef(() => getFrame.current()).current;
  const [thumbs, setThumbs] = useState(0);
  useEffect(() => { setThumbs((n) => n + 1); }, [srcKey]);
  const pal = S.palette || [];
  const setPal = (p) => set('palette', p);
  const lum = (c) => { const v = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) || 0); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const byLum = [...pal].sort((a, b) => lum(a) - lum(b));

  return <>
    <Fold title="Presets" open>
      <div className="preset-grid">
        {BITMAP_LOOKS.map(([id, name, v]) => <LookCard key={id + thumbs} name={name} values={v} frame={stable} active={S.look === id} onPick={() => setMany(structuredClone(v))} />)}
      </div>
    </Fold>

    <Fold title="Pixels" open onReset={() => resetKeys(BITMAP_SECTIONS.pixels)}>
      {sl([['pixelSize', 'Pixel Size', 2, 40, 0.5, (v) => `${(+v).toFixed(1)} px`], ['gap', 'Gap Between Pixels', 0, 70, 1, pct]])}
      <Buttons label="Pixel Shape" cols={2} value={S.shape} onChange={(v) => set('shape', v)} options={[['square', 'Square'], ['round', 'Round']]} />
      <Buttons label="Dithering" cols={2} value={S.dither} onChange={(v) => set('dither', v)} options={DITHERS} />
      {sl([['detail', 'Edge Detail', 0, 100, 1, pct]])}
      <p className="hint">Bayer gives the regular checker pattern; Floyd–Steinberg and Atkinson give a finer, scattered look.</p>
    </Fold>

    <Fold title="Colors" open onReset={() => resetKeys(BITMAP_SECTIONS.color)}>
      <span className="label-line">Palette, darkest tone first ({pal.length} colors)</span>
      <div className="pal-list">
        {pal.map((c, i) => <div key={i} className="pal-item">
          <label className="swatch" htmlFor={`bm-pal-${i}`}><input id={`bm-pal-${i}`} type="color" value={c} onChange={(e) => setPal(pal.map((x, j) => (j === i ? e.target.value : x)))} /><span><b>Tone {i + 1}</b><small className="num">{c}</small></span></label>
          <button aria-label={`Remove tone ${i + 1}`} disabled={pal.length <= 2} onClick={() => setPal(pal.filter((_, j) => j !== i))}>×</button>
        </div>)}
      </div>
      <div className="row-btns">
        <button disabled={pal.length >= 8} onClick={() => setPal([...pal, pal[pal.length - 1]])}>Add Tone</button>
        <button onClick={() => setPal([...pal].reverse())}>Reverse Palette</button>
      </div>
      <div className="swatches">{swatch('bg', 'Background')}</div>
      <div className="row-btns">
        <button onClick={() => set('bg', byLum[0])}>Background = Darkest</button>
        <button onClick={() => set('bg', byLum[byLum.length - 1])}>Background = Lightest</button>
      </div>
      {check('bm-invert', 'Invert Tones', S.invert, (v) => set('invert', v))}
      {check('bm-transparent', 'Transparent PNG Background', S.transparent, (v) => set('transparent', v))}
      <p className="hint">Each tone is one flat color. More tones give smoother shading; two gives pure 1-bit. The background shows in the gaps between pixels.</p>
    </Fold>

    <Fold title="Tone" onReset={() => resetKeys(BITMAP_SECTIONS.tone)}>
      {sl([['brightness', 'Brightness', -100, 100, 1, signed], ['contrast', 'Contrast', -100, 100, 1, signed], ['gamma', 'Midtones', 0.3, 3, 0.05, (v) => (+v).toFixed(2)]])}
    </Fold>

    <Fold title="Glow" open={S.glow > 0} onReset={() => resetKeys(BITMAP_SECTIONS.glow)}>
      {sl([['glow', 'Glow', 0, 100, 1, pct], ['glowRadius', 'Glow Radius', 1, 80, 1, (v) => `${v} px`, !S.glow]])}
      {check('bm-glowColor', 'Glow in Its Own Color', S.glowColor, (v) => set('glowColor', v))}
      {S.glowColor && <div className="swatches">{swatch('glowTint', 'Glow Color')}</div>}
      <p className="hint">On a dark background pixels light up like a screen; on a light one the ink bleeds softly. The glow is left out of transparent PNGs.</p>
    </Fold>

    <Fold title="Motion" open={S.motion !== 'none'} onReset={() => resetKeys(BITMAP_SECTIONS.motion)}>
      <Buttons label="Motion" cols={2} value={S.motion} onChange={(v) => set('motion', v)} options={[['none', 'Still'], ['crawl', 'Pattern Crawl'], ['shimmer', 'Shimmer'], ['wave', 'Tone Wave'], ['pulse', 'Glow Pulse']]} />
      {S.motion !== 'none' && sl([['motionAmt', 'Motion Strength', 0, 100, 1, pct], ['loopDur', 'Loop Length', 1, 12, 0.5, (v) => `${(+v).toFixed(1)} s`]])}
      {S.motion === 'crawl' && !S.dither.startsWith('bayer') && <p className="hint">Pattern Crawl moves the Bayer pattern: choose a Bayer dithering to see it.</p>}
      {S.motion === 'pulse' && !S.glow && <p className="hint">Glow Pulse needs some Glow.</p>}
      {isVideo && <p className="hint">On a video, the motion runs with the clip.</p>}
    </Fold>
    <button className="reset" onClick={() => setMany(structuredClone(BITMAP_DEFAULTS))}>Reset All Bitmap</button>
  </>;
}

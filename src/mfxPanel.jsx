// Settings for Motion FX (motionfx.js): shared by Grain Field, the Distortion effects and
// Line Screen.
import { MFX_LOOKS, MFX_DEFAULTS } from './motionfx.js';
import { Fold, Buttons } from './glassPanel.jsx';

const pct = (v) => `${Math.round(v)}%`, pxi = (v) => `${Math.round(v)} px`;

export function MotionFXPanel({ M, setM, slider, check, swatch, isVideo, ownTimeline }) {
  const sl = (list) => list.map(([k, label, min, max, step, fmt, dis]) => slider(k, label, min, max, step, fmt, dis));
  const on = M.type !== 'none', tear = M.type === 'tear' || M.type === 'both', rain = M.type === 'rain' || M.type === 'both';
  return <Fold title="Motion FX" open={on} onReset={() => setM(structuredClone(MFX_DEFAULTS))} resetLabel="Reset Motion FX">
    <div className="sizes mfx-looks" role="group" aria-label="Motion FX">
      {MFX_LOOKS.map(([id, name, v]) => <button key={id} aria-pressed={M.type === v.type && (id === 'none' || M.look === id)} onClick={() => setM({ ...structuredClone(v), look: id })}>{name}</button>)}
    </div>
    <p className="hint">{!on ? 'Signal Tear stretches bands of the picture sideways in bursts; Digital Rain adds diagonal trails and falling dotted streaks.'
      : isVideo ? 'Runs with the video.' : ownTimeline ? 'Repeats within this effect’s own loop.' : 'Plays as a seamless loop. Press Play under the preview.'}</p>
    {on && <>
      <Buttons label="Motion" cols={3} value={M.type} onChange={(v) => setM({ type: v })} options={[['tear', 'Signal Tear'], ['rain', 'Digital Rain'], ['both', 'Both']]} />
      {sl([['amount', 'Strength', 0, 100, 1, pct], ...(ownTimeline || isVideo ? [] : [['loopDur', 'Loop Length', 1, 12, 0.5, (v) => `${(+v).toFixed(1)} s`]]), ['rate', 'Changes per Second', 2, 30, 1, (v) => `${v}`]])}
      {tear && <><h3 className="sub">Signal Tear</h3>
        {sl([['bandH', 'Band Height', 1, 60, 1, pxi], ['density', 'Band Density', 0, 100, 1, pct], ['streakLen', 'Stretch Length', 0, 100, 1, pct], ['shift', 'Sideways Shift', 0, 100, 1, pct], ['bursts', 'Bursts', 0, 100, 1, pct]])}
        <p className="hint">Bursts: 0 keeps the tearing steady; higher values make it flare up and calm down, like the reference.</p></>}
      {rain && <><h3 className="sub">Digital Rain</h3>
        {sl([['angle', 'Rain Angle', -70, 70, 1, (v) => `${v}°`], ['rainCount', 'Streaks', 0, 100, 1, pct], ['rainLen', 'Streak Length', 4, 160, 1, pxi], ['rainSpeed', 'Speed', 1, 6, 1, (v) => `${v}×`], ['trail', 'Trails on the Picture', 0, 100, 1, pct]])}</>}
      <h3 className="sub">Finish</h3>
      {sl([['block', 'Chunky Pixels', 0, 12, 1, (v) => (v > 1 ? `${v} px` : 'Off')], ['flicker', 'Pixel Flicker', 0, 100, 1, pct]])}
      {check('mfx-duotone', 'Two-Color Finish', M.duotone, (v) => setM({ duotone: v }))}
      {M.duotone && check('mfx-hard', 'Hard Pixels (Two Colors Only)', M.hard, (v) => setM({ hard: v }))}
      {M.duotone && <div className="swatches">{swatch('color', 'Light')}{swatch('dark', 'Dark')}</div>}
      <button className="reset" onClick={() => setM({ seed: 1 + Math.floor(Math.random() * 9999) })}>New Random Pattern</button>
    </>}
  </Fold>;
}

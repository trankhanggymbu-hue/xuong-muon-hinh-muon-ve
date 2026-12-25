// One settings panel for Pixel Stretch, VHS, Photocopy and Symbol Grid, described as data.
import { useEffect, useRef, useState } from 'react';
import { Fold, Buttons } from './glassPanel.jsx';
import { renderEffect } from './render.js';
import { BLENDS } from './finish.js';
import { STRETCH_DEFAULTS, STRETCH_LOOKS, stretchTimeline } from './stretch.js';
import { VHS_DEFAULTS, VHS_LOOKS, vhsTimeline } from './vhs.js';
import { COPIER_DEFAULTS, COPIER_LOOKS, copierTimeline } from './copier.js';
import { COLLAGE_DEFAULTS, COLLAGE_LOOKS, collageTimeline } from './collage.js';
import { LIQUID_DEFAULTS, LIQUID_LOOKS, liquidTimeline } from './liquid.js';
import { useBrushKeys } from './frostPanel.jsx';
import { SYMBOL_DEFAULTS, SYMBOL_LOOKS, SYMBOL_SETS, symbolsTimeline } from './symbols.js';

const pct = (v) => `${Math.round(v)}%`, signed = (v) => (v > 0 ? `+${v}` : `${v}`), px = (v) => `${+(+v).toFixed(1)} px`, deg = (v) => `${v}°`, sec = (v) => `${(+v).toFixed(1)} s`;
const p = (k, label, dis) => ['s', k, label, 0, 100, 1, pct, dis], sg = (k, label) => ['s', k, label, -100, 100, 1, signed];
const pick = (k, label, options, cols = 3) => ['b', k, label, options, cols];
const motion = (options, extra = []) => ['Motion', [pick('motion', 'Motion', [['none', 'Still'], ...options], 2), ...extra, ['when', (S) => S.motion !== 'none', [p('motionAmt', 'Motion Strength'), ['s', 'loopDur', 'Loop Length', 1, 12, 0.5, sec]]]]];
const seed = ['seed'];

export const COLLAGE_TOOLS = {
  pixel: { m: 1, label: 'Add Pixels', color: '#ffb020', text: 'Adding pixels: drag over what should be pixelated.' },
  photo: { m: -1, label: 'Keep Photo', color: '#ff3427', text: 'Keeping the photo: drag over what should stay untouched.' },
  fine: { m: 1, label: 'Fine Pixels', color: '#3ddc84', text: 'Painting fine pixels: drag over faces or hands to keep them readable.' },
  big: { m: -1, label: 'Big Pixels', color: '#4aa8ff', text: 'Painting big pixels: drag over what should lose detail.' },
};
export const FX_TOOLS = { collage: COLLAGE_TOOLS, liquid: {
  clear: { m: 1, label: 'Keep Clear', color: '#3ddc84', text: 'Keeping clear: drag over eyes, lips or anything that should stay readable.' },
  flow: { m: -1, label: 'Let It Run', color: '#ff3427', text: 'Letting the paint run: drag over what should melt.' },
} };
export const FX = {
  liquid: { name: 'Liquid Paint', D: LIQUID_DEFAULTS, looks: LIQUID_LOOKS, timeline: liquidTimeline, sections: [
    ['Keep Clear', [p('keep', 'Keep Eyes and Lips'), p('keepSize', 'Clear Area Size', (S) => !S.keep), p('calm', 'Calmer on the Face'), ['paint'], ['c', 'showMask', 'Show Clear Areas (preview only)'],
      ['hint', 'Eyes, nose and lips are found by themselves on most portraits. If something is missed, choose Keep Clear and paint over it; Let It Run does the opposite.']]],
    ['Waves and Drips', [pick('dir', 'Paint Runs', [['vertical', 'Up and Down'], ['horizontal', 'Side to Side']], 2), p('wave', 'Wave Height'), ['s', 'waveW', 'Wave Width', 10, 200, 1, px, (S) => !S.wave], p('point', 'Pointed Crests', (S) => !S.wave), p('uneven', 'Uneven Waves', (S) => !S.wave), p('drip', 'Drip Length'), ['s', 'dripW', 'Drip Width', 10, 200, 1, px, (S) => !S.drip], p('swirl', 'Swirl'), seed]],
    ['Marbled Color', [p('bands', 'Marbling'), ['s', 'layers', 'Color Layers', 1, 20, 0.5, String, (S) => !S.bands], p('bandPull', 'Mix Nearby Colors', (S) => !S.bands), ['w', [['warm', 'Warm Paint'], ['cool', 'Cool Paint']]], p('tint', 'Paint Color Strength', (S) => !S.bands), p('smooth', 'Smooth Paint')]],
    ['Wet Surface', [p('gloss', 'Wet Shine'), p('ridge', 'Raised Paint')]],
  ], motion: motion([['run', 'Color Runs Down'], ['sway', 'Slow Sway'], ['melt', 'Melt and Return']]) },
  collage: { name: 'Pixel Collage', D: COLLAGE_DEFAULTS, looks: COLLAGE_LOOKS, timeline: collageTimeline, sections: [
    ['Where', [pick('area', 'Pixelate', [['all', 'Everything'], ['subject', 'Only the Subject'], ['background', 'Only the Background']]), sg('grow', 'Subject Size'),
      ['when', (S) => S.area !== 'all', [['c', 'smart', 'Brush Follows Outlines'], ['hint', 'The subject is found by itself. If it is wrong, choose Add Pixels or Keep Photo and draw a short stroke on each part: the area spreads to the outline. Turn this off to paint by hand.']]], ['paint'], ['c', 'showMask', 'Show Areas (preview only)'],
      ['hint', 'With Show Areas on, red is kept as photo and green gets fine pixels.']]],
    ['Pixels', [['s', 'fine', 'Smallest Pixel', 3, 40, 0.5, px], ['s', 'steps', 'Number of Sizes', 1, 6, 1, (v) => (v > 1 ? `${v}, up to ×${2 ** (v - 1)}` : '1')], p('detail', 'Follow Picture Detail'), p('subjectFine', 'Finer on the Subject'), p('chaos', 'Random Sizes'), ['s', 'outline', 'Blocky Outline', 0, 3, 1, String, (S) => S.area === 'all' || S.steps < 2], seed]],
    ['Pixel Finish', [p('seeThrough', 'See-Through Blocks'), p('tone', 'Tone Variation'), p('crisp', 'Crisp Colors'), p('texture', 'Photo Texture Inside'), p('lines', 'Block Edges'), p('scatter', 'Loose Pixels'), p('reach', 'Loose Pixel Distance', (S) => !S.scatter)]],
    ['Behind the Pixels', [pick('under', 'Show', [['photo', 'The Photo'], ['blur', 'Blurred Photo']], 2), p('underBlur', 'Blur Amount', (S) => S.under !== 'blur')]],
  ], motion: motion([['shuffle', 'Shuffle Sizes'], ['resolve', 'Come into Focus'], ['flicker', 'Tone Flicker']]) },
  stretch: { name: 'Pixel Stretch', D: STRETCH_DEFAULTS, looks: STRETCH_LOOKS, timeline: stretchTimeline, sections: [
    ['Streaks', [
      pick('dir', 'Direction', [['up', 'Up'], ['down', 'Down'], ['both', 'Up and Down'], ['left', 'Left'], ['right', 'Right']]),
      pick('grab', 'Drag', [['color', 'Vivid Colors'], ['bright', 'Highlights'], ['dark', 'Shadows']]),
      p('length', 'Streak Length'), p('threshold', 'Pick Only the Strongest'), p('density', 'Amount of Streaks'), ['s', 'stripW', 'Strip Width', 1, 80, 1, px], p('fibre', 'Fine Fibres'), p('pull', 'Stretch the Picture'), p('keep', 'Keep Sharp at the Start'), seed,
      ['hint', 'Keep Sharp protects the side the streaks start from, so part of the picture stays readable.']]],
    ['Joins', [p('melt', 'Soft Melt'), p('comb', 'Comb Edges'), p('opacity', 'Streak Opacity')]],
  ], motion: motion([['breathe', 'Breathe'], ['surge', 'Surge Across'], ['jitter', 'Jitter']]) },
  vhs: { name: 'VHS', D: VHS_DEFAULTS, looks: VHS_LOOKS, timeline: vhsTimeline, sections: [
    ['Color Drift', [p('split', 'Color Split'), ['s', 'splitAngle', 'Split Angle', -90, 90, 1, deg], p('bleed', 'Color Bleed'), p('ghost', 'Ghost Image')]],
    ['Picture', [p('soft', 'Softness'), p('ringing', 'Edge Ringing'), p('scan', 'Scanlines'), ['s', 'scanGap', 'Scanline Spacing', 2, 16, 0.5, px, (S) => !S.scan]]],
    ['Tape Damage', [p('wobble', 'Line Wobble'), p('jitter', 'Line Jitter'), p('tear', 'Tearing'), p('noise', 'Tape Noise'), ['s', 'noiseSize', 'Noise Size', 1, 6, 0.1, px], p('chroma', 'Color Noise Blocks'), p('dropouts', 'White Dropouts'),
      p('tracking', 'Tracking Band'), p('trackPos', 'Band Position', (S) => !S.tracking), p('trackSize', 'Band Height', (S) => !S.tracking), ['c', 'osd', 'Camcorder Text'], seed]],
  ], motion: motion([['play', 'Tape Playing'], ['drift', 'Color Sway'], ['roll', 'Rolling Band']], [['when', (S) => S.motion === 'roll' && !S.tracking, [['hint', 'Rolling Band needs some Tracking Band.']]]]) },
  copier: { name: 'Photocopy', D: COPIER_DEFAULTS, looks: COPIER_LOOKS, timeline: copierTimeline, sections: [
    ['Exposure', [p('exposure', 'Exposure'), p('hardness', 'Hard Edges'), p('halftones', 'Gray Tones Left'), p('detail', 'Fine Detail'), p('detailSize', 'Detail Size'), ['s', 'generations', 'Copies of Copies', 1, 6, 1, String], ['c', 'invert', 'Invert']]],
    ['Ink and Paper', [['w', [['ink', 'Ink'], ['paper', 'Paper']]], p('keepColor', 'Keep Original Color')]],
    ['Copier Dirt', [p('toner', 'Toner Grain'), p('pinholes', 'Pinholes in Black'), p('specks', 'Specks on Paper'), p('streaks', 'Drum Lines'), p('lid', 'Dark Page Edges'), seed]],
  ], motion: motion([['boil', 'Toner Boil'], ['scan', 'Lamp Pass']]) },
  symbols: { name: 'Symbol Grid', D: SYMBOL_DEFAULTS, looks: SYMBOL_LOOKS, timeline: symbolsTimeline, sections: [
    ['Symbols', [pick('set', 'Symbol Set', SYMBOL_SETS), ['s', 'cell', 'Cell Size', 8, 90, 1, px], p('size', 'Symbol Size'), p('stroke', 'Line Thickness'), sg('levelsC', 'Tone Contrast'), sg('levelsB', 'Tone Brightness'), p('detail', 'Edge Detail'), ['c', 'flip', 'Reverse Tones']]],
    ['Light and Backdrop', [pick('inkMode', 'Symbol Color', [['original', 'From the Picture'], ['two', 'Two Colors']], 2),
      ['when', (S) => S.inkMode === 'two', [['w', [['ink1', 'Dark Tones'], ['ink2', 'Light Tones']]]]], ['when', (S) => S.inkMode === 'original', [p('vivid', 'Vivid Light'), p('pale', 'Pale Highlights')]],
      p('backdrop', 'Picture Behind'), p('backBlur', 'Backdrop Blur', (S) => !S.backdrop), ['w', [['backColor', 'Backdrop Color']]]]],
  ], motion: motion([['shimmer', 'Shimmer'], ['wave', 'Tone Wave'], ['twinkle', 'Twinkle']]) },
};
const SHARED = [
  ['Blend and Glow', [pick('blend', 'Blend with Original', BLENDS), p('mix', 'Effect Strength'), p('glow', 'Glow'), p('glowSize', 'Glow Size', (S) => !S.glow), p('glowFrom', 'Glow from Brightness', (S) => !S.glow)], true],
  ['Color', [pick('colorMode', 'Color Mode', [['original', 'Original Colors'], ['duotone', 'Duotone']], 2), ['when', (S) => S.colorMode === 'duotone', [['w', [['dark', 'Shadows'], ['light', 'Highlights']]], p('duoMix', 'Duotone Strength')]],
    ['s', 'hue', 'Hue Shift', -180, 180, 1, deg], sg('saturation', 'Saturation'), sg('contrast', 'Contrast'), sg('brightness', 'Brightness'), ['s', 'rgbSplit', 'RGB Split', 0, 30, 0.5, px]]],
  ['Grain and Edges', [p('grain', 'Grain'), ['s', 'grainSize', 'Grain Size', 0.5, 5, 0.1, px, (S) => !S.grain && !S.colorNoise && !S.dust], p('colorNoise', 'Color Noise'), p('dust', 'Dust'), p('vignette', 'Dark Corners')]],
];
const TRANSPARENT = { liquid: 'See-through parts of the picture stay see-through, and the outline of a cut-out runs with the paint.', collage: 'With only the subject or background pixelated, exports just the pixels. Otherwise see-through parts of the picture stay see-through.', stretch: 'See-through parts of the picture stay see-through; streaks can run into them.', vhs: 'See-through parts of the picture stay see-through.', copier: 'Exports only the toner, without paper, ready to lay over anything.', symbols: 'Exports only the symbols, without backdrop or glow.' };
const keysOf = (list) => list.flatMap((c) => (c[0] === 'when' ? keysOf(c[2]) : c[0] === 'w' ? c[1].map((x) => x[0]) : c[0] === 'seed' ? ['seed'] : c[0] === 'hint' ? [] : c[0] === 'paint' ? ['strokes', 'brushSize', 'brushStrength'] : [c[1]]));

function LookCard({ id, name, values, frame, active, onPick }) {
  const ref = useRef(null);
  useEffect(() => {
    const t = setTimeout(() => {
      const f = frame(); if (!f || !ref.current) return;
      const W = 180, H = Math.max(40, Math.round((W * f.h) / f.w)); ref.current.width = W; ref.current.height = H;
      try { renderEffect(ref.current.getContext('2d'), W, H, f, id, { ...FX[id].D, ...values, ...(id === 'symbols' ? { cell: values.cell * 1.8 } : {}) }, {}); } catch { /* a thumbnail is never worth an error */ }
    }, 30);
    return () => clearTimeout(t);
  }, [frame, values]);
  return <button className="preset-card" aria-pressed={active} onClick={onPick}><canvas ref={ref} aria-hidden="true" /><span>{name}</span></button>;
}

export function FxPanel({ id, S, set, setMany, resetKeys, frame, slider, check, swatch, srcKey, tool, setTool }) {
  useBrushKeys(S, setMany, tool, setTool);
  const strokes = S.strokes || [];
  const fx = FX[id], getFrame = useRef(null); getFrame.current = frame;
  const stable = useRef(() => getFrame.current()).current, [thumbs, setThumbs] = useState(0);
  useEffect(() => { setThumbs((n) => n + 1); }, [srcKey, id]);
  const draw = (c, i) => {
    if (c[0] === 's') return slider(c[1], c[2], c[3], c[4], c[5], c[6], c[7] ? c[7](S) : false);
    if (c[0] === 'b') return <Buttons key={c[1]} label={c[2]} cols={c[4]} value={S[c[1]]} onChange={(v) => set(c[1], v)} options={c[3]} />;
    if (c[0] === 'c') return check(`${id}-${c[1]}`, c[2], S[c[1]], (v) => set(c[1], v));
    if (c[0] === 'w') return <div key={i} className="swatches">{c[1].map(([k, l]) => swatch(k, l))}</div>;
    if (c[0] === 'seed') return <button key="seed" className="reset" onClick={() => set('seed', 1 + Math.floor(Math.random() * 9999))}>New Random Pattern</button>;
    if (c[0] === 'paint') return <div key="paint" className="fx-paint">
      <div className="opt"><span>Paint on the Preview</span><div className="sizes paint-tools" role="group" aria-label="Paint on the preview">
        {Object.entries(FX_TOOLS[id]).map(([k, t]) => <button key={k} aria-pressed={tool === k} onClick={() => setTool(tool === k ? null : k)}>{t.label}</button>)}
      </div></div>
      {slider('brushSize', 'Brush Size', 1, 30, 0.5, (v) => `${(+v).toFixed(1)}% of width`)}{slider('brushStrength', 'Brush Strength', 5, 100, 1, pct)}
      <div className="row-btns">
        <button onClick={() => setMany({ strokes: strokes.slice(0, -1) })} disabled={!strokes.length}>Undo Stroke</button>
        <button onClick={() => setMany({ strokes: [] })} disabled={!strokes.length}>Clear Painting</button>
      </div>
    </div>;
    if (c[0] === 'when') return c[1](S) ? c[2].map(draw) : null;
    return <p key={i} className="hint">{c[1]}</p>;
  };
  const section = ([title, list, open], i) => <Fold key={title} title={title} open={open} onReset={() => resetKeys(keysOf(list))}>{list.map(draw)}</Fold>;
  return <>
    <Fold title="Presets" open><div className="preset-grid">
      {fx.looks.map(([k, name, v]) => <LookCard key={id + k + thumbs} id={id} name={name} values={v} frame={stable} active={S.look === k} onPick={() => setMany(structuredClone(v))} />)}
    </div></Fold>
    {fx.sections.map(([t, l]) => section([t, l, true]))}
    {SHARED.map(section)}
    {section([...fx.motion, S.motion !== 'none'])}
    <Fold title="Export" open={S.transparent}>
      {check(`${id}-transparent`, 'Transparent PNG Background', S.transparent, (v) => set('transparent', v))}
      <p className="hint">{TRANSPARENT[id]}</p>
    </Fold>
    <button className="reset" onClick={() => setMany({ ...structuredClone(fx.D), ...(S.strokes ? { strokes } : {}) })}>Reset All {fx.name}{S.strokes ? ' (Keeps Painting)' : ''}</button>
  </>;
}

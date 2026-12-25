import { Fragment, useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { fontsChanged, uniqueChars } from './engine.js';
import { renderEffect } from './render.js';
import { progressAt, stillProgress } from './fracture.js';
import { BrickPanel, BRICK_DEFAULTS, SECTIONS } from './brickPanel.jsx';
import { GLASS_DEFAULTS } from './glass.js';
import { GlassPanel } from './glassPanel.jsx';
import { GRAIN_LOOKS, grainTimeline } from './grain.js';
import { GrainPanel } from './grainPanel.jsx';
import { THERMAL_DEFAULTS, thermalTimeline } from './thermal.js';
import { ThermalPanel } from './thermalPanel.jsx';
import { FROST_DEFAULTS, frostTimeline } from './frost.js';
import { FrostPanel, FrostPaint } from './frostPanel.jsx';
import { BITMAP_DEFAULTS, bitmapTimeline } from './bitmap.js';
import { BitmapPanel } from './bitmapPanel.jsx';
import { DATAMOSH_DEFAULTS, datamoshTimeline } from './datamosh.js';
import { DatamoshPanel } from './datamoshPanel.jsx';
import { SHATTER_DEFAULTS, shatterTimeline } from './shatter.js';
import { ShatterPanel } from './shatterPanel.jsx';
import { FX_TOOLS, FX, FxPanel } from './fxPanel.jsx';
import { MFX_DEFAULTS, MFX_PRESETS, mfxOn, mfxTimeline } from './motionfx.js';
import { MotionFXPanel } from './mfxPanel.jsx';
import { WINDOW_DEFAULTS, animated as masksAnimated } from './masks.js';
import { MaskLayer, WindowPanel } from './windowPanel.jsx';
import { rgbHex } from './brick.js';
import { drawDemo, drawPortrait, drawChair, drawSilhouette, DEMO_W, DEMO_H } from './demo.js';
import { lineAngle } from './lines.js';
import { SIZES, MIN_SIDE, MAX_SIDE, defaultCanvas, canvasSize, placement, compose } from './canvas.js';
import { detectVideoExport, hasAudio, exportVideo, exportStill, outputSize, mountVideo, watchFrames } from './exporter.js';

/* ---------- presets ---------- */

const levels = { black: 0, white: 255, mid: 1, invert: false, transparent: false };
const shared = { ...levels, cell: 8, glitch: false, glitchShift: 40, glitchSlice: 60, glitchBlocks: 30, glitchSplit: 8, glitchSpeed: 8, glitchSeed: 1 };
const mfx = () => ({ mfx: { ...MFX_DEFAULTS } });
const PRESETS = {
  printed: { name: 'Printed Dots', d: { ...shared, cell: 7, fg: '#0b0a0a', bg: '#f7f4ed', dotSize: 108, cutoff: 5, rough: 28, grain: 30 } },
  halftone: { name: 'Rough Halftone', d: { ...shared, cell: 8, fg: '#000000', bg: '#ffffff', dotSize: 115, cutoff: 4, variation: 30, jitter: 8, smear: 40, smearStart: 55 } },
  char: { name: 'Character Mosaic', d: { ...shared, cell: 10, fg: '#000000', bg: '#ffffff', charset: ' .,-:+=ox#%@', fontSize: 150, rowSpacing: 120, bars: 25, charMix: 35, charSeed: 1 } },
  led: { name: 'LED Matrix', d: { ...shared, cell: 8, fg: '#ffffff', bg: '#000000', ledSize: 80, shape: 'circle', glow: 45, glowRadius: 18, streak: 35, angle: 45 } },
  lines: { name: 'Line Screen — Rough Ink', d: { ...levels, fg: '#0a0a0a', bg: '#ffffff', lineMode: 'vertical', angle: 30, lineSpacing: 9, lineWidth: 130, cutoff: 6, rough: 25, dropout: 15, ...mfx() } },
  refract: { name: 'Refraction & Displacement', d: { ...levels, bg: '#ffffff', mode: 'prism',
    prism: { angle: 0, amount: 100, mix: 100, tileW: 88, tileH: 92, refraction: 62, warp: 30, center: { x: 0.5, y: 0.45 }, jitter: 10 },
    slice: { angle: 0, amount: 100, mix: 100, sliceWidth: 6, shift: 90, stretch: 55, jitter: 75, focus: { x: 0.5, y: 0.5 }, focusWidth: 70, feather: 90 },
    fluted: { angle: 0, amount: 100, mix: 100, ribWidth: 96, curvature: 55, stretch: 30, softness: 40, phase: 0 },
    textured: { ...GLASS_DEFAULTS }, ...mfx() } },
  brick: { name: 'Brick Mosaic', d: { ...levels, bg: '#2f6fe0', ...BRICK_DEFAULTS } },
  grain: { name: 'Grain Field', d: { ...levels, look: 'ghost', ...GRAIN_LOOKS, ...mfx() } },
  thermal: { name: 'Thermal Vision', d: { ...levels, ...THERMAL_DEFAULTS } },
  frost: { name: 'Frosted Silhouette', d: { ...levels, ...FROST_DEFAULTS } },
  bitmap: { name: 'Bitmap', d: { ...levels, ...BITMAP_DEFAULTS } },
  datamosh: { name: 'Datamosh', d: { ...levels, ...DATAMOSH_DEFAULTS } },
  shatter: { name: 'Shatter', d: { ...levels, ...SHATTER_DEFAULTS } },
  ...Object.fromEntries(Object.entries(FX).map(([id, f]) => [id, { name: f.name, d: { ...levels, ...f.D } }])),
  scan: { name: 'Scanline Glitch', d: { ...levels, bg: '#ffffff', mono: true, region: { x: 0.14, y: 0.26, w: 0.72, h: 0.38 }, sliceHeight: 22, sliceDensity: 50, shiftDistance: 190, shiftDir: 'both', smear: 160, scanlines: 25, animate: false, glitchRate: 8, seed: 1, ...mfx() } },
  dissolve: { name: 'Disintegration', d: { ...levels, fg: '#f4ead6', bg: '#050505', mode: 'dust', motion: 'static', flowDir: -90, stretch: 55, viscosity: 50, dripDensity: 45, origin: { x: 0.12, y: 0.35 }, scatter: 50, cohesion: 50, fragSize: 40, still: false, loopOut: 'pingpong', loopDur: 4, maxDissolve: 75, easing: 'inout', regionMode: 'full', region: { x: 0.1, y: 0.1, w: 0.5, h: 0.8 }, progress: 45, dissolveDir: 0, driftDir: 180, driftDistance: 320, softness: 45, dustDensity: 80, dustSize: 3.2, turbulence: 45, trails: 45, glyphDensity: 80, glyphSize: 13, charset: ' .:-=+*/\\|<>[]{}01#%&', rowSpacing: 115, rowStretch: 30, glowStrength: 35, glowRadius: 12, animate: false, animStart: 0, animEnd: 100, animFrom: 0, animTo: 100, seed: 1, ...mfx() } },
};
const isGrid = (id) => !['scan', 'dissolve', 'lines', 'refract', 'brick', 'grain', 'thermal', 'frost', 'bitmap', 'datamosh', 'shatter', ...Object.keys(FX)].includes(id);
const IDS = Object.keys(PRESETS);
// Presets as the picker groups them. Dot Matrix stays the name of the first group.
const GROUPS = [['Dot Matrix', ['printed', 'halftone', 'char', 'led', 'bitmap', 'collage', 'symbols']], ['Ink', ['lines', 'copier']], ['Distortion & Motion', ['refract', 'scan', 'dissolve', 'datamosh', 'shatter', 'liquid', 'stretch', 'vhs']], ['Brick', ['brick']], ['Grain', ['grain']], ['Vision', ['thermal', 'frost']]];
const defaults = () => structuredClone(Object.fromEntries(IDS.map((k) => [k, PRESETS[k].d])));

const pct = (v) => `${v}%`, px = (v) => `${v} px`;
// [key, label, min, max, step, format]
const OWN = {
  printed: [['dotSize', 'Dot Size', 40, 140, 1, pct], ['cutoff', 'Highlight Cutoff', 0, 60, 1, pct], ['rough', 'Ink Roughness', 0, 100, 1, pct], ['grain', 'Paper Grain', 0, 100, 1, pct]],
  halftone: [['dotSize', 'Dot Size', 40, 140, 1, pct], ['cutoff', 'Highlight Cutoff', 0, 60, 1, pct], ['variation', 'Size Variation', 0, 100, 1, pct], ['jitter', 'Position Jitter', 0, 30, 1, pct], ['smear', 'Horizontal Smear', 0, 100, 1, pct], ['smearStart', 'Smear Start', 0, 100, 1, pct]],
  char: [['fontSize', 'Font Size', 60, 240, 1, pct], ['rowSpacing', 'Row Spacing', 60, 200, 1, pct], ['bars', 'Shadow Bars', 0, 100, 1, pct]],
  led: [['ledSize', 'LED Size', 30, 120, 1, pct], ['glow', 'Glow Strength', 0, 100, 1, pct], ['glowRadius', 'Glow Radius', 2, 80, 1, px], ['streak', 'Streak Amount', 0, 100, 1, pct], ['angle', 'Streak Angle', -90, 90, 1, (v) => `${v}°`]],
};

const arrow = (v) => `${'→↗↑↖←↙↓↘'[((Math.round(v / 45) % 8) + 8) % 8]} ${v}°`;
const DUST = [['turbulence', 'Turbulence', 0, 100, 1, pct], ['trails', 'Trails', 0, 100, 1, pct]];
const GLYPH = [['rowSpacing', 'Row Spacing', 80, 250, 5, pct], ['rowStretch', 'Row Stretch', 0, 100, 1, pct], ['glowStrength', 'Glow Strength', 0, 100, 1, pct], ['glowRadius', 'Glow Radius', 2, 60, 1, px]];
const DRIFT = [['dissolveDir', 'Dissolve Direction', -180, 180, 5, arrow], ['driftDir', 'Drift Direction', -180, 180, 5, arrow], ['driftDistance', 'Drift Distance', 0, 900, 10, px], ['softness', 'Boundary Softness', 0, 100, 1, pct]];
const MODES = [['prism', 'Prism Grid'], ['slice', 'Vertical Slice'], ['fluted', 'Fluted Glass'], ['textured', 'Textured Glass']];
const BENDS = {
  prism: [['tileW', 'Tile Width', 16, 240, 1, px], ['tileH', 'Tile Height', 16, 240, 1, px], ['refraction', 'Refraction', 0, 100, 1, pct], ['warp', 'Warp', 0, 100, 1, pct], ['jitter', 'Jitter', 0, 100, 1, pct]],
  slice: [['sliceWidth', 'Slice Width', 2, 60, 0.5, px], ['shift', 'Shift Distance', 0, 600, 5, px], ['stretch', 'Stretch', 0, 100, 1, pct], ['jitter', 'Jitter', 0, 100, 1, pct], ['focusWidth', 'Focus Width', 0, 800, 5, px], ['feather', 'Focus Feather', 0, 600, 5, px]],
  fluted: [['ribWidth', 'Rib Width', 20, 400, 1, px], ['curvature', 'Curvature', 0, 100, 1, pct], ['stretch', 'Axial Stretch', 0, 100, 1, pct], ['softness', 'Softness', 0, 100, 1, pct], ['phase', 'Phase', -100, 100, 1, pct]],
};
const BEND_ALL = [['angle', 'Angle', -90, 90, 1, (v) => `${v}°`], ['amount', 'Amount', 0, 200, 1, pct], ['mix', 'Mix', 0, 100, 1, pct]];
const SOFT = DRIFT[3], TURB = DUST[0];
const MELT = [['flowDir', 'Flow Direction', -180, 180, 5, arrow], ['stretch', 'Stretch', 0, 100, 1, pct], ['viscosity', 'Viscosity', 0, 100, 1, pct], ['dripDensity', 'Drip Density', 0, 100, 1, pct]];
const ENTROPY = [['scatter', 'Scatter', 0, 100, 1, pct], TURB, ['cohesion', 'Cohesion', 0, 100, 1, pct], ['fragSize', 'Fragment Size', 12, 140, 2, px]];
const MARKS = {
  dust: [['dustDensity', 'Density', 5, 100, 1, pct], ['dustSize', 'Mark Size', 1, 12, 0.2, (v) => `${v.toFixed(1)} px`]],
  glyphs: [['glyphDensity', 'Density', 5, 100, 1, pct], ['glyphSize', 'Mark Size', 7, 40, 1, px]],
};

const GLITCH = [['glitchShift', 'Slice Shift', 0, 100, 1, pct], ['glitchSlice', 'Slice Height', 10, 300, 5, px], ['glitchBlocks', 'Broken Blocks', 0, 100, 1, pct], ['glitchSplit', 'Colour Split', 0, 40, 1, px]];
const GLITCH_SPEED = [['glitchSpeed', 'Glitch Speed', 0, 24, 1, (v) => (v ? `${v} / s` : 'Still')]];

/* ---------- helpers ---------- */

const clock = (s) => { s = Math.max(0, s || 0); return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`; };
const timecode = (s) => `${clock(s)}.${String(Math.floor((Math.max(0, s || 0) % 1) * 100 + 1e-6)).padStart(2, '0')}`;
const stem = (n) => n.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 60) || 'texture';
const surface = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

// Halve in steps down to ~2160 px. The grid never needs more detail than that, and both
// preview and export sample this same copy.
function shrink(img, w, h) {
  let cur = img, cw = w, ch = h;
  while (Math.max(cw, ch) > 2160) {
    const k = Math.max(0.5, 2160 / Math.max(cw, ch)), nw = Math.max(1, Math.round(cw * k)), nh = Math.max(1, Math.round(ch * k));
    const c = surface(nw, nh), x = c.getContext('2d');
    x.imageSmoothingQuality = 'high'; x.drawImage(cur, 0, 0, nw, nh);
    cur = c; cw = nw; ch = nh;
  }
  return cur;
}

const event = (el, good, ms) => new Promise((res, rej) => {
  const t = setTimeout(() => end(rej), ms), a = () => end(res), b = () => end(rej);
  const end = (f) => { clearTimeout(t); el.removeEventListener(good, a); el.removeEventListener('error', b); f(new Error('load')); };
  el.addEventListener(good, a); el.addEventListener('error', b);
});

async function openImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    const p = event(img, 'load', 30000);
    img.src = url; await p;
    const w = img.naturalWidth || 1080, h = img.naturalHeight || 1080;
    let draw = shrink(img, w, h);
    if (draw === img) { draw = surface(w, h); draw.getContext('2d').drawImage(img, 0, 0, w, h); }
    // `full` keeps every source pixel for PNG export of the presets that show the photo itself.
    return { kind: 'image', name: file.name, w, h, draw, full: Math.max(w, h) > 2160 ? img : draw };
  } finally { URL.revokeObjectURL(url); }
}

async function openVideo(file) {
  const url = URL.createObjectURL(file), v = document.createElement('video');
  try {
    v.playsInline = true; v.preload = 'auto';
    mountVideo(v);
    const p = event(v, 'loadeddata', 30000);
    v.src = url; await p;
    if (!v.videoWidth) throw new Error('no picture');
    if (!Number.isFinite(v.duration)) { // recordings without a stored length: jump to the end to learn it
      const q = event(v, 'seeked', 15000); v.currentTime = 1e7; await q;
      const duration = Number.isFinite(v.duration) ? v.duration : v.currentTime;
      const z = event(v, 'seeked', 15000); v.currentTime = 0; await z;
      return { kind: 'video', name: file.name, w: v.videoWidth, h: v.videoHeight, draw: v, video: v, url, duration, audio: hasAudio(v) };
    }
    return { kind: 'video', name: file.name, w: v.videoWidth, h: v.videoHeight, draw: v, video: v, url, duration: v.duration, audio: hasAudio(v) };
  } catch (e) { closeVideo({ video: v, url }); throw e; }
}
function closeVideo(s) { if (s?.video) { s.video.pause(); s.video.removeAttribute('src'); s.video.load(); s.video.remove(); URL.revokeObjectURL(s.url); } }

// Published artifacts save through the host; elsewhere a normal download link works.
// Saving: inside claude.ai the page hands files to the host, which asks the viewer to
// confirm. Elsewhere (or if the host offers no saving) the file is shown in a dialog with a
// download link the viewer clicks themselves; a script-started download can be dropped
// silently by embedded browsers, so it is never relied on.
let host = null;
const hostSaver = () => {
  if (typeof window.claude?.use !== 'function') return null; // checked when needed, not only at load
  return (host ||= window.claude.use('downloads').catch(() => null));
};
setTimeout(hostSaver, 0); // start asking early, so the answer is ready by the first export
async function saveFile(blob, name) {
  const asking = hostSaver();
  if (!asking) throw { code: 'manual' };
  const d = await Promise.race([asking, new Promise((r) => setTimeout(() => r(undefined), 8000))]);
  if (!d) throw { code: 'manual' };
  await d.save({ filename: name, data: blob });
}

// The finished file, for viewers whose browser did not or could not save it.
function ReadyDialog({ file, onClose }) {
  const url = useMemo(() => URL.createObjectURL(file.blob), [file]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  useEffect(() => { const k = (e) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  const video = /\.(mp4|webm)$/i.test(file.name), mb = (file.blob.size / 1048576).toFixed(file.blob.size > 1048576 ? 1 : 2);
  return (
    <div className="ready" role="dialog" aria-modal="true" aria-labelledby="ready-title" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet">
        <h2 id="ready-title">File ready</h2>
        <p className="num name">{file.name}, {mb} MB{file.note || ''}</p>
        {video ? <video src={url} controls loop muted playsInline autoPlay preload="auto" /> : <img src={url} alt={`Exported ${file.name}`} />}
        <div className="actions">
          <a className="button main" href={url} download={file.name} autoFocus>Download {video ? 'video' : 'PNG'}</a>
          <button onClick={onClose}>Close</button>
        </div>
        <p className="hint">If nothing downloads, right-click the {video ? 'video' : 'picture'} above and choose Save. Published artifacts save best on claude.ai while signed in.</p>
      </div>
    </div>
  );
}
const SAVE_ERRORS = {
  declined: 'The file was not saved.',
  too_large: 'The file is too large to save here. Try the 1920 px size.',
  rate_limited: 'Another save is still open. Finish it, then try again.',
  host_unavailable: 'This app cannot save files. Open the artifact in a browser to export.',
};

/* ---------- small components ---------- */

function Range({ id, min, max, step, value, onChange, label, text, disabled }) {
  const f = max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
  return (
    <span className="range" style={{ '--f': f }}>
      <input id={id} type="range" {...{ min, max, step, value, disabled }} aria-label={label} aria-valuetext={text}
        style={{ '--p': `calc(8px + ${f} * (100% - 16px))` }} onChange={(e) => onChange(+e.target.value)} />
      <i />
    </span>
  );
}
// Number shown as formatted text; click it to type an exact value (Enter or leaving applies).
function NumberField({ id, value, min, max, step, fmt, onSet, disabled, label }) {
  const [draft, setDraft] = useState(null);
  const done = () => {
    if (draft !== null) { const v = parseFloat(String(draft).replace(',', '.')); if (Number.isFinite(v)) onSet(Math.min(max, Math.max(min, Math.round(v / step) * step))); }
    setDraft(null);
  };
  return <input id={id} className="num numin" aria-label={`${label}, exact value`} inputMode="decimal" disabled={disabled}
    value={draft ?? fmt(value)} onFocus={() => setDraft(String(value))} onChange={(e) => setDraft(e.target.value)} onBlur={done}
    onKeyDown={(e) => { if (e.key === 'Enter') { done(); e.currentTarget.blur(); } if (e.key === 'Escape') { setDraft(null); e.currentTarget.blur(); } }} />;
}
function Slider({ k, label, min, max, step, fmt, value, set, disabled, def }) {
  const reset = def !== undefined && !disabled ? () => set(k, def) : undefined;
  return (
    <div className="row" onDoubleClick={(e) => { if (reset && e.target.tagName !== 'INPUT' || (reset && e.target.type === 'range')) reset(); }} title={reset ? 'Double-click to reset' : undefined}>
      <label htmlFor={`s-${k}`}>{label}</label>
      <NumberField id={`n-${k}`} {...{ value, min, max, step, fmt, disabled, label }} onSet={(v) => set(k, v)} />
      <Range id={`s-${k}`} {...{ min, max, step, value, disabled }} text={fmt(value)} onChange={(v) => set(k, v)} />
    </div>
  );
}
function Check({ id, label, value, onChange, disabled }) {
  return <label className="check" htmlFor={id}>{label}<input id={id} type="checkbox" role="switch" checked={value} disabled={disabled} onChange={(e) => onChange(e.target.checked)} /></label>;
}
function Swatch({ id, label, value, onChange }) {
  return <label className="swatch" htmlFor={id}><input id={id} type="color" value={value} onChange={(e) => onChange(e.target.value)} /><span><b>{label}</b><small className="num">{value}</small></span></label>;
}

function Choice({ label, options, value, onChange }) {
  return <div className="check"><span>{label}</span><div className="seg" role="group" aria-label={label}>
    {options.map(([v, t]) => <button key={v} aria-pressed={value === v} onClick={() => onChange(v)}>{t}</button>)}
  </div></div>;
}

// Width or height. Typing is free; the value applies on Enter or when leaving the field.
function Side({ id, label, value, onCommit, disabled }) {
  const [draft, setDraft] = useState(null);
  const done = () => { const n = Math.round(+draft); if (draft !== null && n > 0) onCommit(Math.min(MAX_SIDE, Math.max(MIN_SIDE, n))); setDraft(null); };
  return <label htmlFor={id}>{label}<input id={id} className="text num" type="text" inputMode="numeric" disabled={disabled} value={draft ?? value}
    onChange={(e) => setDraft(e.target.value.replace(/\D/g, '').slice(0, 5))} onBlur={done} onKeyDown={(e) => { if (e.key === 'Enter') done(); }} /></label>;
}
function CanvasPanel({ cv, setCv, src, w, h, disabled }) {
  const custom = cv.size !== 'original', set = (k, v) => setCv((c) => ({ ...c, [k]: v }));
  const pick = (size) => setCv((c) => (size === 'original' ? defaultCanvas : { ...c, size, ...(SIZES[size] ? { w: SIZES[size][0], h: SIZES[size][1] } : { w, h }) }));
  const side = (k, v) => setCv((c) => ({ ...c, size: 'custom', w, h, [k]: v }));
  const p = placement(cv, src, w, h), slack = (a) => Math.abs(a) < 0.5;
  return (
    <details className="canvas">
      <summary>Canvas <span className="num">{w} × {h}</span></summary>
      <div className="sizes" role="group" aria-label="Canvas size">
        {Object.keys(SIZES).map((k) => <button key={k} aria-pressed={cv.size === k} disabled={disabled} onClick={() => pick(k)}>{k === 'original' ? 'Source' : k === 'custom' ? 'Any size' : k}</button>)}
      </div>
      <div className="pair">
        <Side id="cw" label="Width, px" value={w} disabled={disabled} onCommit={(v) => side('w', v)} />
        <Side id="ch" label="Height, px" value={h} disabled={disabled} onCommit={(v) => side('h', v)} />
      </div>
      {custom && <>
        <Choice label="Image" options={[['fill', 'Fill'], ['fit', 'Fit']]} value={cv.fit} onChange={(v) => set('fit', v)} />
        <p className="hint">{cv.fit === 'fill' ? 'Fill covers the canvas and crops the rest.' : 'Fit shows the whole image and fills the margins with Background.'}</p>
        {[['zoom', 'Image Scale', 25, 400, 1, pct, false], ['x', 'Horizontal Position', -100, 100, 1, String, slack(w - p.w)], ['y', 'Vertical Position', -100, 100, 1, String, slack(h - p.h)]].map(([k, label, min, max, step, fmt, off]) =>
          <Slider key={k} k={`canvas-${k}`} {...{ label, min, max, step, fmt }} value={cv[k]} disabled={disabled || off} set={(_, v) => set(k, v)} />)}
      </>}
    </details>
  );
}

// Draggable, resizable region. It is page markup above the canvas, so exports never see it.
const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
function RegionBox({ value, onChange, frame }) {
  const grab = useRef(null);
  const fit = (a) => { const w = Math.min(1, Math.max(0.05, a.w)), h = Math.min(1, Math.max(0.05, a.h)); return { x: Math.min(1 - w, Math.max(0, a.x)), y: Math.min(1 - h, Math.max(0, a.y)), w, h }; };
  const down = (e, edge) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); grab.current = { edge, x: e.clientX, y: e.clientY, from: value }; };
  const move = (e) => {
    const g = grab.current;
    if (!g || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    e.stopPropagation();
    const r = frame.current.getBoundingClientRect(), dx = (e.clientX - g.x) / r.width, dy = (e.clientY - g.y) / r.height, f = g.from;
    if (!g.edge) return onChange(fit({ ...f, x: f.x + dx, y: f.y + dy }));
    let l = f.x, t = f.y, R = f.x + f.w, b = f.y + f.h;
    if (g.edge.includes('w')) l = Math.max(0, Math.min(R - 0.05, l + dx));
    if (g.edge.includes('e')) R = Math.min(1, Math.max(l + 0.05, R + dx));
    if (g.edge.includes('n')) t = Math.max(0, Math.min(b - 0.05, t + dy));
    if (g.edge.includes('s')) b = Math.min(1, Math.max(t + 0.05, b + dy));
    onChange({ x: l, y: t, w: R - l, h: b - t });
  };
  const key = (e) => {
    const d = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] }[e.key];
    if (!d) return;
    e.preventDefault();
    onChange(fit(e.shiftKey ? { ...value, w: value.w + d[0], h: value.h + d[1] } : { ...value, x: value.x + d[0], y: value.y + d[1] }));
  };
  const stop = () => { grab.current = null; };
  return (
    <div className="region" tabIndex="0" role="group" aria-label="Effect region. Arrow keys move it, Shift with arrow keys resizes it."
      style={{ left: `${value.x * 100}%`, top: `${value.y * 100}%`, width: `${value.w * 100}%`, height: `${value.h * 100}%` }}
      onPointerDown={(e) => down(e, '')} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} onKeyDown={key}>
      {HANDLES.map((h) => <i key={h} data-edge={h} onPointerDown={(e) => down(e, h)} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} />)}
    </div>
  );
}

// Opening screen: the wordmark, one line on what the workspace does, and the Printed Dots
// demo as it will look in the editor.
function Welcome({ picture, onUpload, onStart, busy }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current, W = 864, H = Math.round((W * picture.h) / picture.w);
    c.width = W; c.height = H;
    renderEffect(c.getContext('2d'), W, H, picture, 'printed', defaults().printed);
  }, [picture]);
  const go = useRef(null);
  useEffect(() => { go.current?.focus(); }, []);
  return (
    <section className="welcome" lang="vi" aria-labelledby="wordmark">
      <div className="intro">
        <h1 id="wordmark" className="wordmark" aria-label="Xưởng Muôn Hình Muôn Vẻ"><span>Xưởng</span> <span>Muôn Hình</span> <span>Muôn Vẻ</span></h1>
        <p className="tagline">Hiệu ứng và chuyển động cho ảnh, video</p>
        <div className="actions">
          <button ref={go} className="main" onClick={onUpload} disabled={!!busy}>{busy ? 'Đang mở…' : 'Tải ảnh hoặc video lên'}</button>
          <button onClick={onStart}>Vào xưởng với ảnh mẫu</button>
        </div>
        <p className="hint">Hoặc kéo thả tệp vào đây. Tệp chỉ được xử lý trên máy của bạn.</p>
      </div>
      <canvas ref={ref} className="sample" role="img" aria-label="Ảnh mẫu với hiệu ứng Printed Dots" />
    </section>
  );
}

// Draggable focus line for Vertical Slice: it runs along the slices, through its handle.
function FocusLine({ value, angle, onChange, frame }) {
  const move = (e) => { if (!e.currentTarget.hasPointerCapture(e.pointerId)) return; const r = frame.current.getBoundingClientRect(); onChange({ x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }); };
  const key = (e) => {
    const d = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] }[e.key];
    if (d) { e.preventDefault(); onChange({ x: Math.min(1, Math.max(0, value.x + d[0])), y: Math.min(1, Math.max(0, value.y + d[1])) }); }
  };
  return <div className="guides"><div className="focus" style={{ left: `${value.x * 100}%`, top: `${value.y * 100}%`, transform: `rotate(${angle}deg)` }}>
    <i /><div className="origin" tabIndex="0" role="group" aria-label="Focus line. Arrow keys move it." onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={move} onKeyDown={key} />
  </div></div>;
}

// Draggable point for Dissolve Origin. Page markup too, so it never reaches an export.
function OriginDot({ value, onChange, frame }) {
  const put = (x, y) => onChange({ x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) });
  const move = (e) => { if (!e.currentTarget.hasPointerCapture(e.pointerId)) return; const r = frame.current.getBoundingClientRect(); put((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); };
  const key = (e) => {
    const d = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] }[e.key];
    if (d) { e.preventDefault(); put(value.x + d[0], value.y + d[1]); }
  };
  return <div className="origin" tabIndex="0" role="group" aria-label="Dissolve origin. Arrow keys move it." style={{ left: `${value.x * 100}%`, top: `${value.y * 100}%` }}
    onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={move} onKeyDown={key} />;
}

// Tab swatch: a grey ramp pushed through the real engine with that preset's defaults.
function Thumb({ id }) {
  const ref = useRef(null);
  useEffect(() => {
    const ramp = surface(320, 88), r = ramp.getContext('2d'), g = r.createLinearGradient(0, 0, 320, 0);
    g.addColorStop(0, '#fff'); g.addColorStop(1, '#000');
    r.fillStyle = g; r.fillRect(0, 0, 320, 88);
    if (!isGrid(id) && !['lines', 'refract', 'brick'].includes(id)) {
      r.fillStyle = '#111'; r.fillRect(0, 0, 320, 88);
      r.fillStyle = g; r.beginPath(); r.arc(160, 44, 70, 0, 7); r.fill();
    }
    if (FX[id]) { // these four live on colour: a warm shape on blue
      r.fillStyle = '#34506b'; r.fillRect(0, 0, 320, 88); const f = r.createLinearGradient(90, 0, 230, 88); f.addColorStop(0, '#ffd0a8'); f.addColorStop(0.5, '#f0501e'); f.addColorStop(1, '#6b0f08');
      r.fillStyle = f; r.beginPath(); r.arc(160, 62, 56, 0, 7); r.fill();
    }
    const d = PRESETS[id].d, full = { x: 0, y: 0, w: 1, h: 1 }, S = id === 'brick' ? { ...d, brickSize: 70 } : id === 'lines' ? { ...d, lineSpacing: 20 } : id === 'refract' ? { ...d, prism: { ...d.prism, tileW: 260, tileH: 260 } } : !isGrid(id) ? { ...d, region: full, sliceHeight: 26, shiftDistance: 330, sliceDensity: 70, progress: 50, driftDistance: 420, dustSize: 7, dustDensity: 50, ...(id === 'symbols' ? { cell: 74 } : id === 'collage' ? { fine: 34, steps: 4 } : id === 'liquid' ? { keep: 0, calm: 0, waveW: 70, dripW: 90 } : {}) } : { ...d, cell: 54, invert: id === 'led', glowRadius: 60, smear: 0 };
    renderEffect(ref.current.getContext('2d'), 320, 88, { draw: ramp, w: 320, h: 88 }, id, S);
  }, [id]);
  return <canvas ref={ref} width="320" height="88" aria-hidden="true" />;
}

/* ---------- app ---------- */

const caps = detectVideoExport();

function App() {
  // Two built-in pictures: the cat for most presets, a hard-lit portrait for Line Screen.
  const demos = useMemo(() => ({
    cat: { kind: 'demo', name: 'Built-in demo', w: DEMO_W, h: DEMO_H, draw: drawDemo() },
    portrait: { kind: 'demo', name: 'Built-in portrait', w: DEMO_W, h: DEMO_H, draw: drawPortrait() },
    chair: { kind: 'demo', name: 'Built-in chair', w: DEMO_W, h: DEMO_H, draw: drawChair() },
    silhouette: { kind: 'demo', name: 'Built-in silhouette', w: DEMO_W, h: DEMO_H, draw: drawSilhouette() },
  }), []);
  const demoFor = (id) => (id === 'grain' ? demos.chair : id === 'frost' ? demos.silhouette : ['lines', 'refract', 'brick', 'thermal', 'bitmap', 'datamosh', 'shatter', ...Object.keys(FX)].includes(id) ? demos.portrait : demos.cat);
  const [src, setSrc] = useState(demos.cat);
  const [preset, setPreset] = useState('printed');
  const [all, setAll] = useState(defaults);
  const [cv, setCv] = useState(defaultCanvas); // canvas size, shared by every preset
  const [win, setWin] = useState(WINDOW_DEFAULTS); // Clear Window masks, shared by every preset
  const [drawing, setDrawing] = useState(null); // drawing a polygon or brush window on the preview
  const [frostTool, setFrostTool] = useState(null); // painting sharp or blurred areas for Frosted Silhouette
  const lastMode = useRef('effect');
  const [mode, setMode] = useState('effect');
  const [split, setSplit] = useState(50);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [guide, setGuide] = useState(true);
  const [picking, setPicking] = useState(false);
  const [ready, setReady] = useState(null);
  const [pickerOpen, setPickerOpen] = useState(false); // the effect list, open only while choosing
  const pickBtn = useRef(null); // an exported file waiting in the download dialog // eyedropper for the Brick Mosaic key colour
  const [welcome, setWelcome] = useState(true); // the opening screen; the editor is ready behind it
  const [drag, setDrag] = useState(false);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState('');
  const [job, setJob] = useState(null); // running video export
  const [loops, setLoops] = useState(1);
  const [maxEdge, setMaxEdge] = useState(0);
  const [fps, setFps] = useState(30);
  const [mp4Error, setMp4Error] = useState('');
  const [quality, setQuality] = useState('high'); // video bitrate for every export
  const S = all[preset];
  const custom = cv.size !== 'original', { w: CW, h: CH } = canvasSize(cv, src);
  // Stills are placed on the canvas once; video frames are placed as they arrive.
  const pic = useMemo(() => {
    if (src.video || !custom) return { ...src, w: CW, h: CH };
    const k = Math.min(1, 2160 / Math.max(CW, CH));
    return { ...src, w: CW, h: CH, draw: compose(surface(1, 1), src.draw, cv, src, Math.round(CW * k), Math.round(CH * k)) };
  }, [src, cv]);
  // Full-resolution picture for exports.
  const fullPic = () => (custom ? compose(surface(1, 1), src.full || src.draw, cv, src, CW, CH) : src.full || src.draw);

  // A still becomes a timeline when Still Motion is on in Disintegration.
  const isVideo = src.kind === 'video';
  // The effect's own motion on a still (if any), and animated Clear Windows.
  const T = preset === 'refract' && S.mode === 'textured' ? S.textured : null;
  const emOwn = preset === 'dissolve' && S.still ? { dur: S.loopDur, loop: S.loopOut, mirror: S.loopOut === 'pingpong' }
    : preset === 'brick' && S.motion !== 'none' ? { dur: S.loopDur, loop: S.loopOut, mirror: S.loopOut === 'pingpong' || (S.loopOut === 'seamless' && ['build', 'break', 'flip'].includes(S.motion)) }
    : T && T.glassMotion !== 'none' ? { dur: T.loopDur, loop: T.loopOut, mirror: T.loopOut === 'pingpong' }
    : preset === 'grain' ? grainTimeline(S[S.look])
    : preset === 'thermal' ? thermalTimeline(S)
    : preset === 'frost' ? frostTimeline(S)
    : preset === 'bitmap' ? bitmapTimeline(S)
    : preset === 'datamosh' ? datamoshTimeline(S)
    : preset === 'shatter' ? shatterTimeline(S)
    : FX[preset] ? FX[preset].timeline(S) : null;
  // Motion FX runs within the effect's own loop, or gives a still a loop of its own.
  const fxOn = mfxOn(preset, S), em = emOwn || (fxOn ? mfxTimeline(S.mfx) : null);
  const maskAnim = masksAnimated(win);
  const stillOn = !isVideo && (!!em || maskAnim);
  const tlDur = em ? em.dur : win.dur, tlLoop = em ? em.loop : 'cycle';

  const stageRef = useRef(null), fxRef = useRef(null), origRef = useRef(null), fileRef = useRef(null), frameRef = useRef(null);
  const live = useRef({}); // latest values for the imperative renderer
  // Grain Field reads the Refraction and Scanline Glitch settings for its combined layers.
  const SR0 = preset === 'grain' ? { ...S, links: { refract: all.refract, scan: all.scan } } : S;
  const SR = fxOn ? { ...SR0, mfx: { ...S.mfx, dur: em ? em.dur : S.mfx.loopDur } } : SR0;
  live.current = { src, pic, cv, custom, preset, S: SR, mode, box, playing, exporting: !!job, stillOn, win, tlDur, tlLoop };
  const eng = useRef({ raf: 0, settle: 0, quality: 1, changed: 0, hold: {}, grab: null, token: 0, t: 0 }).current; // t: timeline position of an animated still

  /* --- preview renderer: one frame feeds both canvases --- */
  const paint = useCallback(() => {
    eng.raf = 0;
    const { src: raw, pic: src, cv, custom, preset, S, mode, box, playing, stillOn, win } = live.current;
    if (!box.w || !fxRef.current) return;
    const moving = playing || performance.now() - eng.changed < 180;
    const dpr = Math.min(window.devicePixelRatio || 1, 2), k = dpr * Math.min(1, 2000 / (Math.max(box.w, box.h) * dpr)) * (moving ? eng.quality : 1);
    const W = Math.max(2, Math.round(box.w * k)), H = Math.max(2, Math.round((W * src.h) / src.w));
    let frame = src;
    if (src.video) { // freeze the frame so Original and Effect can never disagree
      const q = Math.min(1, 1920 / Math.max(src.w, src.h)), fw = Math.round(src.w * q), fh = Math.round(src.h * q);
      if (!eng.grab || eng.grab.width !== fw || eng.grab.height !== fh) eng.grab = surface(fw, fh);
      if (custom) compose(eng.grab, src.video, cv, raw, fw, fh); else eng.grab.getContext('2d').drawImage(src.video, 0, 0, fw, fh);
      frame = { draw: eng.grab, w: src.w, h: src.h, time: src.video.currentTime };
    }
    const t0 = performance.now();
    try {
      if (mode !== 'original') {
        const c = fxRef.current;
        if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
        renderEffect(c.getContext('2d'), W, H, frame, preset, S, { hold: playing ? eng.hold : null, time: src.video ? frame.time : eng.t, duration: src.duration || 0, still: stillOn, win, preview: true });
      }
      if (mode !== 'effect') {
        const c = origRef.current, x = c.getContext('2d');
        if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } else x.clearRect(0, 0, W, H);
        x.imageSmoothingQuality = 'high'; x.drawImage(frame.draw, 0, 0, W, H);
      }
    } catch (e) { setMsg({ bad: true, text: e.message }); }
    const ms = performance.now() - t0;
    if (moving) {
      eng.quality = ms > 24 ? Math.max(0.4, eng.quality * 0.85) : ms < 13 ? Math.min(1, eng.quality * 1.06) : eng.quality;
      clearTimeout(eng.settle);
      if (!playing) eng.settle = setTimeout(schedule, 200); // full-resolution pass once things stop
    }
  }, []);
  const schedule = useCallback(() => { if (!eng.raf) eng.raf = requestAnimationFrame(paint); }, [paint]);

  useLayoutEffect(() => { eng.changed = performance.now(); eng.hold = {}; schedule(); }, [S, preset]);
  useLayoutEffect(() => { eng.hold = {}; schedule(); }, [src, pic, mode, box, playing]);
  useLayoutEffect(() => { eng.changed = performance.now(); schedule(); }, [win]);

  // Glyph shapes change when the web font arrives.
  useEffect(() => { document.fonts?.load('700 20px "JetBrains Mono"').then(() => { fontsChanged(); schedule(); }).catch(() => {}); }, []);

  useLayoutEffect(() => {
    const fit = () => {
      const r = stageRef.current.getBoundingClientRect(), k = Math.min(r.width / CW, r.height / CH);
      if (k > 0) setBox({ w: Math.max(1, Math.floor(CW * k)), h: Math.max(1, Math.floor(CH * k)) });
    };
    const ro = new ResizeObserver(fit);
    ro.observe(stageRef.current); fit();
    return () => ro.disconnect();
  }, [CW, CH]);
  useEffect(() => setMaxEdge(Math.max(CW, CH) > 1920 ? 1920 : 0), [CW, CH]);

  /* --- video playback --- */
  useEffect(() => {
    const v = src.video;
    if (!v) return;
    const unwatch = watchFrames(v, 30, () => { paint(); setTime(v.currentTime); });
    const on = {
      play: () => setPlaying(true), pause: () => setPlaying(false), ended: () => { setPlaying(false); setTime(src.duration); },
      seeking: () => { eng.hold = {}; },
      seeked: () => {
        setTime(v.currentTime); schedule();
        if (eng.wanted != null) { const t = eng.wanted; eng.wanted = null; v.currentTime = t; }
      },
    };
    for (const k in on) v.addEventListener(k, on[k]);
    return () => {
      unwatch(); eng.wanted = null;
      for (const k in on) v.removeEventListener(k, on[k]);
    };
  }, [src]);

  /* --- still timeline --- */
  useEffect(() => {
    if (isVideo) return;
    if (!stillOn) { setPlaying(false); return; }
    if (eng.t > tlDur) { eng.t %= tlDur; setTime(eng.t); schedule(); }
    if (!playing) return;
    let id = 0, last = performance.now();
    const tick = (now) => {
      const D = live.current.tlDur, next = eng.t + Math.max(0, now - last) / 1000; last = now;
      if (live.current.tlLoop === 'once' && next >= D) { eng.t = D; paint(); setTime(eng.t); setPlaying(false); return; } // Play Once stops on its last frame
      eng.t = next % D;
      paint(); setTime(eng.t);
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [src, stillOn, playing, tlDur]);

  const seek = (t) => {
    setTime(t);
    if (!src.video) { eng.t = t; eng.changed = performance.now(); schedule(); return; }
    const v = src.video;
    if (v.seeking) eng.wanted = t; else v.currentTime = t; // one seek at a time keeps scrubbing responsive
  };
  const toggle = () => {
    const v = src.video;
    if (!v) { if (!playing && tlLoop === 'once' && eng.t >= tlDur - 0.01) { eng.t = 0; setTime(0); } return setPlaying(!playing); }
    if (!v.paused) return v.pause();
    if (v.ended || v.currentTime >= src.duration - 0.02) v.currentTime = 0;
    v.play().catch(() => setMsg({ bad: true, text: 'The browser blocked playback. Press Play again.' }));
  };

  /* --- files --- */
  const swap = (next) => {
    const old = live.current.src;
    setMsg(null); setPlaying(false); setMp4Error('');
    eng.t = next.video ? 0 : 0.35 * live.current.S.loopDur || 0; setTime(eng.t); // stills open on a frame that shows the effect
    setSrc(next);
    if (old !== next) setTimeout(() => closeVideo(old), 0);
  };
  const open = async (file) => {
    if (!file || live.current.exporting) return;
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const isVideo = file.type.startsWith('video/') || /^(mp4|m4v|mov|webm|ogv|mkv|avi)$/.test(ext);
    const isImage = file.type.startsWith('image/') || /^(png|jpe?g|webp|gif|bmp|svg|avif|heic|heif|tiff?)$/.test(ext);
    if (!isVideo && !isImage) return setMsg({ bad: true, text: `“${file.name}” is not an image or video. Use PNG, JPG, WebP, GIF, MP4, WebM or MOV.` });
    const token = ++eng.token;
    setBusy('Opening…');
    try {
      const next = await (isVideo ? openVideo(file) : openImage(file));
      if (token !== eng.token) return closeVideo(next);
      swap(next);
      setWelcome(false);
    } catch {
      if (token === eng.token) setMsg({ bad: true, text: isVideo ? `This browser cannot decode “${file.name}”. Try an MP4 (H.264) or WebM file.` : `This browser cannot open “${file.name}”. Try PNG, JPG or WebP.` });
    } finally { if (token === eng.token) setBusy(''); }
  };
  useEffect(() => {
    let depth = 0;
    const has = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
    const on = {
      dragenter: (e) => { if (has(e)) { e.preventDefault(); depth++; setDrag(true); } },
      dragover: (e) => { if (has(e)) e.preventDefault(); },
      dragleave: (e) => { if (has(e) && --depth <= 0) { depth = 0; setDrag(false); } },
      drop: (e) => { if (has(e)) { e.preventDefault(); depth = 0; setDrag(false); open(e.dataTransfer.files[0]); } },
    };
    for (const k in on) window.addEventListener(k, on[k]);
    return () => { for (const k in on) window.removeEventListener(k, on[k]); };
  }, []);

  // With no file loaded, each preset shows the demo that suits it. Uploaded media stays.
  useEffect(() => { if (src.kind === 'demo' && src !== demoFor(preset)) swap(demoFor(preset)); setFrostTool(null); }, [preset]);

  // The effect list closes with Escape or a click outside it.
  useEffect(() => {
    if (!pickerOpen) return;
    const key = (e) => { if (e.key === 'Escape') { setPickerOpen(false); pickBtn.current?.focus(); } };
    const away = (e) => { if (!e.target.closest('#preset-list, .picker-bar')) setPickerOpen(false); };
    window.addEventListener('keydown', key); window.addEventListener('pointerdown', away);
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('pointerdown', away); };
  }, [pickerOpen]);

  /* --- settings --- */
  const set = (k, v) => setAll((a) => {
    const s = { ...a[preset], [k]: v };
    if (k === 'black') s.black = Math.min(v, s.white - 1);
    if (k === 'animStart') s.animStart = Math.min(v, s.animEnd - 1);
    if (k === 'animEnd') s.animEnd = Math.max(v, s.animStart + 1);
    if (k === 'white') s.white = Math.max(v, s.black + 1);
    return { ...a, [preset]: s };
  });

  // Choosing a moving style on a still turns its timeline on.
  const setStill = (on, more) => {
    if (on && !S.still) { eng.t = 0.35 * S.loopDur; setTime(eng.t); }
    setAll((a) => ({ ...a, [preset]: { ...a[preset], ...more, still: on } }));
  };
  const setMotion = (v) => {
    // Melt hangs best from a boundary that climbs. Only an untouched direction is switched.
    const more = { motion: v, ...(v === 'melt' && S.dissolveDir === 0 ? { dissolveDir: 90 } : v !== 'melt' && S.motion === 'melt' && S.dissolveDir === 90 ? { dissolveDir: 0 } : {}) };
    if (!isVideo && v !== 'static') setStill(true, more); else setAll((a) => ({ ...a, [preset]: { ...a[preset], ...more } }));
  };

  // Refraction keeps one settings group per mode; these read and write the active one.
  const M = preset === 'refract' ? S[S.mode] : null;
  const setM = (k, v) => setAll((a) => ({ ...a, refract: { ...a.refract, [a.refract.mode]: { ...a.refract[a.refract.mode], [k]: v } } }));

  // Grain Field keeps one settings group per look.
  const Gk = preset === 'grain' ? S[S.look] : null;
  const setGrain = (patch) => setAll((a) => ({ ...a, grain: { ...a.grain, [a.grain.look]: { ...a.grain[a.grain.look], ...patch } } }));
  const setG = (k, v) => setGrain({ [k]: v });

  // Brick Mosaic helpers: several settings at once, section resets, the frame on screen,
  // and the eyedropper that reads the source under a click.
  const setMfx = (patch) => setAll((a) => ({ ...a, [preset]: { ...a[preset], mfx: { ...MFX_DEFAULTS, ...a[preset].mfx, ...patch } } }));
  const setMany = (patch) => setAll((a) => ({ ...a, [preset]: { ...a[preset], ...patch } }));
  const resetKeys = (keys) => { const d = defaults()[preset]; setMany(Object.fromEntries(keys.map((k) => [k, d[k]]))); };
  const currentFrame = () => (src.video ? { draw: eng.grab || src.video, w: CW, h: CH } : { draw: pic.draw, w: CW, h: CH });
  const pickAt = (e) => {
    const r = frameRef.current.getBoundingClientRect(), f = currentFrame(), dw = f.draw.width || f.draw.videoWidth, dh = f.draw.height || f.draw.videoHeight;
    const c = surface(1, 1), x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(f.draw, Math.floor(((e.clientX - r.left) / r.width) * dw), Math.floor(((e.clientY - r.top) / r.height) * dh), 1, 1, 0, 0, 1, 1);
    const d = x.getImageData(0, 0, 1, 1).data;
    setMany({ keyColor: rgbHex([d[0], d[1], d[2]]), maskMode: 'color' });
    setPicking(false);
  };

  /* --- export --- */
  const save = async (blob, name, note) => {
    try { await saveFile(blob, name); setMsg({ text: `Saved ${name}.${note || ''}` }); }
    catch (e) {
      if (e?.code === 'declined' || e?.code === 'rate_limited') {
        setMsg({ text: SAVE_ERRORS[e.code], action: { label: 'Save again', run: () => save(blob, name, note) } });
        return;
      }
      if (e?.code === 'too_large') setMsg({ bad: true, text: SAVE_ERRORS.too_large });
      setReady({ blob, name, note: note ? `. ${note.trim()}` : '' }); // every other case: hand the file over directly
    }
  };
  const exportPng = async () => {
    setBusy('Rendering PNG…'); setMsg(null);
    const c = surface(1, 1);
    try {
      const w = CW, h = CH, set = structuredClone(SR), still = { draw: src.video ? null : fullPic(), w, h }, time = src.video ? src.video.currentTime : eng.t;
      if (src.video) still.draw = custom ? compose(surface(1, 1), src.video, cv, src, w, h) : compose(surface(1, 1), src.video, defaultCanvas, src, w, h);
      await new Promise((r) => setTimeout(r, 30)); // let the button state show
      c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      if (!ctx || c.width !== w) throw new Error();
      renderEffect(ctx, w, h, still, preset, set, { transparent: set.transparent, time, duration: src.duration || 0, still: stillOn, win, decor: win.decorExport });
      const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
      if (!blob) throw new Error();
      const at = src.video || stillOn ? `-${time.toFixed(2).replace('.', '_')}s` : '';
      setBusy('');
      await save(blob, `${stem(src.name)}-${preset}${at}.png`, ` ${w} × ${h} px.`);
    } catch { setMsg({ bad: true, text: `This browser could not render a ${CW} × ${CH} px PNG. Try a smaller canvas or source image.` }); }
    finally { setBusy(''); c.width = c.height = 1; }
  };

  // Places export frames on the canvas, no larger than the output needs.
  const placer = () => {
    if (!custom) return (v) => v;
    const c = surface(1, 1), [W, H] = outputSize(CW, CH, maxEdge);
    return (v) => compose(c, v, cv, src, W, H);
  };
  const startVideo = async (format) => {
    const v = src.video, back = { t: v?.currentTime, playing: v ? !v.paused : playing };
    if (v) v.pause(); else setPlaying(false);
    setMsg(null);
    const ctl = new AbortController();
    setJob({ format, done: 0, of: isVideo ? src.duration : 1, phase: isVideo ? 'record' : 'render', cancel: () => ctl.abort() });
    let done = null;
    try {
      done = stillOn ? await exportStill({
        src: { ...pic, full: Math.max(CW, CH) > 2160 && !maxEdge ? fullPic() : undefined }, preset, settings: SR, format, caps, fps, maxEdge, loops, signal: ctl.signal, onProgress: (p) => setJob((j) => j && { ...j, ...p }),
        timing: { dur: tlDur, loop: tlLoop, mirror: !!em && em.mirror && !maskAnim }, win: structuredClone(win), quality,
      }) : await exportVideo({
        url: src.url, w: CW, h: CH, frame: placer(), duration: src.duration, audio: src.audio, preset, settings: SR, format, caps, fps, maxEdge, signal: ctl.signal, win: structuredClone(win), quality,
        onProgress: (t) => setJob((j) => j && { ...j, done: t }),
      });
    } catch (e) {
      if (e.cancelled) setMsg({ text: 'Export cancelled. Nothing was saved.' });
      else {
        if (format === 'mp4') setMp4Error(e.message);
        setMsg({ bad: true, text: `${format === 'mp4' ? 'MP4' : 'WebM'} export failed. ${e.message}` });
      }
    } finally {
      setJob(null);
      if (v && Math.abs(v.currentTime - back.t) > 0.001) v.currentTime = back.t;
      if (back.playing) { if (v) v.play().catch(() => {}); else setPlaying(true); }
      schedule();
    }
    if (done) await save(done.blob, `${stem(src.name)}-${preset}${stillOn ? `-${T ? T.glassMotion : Gk ? `${S.look}-${Gk.motion}` : preset === 'thermal' ? 'thermal' : preset === 'frost' || preset === 'bitmap' ? `${preset}-${S.motion}` : preset === 'datamosh' ? `datamosh-${S.mode}` : preset === 'shatter' || FX[preset] ? `${S.look}` : S.motion || 'window'}-loop` : ''}.${format}`, ` ${done.W} × ${done.H} px, ${done.frames} frames${done.dropped > done.frames * 0.03 ? `; ${done.dropped} were skipped because this computer could not keep up. A smaller size will be smoother` : ''}.`);
  };

  /* --- split divider --- */
  const moveSplit = (e) => { const r = frameRef.current.getBoundingClientRect(); setSplit(Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100))); };
  const splitKey = (e) => {
    const d = { ArrowLeft: -2, ArrowRight: 2, Home: -100, End: 100 }[e.key];
    if (d) { e.preventDefault(); setSplit((s) => Math.min(100, Math.max(0, s + d))); }
  };

  const props = (list, disabled) => list.map(([k, label, min, max, step, fmt]) => <Slider key={k} {...{ k, label, min, max, step, fmt, set, disabled }} value={S[k]} def={defaults()[preset][k]} />);
  const hasRegion = preset === 'scan' || (preset === 'dissolve' && S.regionMode === 'rect');
  const atTime = (v) => `${((v / 100) * (src.duration || 0)).toFixed(1)} s`;
  const live100 = preset === 'dissolve' ? Math.round((stillOn ? stillProgress(S, time) : progressAt(S, time, isVideo ? src.duration : 0)) * 100) : 0;
  const hasOrigin = preset === 'dissolve' && S.motion === 'entropy', tl = isVideo ? src.duration : tlDur, canRecord = isVideo || stillOn;
  const newPattern = (k) => <button className="reset" onClick={() => set(k, 1 + Math.floor(Math.random() * 99999))}>New Pattern</button>;
  const charset = <div>
    <label htmlFor="charset">Character Set</label>
    <input id="charset" className="text num" value={S.charset || ''} spellCheck="false" autoComplete="off" autoCapitalize="off" onChange={(e) => set('charset', e.target.value)} />
    {!uniqueChars(S.charset || '').length && <p className="hint">Type at least one character to draw with.</p>}
  </div>;
  const guideToggle = <Check id="guide" label="Show Guides" value={guide} onChange={setGuide} />;
  const [ow, oh] = outputSize(CW, CH, 0), [cw, ch] = outputSize(CW, CH, 1920);
  const willBeSilent = isVideo && src.audio !== false && (caps.mp4 && !mp4Error ? !caps.mp4Audio : !caps.webmAudio);
  const showWebm = caps.webm && (!caps.mp4 || mp4Error);

  return (
    <div className="app">
      <claude-header class="top">
        <h1 lang="vi">Xưởng Muôn Hình Muôn Vẻ</h1>
        <span className="file" title={src.name}>{busy || `${src.name}, ${src.w} × ${src.h} px${custom ? `, canvas ${CW} × ${CH} px` : ''}`}</span>
        {src.kind !== 'demo' && <button onClick={() => swap(demoFor(preset))} disabled={!!job}>Demo</button>}
        <button className="main" onClick={() => fileRef.current.click()} disabled={!!job}>Upload</button>
        <input ref={fileRef} id="file" type="file" accept="image/*,video/*" hidden onChange={(e) => { open(e.target.files[0]); e.target.value = ''; }} />
      </claude-header>

      <main className="left">
        <div className="stage" ref={stageRef}>
          <div className="frame" ref={frameRef} style={{ width: box.w, height: box.h }}>
            <canvas ref={origRef} id="original" hidden={mode === 'effect'} style={{ display: mode === 'effect' ? 'none' : 'block' }} role="img" aria-label="Original" />
            <canvas ref={fxRef} id="effect" style={{ display: mode === 'original' ? 'none' : 'block', clipPath: mode === 'split' ? `inset(0 0 0 ${split}%)` : 'none' }} role="img" aria-label={`${PRESETS[preset].name} effect`} />
            {(win.masks.length > 0 || drawing) && win.enabled && guide && mode !== 'original' && !job && <MaskLayer win={win} setWin={setWin} time={src.video ? time : eng.t} frame={frameRef} drawing={drawing} setDrawing={setDrawing} />}
            {hasRegion && guide && mode !== 'original' && !job && <RegionBox value={S.region} onChange={(v) => set('region', v)} frame={frameRef} />}
            {hasOrigin && guide && mode !== 'original' && !job && <OriginDot value={S.origin} onChange={(v) => set('origin', v)} frame={frameRef} />}
            {preset === 'refract' && S.mode === 'prism' && guide && mode !== 'original' && !job && <OriginDot value={M.center} onChange={(v) => setM('center', v)} frame={frameRef} />}
            {preset === 'refract' && S.mode === 'slice' && guide && mode !== 'original' && !job && <FocusLine value={M.focus} angle={M.angle} onChange={(v) => setM('focus', v)} frame={frameRef} />}
            {preset === 'brick' && stillOn && ['build', 'break', 'flip'].includes(S.motion) && guide && mode !== 'original' && !job && <OriginDot value={S.motionOrigin} onChange={(v) => set('motionOrigin', v)} frame={frameRef} />}
            {Gk && (Gk.dirMode === 'radial' || (stillOn && ['breathing', 'evaporation'].includes(Gk.motion))) && guide && mode !== 'original' && !job && <OriginDot value={Gk.origin} onChange={(v) => setG('origin', v)} frame={frameRef} />}
            {FX_TOOLS[preset] && FX_TOOLS[preset][frostTool] && mode !== 'original' && !job && <FrostPaint S={S} setMany={setMany} tool={frostTool} setTool={setFrostTool} frame={frameRef} tools={FX_TOOLS[preset]} />}
            {preset === 'frost' && frostTool && mode !== 'original' && !job && <FrostPaint S={S} setMany={setMany} tool={frostTool} setTool={setFrostTool} frame={frameRef} />}
            {picking && <div className="picker" onClick={pickAt} aria-label="Click to pick the key colour" />}
            {mode === 'split' && <>
              <span className="side" style={{ left: 10 }}>Original</span><span className="side" style={{ right: 10 }}>Effect</span>
              <div className="divider" role="slider" tabIndex="0" aria-label="Split position" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round(split)}
                style={{ left: `${split}%` }} onKeyDown={splitKey}
                onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); moveSplit(e); }}
                onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) moveSplit(e); }} />
            </>}
          </div>
          {drag && <div className="drop">Drop an image or video</div>}
        </div>
        <div className="under">
          <button className="eye" aria-pressed={mode === 'original'} onClick={() => { if (mode === 'original') setMode(lastMode.current); else { lastMode.current = mode; setMode('original'); } }}>{mode === 'original' ? 'Show Effect' : 'Hide Effect'}</button>
          <div className="seg" role="group" aria-label="Preview mode">
            {['original', 'effect', 'split'].map((m) => <button key={m} aria-pressed={mode === m} onClick={() => setMode(m)}>{m[0].toUpperCase() + m.slice(1)}</button>)}
          </div>
          {canRecord && <div className="transport">
            <button className="play" onClick={toggle} disabled={!!job}>{playing ? 'Pause' : 'Play'}</button>
            <Range id="seek" label="Seek" min={0} max={tl} step={0.01} value={Math.min(time, tl)} text={timecode(time)} onChange={seek} disabled={!!job} />
            <span className="time num">{isVideo ? `${clock(time)} / ${clock(tl)}` : `${timecode(time)} / ${timecode(tl)}`}</span>
          </div>}
        </div>
      </main>

      <aside className="panel" aria-label="Settings">
        {/* One compact row shows the effect in use; the full list opens on demand. */}
        <div className="picker-bar">
          <button ref={pickBtn} className="current" aria-haspopup="true" aria-expanded={pickerOpen} aria-controls="preset-list" onClick={() => setPickerOpen(!pickerOpen)}>
            <Thumb id={preset} />
            <span><small>{GROUPS.find(([, ids]) => ids.includes(preset))?.[0]}</small>{PRESETS[preset].name}</span>
            <b aria-hidden="true">{pickerOpen ? 'Close' : 'Change'}</b>
          </button>
        </div>
        <div className="tabs" id="preset-list" role="tablist" aria-label="Effects" hidden={!pickerOpen}>
          {GROUPS.map(([group, ids]) => <Fragment key={group}>
            <h2 className="group">{group}</h2>
            {ids.map((id) => <button key={id} id={`tab-${id}`} role="tab" aria-selected={preset === id} aria-controls="controls"
              onClick={() => { setPreset(id); setPickerOpen(false); pickBtn.current?.focus(); }}><Thumb id={id} /><span>{PRESETS[id].name}</span></button>)}
          </Fragment>)}
        </div>
        <div className="controls" id="controls" role="tabpanel" aria-labelledby={`tab-${preset}`}>
          <CanvasPanel cv={cv} setCv={setCv} src={src} w={CW} h={CH} disabled={!!job} />
          <WindowPanel win={win} setWin={setWin} time={src.video ? time : eng.t} isVideo={isVideo} aspect={CW / CH} drawing={drawing} setDrawing={setDrawing}
            preserveWorks={preset === 'refract' && S.mode === 'textured'} tl={tl} maskOnlyTimeline={!em}
            check={(id, label, value, onChange) => <Check key={id} id={id} label={label} value={value} onChange={onChange} />}
            slider={(k, label, min, max, step, fmt, value, onSet) => <Slider key={k} {...{ k, label, min, max, step, fmt, value }} set={(_, v) => onSet(v)} />} />
          {preset === 'scan' && <>
            <h2>Slices</h2>
            {props([['sliceHeight', 'Slice Height', 2, 120, 1, px], ['sliceDensity', 'Slice Density', 0, 100, 1, pct], ['shiftDistance', 'Shift Distance', 0, 700, 5, px]])}
            <Choice label="Shift Direction" options={[['left', 'Left'], ['right', 'Right'], ['both', 'Both']]} value={S.shiftDir} onChange={(v) => set('shiftDir', v)} />
            {props([['smear', 'Smear Length', 0, 700, 5, px], ['scanlines', 'Scanline Opacity', 0, 100, 1, pct]])}
            <Check id="mono" label="Monochrome" value={S.mono} onChange={(v) => set('mono', v)} />
            {newPattern('seed')}
            <h2>Region</h2>
            <p className="hint">Drag the box on the preview to place the tearing. Drag its edges to resize.</p>
            {guideToggle}
            <h2>Animation</h2>
            <Check id="animate" label="Animate" value={S.animate} disabled={!isVideo} onChange={(v) => set('animate', v)} />
            {isVideo ? props([['glitchRate', 'Glitch Rate', 1, 30, 1, (v) => `${v} / s`]], !S.animate) : <p className="hint">Open a video to change the pattern over time.</p>}
          </>}
          {preset === 'dissolve' && <>
            <Choice label="Mark Style" options={[['dust', 'Dust'], ['glyphs', 'Glyphs']]} value={S.mode} onChange={(v) => set('mode', v)} />
            <Choice label="Motion Style" options={[['static', 'Static'], ['melt', 'Melt'], ['entropy', 'Entropy']]} value={S.motion} onChange={setMotion} />
            <h2>Dissolve</h2>
            {(S.animate && isVideo) || stillOn
              ? <div className="row"><span>Progress now</span><output className="num">{live100}%</output></div>
              : props([['progress', 'Progress', 0, 100, 1, pct]])}
            {S.motion === 'static' ? props(DRIFT) : props(S.motion === 'melt' ? [DRIFT[0], SOFT] : [SOFT])}
            {S.motion === 'melt' && <><h2>Melt</h2>{props(MELT)}</>}
            {S.motion === 'entropy' && <><h2>Entropy</h2><p className="hint">Drag the target on the preview to set Dissolve Origin.</p>{props(ENTROPY)}{guideToggle}</>}
            <h2>{S.mode === 'dust' ? 'Dust' : 'Glyphs'}</h2>
            {S.mode === 'glyphs' && charset}
            {props(MARKS[S.mode])}
            {S.motion === 'static' ? props(S.mode === 'dust' ? DUST : GLYPH) : S.mode === 'glyphs' && props(GLYPH.filter(([k]) => k !== 'rowStretch'))}
            {newPattern('seed')}
            <h2>Region</h2>
            <Choice label="Apply to" options={[['full', 'Frame'], ['rect', 'Box'], ['alpha', 'Alpha']]} value={S.regionMode} onChange={(v) => set('regionMode', v)} />
            {S.regionMode === 'rect' && S.motion !== 'entropy' && guideToggle}
            {S.regionMode === 'alpha' && <p className="hint">Fits the dissolve to the visible part of a transparent image. Opaque files use the whole frame.</p>}
            {isVideo ? <>
              <h2>Animation</h2>
              <Check id="animate" label="Animate Progress" value={S.animate} onChange={(v) => set('animate', v)} />
              {S.animate && props([['animStart', 'Start Time', 0, 99, 1, atTime], ['animEnd', 'End Time', 1, 100, 1, atTime], ['animFrom', 'Start Progress', 0, 100, 1, pct], ['animTo', 'End Progress', 0, 100, 1, pct]])}
            </> : <>
              <h2>Still Motion</h2>
              <Check id="still" label="Animate This Image" value={S.still} onChange={(v) => setStill(v)} />
              {S.still && <>
                <Choice label="Loop Out" options={[['pingpong', 'Ping-Pong'], ['cycle', 'Cycle']]} value={S.loopOut} onChange={(v) => set('loopOut', v)} />
                <p className="hint">{S.loopOut === 'cycle' ? 'Cycle cuts back to the intact image at the end of each loop.' : 'Ping-Pong returns to the intact image, so the loop has no visible jump.'}</p>
                {props([['loopDur', 'Loop Duration', 1, 12, 0.5, (v) => `${v.toFixed(1)} s`], ['maxDissolve', 'Max Dissolve', 0, 100, 1, pct]])}
                <Choice label="Easing" options={[['linear', 'Linear'], ['inout', 'Ease In-Out']]} value={S.easing} onChange={(v) => set('easing', v)} />
              </>}
            </>}
          </>}
          {preset === 'refract' && <>
            <h2>Mode</h2>
            <div className="sizes modes" role="group" aria-label="Refraction mode">
              {MODES.map(([k, t]) => <button key={k} aria-pressed={S.mode === k} onClick={() => set('mode', k)}>{t}</button>)}
            </div>
            {S.mode === 'textured' ? <GlassPanel G={M} set={setM} setMany={(patch) => setAll((a) => ({ ...a, refract: { ...a.refract, textured: { ...a.refract.textured, ...patch } } }))}
              resetKeys={(keys) => setAll((a) => ({ ...a, refract: { ...a.refract, textured: { ...a.refract.textured, ...Object.fromEntries(keys.map((k) => [k, GLASS_DEFAULTS[k]])) } } }))}
              resetAll={() => setAll((a) => ({ ...a, refract: { ...a.refract, textured: { ...GLASS_DEFAULTS } } }))} frame={currentFrame} isVideo={isVideo} srcKey={`${src.name}|${CW}x${CH}`}
              newSeed={(k) => setM(k, 1 + Math.floor(Math.random() * 99999))}
              slider={(k, label, min, max, step, fmt, disabled) => <Slider key={k} {...{ k, label, min, max, step, fmt, disabled }} value={M[k]} def={GLASS_DEFAULTS[k]} set={(kk, v) => (kk === 'cellW' && M.lockAspect ? setAll((a) => ({ ...a, refract: { ...a.refract, textured: { ...a.refract.textured, cellW: v, cellH: v } } })) : setM(kk, v))} />}
              check={(id, label, value, onChange) => <Check key={id} id={id} label={label} value={value} onChange={onChange} />}
              swatch={(k, label) => <Swatch key={k} id={k} label={label} value={M[k]} onChange={(v) => setM(k, v)} />} />
            : BEND_ALL.concat(BENDS[S.mode]).map(([k, label, min, max, step, fmt]) => <Slider key={S.mode + k} {...{ k, label, min, max, step, fmt }} value={M[k]} set={setM} def={defaults().refract[S.mode][k]} />)}
            {(S.mode === 'prism' || S.mode === 'slice') && <><p className="hint">{S.mode === 'prism' ? 'Drag the target on the preview to move the Refraction Center.' : 'Drag the handle on the preview to move the focus line, where tearing is strongest.'}</p>{guideToggle}</>}
          </>}
          {preset === 'lines' && <>
            <h2>Lines</h2>
            <Choice label="Line Angle" options={[['vertical', 'Vertical'], ['horizontal', 'Horizontal'], ['custom', 'Custom']]} value={S.lineMode} onChange={(v) => set('lineMode', v)} />
            {S.lineMode === 'custom' && props([['angle', 'Custom Angle', -90, 90, 1, (v) => `${v}°`]])}
            {props([['lineSpacing', 'Line Spacing', 3, 40, 0.5, px], ['lineWidth', 'Max Line Width', 20, 300, 1, (v) => `${v}% of spacing`], ['cutoff', 'Highlight Cutoff', 0, 60, 1, pct], ['rough', 'Ink Roughness', 0, 100, 1, pct], ['dropout', 'Ink Dropout', 0, 100, 1, pct]])}
            <p className="hint">{S.lineWidth > 100 ? `At full ink the lines (${lineAngle(S)}°) are wider than their spacing, so shadows merge into solid ink.` : 'Raise Max Line Width above 100% to let shadow lines merge.'}</p>
          </>}
          {isGrid(preset) && <>
          <h2>{{ printed: 'Dots and paper', halftone: 'Dots and smear', char: 'Characters', led: 'LEDs and light' }[preset]}</h2>
          <Slider k="cell" label="Cell Size" min={3} max={30} step={0.5} fmt={px} value={S.cell} set={set} />
          {preset === 'char' && <>
            {charset}
            {props([['charMix', 'Random Mix', 0, 100, 1, (v) => (v ? `${v}%` : 'Off')]])}
            <p className="hint">{S.charMix ? 'Cells pick freely among nearby characters in your set, so similar tones show different letters.' : 'Each tone uses one character. Raise Random Mix to vary them.'}</p>
            {S.charMix > 0 && newPattern('charSeed')}
          </>}
          {preset === 'led' && <div className="check"><span>LED Shape</span><div className="seg" role="group" aria-label="LED Shape">
            {[['circle', 'Circle'], ['square', 'Rounded Square']].map(([v, t]) => <button key={v} aria-pressed={S.shape === v} onClick={() => set('shape', v)}>{t}</button>)}
          </div></div>}
          {props(OWN[preset])}
          </>}

          {preset === 'grain' && <GrainPanel look={S.look} G={Gk} setLook={(id) => setAll((a) => ({ ...a, grain: { ...a.grain, look: id } }))} set={setG} setMany={setGrain}
            resetKeys={(keys) => setGrain(Object.fromEntries(keys.map((k) => [k, structuredClone(GRAIN_LOOKS[S.look][k])])))} resetAll={() => setGrain(structuredClone(GRAIN_LOOKS[S.look]))}
            frame={currentFrame} isVideo={isVideo} srcKey={`${src.name}|${CW}x${CH}`} quality={quality} setQuality={setQuality}
            newSeed={(k) => setG(k, 1 + Math.floor(Math.random() * 99999))}
            slider={(k, label, min, max, step, fmt, disabled) => <Slider key={k} {...{ k, label, min, max, step, fmt, disabled }} value={Gk[k]} def={GRAIN_LOOKS[S.look][k]} set={setG} />}
            check={(id, label, value, onChange) => <Check key={id} id={id} label={label} value={value} onChange={onChange} />} />}
          {preset === 'thermal' && <ThermalPanel S={S} set={set} setMany={setMany} resetKeys={resetKeys} frame={currentFrame} isVideo={isVideo} srcKey={`${src.name}|${CW}x${CH}`}
            slider={(k, label, min, max, step, fmt, disabled) => <Slider key={k} {...{ k, label, min, max, step, fmt, disabled, set }} value={S[k]} def={defaults().thermal[k]} />}
            check={(id, label, value, onChange) => <Check key={id} id={id} label={label} value={value} onChange={onChange} />}
            swatch={(k, label) => <Swatch key={k} id={`t-${k}`} label={label} value={S[k]} onChange={(v) => set(k, v)} />} />}
          {preset === 'brick' && <BrickPanel S={S} set={set} setMany={setMany} resetKeys={resetKeys} frame={currentFrame} isVideo={isVideo} guideToggle={guideToggle} picking={picking} startPick={() => setPicking(!picking)} newSeed={(k) => set(k, 1 + Math.floor(Math.random() * 99999))}
            slider={(k, label, min, max, step, fmt) => <Slider key={k} {...{ k, label, min, max, step, fmt, set }} value={S[k]} />}
            check={(id, label, value, onChange) => <Check key={id} id={id} label={label} value={value} onChange={onChange} />}
            swatch={(k, label) => <Swatch key={k} id={k} label={label} value={S[k]} onChange={(v) => set(k, v)} />} />}
          {preset === 'frost' && <FrostPanel S={S} set={set} setMany={setMany} resetKeys={resetKeys} frame={currentFrame} isVideo={isVideo} srcKey={`${src.name}|${CW}x${CH}`} tool={frostTool} setTool={setFrostTool}
            slider={(k, label, min, max, step, fmt, disabled) => <Slider key={k} {...{ k, label, min, max, step, fmt, disabled, set }} value={S[k]} def={defaults().frost[k]} />}
            check={(id, label, value, onChange) => <Check key={id} id={id} label={label} value={value} onChange={onChange} />}
            swatch={(k, label) => <Swatch key={k} id={`f-${k}`} label={label} value={S[k]} onChange={(v) => set(k, v)} />} />}
          {preset === 'bitmap' && <BitmapPanel S={S} set={set} setMany={setMany} resetKeys={resetKeys} frame={currentFrame} isVideo={isVideo} srcKey={`${src.name}|${CW}x${CH}`}
            slider={(k, label, min, max, step, fmt, disabled) => <Slider key={k} k={`bm${k}`} {...{ label, min, max, step, fmt, disabled }} value={S[k]} def={defaults().bitmap[k]} set={(_, v) => set(k, v)} />}
            check={(id, label, value, onChange) => <Check key={id} id={id} label={label} value={value} onChange={onChange} />}
            swatch={(k, label) => <Swatch key={k} id={`bm-${k}`} label={label} value={S[k]} onChange={(v) => set(k, v)} />} />}
          {preset === 'datamosh' && <DatamoshPanel S={S} set={set} setMany={setMany} resetKeys={resetKeys} frame={currentFrame} isVideo={isVideo} srcKey={`${src.name}|${CW}x${CH}`}
            slider={(k, label, min, max, step, fmt, disabled) => <Slider key={k} k={`dm${k}`} {...{ label, min, max, step, fmt, disabled }} value={S[k]} def={defaults().datamosh[k]} set={(_, v) => set(k, v)} />}
            check={(id, label, value, onChange) => <Check key={id} id={id} label={label} value={value} onChange={onChange} />}
            swatch={(k, label) => <Swatch key={k} id={`dm-${k}`} label={label} value={S[k]} onChange={(v) => set(k, v)} />} />}
          {preset === 'shatter' && <ShatterPanel S={S} set={set} setMany={setMany} resetKeys={resetKeys} frame={currentFrame} isVideo={isVideo} srcKey={`${src.name}|${CW}x${CH}`}
            slider={(k, label, min, max, step, fmt, disabled) => <Slider key={k} k={`sh${k}`} {...{ label, min, max, step, fmt, disabled }} value={S[k]} def={defaults().shatter[k]} set={(_, v) => set(k, v)} />}
            check={(id, label, value, onChange) => <Check key={id} id={id} label={label} value={value} onChange={onChange} />}
            swatch={(k, label) => <Swatch key={k} id={`sh-${k}`} label={label} value={S[k]} onChange={(v) => set(k, v)} />} />}
          {FX[preset] && <FxPanel key={preset} id={preset} tool={frostTool} setTool={setFrostTool} S={S} set={set} setMany={setMany} resetKeys={resetKeys} frame={currentFrame} srcKey={`${src.name}|${CW}x${CH}`}
            slider={(k, label, min, max, step, fmt, disabled) => <Slider key={k} k={`${preset}-${k}`} {...{ label, min, max, step, fmt, disabled }} value={S[k]} def={defaults()[preset][k]} set={(_, v) => set(k, v)} />}
            check={(id, label, value, onChange) => <Check key={id} id={id} label={label} value={value} onChange={onChange} />}
            swatch={(k, label) => <Swatch key={k} id={`${preset}-${k}`} label={label} value={S[k]} onChange={(v) => set(k, v)} />} />}
          {!FX[preset] && preset !== 'brick' && preset !== 'grain' && preset !== 'thermal' && preset !== 'frost' && preset !== 'bitmap' && preset !== 'datamosh' && preset !== 'shatter' && <>
          <h2>Levels</h2>
          {props([['black', 'Black Point', 0, 255, 1, String], ['white', 'White Point', 0, 255, 1, String], ['mid', 'Midtones', 0.4, 2.5, 0.05, (v) => v.toFixed(2)]])}
          <Check id="invert" label="Invert" value={S.invert} onChange={(v) => set('invert', v)} />

          {isGrid(preset) && <>
          <h2>Glitch</h2>
          <Check id="glitch" label="Enable Glitch" value={S.glitch} onChange={(v) => set('glitch', v)} />
          {S.glitch && <>
            {props(GLITCH)}
            {isVideo && props(GLITCH_SPEED)}
            {newPattern('glitchSeed')}
          </>}
          </>}

          <h2>Colour</h2>
          <div className="swatches">
            {(isGrid(preset) || S.mode === 'glyphs') && <Swatch id="fg" label="Foreground" value={S.fg} onChange={(v) => set('fg', v)} />}
            <Swatch id="bg" label="Background" value={S.bg} onChange={(v) => set('bg', v)} />
          </div>
          <Check id="transparent" label="Transparent PNG Background" value={S.transparent} onChange={(v) => set('transparent', v)} />
          </>}
          {MFX_PRESETS.includes(preset) && <MotionFXPanel M={S.mfx || MFX_DEFAULTS} setM={setMfx} isVideo={isVideo} ownTimeline={!!emOwn}
            slider={(k, label, min, max, step, fmt, disabled) => <Slider key={k} k={`fx${k}`} {...{ label, min, max, step, fmt, disabled }} value={(S.mfx || MFX_DEFAULTS)[k]} def={MFX_DEFAULTS[k]} set={(_, v) => setMfx({ [k]: v })} />}
            check={(id, label, value, onChange) => <Check key={id} id={id} label={label} value={value} onChange={onChange} />}
            swatch={(k, label) => <Swatch key={k} id={`mfx-${k}`} label={label} value={(S.mfx || MFX_DEFAULTS)[k]} onChange={(v) => setMfx({ [k]: v })} />} />}
          {FX[preset] || preset === 'grain' || preset === 'thermal' || preset === 'frost' || preset === 'bitmap' || preset === 'datamosh' || preset === 'shatter' ? null : preset === 'refract'
            ? S.mode !== 'textured' && <button className="reset" onClick={() => setAll((a) => ({ ...a, refract: { ...a.refract, [S.mode]: defaults().refract[S.mode] } }))}>Reset {MODES.find(([k]) => k === S.mode)[1]}</button>
            : <button className="reset" onClick={() => setAll((a) => ({ ...a, [preset]: defaults()[preset] }))}>{preset === 'brick' ? 'Reset All Brick Settings' : 'Reset Preset'}</button>}
        </div>

        <div className="export">
          {job ? <>
            <div role="status">{job.phase === 'render' ? <>Rendering frames <span className="num">{job.done} / {job.of}</span></> : <>Recording {job.format === 'mp4' ? 'MP4' : 'WebM'} in real time <span className="num">{clock(job.done)} / {clock(job.of)}</span></>}</div>
            <div className="bar" role="progressbar" aria-label="Export progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.round((job.done / job.of) * 100)}><div style={{ width: `${(job.done / job.of) * 100}%` }} /></div>
            <p className="hint">Keep this tab visible. Recording pauses while it is hidden.</p>
            <button onClick={job.cancel}>Cancel</button>
          </> : canRecord ? <>
            {(caps.mp4 || caps.webm) && <div className="pair">
              <label htmlFor="size">Video size<select id="size" value={maxEdge} onChange={(e) => setMaxEdge(+e.target.value)}>
                <option value={0}>Original, {ow} × {oh}</option>
                {Math.max(ow, oh) > 1920 && <option value={1920}>1920 px max, {cw} × {ch}</option>}
              </select></label>
              <label htmlFor="fps">Frame rate<select id="fps" value={fps} onChange={(e) => setFps(+e.target.value)}>{[24, 30, 60].map((f) => <option key={f} value={f}>{f} fps</option>)}</select></label>
              {stillOn && <label htmlFor="loops">Loops<select id="loops" value={loops} onChange={(e) => setLoops(+e.target.value)}>{[1, 2, 3, 4, 6, 8, 12].map((n) => <option key={n} value={n}>{n}, {(n * tlDur).toFixed(1)} s</option>)}</select></label>}
            </div>}
            {(caps.reason || mp4Error) && <p className="hint">{caps.reason || `MP4 export failed: ${mp4Error}`}</p>}
            {willBeSilent && (caps.mp4 || caps.webm) && <p className="hint">{showWebm ? 'WebM' : 'MP4'} export will be silent</p>}
            <div className="pair">
              {caps.mp4 && <button className="main" disabled={!!busy} onClick={() => startVideo('mp4')}>Export MP4</button>}
              {showWebm && <button className={caps.mp4 ? '' : 'main'} disabled={!!busy} onClick={() => startVideo('webm')}>Export WebM</button>}
              <button className={caps.mp4 || caps.webm ? '' : 'main'} disabled={!!busy} onClick={exportPng}>Export PNG</button>
            </div>
          </> : <>
            {(preset === 'brick' || preset === 'dissolve') && <p className="hint">{preset === 'brick' ? 'To export a video of this image, choose a motion in the Motion section.' : 'To export a video of this image, turn on Animate This Image under Still Motion.'}</p>}
            <button className="main" disabled={!!busy} onClick={exportPng}>Export PNG</button>
          </>}
        </div>
      </aside>

      {ready && <ReadyDialog file={ready} onClose={() => setReady(null)} />}
      {welcome && <Welcome picture={demos.cat} onUpload={() => fileRef.current.click()} onStart={() => setWelcome(false)} busy={busy} />}

      {msg && <div className={`msg${msg.bad ? ' bad' : ''}`} role={msg.bad ? 'alert' : 'status'}>
        <span>{msg.text}</span>
        {msg.action && <button onClick={msg.action.run}>{msg.action.label}</button>}
        <button onClick={() => setMsg(null)}>Close</button>
      </div>}
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);

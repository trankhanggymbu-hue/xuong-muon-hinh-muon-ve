// Real-time video export: plays a private copy of the clip, renders the effect onto its
// own canvas and records that canvas (plus the clip's audio) with MediaRecorder.
import { renderEffect } from './render.js';

const H264 = ['avc1.640033', 'avc1.4D0033', 'avc1.42E033', 'avc1.64002A', 'avc1.42E01E', 'avc1'];
const ok = (m) => { try { return MediaRecorder.isTypeSupported(m); } catch { return false; } };
const first = (list) => list.find(ok) || null;

export function detectVideoExport() {
  if (typeof MediaRecorder === 'undefined') return { reason: 'This browser has no MediaRecorder, so video export is unavailable.' };
  if (!HTMLCanvasElement.prototype.captureStream) return { reason: 'This browser cannot record a canvas, so video export is unavailable.' };
  const caps = {
    mp4Audio: first(H264.map((v) => `video/mp4;codecs=${v},mp4a.40.2`)),
    mp4Silent: first(H264.map((v) => `video/mp4;codecs=${v}`)),
    webmAudio: first(['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']),
    webmSilent: first(['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']),
  };
  caps.mp4 = !!(caps.mp4Audio || caps.mp4Silent);
  caps.webm = !!(caps.webmAudio || caps.webmSilent);
  if (!caps.mp4) caps.reason = caps.webm ? 'This browser cannot record H.264 MP4.' : 'This browser cannot record MP4 or WebM, so video export is unavailable.';
  return caps;
}

// true / false when the browser can tell, null when it cannot.
export function hasAudio(video) {
  if (typeof video.mozHasAudio === 'boolean') return video.mozHasAudio;
  if (video.audioTracks) return video.audioTracks.length > 0;
  if (video.captureStream) { try { const s = video.captureStream(), n = s.getAudioTracks().length; s.getTracks().forEach((t) => t.stop()); return n > 0; } catch { /* unknown */ } }
  return null;
}

// Keeps a working video where the compositor paints it. Browsers slow frame delivery to
// a few per second for videos that are detached, covered or off screen.
export function mountVideo(video) {
  video.setAttribute('aria-hidden', 'true');
  video.style.cssText = 'position:fixed;left:50%;top:50%;width:2px;height:2px;opacity:.01;pointer-events:none;z-index:9';
  document.body.append(video);
}

// Calls `draw` for each new video frame. Some views (a covered window, a background pane)
// deliver only a few frame callbacks per second without reporting the page as hidden, so
// a timer takes over whenever callbacks are missing or slow. Returns a stop function.
export function watchFrames(video, fps, draw) {
  const step = 1000 / fps, native = !!video.requestVideoFrameCallback;
  let alive = true, id = 0, drawn = 0, called = performance.now(), slowUntil = 0;
  const onFrame = () => {
    if (!alive) return;
    const now = performance.now();
    if (now - called > 120) slowUntil = now + 1500;
    called = drawn = now;
    draw();
    id = video.requestVideoFrameCallback(onFrame);
  };
  const timer = setInterval(() => {
    const now = performance.now();
    if (video.paused || video.ended || video.seeking) { called = now; return; }
    if (native && now - called < 120 && now > slowUntil) return;
    if (now - drawn < step * 0.9) return;
    drawn = now;
    draw();
  }, step / 3);
  if (native) id = video.requestVideoFrameCallback(onFrame);
  return () => { alive = false; clearInterval(timer); if (native) video.cancelVideoFrameCallback(id); };
}

export function outputSize(w, h, maxEdge) {
  const k = maxEdge ? Math.min(1, maxEdge / Math.max(w, h)) : 1;
  const even = (v) => Math.max(2, Math.round((v * k) / 2) * 2);
  return [even(w), even(h)];
}

const once = (el, type, ms, what) => new Promise((res, rej) => {
  const t = setTimeout(() => done(rej, new Error(what)), ms);
  const good = () => done(res), bad = () => done(rej, new Error(what));
  const done = (f, v) => { clearTimeout(t); el.removeEventListener(type, good); el.removeEventListener('error', bad); f(v); };
  el.addEventListener(type, good); el.addEventListener('error', bad);
});

// `frame` turns the playing video into the picture to render (w × h, the canvas size).
export async function exportVideo({ url, frame, w, h, duration, preset, settings, format, caps, audio, fps, maxEdge, signal, onProgress, win, quality = 'high' }) {
  const wantAudio = audio !== false && !!caps[`${format}Audio`];
  const mimeType = wantAudio ? caps[`${format}Audio`] : caps[`${format}Silent`] || caps[`${format}Audio`];
  const [W, H] = outputSize(w, h, maxEdge);
  const S = structuredClone(settings), hold = {};
  const video = document.createElement('video');
  let actx, stream, recorder, timer, onVis, unwatch;
  const stopped = () => { if (signal.aborted) throw Object.assign(new Error('Export cancelled.'), { cancelled: true }); };

  try {
    video.playsInline = true; video.preload = 'auto';
    mountVideo(video);
    if (wantAudio) {
      // Route audio to the recorder only; nothing is played through the speakers.
      const AC = window.AudioContext || window.webkitAudioContext;
      actx = new AC(); await actx.resume();
    } else video.muted = true;
    const ready = once(video, 'canplay', 15000, 'The clip could not be loaded for export.');
    video.src = url;
    await ready; stopped();

    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    const draw = () => renderEffect(ctx, W, H, { draw: frame(video), w, h }, preset, S, { hold, time: video.currentTime, duration, win, decor: win ? win.decorExport : false });
    draw();

    stream = canvas.captureStream(fps);
    if (wantAudio) {
      const dest = actx.createMediaStreamDestination();
      actx.createMediaElementSource(video).connect(dest);
      dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
    }
    const chunks = [];
    recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: bitrate(W, H, fps, quality),
      ...(wantAudio ? { audioBitsPerSecond: 192000 } : {}),
    });
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };

    let frames = 0, lastAt = performance.now();
    const decoded = () => video.getVideoPlaybackQuality?.().totalVideoFrames ?? 0, before = decoded();
    await new Promise((resolve, reject) => {
      const fail = (m) => reject(new Error(m));
      recorder.onerror = (e) => fail(`The encoder stopped: ${e.error?.message || e.error?.name || 'unknown error'}.`);
      signal.addEventListener('abort', () => reject(Object.assign(new Error('Export cancelled.'), { cancelled: true })), { once: true });
      video.onerror = () => fail('The clip stopped decoding during export.');
      unwatch = watchFrames(video, fps, () => {
        if (video.paused || video.ended) return;
        try {
          draw();
          if (!frames) recorder.start(500);
        } catch (e) { reject(e); return; }
        frames++; lastAt = performance.now();
        onProgress(Math.min(video.currentTime, duration));
      });
      video.onended = () => {
        try { draw(); if (!frames) { recorder.start(500); frames++; } } catch (e) { reject(e); return; }
        onProgress(duration);
        setTimeout(resolve, 1000 / fps + 20); // let the last frame reach the encoder
      };
      // Hidden tabs stop delivering frames, so hold the recording until the tab returns.
      onVis = () => {
        if (document.hidden) { video.pause(); if (recorder.state === 'recording') recorder.pause(); }
        else { lastAt = performance.now(); if (recorder.state === 'paused') recorder.resume(); video.play().catch(reject); }
      };
      document.addEventListener('visibilitychange', onVis);
      timer = setInterval(() => { if (!document.hidden && performance.now() - lastAt > 10000) fail('Playback stalled during export.'); }, 1000);
      video.play().catch((e) => fail(`The browser blocked playback for export (${e.name}).`));
    });

    const available = decoded() - before;
    const stoppedEvent = new Promise((r) => { recorder.onstop = r; });
    recorder.stop();
    await stoppedEvent; stopped();
    let blob = new Blob(chunks, { type: format === 'mp4' ? 'video/mp4' : 'video/webm' });
    if (!blob.size) throw new Error('The encoder produced an empty file.');
    blob = format === 'webm' ? await addWebmDuration(blob, duration) : await tidyMp4(blob);
    await checkPlayable(blob);
    return { blob, W, H, frames, dropped: Math.max(0, Math.min(available, Math.floor(duration * fps)) - frames), silent: !wantAudio && audio !== false };
  } finally {
    clearInterval(timer);
    if (onVis) document.removeEventListener('visibilitychange', onVis);
    unwatch?.();
    video.onended = video.onerror = null;
    if (recorder && recorder.state !== 'inactive') { recorder.ondataavailable = recorder.onerror = null; try { recorder.stop(); } catch { /* already stopped */ } }
    stream?.getTracks().forEach((t) => t.stop());
    video.pause(); video.removeAttribute('src'); video.load(); video.remove();
    if (actx && actx.state !== 'closed') actx.close().catch(() => {});
  }
}

// Animated still: every frame of the loop is rendered first, then played into the recorder
// at the chosen rate. Rendering speed therefore never costs frames.
// timing: { dur, loop, mirror } of the timeline; win: Clear Window settings.
// Bits per second: fine grain needs far more than smooth pictures to survive encoding.
const bitrate = (W, H, fps, q) => { const k = { standard: [0.2, 40e6], high: [0.4, 80e6], max: [0.8, 120e6] }[q] || [0.4, 80e6]; return Math.round(Math.min(k[1], Math.max(8e6, W * H * fps * k[0]))); };

export async function exportStill({ src, preset, settings, format, caps, fps, maxEdge, loops, signal, onProgress, timing, win, quality = 'high' }) {
  const S = structuredClone(settings), mimeType = caps[`${format}Silent`] || caps[`${format}Audio`];
  const [W, H] = outputSize(src.w, src.h, maxEdge);
  // Play Once ends on its last frame, so it keeps the endpoint and plays a single pass.
  const once = timing.loop === 'once', perLoop = Math.max(2, Math.round(timing.dur * fps)) + (once ? 1 : 0), total = once ? perLoop : perLoop * loops, seconds = total / fps;
  // Frames sit at 0, 1/fps ... so the end of the loop never repeats its first frame.
  // Ping-Pong retraces itself, so the way back reuses the frames of the way out.
  const mirrored = timing.mirror; // the way back reuses the frames of the way out
  const pick = (i) => { const k = i % perLoop; return mirrored && !once ? Math.min(k, perLoop - k) : k; };
  const unique = mirrored && !once ? Math.floor(perLoop / 2) + 1 : perLoop;
  const cancelled = () => Object.assign(new Error('Export cancelled.'), { cancelled: true });
  const canvas = document.createElement('canvas'), ready = new Map();
  let stream, recorder, timer, onVis;
  try {
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d'), still = { draw: Math.max(W, H) > 2160 && src.full ? src.full : src.draw, w: src.w, h: src.h };
    const frames = [];
    for (let i = 0; i < unique; i++) {
      if (signal.aborted) throw cancelled();
      renderEffect(ctx, W, H, still, preset, S, { time: i / fps, still: true, win, decor: win ? win.decorExport : false });
      const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', quality === 'max' ? 0.995 : quality === 'high' ? 0.98 : 0.95));
      if (!blob) throw new Error('The browser ran out of memory while rendering.');
      frames.push(blob);
      onProgress({ phase: 'render', done: i + 1, of: unique });
    }

    const loading = new Map();
    const fetchFrame = (i) => { // decode a little ahead of playback
      const k = pick(i);
      if (i >= total || ready.has(k) || loading.has(k)) return loading.get(k);
      const p = createImageBitmap(frames[k]).then((b) => { loading.delete(k); ready.set(k, b); });
      loading.set(k, p);
      return p;
    };
    await Promise.all(Array.from({ length: Math.min(total, 12) }, (_, i) => fetchFrame(i)));
    if (signal.aborted) throw cancelled();

    stream = canvas.captureStream(0);
    let track = stream.getVideoTracks()[0];
    const manual = typeof track.requestFrame === 'function';
    if (!manual) { track.stop(); stream = canvas.captureStream(fps); track = stream.getVideoTracks()[0]; }
    const show = (i) => { ctx.drawImage(ready.get(pick(i)), 0, 0); if (manual) track.requestFrame(); };
    const chunks = [];
    recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: bitrate(W, H, fps, quality) });
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };

    let shown = 0;
    await new Promise((resolve, reject) => {
      recorder.onerror = (e) => reject(new Error(`The encoder stopped: ${e.error?.message || e.error?.name || 'unknown error'}.`));
      signal.addEventListener('abort', () => reject(cancelled()), { once: true });
      let i = 0, zero = 0, hiddenAt = 0, moved = performance.now();
      const tick = () => {
        if (!zero || document.hidden) return;
        const now = performance.now();
        if (i >= total) { if (now - zero >= seconds * 1000) resolve(); return; }
        if (now - zero < (i * 1000) / fps) return;
        if (now - moved > 10000) { reject(new Error('Recording stalled.')); return; }
        if (!ready.has(pick(i))) { fetchFrame(i); return; }
        try { show(i); } catch (e) { reject(e); return; }
        shown++; i++; moved = now;
        const keep = new Set(); // release frames that are not coming up soon
        for (let k = i; k < i + 12 && k < total; k++) { keep.add(pick(k)); fetchFrame(k); }
        for (const [k, b] of ready) if (!keep.has(k)) { b.close(); ready.delete(k); }
        onProgress({ phase: 'record', done: i / fps, of: seconds });
      };
      timer = setInterval(tick, 4);
      onVis = () => {
        if (document.hidden) { hiddenAt = performance.now(); if (recorder.state === 'recording') recorder.pause(); }
        else { if (zero && hiddenAt) zero += performance.now() - hiddenAt; hiddenAt = 0; moved = performance.now(); if (recorder.state === 'paused') recorder.resume(); }
      };
      document.addEventListener('visibilitychange', onVis);
      // The recorder only reports that it started once a frame arrives, so send one now.
      recorder.start(500);
      zero = moved = performance.now(); show(0); i = shown = 1;
    });

    const stoppedEvent = new Promise((r) => { recorder.onstop = r; });
    recorder.stop();
    await stoppedEvent;
    if (signal.aborted) throw cancelled();
    let blob = new Blob(chunks, { type: format === 'mp4' ? 'video/mp4' : 'video/webm' });
    if (!blob.size) throw new Error('The encoder produced an empty file.');
    blob = format === 'webm' ? await addWebmDuration(blob, seconds) : await tidyMp4(blob, shown === total ? fps : 0);
    await checkPlayable(blob);
    return { blob, W, H, frames: shown, dropped: total - shown, seconds };
  } finally {
    clearInterval(timer);
    if (onVis) document.removeEventListener('visibilitychange', onVis);
    if (recorder && recorder.state !== 'inactive') { recorder.ondataavailable = recorder.onerror = null; try { recorder.stop(); } catch { /* already stopped */ } }
    stream?.getTracks().forEach((t) => t.stop());
    ready.forEach((b) => b.close());
    canvas.width = canvas.height = 1;
  }
}

async function checkPlayable(blob) {
  const v = document.createElement('video'), u = URL.createObjectURL(blob);
  try {
    v.muted = true; v.preload = 'metadata';
    const p = once(v, 'loadedmetadata', 8000, 'The recorded file could not be opened, so it was not saved.');
    v.src = u; await p;
    if (!v.videoWidth) throw new Error('The recorded file has no video track, so it was not saved.');
  } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(u); }
}

// Tidies a recorded (fragmented) MP4. Chrome writes a leftover duration into the header that
// some players add to the real length, so it is cleared. When `fps` is given, every video
// frame is also given exactly the same length, so loops repeat without a hitch.
async function tidyMp4(blob, fps) {
  try {
    const bytes = new Uint8Array(await blob.arrayBuffer()), d = new DataView(bytes.buffer);
    const name = (p) => String.fromCharCode(bytes[p + 4], bytes[p + 5], bytes[p + 6], bytes[p + 7]);
    const walk = (from, to, fn) => {
      for (let p = from; p + 8 <= to;) {
        let n = d.getUint32(p), head = 8;
        if (n === 1) { n = Number(d.getBigUint64(p + 8)); head = 16; } else if (n === 0) n = to - p;
        if (n < head || p + n > to) throw new Error('box');
        fn(name(p), p + head, p + n);
        p += n;
      }
    };
    const clear = (p, wide) => { d.setUint32(p, 0); if (wide) d.setUint32(p + 4, 0); };
    const tracks = {};
    let count = 0;
    const inside = (kind, a, b, t) => {
      const v1 = bytes[a] === 1;
      if (kind === 'trak') { const own = {}; walk(a, b, (k, x, y) => inside(k, x, y, own)); tracks[own.id] = own; }
      else if (kind === 'moov' || kind === 'mdia' || kind === 'minf') walk(a, b, (k, x, y) => inside(k, x, y, t));
      else if (kind === 'tkhd') { t.id = d.getUint32(a + (v1 ? 20 : 12)); clear(a + (v1 ? 28 : 20), v1); }
      else if (kind === 'mdhd') { t.scale = d.getUint32(a + (v1 ? 20 : 12)); clear(a + (v1 ? 24 : 16), v1); }
      else if (kind === 'vmhd') t.video = true;
      else if (kind === 'moof') walk(a, b, (k, x, y) => { if (k === 'traf') { const f = {}; walk(x, y, (kk, xx, yy) => inside(kk, xx, yy, f)); } });
      else if (kind === 'tfhd') t.track = tracks[d.getUint32(a + 4)];
      else if (fps && t?.track?.video && (kind === 'tfdt' || kind === 'trun')) {
        const at = (n) => Math.round((n * t.track.scale) / fps);
        if (kind === 'tfdt') { if (v1) { d.setUint32(a + 4, 0); d.setUint32(a + 8, at(count)); } else d.setUint32(a + 4, at(count)); return; }
        const flags = d.getUint32(a) & 0xffffff, n = d.getUint32(a + 4);
        if (!(flags & 0x100)) throw new Error('durations');
        let p = a + 8 + (flags & 1 ? 4 : 0) + (flags & 4 ? 4 : 0);
        const size = 4 * (1 + !!(flags & 0x200) + !!(flags & 0x400) + !!(flags & 0x800));
        for (let i = 0; i < n; i++, p += size, count++) d.setUint32(p, at(count + 1) - at(count));
      }
    };
    walk(0, bytes.length, (k, a, b) => inside(k, a, b, null));
    return new Blob([bytes], { type: blob.type });
  } catch { return blob; } // unfamiliar layout: keep the file exactly as recorded
}

// MediaRecorder leaves the duration out of WebM files; players then show no length.
// Insert a Duration element into the Info block. Returns the input unchanged if unsure.
async function addWebmDuration(blob, seconds) {
  try {
    const b = new Uint8Array(await blob.slice(0, 4096).arrayBuffer());
    let i = 0;
    while (i < b.length - 4 && !(b[i] === 0x15 && b[i + 1] === 0x49 && b[i + 2] === 0xa9 && b[i + 3] === 0x66)) i++;
    if (i >= b.length - 12) return blob;
    const at = i + 4, len = Math.clz32(b[at]) - 23;
    if (len < 1 || len > 8) return blob;
    let size = b[at] & (0xff >> len);
    for (let k = 1; k < len; k++) size = size * 256 + b[at + k];
    const body = b.slice(at + len, at + len + size);
    if (body.length !== size) return blob;
    for (let k = 0; k < size - 1; k++) if (body[k] === 0x44 && body[k + 1] === 0x89) return blob;
    const extra = new DataView(new ArrayBuffer(11));
    extra.setUint16(0, 0x4489); extra.setUint8(2, 0x88); extra.setFloat64(3, seconds * 1000);
    const head = new DataView(new ArrayBuffer(8)); // 8-byte length field
    head.setUint32(0, 0x01000000); head.setUint32(4, size + 11);
    return new Blob([b.slice(0, at), head.buffer, body, extra.buffer, blob.slice(at + len + size)], { type: blob.type });
  } catch { return blob; }
}

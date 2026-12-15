// Canvas size: places the source inside a frame of any size. Uncovered areas stay
// transparent, so each preset fills them with its own background.
export const SIZES = { original: null, '1:1': [1080, 1080], '4:5': [1080, 1350], '3:4': [1080, 1440], '9:16': [1080, 1920], '16:9': [1920, 1080], custom: null };
export const MIN_SIDE = 64, MAX_SIDE = 8192;
export const defaultCanvas = { size: 'original', w: 1080, h: 1080, fit: 'fill', zoom: 100, x: 0, y: 0 };

export const canvasSize = (cv, src) => (cv.size === 'original' ? { w: src.w, h: src.h } : { w: cv.w, h: cv.h });

// Where the source lands on a W × H surface. Position aligns edges, so in Fill at 100%
// or more the picture always covers the frame.
export function placement(cv, src, W, H) {
  const k = (cv.fit === 'fit' ? Math.min : Math.max)(W / src.w, H / src.h) * (cv.zoom / 100), w = src.w * k, h = src.h * k;
  return { x: ((W - w) / 2) * (1 + cv.x / 100), y: ((H - h) / 2) * (1 + cv.y / 100), w, h };
}

export function compose(canvas, drawable, cv, src, W, H) {
  const x = canvas.getContext('2d');
  if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; } else x.clearRect(0, 0, W, H);
  const p = placement(cv, src, W, H);
  x.imageSmoothingQuality = 'high';
  x.drawImage(drawable, p.x, p.y, p.w, p.h);
  return canvas;
}

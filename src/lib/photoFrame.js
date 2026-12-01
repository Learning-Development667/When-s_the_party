// Framing a photo: which part of the picture shows after it has been moved and zoomed,
// and what to say when the camera has been turned off. Plain maths, no browser needed.

export const MAX_ZOOM = 4;

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** The biggest ratio-shaped area (width / height) that fits in a w x h picture. */
export function coverSize(w, h, ratio) {
  let sw = w; let sh = w / ratio;
  if (sh > h) { sh = h; sw = h * ratio; }
  return { sw, sh };
}

/** Fills the frame, centred: the same as the camera preview showed. view = { zoom, cx, cy } (centre, in picture pixels). */
export function startView(w, h) {
  return { zoom: 1, cx: w / 2, cy: h / 2 };
}

/** Keeps the zoom between 1 and MAX_ZOOM and the frame inside the picture, so no empty edge ever shows. */
export function clampView(view, w, h, ratio) {
  const zoom = clamp(Number(view.zoom) || 1, 1, MAX_ZOOM);
  const { sw, sh } = coverSize(w, h, ratio);
  const cw = sw / zoom; const ch = sh / zoom;
  return { zoom, cx: clamp(view.cx, cw / 2, w - cw / 2), cy: clamp(view.cy, ch / 2, h - ch / 2) };
}

/** The part of the picture inside the frame: { sx, sy, sw, sh } in picture pixels. */
export function cropRect(view, w, h, ratio) {
  const v = clampView(view, w, h, ratio);
  const { sw, sh } = coverSize(w, h, ratio);
  const cw = sw / v.zoom; const ch = sh / v.zoom;
  return { sx: v.cx - cw / 2, sy: v.cy - ch / 2, sw: cw, sh: ch };
}

/** Dragging the photo by (dx, dy) screen pixels in a frame frameW pixels wide: the photo follows the finger. */
export function panView(view, dx, dy, frameW, w, h, ratio) {
  const { sw } = coverSize(w, h, ratio);
  const k = (sw / clamp(view.zoom, 1, MAX_ZOOM)) / (frameW || 1);
  return clampView({ ...view, cx: view.cx - dx * k, cy: view.cy - dy * k }, w, h, ratio);
}

/** Zooms to `zoom`, keeping the spot at (fx, fy) (0 to 1 across and down the frame) under the fingers. */
export function zoomView(view, zoom, fx, fy, w, h, ratio) {
  const r = cropRect(view, w, h, ratio);
  const px = r.sx + fx * r.sw; const py = r.sy + fy * r.sh;
  const z = clamp(zoom, 1, MAX_ZOOM);
  const { sw, sh } = coverSize(w, h, ratio);
  const cw = sw / z; const ch = sh / z;
  return clampView({ zoom: z, cx: px - fx * cw + cw / 2, cy: py - fy * ch + ch / 2 }, w, h, ratio);
}

/**
 * Where the photo sits in its frame, as CSS percentages of the frame: shows exactly the
 * part cropRect will keep.
 */
export function photoStyle(view, w, h, ratio) {
  const r = cropRect(view, w, h, ratio);
  const pct = (n) => `${Math.round(n * 10000) / 100}%`;
  return { width: pct(w / r.sw), height: pct(h / r.sh), left: pct(-r.sx / r.sw), top: pct(-r.sy / r.sh) };
}

/** The app's name as the phone lists it, under the icon and in Settings (shorter than the brand name). */
export const PHONE_APP_NAME = 'Get Together';

/**
 * What to say when the camera has been turned off for the app, with the route on this
 * kind of device. pf is platform() from lib/util.js.
 */
export function cameraBlockedHelp(pf) {
  const p = pf || {};
  const end = ' Or choose a photo instead.';
  if (p.native && p.iOS) return `The camera is turned off for The Get Together. To turn it on, open your iPhone's Settings, find ${PHONE_APP_NAME} (under Apps at the bottom on newer iPhones) and switch on Camera.${end}`;
  if (p.native && p.android) return `The camera is turned off for The Get Together. To turn it on, open your phone's Settings, then Apps, ${PHONE_APP_NAME}, Permissions, Camera, and choose Allow only while using the app.${end}`;
  if (p.iOS && p.safari) return `Safari isn't allowed to use the camera here. To allow it, open your iPhone's Settings, then Safari (under Apps on newer iPhones), then Camera, and choose Ask or Allow.${end}`;
  if (p.iOS) return `Your browser isn't allowed to use the camera. To allow it, open your iPhone's Settings, find your browser and switch on Camera.${end}`;
  if (p.android) return `Chrome isn't allowed to use the camera here. Tap the icon to the left of the web address, then Permissions, and allow Camera.${end}`;
  return `Your browser isn't allowed to use the camera here. Click the icon to the left of the web address, allow the camera, then try again.${end}`;
}

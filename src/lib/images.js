// Images are resized and compressed in the browser, then stored as base64
// text in Firestore (no Firebase Storage, so it stays free).

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image-unreadable')); };
    img.src = url;
  });
}

/**
 * Opens a photo and immediately shrinks it, so the full-size picture (up to 48
 * megapixels on new iPhones, around 200MB once opened) is never copied. Copying
 * it is what ran phones out of memory and made Safari close the page.
 * `fit(w, h)` says which part of the photo to keep and how big the result is.
 */
async function shrink(file, fit) {
  // A canvas comes from the app's own camera and is already a sensible size.
  const img = file instanceof HTMLCanvasElement ? file : await loadImage(file); // the browser turns photos the right way up
  const w = img.naturalWidth || img.width; const h = img.naturalHeight || img.height;
  if (!w || !h) throw new Error('image-unreadable');
  const { sx, sy, sw, sh, tw, th } = fit(w, h);
  const canvas = document.createElement('canvas');
  canvas.width = tw; canvas.height = th;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, tw, th);
  if (img instanceof HTMLImageElement) img.src = ''; else free(img); // let the phone free the big picture straight away
  return canvas;
}

/** A smaller copy of an already small canvas (for when a photo still needs to be lighter). */
function smaller(canvas, scale) {
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(canvas.width * scale));
  out.height = Math.max(1, Math.round(canvas.height * scale));
  const ctx = out.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(canvas, 0, 0, out.width, out.height);
  return out;
}

const free = (canvas) => { canvas.width = 0; canvas.height = 0; };

function encode(canvas, quality) {
  // WebP where the browser can make it (older iPhones fall back to JPEG).
  let url = canvas.toDataURL('image/webp', quality);
  if (!url.startsWith('data:image/webp')) url = canvas.toDataURL('image/jpeg', quality);
  return url;
}

const bytesOf = (dataUrl) => Math.ceil((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75);

/**
 * A whole photo from the library, at most 2048px across, so it can be moved and zoomed
 * in the Retake / Use photo preview before anything is cut off.
 */
export function fileToCanvas(file, maxSide = 2048) {
  return shrink(file, (w, h) => {
    const scale = Math.min(1, maxSide / Math.max(w, h));
    return { sx: 0, sy: 0, sw: w, sh: h, tw: Math.max(1, Math.round(w * scale)), th: Math.max(1, Math.round(h * scale)) };
  });
}

/** Cuts out the framed part of a picture (rect from lib/photoFrame.js cropRect), at most maxSide across. */
export function cropToCanvas(source, rect, maxSide = 1600) {
  const scale = Math.min(1, maxSide / Math.max(rect.sw, rect.sh));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(rect.sw * scale));
  canvas.height = Math.max(1, Math.round(rect.sh * scale));
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Square profile photo, 256px. */
export async function makeProfilePhoto(file) {
  const canvas = await shrink(file, (w, h) => {
    const side = Math.min(w, h);
    return { sx: (w - side) / 2, sy: (h - side) / 2, sw: side, sh: side, tw: 256, th: 256 };
  });
  let q = 0.82;
  let url = encode(canvas, q);
  while (bytesOf(url) > 38000 && q > 0.4) { q -= 0.1; url = encode(canvas, q); }
  free(canvas);
  return url;
}

/** Calendar background: longest side up to 1600px, under 300KB. */
export async function makeBackground(file, maxBytes = 290000) {
  let canvas = await shrink(file, (w, h) => {
    const scale = Math.min(1, 1600 / Math.max(w, h));
    return { sx: 0, sy: 0, sw: w, sh: h, tw: Math.max(1, Math.round(w * scale)), th: Math.max(1, Math.round(h * scale)) };
  });
  let url = '';
  for (let pass = 0; pass < 5; pass++) {
    let q = 0.8;
    url = encode(canvas, q);
    while (bytesOf(url) > maxBytes && q > 0.45) { q -= 0.08; url = encode(canvas, q); }
    if (bytesOf(url) <= maxBytes) break;
    const next = smaller(canvas, 0.8);
    free(canvas);
    canvas = next;
  }
  free(canvas);
  if (bytesOf(url) > maxBytes) throw new Error('image-too-large');
  return url;
}

// No "capture" setting: forcing a camera made iPhones black out when switching to the
// selfie camera. Without it the phone offers Take Photo or the library, with both cameras.
export function pickImage() {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.style.display = 'none';
    input.addEventListener('change', () => { resolve(input.files && input.files[0] ? input.files[0] : null); input.remove(); });
    input.addEventListener('cancel', () => { resolve(null); input.remove(); });
    document.body.appendChild(input);
    input.click();
  });
}

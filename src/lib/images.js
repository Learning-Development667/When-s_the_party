// Images are resized and compressed in the browser, then stored as base64
// text in Firestore (no Firebase Storage, so it stays free).

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image-unreadable')); };
    img.src = url;
  });
}

async function decode(file) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* fall through */ }
  }
  return loadImage(file);
}

function draw(source, sx, sy, sw, sh, w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, w, h);
  return canvas;
}

function encode(canvas, quality) {
  // WebP where the browser can make it (older iPhones fall back to JPEG).
  let url = canvas.toDataURL('image/webp', quality);
  if (!url.startsWith('data:image/webp')) url = canvas.toDataURL('image/jpeg', quality);
  return url;
}

const bytesOf = (dataUrl) => Math.ceil((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75);

/** Square profile photo, 256px. */
export async function makeProfilePhoto(file) {
  const src = await decode(file);
  const side = Math.min(src.width, src.height);
  const canvas = draw(src, (src.width - side) / 2, (src.height - side) / 2, side, side, 256, 256);
  let q = 0.82;
  let url = encode(canvas, q);
  while (bytesOf(url) > 38000 && q > 0.4) { q -= 0.1; url = encode(canvas, q); }
  return url;
}

/** Calendar background: longest side up to 1600px, under 300KB. */
export async function makeBackground(file, maxBytes = 290000) {
  const src = await decode(file);
  let max = 1600;
  let url = '';
  for (let pass = 0; pass < 5; pass++) {
    const scale = Math.min(1, max / Math.max(src.width, src.height));
    const w = Math.max(1, Math.round(src.width * scale));
    const h = Math.max(1, Math.round(src.height * scale));
    const canvas = draw(src, 0, 0, src.width, src.height, w, h);
    let q = 0.8;
    url = encode(canvas, q);
    while (bytesOf(url) > maxBytes && q > 0.45) { q -= 0.08; url = encode(canvas, q); }
    if (bytesOf(url) <= maxBytes) return url;
    max = Math.round(max * 0.8);
  }
  if (bytesOf(url) > maxBytes) throw new Error('image-too-large');
  return url;
}

export function pickImage({ capture = false } = {}) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    if (capture) input.capture = 'environment';
    input.style.display = 'none';
    input.addEventListener('change', () => { resolve(input.files && input.files[0] ? input.files[0] : null); input.remove(); });
    input.addEventListener('cancel', () => { resolve(null); input.remove(); });
    document.body.appendChild(input);
    input.click();
  });
}

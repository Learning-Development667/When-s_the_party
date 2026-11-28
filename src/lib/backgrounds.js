// Calendar backgrounds: brand gradients, built-in images from /brand/backgrounds, or an uploaded photo.
import { signal } from '@preact/signals';

export const GRADIENTS = [
  { id: 'party', name: 'Party', css: 'linear-gradient(135deg, #7B2FF7 0%, #FF3D8B 100%)' },
  { id: 'sunset', name: 'Sunset', css: 'linear-gradient(135deg, #FF3D8B 0%, #FFC531 100%)' },
  { id: 'night', name: 'Night out', css: 'linear-gradient(135deg, #1E0B3A 0%, #7B2FF7 100%)' },
  { id: 'disco', name: 'Disco', css: 'linear-gradient(135deg, #7B2FF7 0%, #36B5FF 100%)' },
  { id: 'fresh', name: 'Fresh', css: 'linear-gradient(135deg, #36B5FF 0%, #22E1A5 100%)' },
];
const DEFAULT_GRADIENT = GRADIENTS[0].css;

/** Built-in images we know by name. The file may not have been added yet. */
const KNOWN_IMAGES = [{ id: 'whens-the-party', name: "When's the Party", file: 'whens-the-party.webp' }];

/** Image files that really exist in /brand/backgrounds (read from index.json). */
export const builtinFiles = signal([]);
let loaded = false;
export function loadBuiltins() {
  if (loaded) return;
  loaded = true;
  fetch('/brand/backgrounds/index.json')
    .then((r) => (r.ok ? r.json() : { files: [] }))
    .then((j) => { builtinFiles.value = Array.isArray(j.files) ? j.files : []; })
    .catch(() => {});
}

const prettify = (file) => file.replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

/** Every built-in image choice: known ones first, then anything else Mark has added. */
export function builtinImages() {
  const files = builtinFiles.value;
  const out = KNOWN_IMAGES.map((k) => ({ ...k, available: files.includes(k.file) }));
  for (const file of files) {
    if (!KNOWN_IMAGES.some((k) => k.file === file)) out.push({ id: file, name: prettify(file), file, available: true });
  }
  return out;
}

const norm = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');

/** The background a new calendar starts with. "When's the Party" gets its own built-in image. */
export function defaultBackground(name) {
  if (norm(name) === 'whenstheparty') return { type: 'builtin', id: 'whens-the-party', v: 0 };
  return { type: 'gradient', id: 'party', v: 0 };
}

/**
 * CSS for a calendar's background. Until a built-in image has been added to
 * the repo, its place is taken by the brand gradient.
 */
export function backgroundCss(background, customData) {
  const bg = background || {};
  // Only a plain base64 image is ever placed in the style, never free text.
  if (bg.type === 'custom' && typeof customData === 'string' && /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(customData)) return `url("${customData}") center / cover no-repeat, ${DEFAULT_GRADIENT}`;
  if (bg.type === 'builtin') {
    const image = builtinImages().find((b) => b.id === bg.id);
    if (image && image.available) return `url("/brand/backgrounds/${encodeURIComponent(image.file)}") center / cover no-repeat, ${DEFAULT_GRADIENT}`;
    return DEFAULT_GRADIENT;
  }
  if (bg.type === 'gradient') {
    const g = GRADIENTS.find((x) => x.id === bg.id);
    return g ? g.css : DEFAULT_GRADIENT;
  }
  return DEFAULT_GRADIENT;
}

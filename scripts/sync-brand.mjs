// Copies the brand kit into public/brand so the app can serve it.
// Fonts are converted to WOFF2 (same files, just smaller) and the iPhone
// startup images are generated from the still loading screen.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'brand');
const out = path.join(root, 'public', 'brand');

async function copyDir(from, to, filter = () => true) {
  await fs.mkdir(to, { recursive: true });
  for (const entry of await fs.readdir(from, { withFileTypes: true })) {
    if (entry.isFile() && filter(entry.name)) {
      await fs.copyFile(path.join(from, entry.name), path.join(to, entry.name));
    }
  }
}

async function newer(a, b) {
  try {
    const [sa, sb] = await Promise.all([fs.stat(a), fs.stat(b)]);
    return sa.mtimeMs > sb.mtimeMs;
  } catch { return true; }
}

async function fonts() {
  const to = path.join(out, 'fonts');
  await fs.mkdir(to, { recursive: true });
  let compress = null;
  try { compress = (await import('wawoff2')).default.compress; } catch { /* fall back to TTF */ }
  for (const name of await fs.readdir(path.join(src, 'fonts'))) {
    if (!name.endsWith('.ttf')) continue;
    const from = path.join(src, 'fonts', name);
    await fs.copyFile(from, path.join(to, name));
    const woff = path.join(to, name.replace(/\.ttf$/, '.woff2'));
    if (compress && await newer(from, woff)) {
      try { await fs.writeFile(woff, await compress(await fs.readFile(from))); }
      catch (e) { console.warn('WOFF2 conversion skipped for', name, e.message); }
    }
  }
}

// iPhone and iPad startup images. iOS only shows one if its size matches the
// device exactly, so we make the common sizes from the still frame.
const STARTUP = [
  [1320, 2868, 3], [1206, 2622, 3], [1290, 2796, 3], [1179, 2556, 3], [1284, 2778, 3],
  [1170, 2532, 3], [1125, 2436, 3], [1242, 2688, 3], [828, 1792, 2], [750, 1334, 2],
  [1242, 2208, 3], [640, 1136, 2], [1536, 2048, 2], [1668, 2388, 2], [1640, 2360, 2], [2048, 2732, 2],
];

async function startup() {
  const to = path.join(out, 'splash');
  await fs.mkdir(to, { recursive: true });
  const still = path.join(src, 'splash', 'loading-screen.png');
  await fs.copyFile(still, path.join(to, 'loading-screen.png'));
  let sharp;
  try { sharp = (await import('sharp')).default; } catch { console.warn('sharp not available, startup images skipped'); return []; }
  const made = [];
  for (const [w, h, dpr] of STARTUP) {
    const file = `startup-${w}x${h}.png`;
    const dest = path.join(to, file);
    if (await newer(still, dest)) {
      await sharp(still)
        .resize(w, h, { fit: 'cover', position: 'centre', background: '#1E0B3A' })
        .png({ compressionLevel: 9, palette: true, quality: 90 })
        .toFile(dest);
    }
    made.push({ file, w, h, dpr });
  }
  return made;
}

async function backgrounds() {
  const to = path.join(out, 'backgrounds');
  await fs.mkdir(to, { recursive: true });
  const isImage = (n) => /\.(webp|jpe?g|png|avif)$/i.test(n);
  await copyDir(path.join(src, 'backgrounds'), to, isImage);
  const files = (await fs.readdir(to)).filter(isImage).sort();
  // The app reads this list so any image Mark drops into brand/backgrounds
  // becomes a built-in choice with no code change.
  await fs.writeFile(path.join(to, 'index.json'), JSON.stringify({ files }));
  return files;
}

await fs.mkdir(out, { recursive: true });
await copyDir(path.join(src, 'icons'), path.join(out, 'icons'));
// Start the logo folder afresh, so a logo removed from the brand kit doesn't linger.
await fs.rm(path.join(out, 'logo'), { recursive: true, force: true });
await copyDir(path.join(src, 'logo'), path.join(out, 'logo'), (n) => n.endsWith('.svg') || /^mark1apps-.*\.png$/.test(n));
await fonts();
const made = await startup();
const bgs = await backgrounds();
await fs.writeFile(path.join(out, 'startup.json'), JSON.stringify(made));
console.log(`Brand synced: ${made.length} startup images, ${bgs.length} built-in background image(s).`);

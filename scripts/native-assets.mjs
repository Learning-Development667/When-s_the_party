// Makes the store app icons and launch screens from the brand kit.
// Run with: npm run native:assets   (the results are committed, so this is only
// needed again if the brand icon changes).
import sharp from 'sharp';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NIGHT = '#1E0B3A';
const maskable = path.join(root, 'brand/icons/icon-maskable.svg'); // full bleed, artwork in the safe zone
const master = path.join(root, 'brand/icons/icon-master.svg');     // the 3D icon with rounded corners

const render = (file, size) => sharp(file, { density: Math.ceil((72 * size) / 1024) * 2 }).resize(size, size);

/** The 3D icon centred on the night background, for launch screens. */
async function splash(width, height, out) {
  const icon = Math.round(Math.min(width, height) * 0.34);
  const art = await render(master, icon).png().toBuffer();
  await sharp({ create: { width, height, channels: 4, background: NIGHT } })
    .composite([{ input: art, gravity: 'centre' }])
    .flatten({ background: NIGHT })
    .png({ compressionLevel: 9 })
    .toFile(out);
}

/* ---------- iPhone ---------- */
const ios = path.join(root, 'ios/App/App/Assets.xcassets');
// The App Store icon must be a plain square with no transparency: the phone rounds the corners itself.
await render(maskable, 1024).flatten({ background: '#7B2FF7' }).removeAlpha().png().toFile(path.join(ios, 'AppIcon.appiconset/AppIcon-512@2x.png'));
for (const name of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
  await splash(2732, 2732, path.join(ios, 'Splash.imageset', name));
}

/* ---------- Android ---------- */
const res = path.join(root, 'android/app/src/main/res');
const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [name, scale] of Object.entries(densities)) {
  const dir = path.join(res, `mipmap-${name}`);
  const legacy = Math.round(48 * scale);
  const adaptive = Math.round(108 * scale);
  await render(master, legacy).png().toFile(path.join(dir, 'ic_launcher.png'));
  const circle = Buffer.from(`<svg width="${legacy}" height="${legacy}"><circle cx="${legacy / 2}" cy="${legacy / 2}" r="${legacy / 2}"/></svg>`);
  await render(maskable, legacy).composite([{ input: circle, blend: 'dest-in' }]).png().toFile(path.join(dir, 'ic_launcher_round.png'));
  await render(maskable, adaptive).png().toFile(path.join(dir, 'ic_launcher_foreground.png'));
}
for (const entry of await fs.readdir(res)) {
  if (!entry.startsWith('drawable')) continue;
  const file = path.join(res, entry, 'splash.png');
  try { await fs.access(file); } catch { continue; }
  const { width, height } = await sharp(file).metadata();
  const tmp = `${file}.tmp`;
  await splash(width, height, tmp);
  await fs.rename(tmp, file);
}
console.log('Store app icons and launch screens made from the brand kit.');

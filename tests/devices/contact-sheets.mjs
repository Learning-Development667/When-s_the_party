// Turns a folder of device screenshots into one contact sheet per screen, with
// each device's name under its picture, plus a README that shows them all.
// Usage: node tests/devices/contact-sheets.mjs <screenshots folder> <output folder> "<title>"
// Screenshot names: <screen>__<device>.png
import sharp from 'sharp';
import { readdirSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import path from 'node:path';

const [inDir, outDir, title = 'Device screenshots'] = process.argv.slice(2);
const TILE_H = 560; const GAP = 24; const LABEL_H = 54; const PER_ROW = 5;
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nice = (s) => s.replace(/_/g, ' ');

const files = readdirSync(inDir).filter((f) => f.endsWith('.png') && f.includes('__'));
const screens = [...new Set(files.map((f) => f.split('__')[0]))].sort();
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
const sections = [];
for (const screen of screens) {
  const shots = files.filter((f) => f.startsWith(`${screen}__`)).sort();
  const tiles = [];
  for (const f of shots) {
    const img = sharp(path.join(inDir, f)).resize({ height: TILE_H });
    const { data, info } = await img.png().toBuffer({ resolveWithObject: true });
    tiles.push({ data, w: info.width, label: nice(f.split('__')[1].replace(/\.png$/, '')) });
  }
  const rows = [];
  for (let i = 0; i < tiles.length; i += PER_ROW) rows.push(tiles.slice(i, i + PER_ROW));
  const width = Math.max(...rows.map((r) => r.reduce((a, t) => a + t.w + GAP, GAP)));
  const height = rows.length * (TILE_H + LABEL_H + GAP) + GAP + 50;
  const layers = [{ input: Buffer.from(`<svg width="${width}" height="50"><text x="${GAP}" y="36" font-family="Helvetica, Arial" font-size="28" font-weight="bold" fill="#1E0B3A">${esc(nice(screen))}</text></svg>`), top: 0, left: 0 }];
  rows.forEach((row, ri) => {
    let x = GAP; const y = 50 + ri * (TILE_H + LABEL_H + GAP);
    for (const t of row) {
      layers.push({ input: t.data, top: y, left: x });
      layers.push({ input: Buffer.from(`<svg width="${t.w}" height="${LABEL_H}"><text x="${t.w / 2}" y="30" text-anchor="middle" font-family="Helvetica, Arial" font-size="18" fill="#1E0B3A">${esc(t.label)}</text></svg>`), top: y + TILE_H, left: x });
      x += t.w + GAP;
    }
  });
  const file = `${screen}.jpg`;
  await sharp({ create: { width, height, channels: 3, background: '#F3EEFB' } }).composite(layers).jpeg({ quality: 72 }).toFile(path.join(outDir, file));
  sections.push(`## ${nice(screen)}\n\n![${nice(screen)}](${file})\n`);
}
const devices = [...new Set(files.map((f) => nice(f.split('__')[1].replace(/\.png$/, ''))))].sort();
writeFileSync(path.join(outDir, 'README.md'), `# ${title}\n\nMade by the "iPhone check" workflow on ${new Date().toUTCString()}.\n\nDevices: ${devices.join(', ')}\n\n${sections.join('\n')}`);
console.log(`Made ${screens.length} contact sheet(s) for ${devices.length} device(s).`);

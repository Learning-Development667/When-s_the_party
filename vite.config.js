import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

// The one and only source of the version number.
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
const VERSION = pkg.version;

function startupLinks() {
  const file = path.resolve('public/brand/startup.json');
  if (!existsSync(file)) return '';
  return JSON.parse(readFileSync(file, 'utf8')).map(({ file: f, w, h, dpr }) =>
    `<link rel="apple-touch-startup-image" href="/brand/splash/${f}" media="(device-width: ${w / dpr}px) and (device-height: ${h / dpr}px) and (-webkit-device-pixel-ratio: ${dpr}) and (orientation: portrait)">`
  ).join('\n');
}

// The maker's mark on the loading screen. If the Mark 1 Apps logo has been
// added to the brand kit it is used; until then the name is shown as text.
const MAKER_FILES = ['mark1apps-on-dark.svg', 'mark1apps-on-dark.png'];
function makerMark() {
  const file = MAKER_FILES.find((f) => existsSync(path.resolve('brand/logo', f)));
  return file
    ? `<img class="maker" src="/brand/logo/${file}" alt="Mark 1 Apps" width="742" height="628">`
    : '<strong>Mark 1 Apps</strong>';
}

function walk(dir, base = dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, base, out);
    else out.push('/' + path.relative(base, full).split(path.sep).join('/'));
  }
  return out;
}

function gtPlugin() {
  return {
    name: 'get-together',
    transformIndexHtml(html) {
      const year = new Date().getFullYear();
      const copyright = `© ${year > 2026 ? `2026-${year}` : 2026} Mark 1 Apps Ltd`;
      return html.replaceAll('%APP_VERSION%', VERSION).replaceAll('%APP_COPYRIGHT%', copyright).replace('<!--STARTUP_IMAGES-->', startupLinks()).replace('<!--MAKER-->', makerMark());
    },
    // Build the service worker with the list of files to keep for offline use.
    closeBundle() {
      const dist = path.resolve('dist');
      if (!existsSync(dist)) return;
      const keep = (f) =>
        f === '/index.html' || f === '/boot.js' || f === '/manifest.webmanifest' ||
        f.startsWith('/assets/') ||
        /^\/brand\/fonts\/.*\.woff2$/.test(f) ||
        /^\/brand\/logo\/wordmark-.*\.svg$/.test(f) ||
        /^\/brand\/logo\/mark1apps-on-dark\.(svg|png)$/.test(f) ||
        ['/brand/icons/icon-master.svg', '/brand/icons/icon-192.png', '/brand/icons/icon-96.png'].includes(f);
      const files = walk(dist).filter(keep).sort();
      // The stamp is a fingerprint of the files themselves, so a deploy that
      // changes nothing people download (docs, for example) costs them no data.
      const hash = createHash('sha256');
      const source = readFileSync(path.resolve('src/sw.js'), 'utf8');
      hash.update(source);
      for (const f of files) { hash.update(f); if (!f.startsWith('/assets/')) hash.update(readFileSync(path.join(dist, f))); }
      const sw = source
        .replace('"__PRECACHE__"', JSON.stringify(files))
        .replaceAll('__VERSION__', VERSION)
        .replaceAll('__BUILD__', hash.digest('hex').slice(0, 10));
      writeFileSync(path.join(dist, 'sw.js'), sw);
      writeFileSync(path.join(dist, 'version.json'), JSON.stringify({ version: VERSION }));
    },
  };
}

export default defineConfig({
  plugins: [preact(), gtPlugin()],
  define: { __APP_VERSION__: JSON.stringify(VERSION) },
  build: { target: 'es2020', sourcemap: false, chunkSizeWarningLimit: 900 },
  server: { host: '127.0.0.1', port: 5173 },
  test: { environment: 'node', testTimeout: 20000 },
});

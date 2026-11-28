import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';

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
      return html.replaceAll('%APP_VERSION%', VERSION).replace('<!--STARTUP_IMAGES-->', startupLinks());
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
        ['/brand/icons/icon-master.svg', '/brand/icons/icon-192.png', '/brand/icons/icon-96.png'].includes(f);
      const files = walk(dist).filter(keep).sort();
      const sw = readFileSync(path.resolve('src/sw.js'), 'utf8')
        .replace('"__PRECACHE__"', JSON.stringify(files))
        .replaceAll('__VERSION__', VERSION)
        .replaceAll('__BUILD__', Date.now().toString(36));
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

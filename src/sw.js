/* The Get Together service worker: offline app shell and push notifications.
   Built by vite.config.js, which fills in the file list and the version. */
const VERSION = '__VERSION__';
const BUILD = '__BUILD__';
const SHELL = 'gt-shell-' + VERSION + '-' + BUILD;
const RUNTIME = 'gt-runtime';
const PRECACHE = "__PRECACHE__";

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL)
      // Files in /assets/ have their fingerprint in the name, so the browser's own copy is safe to reuse.
      .then((cache) => cache.addAll(PRECACHE.map((url) => (url.startsWith('/assets/') ? url : new Request(url, { cache: 'reload' })))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('gt-shell-') && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Unknown addresses fall back to the app page. Never save that in place of a real file.
const isPage = (res) => (res.headers.get('content-type') || '').includes('text/html');

async function staleWhileRevalidate(request, { allowPage = false } = {}) {
  const cache = await caches.open(RUNTIME);
  const cached = await cache.match(request);
  const network = fetch(request).then((res) => {
    if (res && res.ok && (allowPage || !isPage(res))) cache.put(request, res.clone());
    return res;
  }).catch(() => null);
  return cached || (await network) || Response.error();
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const res = await fetch(request);
  if (res && res.ok && res.type === 'basic' && !isPage(res)) {
    const cache = await caches.open(RUNTIME);
    cache.put(request, res.clone());
  }
  return res;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Firebase's own sign in pages must always come from the network.
  if (url.pathname.startsWith('/__/auth')) return;
  if (url.pathname === '/__/firebase/init.json') { event.respondWith(staleWhileRevalidate(request)); return; }
  if (url.pathname.startsWith('/__/')) return;
  if (url.pathname === '/sw.js' || url.pathname === '/version.json') return;
  // Built-in backgrounds can be swapped by Mark at any time: show the saved one, refresh quietly.
  if (url.pathname.startsWith('/brand/backgrounds/')) { event.respondWith(staleWhileRevalidate(request)); return; }

  // Page loads: serve the saved app shell straight away so it opens offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      caches.match('/index.html', { cacheName: SHELL }).then((hit) => hit || fetch(request).catch(() => caches.match('/index.html')))
    );
    return;
  }
  event.respondWith(cacheFirst(request).catch(() => caches.match(request).then((hit) => hit || Response.error())));
});

/* ---------- Push notifications ---------- */

self.addEventListener('push', (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch (e) { payload = {}; }
  const data = Object.assign({}, payload.notification || {}, payload.data || {});
  const title = data.title || 'The Get Together';
  const options = {
    body: data.body || '',
    icon: '/brand/icons/icon-192.png',
    badge: '/brand/icons/icon-96.png',
    tag: data.tag || undefined,
    data: { url: data.url || '/' },
  };
  // A notification is always shown: iPhone withdraws push permission otherwise.
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin);
  // Only ever open our own pages.
  const url = target.origin === self.location.origin ? target.href : self.location.origin + '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ('focus' in client) {
          client.postMessage({ type: 'gt-navigate', url });
          return client.focus();
        }
      }
      return self.clients.openWindow(url);
    })
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'gt-skip-waiting') self.skipWaiting();
});

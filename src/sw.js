/* The Get Together service worker: offline app shell and push notifications.
   Built by vite.config.js, which fills in the file list and the version. */
const VERSION = '__VERSION__';
const BUILD = '__BUILD__';
const SHELL = 'gt-shell-' + VERSION + '-' + BUILD;
const RUNTIME = 'gt-runtime';
const PRECACHE = "__PRECACHE__";

// Safari refuses to show a page that reached it through a forward (redirect),
// so anything saved or served is rebuilt as a plain, direct response.
function direct(res) {
  if (!res || !res.redirected) return res;
  return res.blob().then((body) => new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers }));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL)
      .then((cache) => Promise.all(PRECACHE.map(async (url) => {
        // The hosting forwards /index.html to /, so fetch the page at / directly.
        const from = url === '/index.html' ? '/' : url;
        // Files in /assets/ have their fingerprint in the name, so the browser's own copy is safe to reuse.
        const res = await fetch(url.startsWith('/assets/') ? from : new Request(from, { cache: 'reload' }));
        if (!res.ok) throw new Error('Could not save ' + url);
        await cache.put(url, await direct(res));
      })))
      .then(() => self.skipWaiting())
  );
});

// Older shells are removed, except the one just before this version: a page that was
// already open when the update arrived may still need its own files (screens and parts
// it loads later), which are no longer on the server after a deploy. Keeping one older
// shell lets it carry on until the person taps Update now. caches.keys() lists caches
// in the order they were made, so the last older one is the previous version.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => {
        const older = keys.filter((k) => k.startsWith('gt-shell-') && k !== SHELL);
        return Promise.all(older.slice(0, -1).map((k) => caches.delete(k)));
      })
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
    return direct(res);
  }).catch(() => null);
  return (await direct(cached)) || (await network) || Response.error();
}

async function cacheFirst(request) {
  // This version's own copy first (files like the fonts keep their name between versions),
  // then any other saved copy, which includes the previous version's files.
  const cached = (await caches.match(request, { cacheName: SHELL }).catch(() => null)) || (await caches.match(request));
  if (cached) return direct(cached);
  const res = await fetch(request);
  if (res && res.ok && res.type === 'basic' && !isPage(res)) {
    const cache = await caches.open(RUNTIME);
    cache.put(request, res.clone());
  }
  return direct(res);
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
  // Never fail a page load: saved shell, else the network, else any saved copy, else a plain message.
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try { const hit = await caches.match('/index.html', { cacheName: SHELL }); if (hit) return await direct(hit); } catch (e) { /* that cache has gone */ }
      try { return await direct(await fetch(request)); } catch (e) { /* offline */ }
      try { const any = await caches.match('/index.html'); if (any) return await direct(any); } catch (e) { /* nothing saved */ }
      return new Response('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>The Get Together</title>'
        + '<body style="font-family:sans-serif;background:#1E0B3A;color:#fff;padding:32px"><h1>You seem to be offline</h1><p>Check your connection, then try the link again.</p></body>',
        { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } });
    })());
    return;
  }
  event.respondWith(cacheFirst(request).catch(() => caches.match(request).then((hit) => direct(hit) || Response.error())));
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

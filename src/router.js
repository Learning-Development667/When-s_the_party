// A tiny router built on the History API.
import { signal } from '@preact/signals';
import { safeDecode } from './lib/links.js';

const ROUTES = [
  ['home', /^\/$/],
  ['join', /^\/join\/([^/]+)\/?$/, 'token'],
  ['calendar', /^\/c\/([^/]+)\/?$/, 'calId'],
  ['party', /^\/c\/([^/]+)\/party\/([^/]+)\/?$/, 'calId', 'partyId'],
  ['settings', /^\/settings\/?$/],
  ['mydates', /^\/me\/?$/],
  ['privacy', /^\/privacy\/?$/],
];

export function parse(full) {
  // Ignore anything after ? or # (e.g. /me?from=abc): routes match the path only.
  const path = String(full || '/').split(/[?#]/)[0] || '/';
  for (const [name, re, ...keys] of ROUTES) {
    const m = re.exec(path);
    if (m) {
      const params = {};
      // A stray % (a link cut short in a message) must never stop the app from starting.
      keys.forEach((k, i) => { params[k] = safeDecode(m[i + 1]); });
      return { name, params, path };
    }
  }
  return { name: 'notFound', params: {}, path };
}

export const route = signal(parse(location.pathname));

export function navigate(path, { replace = false } = {}) {
  if (path === location.pathname + location.search) return;
  if (replace) history.replaceState({}, '', path); else history.pushState({}, '', path);
  route.value = parse(path);
  window.scrollTo(0, 0);
}

export function back(fallback = '/') {
  if (window.__gtNavCount > 0) history.back();
  else navigate(fallback, { replace: true });
}

window.__gtNavCount = 0;
const push = history.pushState.bind(history);
history.pushState = (...args) => { window.__gtNavCount += 1; return push(...args); };

window.addEventListener('popstate', () => {
  window.__gtNavCount = Math.max(0, window.__gtNavCount - 1);
  // A pop-up's own history step (see Sheet) doesn't change the address: nothing to do here.
  if (location.pathname !== route.value.path) route.value = parse(location.pathname);
});

// Let ordinary <a href="/..."> links navigate without a page reload.
document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target.closest && e.target.closest('a[href]');
  if (!a || a.target || a.hasAttribute('download')) return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin || url.pathname.startsWith('/__/')) return;
  e.preventDefault();
  navigate(url.pathname);
});

import { render } from 'preact';
import { effect } from '@preact/signals';
import './styles/base.css';
import './styles/screens.css';
import './styles/calendar.css';
import { initFirebase } from './firebase.js';
import { VERSION } from './version.js';
import { isNative, startNativeShell } from './native.js';
import { isChunkError } from './lib/util.js';

// The full animation (2.8s, so the Mark 1 Apps logo has landed) plays on the first launch of
// each version. After that the loading screen only stays while loading (at least 0.7s, so it
// doesn't flash), a tap skips it once the app is ready, and with Reduce Motion it never waits.
const firstOfVersion = (() => { try { const seen = localStorage.getItem('gt.splashSeen') === VERSION; localStorage.setItem('gt.splashSeen', VERSION); return !seen; } catch { return true; } })();
const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const MIN_SPLASH_MS = calm ? 0 : firstOfVersion ? 2800 : 700;
const splash = document.getElementById('gt-splash');
const root = document.getElementById('app');

// iPhones don't enlarge text set in pixels inside a web page or the store app, so
// read the person's Text Size setting (WebKit sizes -apple-system-body from it,
// 17px as standard) and scale the page's text to match. Capped, so the calendar
// grid still fits. Elsewhere this does nothing.
function applyTextSize() {
  try {
    if (!(window.CSS && CSS.supports('font', '-apple-system-body'))) return;
    const probe = document.createElement('span');
    probe.style.cssText = 'font: -apple-system-body; position: absolute; visibility: hidden; -webkit-text-size-adjust: none';
    probe.textContent = 'x';
    document.body.append(probe);
    const scale = Math.min(1.35, Math.max(1, (parseFloat(getComputedStyle(probe).fontSize) || 17) / 17));
    probe.remove();
    const root = document.documentElement;
    root.style.webkitTextSizeAdjust = `${Math.round(scale * 100)}%`;
    root.classList.toggle('text-big', scale >= 1.2);
  } catch { /* leave text as it is */ }
}
applyTextSize();
document.addEventListener('visibilitychange', () => { if (!document.hidden) applyTextSize(); });

function hideSplash() {
  if (!splash || splash.dataset.done) return;
  splash.dataset.done = '1';
  const wait = Math.max(0, MIN_SPLASH_MS - (Date.now() - (window.__gtStart || Date.now())));
  let gone = false;
  const go = () => {
    if (gone) return;
    gone = true;
    splash.classList.add('gt-exit');
    setTimeout(() => splash.remove(), calm ? 0 : 500);
  };
  splash.addEventListener('click', go);
  setTimeout(go, wait);
}

function setupNeeded() {
  root.innerHTML = `
    <div class="screen"><main id="main" class="page" style="max-width:520px;padding-top:calc(48px + env(safe-area-inset-top))">
      <div class="empty">
        <h1>Nearly there</h1>
        <p>The Get Together hasn't been connected to Firebase yet. Follow the steps in SETUP.md, then reload this page.</p>
        <p class="small muted">v${VERSION}</p>
      </div>
    </main></div>`;
  hideSplash();
}

async function start() {
  try {
    await initFirebase();
  } catch (err) {
    console.error(err);
    setupNeeded();
    return;
  }
  const [{ App }, session, cals] = await Promise.all([import('./app.jsx'), import('./store/session.js'), import('./store/calendars.js')]);
  session.startSession();
  // Test builds only (see src/demo.js). In the real app this line is removed when it is built.
  if (import.meta.env.VITE_DEMO_SIGNIN === '1') import('./demo.js').then((m) => m.demoSignIn());
  cals.startCalendars();
  if (isNative) import('./router.js').then((r) => startNativeShell(r.navigate));
  import('./store/calendarOps.js').then((m) => { m.startPartyDays(); m.startCopyCheck(); });
  import('./store/overlays.js').then((m) => m.startOverlays());
  import('./store/directInvites.js').then((m) => m.startDirectInvites());
  import('./store/hidden.js').then((m) => m.startHidden());
  render(<App />, root);

  // The loading screen stays until we know who is signed in (or 6 seconds at most).
  const giveUp = setTimeout(hideSplash, 6000);
  const stop = effect(() => {
    const ready = session.authReady.value && (!session.user.value || session.profile.value !== undefined);
    if (ready) { clearTimeout(giveUp); hideSplash(); queueMicrotask(() => stop()); }
  });

  // Keep this device's push token fresh once we know who is signed in.
  let pushChecked = null;
  effect(() => {
    const u = session.user.value; const p = session.profile.value;
    if (!u || !p || pushChecked === u.uid) return;
    pushChecked = u.uid;
    setTimeout(() => import('./store/push.js').then((m) => m.keepPushFresh()), 4000);
  });
}

// If the app's own files fail to load (for example just after an update), try once
// more with a fresh page rather than leaving the loading screen running forever.
start().then(() => {
  appStarted = true;
  setTimeout(() => { try { sessionStorage.removeItem('gt.partRetry'); } catch { /* ignore */ } }, 15000);
}).catch((err) => {
  console.error(err);
  let tried = false;
  try { tried = sessionStorage.getItem('gt.retry') === '1'; sessionStorage.setItem('gt.retry', '1'); } catch { tried = true; }
  if (!tried) { location.reload(); return; }
  root.innerHTML = `
    <div class="screen"><main id="main" class="page" style="max-width:520px;padding-top:calc(48px + env(safe-area-inset-top))">
      <div class="empty">
        <h1>That didn't load</h1>
        <p>Please check your connection, then try again.</p>
        <p><button class="btn primary" id="gt-retry">Try again</button></p>
        <p class="small muted">v${VERSION}</p>
      </div>
    </main></div>`;
  // Wired up here: the site's security rules block inline onclick handlers.
  const retry = document.getElementById('gt-retry');
  if (retry) retry.addEventListener('click', () => location.reload());
  hideSplash();
});
setTimeout(() => { try { sessionStorage.removeItem('gt.retry'); } catch { /* ignore */ } }, 15000);

/* ---------- Service worker: offline shell and push ---------- */
/** A bar across the top: "A new version of the app is available", with Update now. */
function showUpdateBar() {
  if (document.getElementById('gt-update')) return;
  const bar = document.createElement('div');
  bar.id = 'gt-update';
  bar.className = 'update-bar';
  bar.setAttribute('role', 'status');
  bar.innerHTML = '<span>A new version of the app is available.</span>'
    + '<button type="button" class="update-go">Update now</button>'
    + '<button type="button" class="update-x" aria-label="Later">&times;</button>';
  bar.querySelector('.update-go').addEventListener('click', () => location.reload());
  bar.querySelector('.update-x').addEventListener('click', () => bar.remove());
  document.body.appendChild(bar);
}
if (import.meta.env.DEV) window.__gtShowUpdateBar = showUpdateBar;

// A part of the app that won't load once it is open (a screen or feature loaded later,
// such as Birthday reminders), usually because an update arrived mid-use and the old
// files have gone from the server. Offer the update rather than leaving a dead end:
// signed out there's nothing to lose, so reload (once); signed in, show Update now.
// The startup files are handled by start() above. The store app carries its own files.
let appStarted = false;
async function partFailedToLoad() {
  if (!appStarted || isNative || navigator.onLine === false) return;
  const session = await import('./store/session.js').catch(() => null);
  if (session && session.authReady.value && !session.user.value) {
    let tried = true;
    try { tried = sessionStorage.getItem('gt.partRetry') === '1'; sessionStorage.setItem('gt.partRetry', '1'); } catch { /* ignore */ }
    if (!tried) { location.reload(); return; }
  }
  showUpdateBar();
}
window.addEventListener('vite:preloadError', () => { partFailedToLoad(); });
window.addEventListener('unhandledrejection', (e) => { if (isChunkError(e.reason)) partFailedToLoad(); });
// The store app carries its own files, so it needs no service worker.
if ('serviceWorker' in navigator && import.meta.env.PROD && !isNative) {
  window.addEventListener('load', async () => {
    try {
      const hadController = !!navigator.serviceWorker.controller;
      const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      // Look for a new version every 30 minutes and whenever the app is reopened.
      const check = () => { reg.update().catch(() => {}); };
      setInterval(check, 30 * 60 * 1000);
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
      navigator.serviceWorker.addEventListener('controllerchange', async () => {
        if (!hadController) return;
        // Not signed in (the sign in page): nothing to lose, so take the new version straight away.
        const session = await import('./store/session.js');
        if (session.authReady.value && !session.user.value) { location.reload(); return; }
        showUpdateBar();
      });
      navigator.serviceWorker.addEventListener('message', async (e) => {
        if (e.data && e.data.type === 'gt-navigate') {
          const { navigate } = await import('./router.js');
          navigate(new URL(e.data.url).pathname);
        }
      });
    } catch (err) { console.warn('Service worker not registered', err); }
  });
}

import { render } from 'preact';
import { effect } from '@preact/signals';
import './styles/base.css';
import './styles/screens.css';
import './styles/calendar.css';
import { initFirebase } from './firebase.js';
import { VERSION } from './version.js';
import { isNative, startNativeShell } from './native.js';

// Long enough for the whole sequence to land, including the Mark 1 Apps logo, which fades in at 1.6s.
const MIN_SPLASH_MS = 2800;
const splash = document.getElementById('gt-splash');
const root = document.getElementById('app');

function hideSplash() {
  if (!splash || splash.dataset.done) return;
  splash.dataset.done = '1';
  const wait = Math.max(0, MIN_SPLASH_MS - (Date.now() - (window.__gtStart || Date.now())));
  setTimeout(() => {
    splash.classList.add('gt-exit');
    setTimeout(() => splash.remove(), 500);
  }, wait);
}

function setupNeeded() {
  root.innerHTML = `
    <div class="screen"><main class="page" style="max-width:520px;padding-top:calc(48px + env(safe-area-inset-top))">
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
  import('./store/calendarOps.js').then((m) => m.startPartyDays());
  import('./store/overlays.js').then((m) => m.startOverlays());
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
start().catch((err) => {
  console.error(err);
  let tried = false;
  try { tried = sessionStorage.getItem('gt.retry') === '1'; sessionStorage.setItem('gt.retry', '1'); } catch { tried = true; }
  if (!tried) { location.reload(); return; }
  root.innerHTML = `
    <div class="screen"><main class="page" style="max-width:520px;padding-top:calc(48px + env(safe-area-inset-top))">
      <div class="empty">
        <h1>That didn't load</h1>
        <p>Please check your connection, then try again.</p>
        <p><button class="btn primary" onclick="location.reload()">Try again</button></p>
        <p class="small muted">v${VERSION}</p>
      </div>
    </main></div>`;
  hideSplash();
});
setTimeout(() => { try { sessionStorage.removeItem('gt.retry'); } catch { /* ignore */ } }, 15000);

/* ---------- Service worker: offline shell and push ---------- */
// The store app carries its own files, so it needs no service worker.
if ('serviceWorker' in navigator && import.meta.env.PROD && !isNative) {
  window.addEventListener('load', async () => {
    try {
      const hadController = !!navigator.serviceWorker.controller;
      await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      navigator.serviceWorker.addEventListener('controllerchange', async () => {
        if (!hadController) return;
        const { toast } = await import('./ui/kit.jsx');
        toast('A new version is ready.', { duration: 0, action: { label: 'Refresh', run: () => location.reload() } });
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

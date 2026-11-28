import { useEffect } from 'preact/hooks';
import { signal } from '@preact/signals';
import { route, navigate } from './router.js';
import { authReady, user, profile } from './store/session.js';
import { applyTheme } from './store/profile.js';
import { Toasts, Dialogs, Empty } from './ui/kit.jsx';
import { Login } from './screens/Login.jsx';
import { ProfileSetup } from './screens/ProfileSetup.jsx';
import { Home } from './screens/Home.jsx';
import { Settings } from './screens/Settings.jsx';
import { MyDatesScreen } from './screens/MyDates.jsx';
import { Privacy } from './screens/Privacy.jsx';
import { Tour } from './ui/tour.jsx';
import { calendars } from './store/calendars.js';
import { ensureHomeCalendar } from './store/calendarOps.js';
import { Join } from './screens/Join.jsx';
import { CalendarScreen } from './screens/Calendar.jsx';
import { PartyScreen } from './screens/Party.jsx';

export const online = signal(navigator.onLine !== false);
window.addEventListener('online', () => { online.value = true; });
window.addEventListener('offline', () => { online.value = false; });

/** An invite that arrived before the person had signed in. */
const JOIN_KEY = 'gt.pendingJoin';
export const pendingJoin = {
  get() { try { return localStorage.getItem(JOIN_KEY); } catch { return null; } },
  set(token) { try { localStorage.setItem(JOIN_KEY, token); } catch { /* ignore */ } },
  clear() { try { localStorage.removeItem(JOIN_KEY); } catch { /* ignore */ } },
};

function Screen() {
  const r = route.value;
  if (r.name === 'privacy') return <Privacy />;
  if (!authReady.value) return null;
  if (!user.value) {
    if (r.name === 'join') pendingJoin.set(r.params.token);
    return <Login joining={r.name === 'join' || !!pendingJoin.get()} />;
  }
  if (profile.value === undefined) return null;
  if (profile.value === null || !profile.value.displayName) return <ProfileSetup />;
  // An invite opened before signing in is picked up again here.
  const waiting = pendingJoin.get();
  if (waiting && r.name !== 'join') return <Join token={waiting} onDone={pendingJoin.clear} />;
  switch (r.name) {
    case 'home': return <Home />;
    case 'join': return <Join key={r.params.token} token={r.params.token} onDone={pendingJoin.clear} />;
    case 'calendar': return <CalendarScreen key={r.params.calId} calId={r.params.calId} />;
    case 'party': return <PartyScreen key={r.params.partyId} calId={r.params.calId} partyId={r.params.partyId} />;
    case 'settings': return <Settings />;
    case 'mydates': return <MyDatesScreen />;
    default:
      return (
        <div class="screen"><main class="page">
          <Empty icon="help" title="That page has wandered off"
            action={<button class="btn primary" onClick={() => navigate('/', { replace: true })}>Back to home</button>}>
            The link may be old, or the party moved.
          </Empty>
        </main></div>
      );
  }
}

const TITLES = { home: 'Home', join: 'Join a calendar', mydates: 'My dates', settings: 'Settings', privacy: 'Privacy policy', party: 'Party' };

export function App() {
  const p = profile.value;
  const r = route.value;
  // Keep the theme in step with the account, so it follows you between devices.
  useEffect(() => { if (p && p.theme) applyTheme(p.theme); }, [p && p.theme]);
  // Name the page for screen readers and browser tabs, and start each screen at the top.
  const cal = r.params.calId ? calendars.value[r.params.calId] : null;
  const calName = cal && cal.data ? cal.data.name : '';
  useEffect(() => {
    const name = r.name === 'calendar' ? calName : TITLES[r.name];
    document.title = name ? `${name} · The Get Together` : 'The Get Together';
  }, [r.name, calName]);
  useEffect(() => {
    const main = document.getElementById('app');
    if (main && document.activeElement && document.activeElement !== document.body) main.focus({ preventScroll: true });
  }, [r.path]);
  const signedInReady = !!user.value && !!p && !!p.displayName;
  // Everyone gets their own blank Get Together the first time they sign in.
  const needsHome = signedInReady && !p.homeCalId;
  useEffect(() => { if (needsHome) ensureHomeCalendar(); }, [needsHome, online.value]);
  return (
    <>
      <div class="status-strip" aria-hidden="true" />
      <a class="skip-link" href="#main" onClick={(e) => { e.preventDefault(); const m = document.querySelector('main'); if (m) { m.setAttribute('tabindex', '-1'); m.focus(); } }}>Skip to content</a>
      {!online.value && <div class="offline-banner" role="status">You're offline. You can still look, and changes will sync later.</div>}
      <Screen />
      {/* The tour waits until an invite has been dealt with. */}
      {signedInReady && r.name !== 'privacy' && r.name !== 'join' && !pendingJoin.get() && <Tour />}
      <Dialogs />
      <Toasts />
    </>
  );
}

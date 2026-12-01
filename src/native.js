// Everything that is different when the app runs as a store app (App Store or
// Google Play) rather than in a browser. Native code is only loaded when it is
// actually running natively, so the web version stays small.

// The app's name as the phone lists it in Settings.
const PHONE_APP_NAME = 'Get Together';

const cap = typeof window !== 'undefined' ? window.Capacitor : null;
export const isNative = !!(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());
/** 'ios' | 'android' | 'web' */
export const nativePlatform = isNative ? cap.getPlatform() : 'web';

/** The public web address, used for invite and party links (the store app has no address of its own). */
export const publicOrigin = () => (import.meta.env.VITE_PUBLIC_URL || (isNative ? '' : location.origin)).replace(/\/$/, '');

function fail(message, code) {
  const e = new Error(message);
  e.userMessage = message;
  e.code = code;
  return e;
}

/* ---------- Calendar: busy times, and titles shown only on this phone ---------- */

function timeout(promise, ms, message = 'That took too long.') {
  let timer;
  return Promise.race([
    promise.finally(() => clearTimeout(timer)),
    new Promise((_, reject) => { timer = setTimeout(() => reject(fail(message, 'gt/calendar-timeout')), ms); }),
  ]);
}

async function calendarPlugin() {
  if (!isNative) throw fail('Calendar import is coming soon.', 'gt/not-native');
  const { BusyCalendar } = await import('busy-calendar');
  const access = await timeout(BusyCalendar.requestAccess(), 60000, 'Your phone didn\'t answer about calendar access. Please try again.');
  if (!access || !access.granted) {
    throw fail(`Calendar access is switched off for The Get Together. You can allow it in your phone's Settings, under ${PHONE_APP_NAME}, then try again.`, 'gt/calendar-denied');
  }
  // Never return a plugin straight from an async function: Capacitor plugins answer to
  // any property, including "then", so the promise would wait on it for ever (the
  // endless "Looking..." in the store apps). Wrap it instead.
  return { plugin: BusyCalendar };
}

/**
 * Reads the phone's events between two dates, and its list of calendars.
 * Returns { spans: [{ start, end, allDay, title, calId }], calendars: [{ id, name, kind, source }] }.
 * Titles stay in memory on this phone, to show the person what a day is.
 * Only "busy" for a day is ever saved.
 */
export function readPhoneCalendar(from, to) {
  // A last safety net: the whole read, access question included, gives up after 75 seconds.
  return timeout(readCalendar(from, to), 75000, 'Your phone\'s calendar didn\'t answer. Please try again.');
}
async function readCalendar(from, to) {
  const { plugin: BusyCalendar } = await calendarPlugin();
  // Never wait forever on the phone: the events get 15 seconds, the calendar names 4
  // (without names the events still show, just without which calendar they're in).
  const [result, cals] = await Promise.all([
    timeout(BusyCalendar.busyTimes({ from, to }), 15000, 'Your phone\'s calendar didn\'t answer. Please try again.'),
    timeout(BusyCalendar.calendars(), 4000).catch(() => ({ calendars: [] })),
  ]);
  const spans = [];
  for (const row of (result && result.spans) || []) {
    const start = parseLocal(row.s); const end = parseLocal(row.e);
    // f: an all-day event the calendar shows as free (often a trip): brought in, flagged (beta round 4).
    if (start && end) spans.push({ start, end, allDay: !!row.a, free: !!row.a && !!row.f, title: row.t || '', calId: row.k || '' });
  }
  return { spans, calendars: (cals && cals.calendars) || [] };
}

/** What the phone calendar has on one day (for "What's on" in My dates). */
export async function readPhoneDay(ymd) {
  const { spans, calendars } = await readPhoneCalendar(ymd, ymd);
  return { spans, calendars };
}

/** 'YYYY-MM-DD' or 'YYYY-MM-DDTHH:mm' as a local time. */
function parseLocal(text) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(String(text || ''));
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) : null;
}

/**
 * "Add to my calendar" in the store apps: opens the phone's own New Event screen,
 * filled in. Nothing is saved unless the person taps Add there.
 * event: { title, location, notes, url, allDay, day, start, end, timeZone } (start/end in ms).
 * Resolves { added } on iPhone, { opened } on Android. Throws gt/not-available when this
 * app build has no such feature (the web route is used instead).
 */
export async function addPhoneEvent(event) {
  if (!isNative) throw fail('', 'gt/not-available');
  const { BusyCalendar } = await import('busy-calendar');
  try {
    // Wrapped, never returned bare (see calendarPlugin above).
    const result = await BusyCalendar.addEvent({
      ...event,
      start: event.start != null ? String(Math.round(event.start)) : undefined,
      end: event.end != null ? String(Math.round(event.end)) : undefined,
    });
    return { ...(result || {}) };
  } catch (err) {
    const text = `${(err && err.code) || ''} ${(err && err.message) || ''}`;
    if (/UNIMPLEMENTED|not implemented/i.test(text)) throw fail('', 'gt/not-available');
    if (/DENIED|not been allowed/i.test(text)) {
      throw fail(`Calendar access is switched off for The Get Together. You can allow it in your phone's Settings, under ${PHONE_APP_NAME}, or use Google Calendar instead.`, 'gt/calendar-denied');
    }
    if (/NO_CALENDAR_APP/.test(text)) throw fail('There\'s no calendar app on this phone. Try Google Calendar instead.', 'gt/no-calendar-app');
    throw fail('Your calendar couldn\'t be opened. Try Google Calendar instead.', 'gt/calendar-failed');
  }
}

/* ---------- Sign in with Google or Apple ---------- */

/**
 * Runs the phone's own Google or Apple sign in sheet and returns what the
 * Firebase web SDK needs to finish the job: { providerId, idToken, accessToken, rawNonce },
 * plus { authorizationCode, displayName } when the phone gives them.
 */
export async function nativeCredential(name) {
  const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
  let result;
  try {
    result = name === 'google'
      ? await FirebaseAuthentication.signInWithGoogle()
      : await FirebaseAuthentication.signInWithApple({ scopes: ['email', 'name'] });
  } catch (err) {
    const text = String((err && (err.message || err.code)) || '').toLowerCase();
    // Closing the sheet is not an error worth showing.
    if (/cancel|dismiss|1001|12501/.test(text)) throw fail('', 'auth/popup-closed-by-user');
    throw err;
  }
  const c = (result && result.credential) || {};
  if (!c.idToken) throw fail('That sign in didn\'t finish. Please try again.', 'gt/no-credential');
  // Apple gives the person's name only on their very first sign in (Apple asks apps not to ask
  // for it again), and an authorisation code that lets the app revoke the sign in when the
  // account is deleted.
  const u = (result && result.user) || {};
  return {
    providerId: name === 'google' ? 'google.com' : 'apple.com',
    idToken: c.idToken,
    accessToken: c.accessToken || null,
    rawNonce: c.nonce || null,
    authorizationCode: c.authorizationCode || null,
    displayName: typeof u.displayName === 'string' ? u.displayName.trim().slice(0, 40) : '',
  };
}

export async function nativeSignOut() {
  try {
    const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
    await FirebaseAuthentication.signOut();
  } catch { /* nothing to clear */ }
}

/* ---------- Push notifications ---------- */

export async function nativePushPermission() {
  const { FirebaseMessaging } = await import('@capacitor-firebase/messaging');
  const state = await FirebaseMessaging.checkPermissions();
  return state.receive; // 'granted' | 'denied' | 'prompt' | 'prompt-with-rationale'
}

export async function nativePushToken({ ask = false } = {}) {
  const { FirebaseMessaging } = await import('@capacitor-firebase/messaging');
  let state = (await FirebaseMessaging.checkPermissions()).receive;
  if (state !== 'granted' && ask) state = (await FirebaseMessaging.requestPermissions()).receive;
  if (state !== 'granted') return null;
  const { token } = await FirebaseMessaging.getToken();
  return token || null;
}

export async function nativePushOff() {
  try {
    const { FirebaseMessaging } = await import('@capacitor-firebase/messaging');
    await FirebaseMessaging.deleteToken();
  } catch { /* already gone */ }
}

/* ---------- App shell: links, back button, status bar ---------- */

/** Turns a link the app was opened with into a path inside the app. */
function pathFromUrl(url) {
  try {
    const u = new URL(url);
    // gettogether://join/TOKEN, or an https link to the public site.
    const path = u.protocol === 'gettogether:' ? `/${u.host}${u.pathname}` : u.pathname;
    return /^\/(join\/[A-Za-z0-9_-]+|c\/[A-Za-z0-9_-]+(\/party\/[A-Za-z0-9_-]+)?)\/?$/.test(path) ? path : null;
  } catch { return null; }
}

export async function startNativeShell(navigate) {
  if (!isNative) return;
  document.documentElement.classList.add('is-native', `is-${nativePlatform}`);
  try {
    const { StatusBar, Style } = await import('@capacitor/status-bar');
    await StatusBar.setStyle({ style: Style.Dark }); // light icons on our night-coloured strip
    if (nativePlatform === 'android') await StatusBar.setBackgroundColor({ color: '#1E0B3A' }).catch(() => {});
  } catch { /* cosmetic only */ }
  try {
    const { App } = await import('@capacitor/app');
    App.addListener('appUrlOpen', ({ url }) => { const path = pathFromUrl(url); if (path) navigate(path); });
    App.addListener('backButton', ({ canGoBack }) => {
      const open = document.querySelector('.overlay [aria-label="Close"]');
      if (open) open.click();
      else if (canGoBack && location.pathname !== '/') history.back();
      else App.minimizeApp();
    });
    const launch = await App.getLaunchUrl();
    const path = launch && launch.url ? pathFromUrl(launch.url) : null;
    if (path) navigate(path);
  } catch { /* links simply won't deep link */ }
  try {
    const { FirebaseMessaging } = await import('@capacitor-firebase/messaging');
    // Tapping a notification opens the right calendar or party.
    FirebaseMessaging.addListener('notificationActionPerformed', (event) => {
      const data = (event && event.notification && event.notification.data) || {};
      const path = typeof data.url === 'string' && data.url.startsWith('/') ? data.url : null;
      if (path) navigate(path);
    });
  } catch { /* push not available */ }
}

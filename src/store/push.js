// Push notifications on this device (Firebase Cloud Messaging).
// The token is saved on my private profile; the scheduled job sends the pushes.
import { signal } from '@preact/signals';
import { doc, updateDoc, deleteField, serverTimestamp } from 'firebase/firestore';
import { app, db, VAPID_KEY } from '../firebase.js';
import { user, profile, onBeforeSignOut } from './session.js';
import { platform } from '../lib/util.js';
import { isNative, nativePlatform, nativePushPermission, nativePushToken, nativePushOff } from '../native.js';

const ID_KEY = 'gt.pushId';
/** 'on' | 'off' | 'blocked' | 'unsupported' | 'needs-install' | 'not-configured' */
export const pushState = signal('off');

const localId = () => { try { return localStorage.getItem(ID_KEY); } catch { return null; } };
/** True when notifications are on for another of my devices (not this one). */
export function pushOnElsewhere() {
  const tokens = (profile.value && profile.value.fcmTokens) || {};
  const here = localId();
  return Object.keys(tokens).some((id) => id !== here);
}
const setLocalId = (id) => { try { if (id) localStorage.setItem(ID_KEY, id); else localStorage.removeItem(ID_KEY); } catch { /* ignore */ } };

async function tokenId(token) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(bytes)).slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function refreshNativePushState() {
  let permission = 'prompt';
  try { permission = await nativePushPermission(); } catch { pushState.value = 'unsupported'; return; }
  const tokens = (profile.value && profile.value.fcmTokens) || {};
  if (permission === 'denied') pushState.value = 'blocked';
  else pushState.value = permission === 'granted' && localId() && tokens[localId()] ? 'on' : 'off';
}

export function refreshPushState() {
  if (isNative) { refreshNativePushState(); return pushState.value; }
  const p = platform();
  const hasApi = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (!hasApi) pushState.value = p.iOS && !p.standalone ? 'needs-install' : 'unsupported';
  else if (!VAPID_KEY) pushState.value = 'not-configured';
  else if (Notification.permission === 'denied') pushState.value = 'blocked';
  else {
    const tokens = (profile.value && profile.value.fcmTokens) || {};
    pushState.value = Notification.permission === 'granted' && localId() && tokens[localId()] ? 'on' : 'off';
  }
  return pushState.value;
}

async function fetchToken({ ask = false } = {}) {
  if (isNative) return nativePushToken({ ask });
  const { getMessaging, getToken, isSupported } = await import('firebase/messaging');
  if (!(await isSupported())) throw Object.assign(new Error('unsupported'), { userMessage: 'This browser can\'t receive notifications.' });
  const registration = await navigator.serviceWorker.ready;
  return getToken(getMessaging(app), { vapidKey: VAPID_KEY, serviceWorkerRegistration: registration });
}

async function saveToken(token) {
  const id = await tokenId(token);
  const previous = localId();
  const patch = { [`fcmTokens.${id}`]: { token, ua: (isNative ? `${nativePlatform} app` : navigator.userAgent).slice(0, 120), at: serverTimestamp() } };
  if (previous && previous !== id) patch[`fcmTokens.${previous}`] = deleteField();
  await updateDoc(doc(db, 'users', user.value.uid), patch);
  setLocalId(id);
}

/** Asks permission (must be called from a tap) and registers this device. */
export async function enablePush() {
  if (isNative) {
    const token = await fetchToken({ ask: true });
    if (!token) {
      await refreshNativePushState();
      throw Object.assign(new Error('denied'), { userMessage: 'Notifications are switched off for The Get Together. You can allow them in your phone\'s Settings, under Get Together.' });
    }
    await saveToken(token);
    await refreshNativePushState();
    return;
  }
  const state = refreshPushState();
  if (state === 'needs-install') throw Object.assign(new Error('install'), { userMessage: 'Add the app to your home screen first, then turn notifications on from there.' });
  if (state === 'unsupported') throw Object.assign(new Error('unsupported'), { userMessage: 'This browser can\'t receive notifications.' });
  if (state === 'not-configured') throw Object.assign(new Error('config'), { userMessage: 'Notifications haven\'t been set up for this app yet.' });
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    refreshPushState();
    throw Object.assign(new Error('denied'), { userMessage: 'Notifications are blocked. You can allow them in your phone or browser settings.' });
  }
  const token = await fetchToken();
  if (!token) throw Object.assign(new Error('no-token'), { userMessage: 'We couldn\'t switch notifications on. Please try again.' });
  await saveToken(token);
  refreshPushState();
}

/** Stops pushes reaching this browser. Never touches the Firebase SDK's own (unused) worker. */
async function unsubscribeDevice() {
  if (!('serviceWorker' in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration('/');
  const sub = registration && registration.pushManager ? await registration.pushManager.getSubscription() : null;
  if (sub) await sub.unsubscribe();
}

export async function disablePush() {
  const id = localId();
  try { if (isNative) await nativePushOff(); else await unsubscribeDevice(); } catch { /* ignore */ }
  if (id && user.value) await updateDoc(doc(db, 'users', user.value.uid), { [`fcmTokens.${id}`]: deleteField() }).catch(() => {});
  setLocalId(null);
  refreshPushState();
}

/** Tokens change now and then: quietly keep this device's one fresh. */
export async function keepPushFresh() {
  if (isNative) {
    try {
      if (!localId()) { await refreshNativePushState(); return; }
      const token = await fetchToken();
      if (token) await saveToken(token);
      await refreshNativePushState();
    } catch { /* try again next time */ }
    return;
  }
  if (refreshPushState() !== 'on') {
    // Permission granted on this device before, but the token has gone from the profile.
    if (!(VAPID_KEY && 'Notification' in window && Notification.permission === 'granted' && localId())) return;
  }
  try {
    const token = await fetchToken();
    if (!token) return;
    const id = await tokenId(token);
    const known = ((profile.value && profile.value.fcmTokens) || {})[id];
    const age = known && known.at && known.at.toMillis ? Date.now() - known.at.toMillis() : Infinity;
    if (id !== localId() || age > 7 * 86400000) await saveToken(token);
    refreshPushState();
  } catch { /* try again next time */ }
}

// Signing out takes this device off my account, so the next person doesn't get my notifications.
onBeforeSignOut(async () => {
  const id = localId();
  if (!id || !user.value) return;
  const quick = (p) => Promise.race([p.catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
  await quick(isNative ? nativePushOff() : unsubscribeDevice());
  await quick(updateDoc(doc(db, 'users', user.value.uid), { [`fcmTokens.${id}`]: deleteField() }));
  setLocalId(null);
});

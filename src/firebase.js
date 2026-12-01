// Firebase setup. On Firebase Hosting the config is read from the reserved
// /__/firebase/init.json address, so there is no config file to edit.
import { initializeApp } from 'firebase/app';
import {
  initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, browserPopupRedirectResolver, connectAuthEmulator,
} from 'firebase/auth';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, memoryLocalCache, connectFirestoreEmulator,
  terminate, clearIndexedDbPersistence,
} from 'firebase/firestore';

import { isNative } from './native.js';

const env = import.meta.env;
export const useEmulators = env.VITE_USE_EMULATORS === '1' || (env.DEV && !env.VITE_FIREBASE_CONFIG);
export const VAPID_KEY = env.VITE_FCM_VAPID_KEY || '';

const CACHE_KEY = 'gt.fbconfig';
const DEMO = {
  apiKey: 'demo-api-key', projectId: 'demo-get-together', authDomain: 'demo-get-together.firebaseapp.com',
  appId: '1:0:web:demo', messagingSenderId: '0',
};

async function loadConfig() {
  if (env.VITE_FIREBASE_CONFIG) return JSON.parse(env.VITE_FIREBASE_CONFIG);
  if (useEmulators) return DEMO;
  let cached = null;
  try { cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); } catch { /* ignore */ }
  const fresh = fetch('/__/firebase/init.json', { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : null))
    .then((cfg) => {
      if (cfg && cfg.apiKey) { try { localStorage.setItem(CACHE_KEY, JSON.stringify(cfg)); } catch { /* ignore */ } return cfg; }
      return null;
    })
    .catch(() => null);
  // A saved copy lets the app open instantly and offline.
  if (cached && cached.apiKey) return cached;
  const cfg = await fresh;
  if (!cfg) throw new Error('setup-needed');
  return cfg;
}

export let app = null;
export let auth = null;
export let db = null;
export let firebaseConfig = null;

export async function initFirebase() {
  const cfg = { ...(await loadConfig()) };
  // Use this site's own address for sign in, so it keeps working on iPhone
  // (Safari blocks sign in that hops through a different website).
  const host = location.hostname;
  if (!useEmulators && !isNative && host !== 'localhost' && host !== '127.0.0.1') cfg.authDomain = location.host;
  firebaseConfig = cfg;
  app = initializeApp(cfg);
  // The store app signs in with the phone's own Google and Apple sheets, so it needs no pop-up helper.
  auth = initializeAuth(app, isNative
    ? { persistence: [indexedDBLocalPersistence, browserLocalPersistence] }
    : { persistence: [indexedDBLocalPersistence, browserLocalPersistence], popupRedirectResolver: browserPopupRedirectResolver });
  auth.languageCode = 'en-GB';
  try {
    db = initializeFirestore(app, {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
      ignoreUndefinedProperties: true,
    });
  } catch {
    // Private browsing and some older browsers have no offline storage.
    db = initializeFirestore(app, { localCache: memoryLocalCache(), ignoreUndefinedProperties: true });
  }
  if (useEmulators) {
    const h = env.VITE_EMULATOR_HOST || '127.0.0.1';
    connectAuthEmulator(auth, `http://${h}:9099`, { disableWarnings: true });
    connectFirestoreEmulator(db, h, 8080);
  }
  return { app, auth, db };
}

/**
 * Removes everything the app saved on this device (the offline copy of
 * calendars, names, photos and dates), so the next person to use the phone or
 * computer can't see it. The theme and the app's own settings file are kept.
 */
export async function wipeLocalData() {
  try { await terminate(db); await clearIndexedDbPersistence(db); } catch { /* best effort */ }
  try {
    for (const key of Object.keys(localStorage)) {
      // gt.finishDelete holds only an account id, so "Finish deleting this account" can be offered after the sign out that interrupted a deletion.
      // gt.deleted is just "1", so the sign in page can say goodbye after an account is deleted.
      if (key.startsWith('gt.') && !['gt.theme', 'gt.fbconfig', 'gt.finishDelete', 'gt.deleted'].includes(key)) localStorage.removeItem(key);
    }
    sessionStorage.clear();
  } catch { /* ignore */ }
  try {
    if (window.caches) await caches.delete('gt-runtime');
  } catch { /* ignore */ }
}

// Small helpers shared across the app.

export function haptic(pattern = 10) {
  // iPhone has no vibrate: skip quietly.
  try { if (navigator.vibrate) navigator.vibrate(pattern); } catch { /* ignore */ }
}

export const reducedMotion = () => {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
};

const ALPHABET = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function randomToken(length = 24) {
  const bytes = new Uint8Array(length * 2);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < bytes.length && out.length < length; i++) {
    // Reject values that would bias the pick.
    if (bytes[i] < 224) out += ALPHABET[bytes[i] % 56];
  }
  return out.length === length ? out : out + randomToken(length - out.length);
}

export function initials(name = '') {
  // Letters and numbers only, whole characters (an emoji in a name never shows as a broken symbol).
  const first = (word) => { const m = /[\p{L}\p{N}]/u.exec(word); return m ? m[0] : ''; };
  const parts = String(name).trim().split(/\s+/).map(first).filter(Boolean);
  if (!parts.length) return '?';
  return (parts[0] + (parts.length > 1 ? parts[parts.length - 1] : '')).toUpperCase();
}

const AVATAR_COLOURS = ['#7B2FF7', '#C2185B', '#0B7A5A', '#1570B8', '#6B2A8C', '#5A2FB8', '#B83280'];
export function colourFor(id = '') {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return AVATAR_COLOURS[h % AVATAR_COLOURS.length];
}

export function plural(n, one, many) { return `${n} ${n === 1 ? one : (many || one + 's')}`; }

export function listNames(names, max = 3) {
  if (names.length <= max) {
    if (names.length <= 1) return names.join('');
    return names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
  }
  return names.slice(0, max).join(', ') + ` and ${names.length - max} more`;
}

export function platform() {
  const ua = navigator.userAgent || '';
  const iOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(ua);
  const native = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  const standalone = native || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  const safari = iOS && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  return { iOS, android, standalone, safari, native, desktop: !iOS && !android };
}

/**
 * A part of the app that failed to load: usually because an update arrived while the
 * app was open and the old files have gone from the server (or the phone is offline).
 * Chrome, Safari and Firefox each word it differently.
 */
export function isChunkError(err) {
  const text = String((err && (err.message || err)) || '');
  return /dynamically imported module|Importing a module script failed|Unable to preload CSS|Failed to load module script/i.test(text);
}

export function friendlyError(err) {
  if (isChunkError(err)) {
    // Online, the app shows an "Update now" bar for this (see main.jsx).
    return typeof navigator !== 'undefined' && navigator.onLine === false
      ? 'That part of the app didn\'t load. Check your connection, then try again.'
      : 'That part of the app didn\'t load. Tap Update now at the top of the screen to get the latest version.';
  }
  const code = (err && err.code) || '';
  const map = {
    'auth/invalid-email': 'That email address doesn\'t look right.',
    'auth/missing-password': 'Please enter your password.',
    'auth/invalid-credential': 'We couldn\'t sign you in with that email and password. New here? Create an account instead, or reset your password.',
    'auth/wrong-password': 'That email and password don\'t match. Try again, or tap "Forgot password".',
    'auth/user-not-found': 'We couldn\'t sign you in with that email and password. New here? Create an account instead, or reset your password.',
    'auth/email-already-in-use': 'There is already an account with that email. Try signing in instead.',
    'auth/weak-password': 'Please choose a longer password (at least 8 characters).',
    'auth/too-many-requests': 'Too many tries. Please wait a few minutes and try again.',
    'auth/network-request-failed': 'You seem to be offline. Check your connection and try again.',
    'auth/popup-closed-by-user': '',
    'auth/cancelled-popup-request': '',
    'auth/user-cancelled': '',
    'auth/operation-not-allowed': 'This way of signing in isn\'t switched on yet.',
    'auth/requires-recent-login': 'For your security, please sign in again first.',
    'auth/credential-already-in-use': 'That sign in is already used by another account.',
    'auth/provider-already-linked': 'That sign in is already linked.',
    'auth/unauthorized-domain': 'This web address isn\'t approved for sign in yet.',
    'gt/apple-loading': 'Apple is just getting ready. Please tap again in a moment.',
    'gt/apple-blocked': 'Apple sign in couldn\'t load. Check your connection (or any content blocker) and try again.',
    'permission-denied': 'You don\'t have permission to do that.',
    'unavailable': 'You seem to be offline. Try again when you\'re connected.',
    'resource-exhausted': 'The app is very busy right now. Please try again in a little while.',
  };
  if (code in map) return map[code];
  return 'Something went wrong. Please try again.';
}

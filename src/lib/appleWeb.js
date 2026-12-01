// Sign in with Apple on the website, using Apple's own sign in code.
//
// Apple hands back a signed "this is who it is" token (an ID token) directly,
// and Firebase only has to check it. That avoids Firebase's own hop through
// Apple, which needs a private key and showed a plain "CONTINUE TO THE APP"
// page. It's the same kind of token the store apps use.
//
// Browsers only allow a sign in window when it opens straight from a tap, so
// everything that takes time (loading Apple's script, making the one-time
// code) is done in advance by prepareAppleWeb(), and appleWebSignIn() opens
// Apple's window at once.

import { nameFromApple } from './appleAccount.js';

const SCRIPT = 'https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_GB/appleid.auth.js';
// The Services ID set up in Apple's developer site, and an address registered
// with it (Apple insists on a registered one, even though nothing is sent there).
const CLIENT_ID = 'uk.co.mark1apps.gettogether.web';

let loading = null;
let failed = false; // Apple's script couldn't load (offline, or blocked by a content blocker)
let nonce = null; // { raw, hashed }, ready before the tap

function loadScript() {
  if (window.AppleID) return Promise.resolve();
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = SCRIPT;
    s.async = true;
    s.onload = () => (window.AppleID ? resolve() : reject(new Error('Apple sign in did not load')));
    s.onerror = () => { loading = null; failed = true; reject(new Error('Apple sign in did not load')); };
    document.head.appendChild(s);
  });
  return loading;
}

async function makeNonce() {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const raw = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  const hashed = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return { raw, hashed };
}

const redirectUri = () => `${location.origin}/__/auth/handler`;

/** Gets Apple's sign in ready, so a tap can open it straight away. Safe to call more than once. */
export async function prepareAppleWeb() {
  failed = false;
  await loadScript();
  const next = await makeNonce();
  window.AppleID.auth.init({
    clientId: CLIENT_ID,
    scope: 'name email',
    redirectURI: redirectUri(),
    state: next.raw.slice(0, 16),
    nonce: next.hashed,
    usePopup: true,
  });
  nonce = next;
}

/** True once prepareAppleWeb() has finished. */
export const appleWebReady = () => !!(window.AppleID && nonce);
/** True if Apple's script couldn't be loaded at all. */
export const appleWebFailed = () => failed && !window.AppleID;

/**
 * Opens Apple's sign in. Call it straight from the tap, with nothing awaited first.
 * Resolves to { idToken, rawNonce, code, redirectUri, name }, or null if the person closed
 * Apple's window. name is only there the very first time someone signs in with Apple;
 * code is the one-off authorisation code used to revoke the sign in when an account is deleted.
 */
export function appleWebSignIn() {
  const used = nonce;
  nonce = null;
  const result = window.AppleID.auth.signIn().then(
    (res) => {
      const a = (res && res.authorization) || {};
      return { idToken: a.id_token, rawNonce: used.raw, code: a.code || null, redirectUri: redirectUri(), name: nameFromApple(res && res.user) };
    },
    (err) => {
      const code = (err && err.error) || '';
      if (code === 'popup_closed_by_user' || code === 'user_cancelled_authorize') return null;
      const e = new Error(code || 'unknown reason');
      e.code = `apple/${code || 'unknown'}`;
      throw e;
    },
  );
  // Ready for another go straight after.
  const again = () => { prepareAppleWeb().catch(() => {}); };
  result.then(again, again);
  return result;
}

// Who is signed in, and their private profile document.
import { signal } from '@preact/signals';
import {
  onAuthStateChanged, GoogleAuthProvider, OAuthProvider, OAuthCredential, signInWithPopup, signInWithRedirect,
  getRedirectResult, createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail,
  sendEmailVerification, linkWithCredential, linkWithPopup, linkWithRedirect, signInWithCredential, signOut as fbSignOut,
  updateProfile,
} from 'firebase/auth';
import { doc, onSnapshot, waitForPendingWrites } from 'firebase/firestore';
import { auth, db, wipeLocalData } from '../firebase.js';
import { platform } from '../lib/util.js';
import { appleWebFailed, appleWebReady, appleWebSignIn, prepareAppleWeb } from '../lib/appleWeb.js';
import { isNative, nativeCredential, nativeSignOut } from '../native.js';
import { keepAppleGrant } from '../lib/appleAccount.js';
import { confirmDialog, toast } from '../ui/kit.jsx';
import { datesWaiting, finishesWithin, pendingDatesKey, UNSENT_DIALOG } from '../lib/unsent.js';

export const authReady = signal(false);
export const user = signal(null);
/** undefined while loading, null when there is no profile yet. */
export const profile = signal(undefined);
export const myPhoto = signal(null);
/** Bumped when the signed in user's linked sign in methods change. */
export const userTick = signal(0);
/** The name Apple gave on someone's very first Apple sign in: the profile screen starts with it. */
export const nameFromSignIn = signal('');
/** Set when someone tries a sign in that matches an existing account. */
export const pendingLink = signal(null);

const LINK_KEY = 'gt.pendingLink';
const PROVIDER_NAMES = { 'google.com': 'Google', 'apple.com': 'Apple', password: 'email and password' };
export const providerName = (id) => PROVIDER_NAMES[id] || id;

let stopProfile = null;
let stopPhoto = null;
const signOutHooks = [];
export const onBeforeSignOut = (fn) => signOutHooks.push(fn);

export function startSession() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(LINK_KEY) || 'null');
    if (saved) pendingLink.value = { email: saved.email, provider: saved.provider };
  } catch { /* ignore */ }

  onAuthStateChanged(auth, (u) => {
    if (stopProfile) { stopProfile(); stopProfile = null; }
    if (stopPhoto) { stopPhoto(); stopPhoto = null; }
    user.value = u;
    userTick.value += 1;
    if (!u) { profile.value = null; myPhoto.value = null; authReady.value = true; return; }
    try { localStorage.setItem('gt.hadAccount', '1'); } catch { /* ignore */ }
    profile.value = undefined;
    stopProfile = onSnapshot(doc(db, 'users', u.uid), (snap) => {
      profile.value = snap.exists() ? snap.data() : null;
      authReady.value = true;
    }, (err) => {
      console.error('profile', err);
      if (profile.value === undefined) profile.value = null;
      authReady.value = true;
    });
    stopPhoto = onSnapshot(doc(db, 'users', u.uid, 'private', 'photo'), (snap) => {
      myPhoto.value = snap.exists() ? snap.data().data : null;
    }, () => {});
    completePendingLink(u);
  });

  // Finishes a sign in that used a full page redirect (iPhone home screen app).
  // If a sign in left for Apple or Google but came back with no answer, say so,
  // rather than quietly showing the sign in page again (which feels like a loop).
  const pending = takeRedirect();
  getRedirectResult(auth)
    .then((res) => {
      if (res || !pending || auth.currentUser) return;
      const e = new Error('The sign in page came back without an answer.');
      e.code = 'gt/redirect-lost';
      e.gtProvider = pending;
      authError.value = e;
    })
    .catch((err) => {
      if (err && pending) err.gtProvider = pending;
      try { handleAuthError(err); } catch (e) { authError.value = e; }
    });
}

/** An error from a redirect sign in, shown on the login screen. */
export const authError = signal(null);

function providerFor(name) {
  if (name === 'google') {
    const p = new GoogleAuthProvider();
    p.setCustomParameters({ prompt: 'select_account' });
    return p;
  }
  const p = new OAuthProvider('apple.com');
  p.addScope('email');
  p.addScope('name');
  p.setCustomParameters({ locale: 'en_GB' });
  return p;
}

const REDIRECT_KEY = 'gt.redirect';
async function redirectTo(name, provider) {
  try { localStorage.setItem(REDIRECT_KEY, JSON.stringify({ name, at: Date.now() })); } catch { /* ignore */ }
  await signInWithRedirect(auth, provider);
}
/** The provider of a full page sign in that has just come back (within 10 minutes), once. */
function takeRedirect() {
  try {
    const saved = JSON.parse(localStorage.getItem(REDIRECT_KEY) || 'null');
    localStorage.removeItem(REDIRECT_KEY);
    return saved && Date.now() - saved.at < 10 * 60 * 1000 ? saved.name : null;
  } catch { return null; }
}

const REDIRECT_CODES = ['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/web-storage-unsupported'];

/** Builds a Firebase credential from what the phone's own sign in sheet returned. */
export function credentialFrom(native) {
  if (native.providerId === 'google.com') return GoogleAuthProvider.credential(native.idToken, native.accessToken || undefined);
  return new OAuthProvider('apple.com').credential({ idToken: native.idToken, rawNonce: native.rawNonce || undefined });
}

function handleAuthError(err, known = null) {
  if (err && err.code === 'auth/account-exists-with-different-credential') {
    // One person, one account: remember this sign in and attach it once they
    // have signed in the way they did before.
    const cred = known || OAuthProvider.credentialFromError(err);
    const email = (err.customData && err.customData.email) || '';
    const info = { email, provider: cred ? cred.providerId : '' };
    if (cred) { try { sessionStorage.setItem(LINK_KEY, JSON.stringify({ ...info, cred: cred.toJSON() })); } catch { /* ignore */ } }
    pendingLink.value = info;
    const e = new Error('account-exists');
    e.code = 'gt/account-exists';
    throw e;
  }
  throw err;
}

async function completePendingLink(u) {
  let saved = null;
  try { saved = JSON.parse(sessionStorage.getItem(LINK_KEY) || 'null'); } catch { /* ignore */ }
  if (!saved || !saved.cred) return;
  sessionStorage.removeItem(LINK_KEY);
  pendingLink.value = null;
  if (u.providerData.some((p) => p.providerId === saved.provider)) return;
  try {
    const cred = OAuthCredential.fromJSON(saved.cred);
    if (!cred) return;
    await linkWithCredential(u, cred);
    userTick.value += 1;
    toast(`${providerName(saved.provider)} is now linked to your account.`);
  } catch (err) {
    console.warn('link failed', err);
    toast('We couldn\'t link that sign in automatically. You can link it in Settings.', { duration: 6000 });
  }
}

export function clearPendingLink() {
  try { sessionStorage.removeItem(LINK_KEY); } catch { /* ignore */ }
  pendingLink.value = null;
}

/**
 * Apple on the website: Apple's own sign in hands back a signed token for Firebase to check.
 * Call it straight from the tap, before anything is awaited (browsers only allow Apple's window
 * then). Not ready yet: gets it ready and asks for another tap, rather than using Firebase's own
 * route, which needs a private key and failed for Mark (invalid_client).
 * Resolves to what Apple returned (see appleWebSignIn), or null if they closed Apple's window.
 */
export function appleWebTap() {
  if (!appleWebReady()) {
    const blocked = appleWebFailed();
    prepareAppleWeb().catch(() => {});
    const e = new Error(blocked ? 'apple-blocked' : 'apple-loading');
    e.code = blocked ? 'gt/apple-blocked' : 'gt/apple-loading';
    return Promise.reject(e);
  }
  return appleWebSignIn().then((got) => {
    if (!got) return null;
    if (!got.idToken) { const e = new Error('Apple sent back no sign in token.'); e.code = 'apple/no-token'; throw e; }
    keepAppleGrant({ code: got.code, redirectUri: got.redirectUri });
    return got;
  }, (err) => {
    // In Settings this is the message shown; the sign in page words Apple's problems itself.
    if (err && !err.userMessage) err.userMessage = 'Apple couldn\'t confirm it\'s you. Please try again.';
    throw err;
  });
}
export const appleWebCredential = (got) => new OAuthProvider('apple.com').credential({ idToken: got.idToken, rawNonce: got.rawNonce });

/** Apple or Google on the phone: its own sheet. Keeps Apple's code and first time name. */
export async function nativeTap(name) {
  const got = await nativeCredential(name);
  if (got.providerId === 'apple.com') keepAppleGrant({ code: got.authorizationCode, accessToken: got.accessToken });
  return got;
}

/** Apple sends the name only the first time: keep it on the account, so nobody types it twice. */
async function keepGivenName(u, name) {
  if (!name) return;
  nameFromSignIn.value = name;
  if (!u || u.displayName) return;
  try { await updateProfile(u, { displayName: name }); userTick.value += 1; } catch { /* the profile screen still has it */ }
}

export async function signInWith(name) {
  if (isNative) {
    const got = await nativeTap(name);
    const cred = credentialFrom(got);
    if (got.displayName) nameFromSignIn.value = got.displayName;
    let res = null;
    try { res = await signInWithCredential(auth, cred); } catch (err) { handleAuthError(err, cred); }
    await keepGivenName(res && res.user, got.displayName);
    return;
  }
  if (name === 'apple') {
    const got = await appleWebTap();
    if (!got) return; // they closed Apple's window
    const cred = appleWebCredential(got);
    if (got.name) nameFromSignIn.value = got.name;
    let res = null;
    try { res = await signInWithCredential(auth, cred); } catch (err) { handleAuthError(err, cred); }
    await keepGivenName(res && res.user, got.name);
    return;
  }
  const provider = providerFor(name);
  const { iOS, standalone } = platform();
  try {
    // On iPhone and iPad (Safari, the home screen app, or a browser inside another app) a
    // pop-up's answer is often lost, which looks like a sign in loop. A full page hop through
    // this site's own address is what Firebase recommends there, and it reports any failure.
    if (iOS || standalone) { await redirectTo(name, provider); return; }
    await signInWithPopup(auth, provider);
  } catch (err) {
    if (err && REDIRECT_CODES.includes(err.code)) { await redirectTo(name, provider); return; }
    handleAuthError(err);
  }
}

export async function signUpWithEmail(email, password) {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
  sendEmailVerification(cred.user).catch(() => {});
}
export const signInWithEmail = (email, password) => signInWithEmailAndPassword(auth, email.trim(), password);
export const resetPassword = (email) => sendPasswordResetEmail(auth, email.trim());

/** Links Apple or Google to this account. Resolves false if the person closed Apple's window. */
export async function linkProvider(name) {
  if (isNative) {
    await linkWithCredential(auth.currentUser, credentialFrom(await nativeTap(name)));
    userTick.value += 1;
    return true;
  }
  // Apple on the website: the same Apple route as signing in (Firebase's own one fails).
  if (name === 'apple') {
    const got = await appleWebTap();
    if (!got) return false;
    await linkWithCredential(auth.currentUser, appleWebCredential(got));
    userTick.value += 1;
    return true;
  }
  const provider = providerFor(name);
  const { iOS, standalone } = platform();
  try {
    if (iOS || standalone) { await linkWithRedirect(auth.currentUser, provider); return false; }
    await linkWithPopup(auth.currentUser, provider);
  } catch (err) {
    if (err && REDIRECT_CODES.includes(err.code)) { await linkWithRedirect(auth.currentUser, provider); return false; }
    throw err;
  }
  userTick.value += 1;
  return true;
}

/**
 * Is anything only on this phone so far? Looks at My dates' own "still to send" store, and
 * gives Firestore's queue of writes up to `ms` to reach the server (beta round 3).
 */
export async function unsentChanges(ms = 2000) {
  const u = user.value;
  let raw = null;
  try { raw = u ? localStorage.getItem(pendingDatesKey(u.uid)) : null; } catch { /* ignore */ }
  if (datesWaiting(raw)) return true;
  return !(await finishesWithin(Promise.resolve().then(() => waitForPendingWrites(db)), ms));
}

/**
 * Before signing out: signing out clears the phone, so anything not sent yet would be lost.
 * If something is waiting, says so and lets the person choose. `check` is an unsentChanges()
 * started earlier (while the "Sign out?" question was open), so there's no extra wait.
 */
export async function okToSignOut(check) {
  if (!(await (check || unsentChanges()))) return true;
  return confirmDialog(UNSENT_DIALOG);
}

/**
 * Signs out and clears the device. `to` (one of our own pages, such as an invite) is
 * where the sign in page opens afterwards; anything else goes home.
 */
export async function signOut(opts) {
  const to = opts && typeof opts.to === 'string' && /^\/(?![/\\])/.test(opts.to) ? opts.to : '/';
  for (const hook of signOutHooks) { try { await hook(); } catch { /* ignore */ } }
  await fbSignOut(auth);
  if (isNative) await nativeSignOut();
  await leaveNoTrace(to);
}

/** After signing out or deleting the account: clear the device and start afresh. */
export async function leaveNoTrace(to = '/') {
  if (stopProfile) { stopProfile(); stopProfile = null; }
  if (stopPhoto) { stopPhoto(); stopPhoto = null; }
  await wipeLocalData();
  location.replace(typeof to === 'string' && /^\/(?![/\\])/.test(to) ? to : '/');
}

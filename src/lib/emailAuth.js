// Creating an account or signing in with an email and password, as the sign in page does it.
//
// - On a dead connection (the phone shows signal, nothing gets through) Firebase waits about 30
//   seconds; this gives up after 8, with the same words as joining or creating a group (beta round 5).
// - Someone who already has an account and taps Create account (an invite opens on Create
//   account) is simply signed in. If the password doesn't match, the page switches to Sign in
//   with their email kept and says so, rather than "There is already an account" (beta round 4).
import { inTime } from './settle.js';

export const AUTH_MS = 8000;
export const HAS_ACCOUNT_TEXT = 'You already have an account. Enter your password to sign in.';
const WRONG = ['auth/wrong-password', 'auth/invalid-credential', 'auth/invalid-login-credentials', 'auth/user-not-found'];

/**
 * mode: 'signup' or 'signin'. signUp and signIn are (email, password) => Promise.
 * Resolves 'created' or 'signed-in'. Fails with Firebase's own error, a 'gt/slow' one after
 * `ms`, or 'gt/has-account' (userMessage HAS_ACCOUNT_TEXT) when an account exists with that
 * email but the password isn't its password.
 */
export async function emailAuth(mode, email, password, { signUp, signIn, ms = AUTH_MS }) {
  if (mode !== 'signup') { await inTime(signIn(email, password), ms); return 'signed-in'; }
  try {
    await inTime(signUp(email, password), ms);
    return 'created';
  } catch (err) {
    if (!err || err.code !== 'auth/email-already-in-use') throw err;
  }
  try {
    await inTime(signIn(email, password), ms);
    return 'signed-in';
  } catch (err) {
    if (err && WRONG.includes(err.code)) {
      const e = new Error(HAS_ACCOUNT_TEXT);
      e.code = 'gt/has-account';
      e.userMessage = HAS_ACCOUNT_TEXT;
      throw e;
    }
    throw err;
  }
}

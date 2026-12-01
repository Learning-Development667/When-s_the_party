// Deleting my account: removes my profile, photo, dates, votes, device tokens and memberships.
import {
  EmailAuthProvider, GoogleAuthProvider, reauthenticateWithCredential, reauthenticateWithPopup, deleteUser, revokeAccessToken,
} from 'firebase/auth';
import { collection, doc, getDocs, getDocsFromServer, writeBatch, deleteDoc, query, where } from 'firebase/firestore';
import { auth, db } from '../firebase.js';
import { user, profile, signOut, leaveNoTrace } from './session.js';
import { calendars, myCalendarIds } from './calendars.js';
import { leaveCalendar, deleteCalendar, userError } from './calendarOps.js';
import { disablePush } from './push.js';
import { credentialFrom, appleWebTap, appleWebCredential, nativeTap } from './session.js';
import { isNative, nativePlatform } from '../native.js';
import { appleNotHere, appleOffered, deleteWithoutApple } from '../lib/appleWhere.js';
import { hasAppleGrant, takeAppleGrant, revokeRequest } from '../lib/appleAccount.js';
import { markAccountDeleted, setFinishDelete } from '../lib/firstRun.js';
import { inTime, SLOW_TEXT } from '../lib/settle.js';

// A weak signal never leaves the delete button greyed out for ever (beta round 3).
const READ_MS = 8000;

const RECENT_MS = 4 * 60 * 1000;

/** Firebase only lets you delete an account straight after signing in. */
export function needsFreshSignIn() {
  const u = auth.currentUser;
  const last = u && u.metadata && u.metadata.lastSignInTime ? Date.parse(u.metadata.lastSignInTime) : 0;
  return !last || Date.now() - last > RECENT_MS;
}

export function signInMethods() {
  const u = auth.currentUser;
  return u ? u.providerData.map((p) => p.providerId) : [];
}

export async function confirmWithPassword(password) {
  const u = auth.currentUser;
  await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, password));
}

/**
 * Confirms it's me with Apple or Google. Call it straight from the tap. Resolves false if the
 * person closed Apple's window. Confirming with Apple also gets the code that lets
 * deleteAccount() tell Apple to forget the app.
 */
export async function confirmWithProvider(providerId) {
  if (providerId === 'apple.com' && !appleOffered(nativePlatform)) throw appleNotHere();
  if (isNative) {
    const cred = credentialFrom(await nativeTap(providerId === 'google.com' ? 'google' : 'apple'));
    await reauthenticateWithCredential(auth.currentUser, cred);
    return true;
  }
  // Apple on the website: Apple's own sign in, as on the sign in page. Firebase's own Apple
  // route fails on the real project (invalid_client), so it is never used (beta round 3).
  if (providerId === 'apple.com') {
    const got = await appleWebTap();
    if (!got) return false;
    await reauthenticateWithCredential(auth.currentUser, appleWebCredential(got));
    return true;
  }
  const provider = new GoogleAuthProvider();
  try { await reauthenticateWithPopup(auth.currentUser, provider); return true; }
  catch (err) {
    if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/web-storage-unsupported'].includes(err && err.code)) {
      throw userError('Please sign out, sign back in, then come straight back here to delete your account.');
    }
    throw err;
  }
}

/**
 * Works out what deleting my account means for each calendar.
 * blocked: I'm the only admin and other people are still in it.
 */
export async function deletionPlan() {
  const me = user.value.uid;
  const plan = [];
  for (const calId of myCalendarIds()) {
    const entry = calendars.value[calId];
    const name = (entry && entry.data && entry.data.name) || 'A group';
    let members;
    try { members = (await inTime(getDocsFromServer(collection(db, 'calendars', calId, 'members')), READ_MS)).docs.map((d) => d.data()); }
    catch (err) {
      if (err && err.code === 'permission-denied') continue; // no longer a member
      if (err && err.code === 'gt/slow') throw err;
      throw userError('You need to be online to delete your account.');
    }
    const mine = members.find((m) => m.uid === me);
    if (!mine) continue;
    const others = members.filter((m) => m.uid !== me);
    const otherAdmins = others.filter((m) => m.role === 'admin');
    const owner = entry && entry.data && entry.data.ownerId === me;
    if (others.length === 0) plan.push({ calId, name, action: 'delete' });
    else if (mine.role === 'admin' && otherAdmins.length === 0) plan.push({ calId, name, action: 'blocked' });
    else if (owner) plan.push({ calId, name, action: 'handover', newOwnerId: otherAdmins[0].uid, newOwnerName: otherAdmins[0].displayName });
    else plan.push({ calId, name, action: 'leave' });
  }
  return plan;
}

/**
 * Apple asks apps that offer Sign in with Apple to tell Apple when an account is deleted, so
 * the app no longer appears under the person's Apple ID. That needs a fresh Apple code.
 */
// The Android app can't ask Apple (no Sign in with Apple there), so it deletes without it.
export const needsAppleConfirm = () => signInMethods().includes('apple.com') && !deleteWithoutApple(nativePlatform, signInMethods()) && !hasAppleGrant();

/**
 * Tells Apple to forget the app, with the code from confirming with Apple. Firebase swaps it
 * with Apple using the Sign in with Apple key in the Firebase console (no Cloud Function).
 * Never stops the account being deleted: true if Apple took it, false if not.
 */
export async function revokeApple() {
  const g = takeAppleGrant();
  if (!g) return false;
  try {
    if (g.code) {
      const idToken = await auth.currentUser.getIdToken();
      const { url, init } = revokeRequest({
        apiKey: auth.config.apiKey, idToken, code: g.code, redirectUri: g.redirectUri, emulator: auth.emulatorConfig,
      });
      const res = await inTime(fetch(url, init), READ_MS);
      if (!res.ok) throw new Error(`Apple revoke answered ${res.status}`);
    } else {
      await inTime(revokeAccessToken(auth, g.accessToken), READ_MS);
    }
    return true;
  } catch (err) {
    console.warn('Apple sign in could not be revoked', err);
    return false;
  }
}

/**
 * Runs the plan, then removes my private data and finally my sign in.
 * skipApple: the person couldn't confirm with Apple, and chose to delete anyway.
 */
export async function deleteAccount(plan, onStep = () => {}, { skipApple = false } = {}) {
  const me = user.value.uid;
  if (plan.some((p) => p.action === 'blocked')) throw userError('Hand over or delete the groups you run first.');
  if (needsFreshSignIn()) throw userError('For your security, please confirm it\'s you first.', 'gt/reauth');
  if (!skipApple && needsAppleConfirm()) throw userError('Please confirm with Apple first, so Apple forgets The Get Together too.', 'gt/apple-confirm');

  for (const item of plan) {
    onStep(`Leaving ${item.name}`);
    let saved;
    if (item.action === 'delete') saved = await deleteCalendar(item.calId);
    else if (item.action === 'handover') saved = await leaveCalendar(item.calId, { newOwnerId: item.newOwnerId });
    else saved = await leaveCalendar(item.calId);
    // Too weak a signal to be sure it's done: stop here, before anything that can't be undone.
    // What has started finishes by itself, and trying again picks up where this left off.
    if (saved === 'queued') throw userError(SLOW_TEXT, 'gt/slow');
  }

  onStep('Removing your profile');
  await disablePush().catch(() => {});
  await deleteMyInvites(me);
  // A slot for a calendar I created and handed on can't be freed while that
  // calendar exists. It holds no personal details and the weekly job clears it.
  const slots = await inTime(getDocs(collection(db, 'users', me, 'owned')), READ_MS);
  await Promise.all(slots.docs.map((d) => deleteDoc(d.ref).catch(() => {})));
  const batch = writeBatch(db);
  const priv = await inTime(getDocs(collection(db, 'users', me, 'private')), READ_MS);
  priv.forEach((d) => batch.delete(d.ref));
  batch.delete(doc(db, 'users', me));
  // If the signal gives out here, the profile still goes once it's back, and this device then
  // offers "Finish deleting this account" (cleared again below once the account has closed).
  setFinishDelete(me);
  await inTime(batch.commit(), READ_MS);

  onStep('Closing your account');
  if (signInMethods().includes('apple.com')) await revokeApple();
  try { await deleteUser(auth.currentUser); }
  catch (err) {
    // Everything is gone except the sign in itself. Signing in once more lets it finish.
    if (err && err.code === 'auth/requires-recent-login') {
      // Remembered on this device (the sign out keeps it), so the profile screen offers to finish.
      setFinishDelete(me);
      const e = userError('Your data has been deleted. To finish closing the account, sign in once more and tap "Finish deleting this account".', 'gt/almost');
      setTimeout(() => signOut().catch(() => {}), 6000);
      throw e;
    }
    await signOut().catch(() => {});
    throw err;
  }
  setFinishDelete(null);
  markAccountDeleted(); // the sign in page says goodbye
  await leaveNoTrace();
}

/**
 * In-app invites I sent (they carry my name, and an email address I typed) and ones sent to
 * me: deleted with my account, so friends' Home pages don't keep saying "Alex invited you".
 * The rules let the sender or the receiver delete an invite.
 */
async function deleteMyInvites(me) {
  const col = collection(db, 'directInvites');
  const asks = [query(col, where('fromUid', '==', me)), query(col, where('toUid', '==', me))];
  const u = auth.currentUser;
  if (u && u.email && u.emailVerified) asks.push(query(col, where('toEmail', '==', u.email.trim().toLowerCase())));
  const found = await Promise.all(asks.map((q) => inTime(getDocsFromServer(q), READ_MS).then((s) => s.docs).catch(() => [])));
  const refs = new Map();
  for (const d of found.flat()) refs.set(d.id, d.ref);
  await Promise.all([...refs.values()].map((r) => deleteDoc(r).catch(() => {})));
}

export const hasProfile = () => !!profile.value;

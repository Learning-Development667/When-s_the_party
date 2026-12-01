// Deleting my account: removes my profile, photo, dates, votes, device tokens and memberships.
import {
  EmailAuthProvider, GoogleAuthProvider, OAuthProvider, reauthenticateWithCredential, reauthenticateWithPopup, deleteUser,
} from 'firebase/auth';
import { collection, doc, getDocs, getDocsFromServer, writeBatch, deleteDoc, query, where } from 'firebase/firestore';
import { auth, db } from '../firebase.js';
import { user, profile, signOut, leaveNoTrace } from './session.js';
import { calendars, myCalendarIds } from './calendars.js';
import { leaveCalendar, deleteCalendar, userError } from './calendarOps.js';
import { disablePush } from './push.js';
import { credentialFrom } from './session.js';
import { isNative, nativeCredential } from '../native.js';
import { markAccountDeleted, setFinishDelete } from '../lib/firstRun.js';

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

export async function confirmWithProvider(providerId) {
  if (isNative) {
    const cred = credentialFrom(await nativeCredential(providerId === 'google.com' ? 'google' : 'apple'));
    await reauthenticateWithCredential(auth.currentUser, cred);
    return;
  }
  const provider = providerId === 'google.com' ? new GoogleAuthProvider() : new OAuthProvider('apple.com');
  try { await reauthenticateWithPopup(auth.currentUser, provider); }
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
    try { members = (await getDocsFromServer(collection(db, 'calendars', calId, 'members'))).docs.map((d) => d.data()); }
    catch (err) {
      if (err && err.code === 'permission-denied') continue; // no longer a member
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

/** Runs the plan, then removes my private data and finally my sign in. */
export async function deleteAccount(plan, onStep = () => {}) {
  const me = user.value.uid;
  if (plan.some((p) => p.action === 'blocked')) throw userError('Hand over or delete the groups you run first.');
  if (needsFreshSignIn()) throw userError('For your security, please confirm it\'s you first.', 'gt/reauth');

  for (const item of plan) {
    onStep(`Leaving ${item.name}`);
    if (item.action === 'delete') await deleteCalendar(item.calId);
    else if (item.action === 'handover') await leaveCalendar(item.calId, { newOwnerId: item.newOwnerId });
    else await leaveCalendar(item.calId);
  }

  onStep('Removing your profile');
  await disablePush().catch(() => {});
  await deleteMyInvites(me);
  // A slot for a calendar I created and handed on can't be freed while that
  // calendar exists. It holds no personal details and the weekly job clears it.
  const slots = await getDocs(collection(db, 'users', me, 'owned'));
  await Promise.all(slots.docs.map((d) => deleteDoc(d.ref).catch(() => {})));
  const batch = writeBatch(db);
  const priv = await getDocs(collection(db, 'users', me, 'private'));
  priv.forEach((d) => batch.delete(d.ref));
  batch.delete(doc(db, 'users', me));
  await batch.commit();

  onStep('Closing your account');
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
  const found = await Promise.all(asks.map((q) => getDocsFromServer(q).then((s) => s.docs).catch(() => [])));
  const refs = new Map();
  for (const d of found.flat()) refs.set(d.id, d.ref);
  await Promise.all([...refs.values()].map((r) => deleteDoc(r).catch(() => {})));
}

export const hasProfile = () => !!profile.value;

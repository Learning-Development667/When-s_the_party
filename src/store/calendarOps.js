// Everything that changes calendars: create, join, leave, delete and the admin tools.
import {
  doc, collection, writeBatch, getDocs, getDoc, getDocFromCache, getDocFromServer, updateDoc, deleteDoc, setDoc, serverTimestamp,
  arrayUnion, arrayRemove, deleteField, query, where, waitForPendingWrites,
} from 'firebase/firestore';
import { db } from '../firebase.js';
import { user, profile } from './session.js';
import { calendars, expectGone, myCalendarIds } from './calendars.js';
import { readMyPhoto, settle } from './profile.js';
import { inTime } from '../lib/settle.js';
import { randomToken } from '../lib/util.js';
import { inviteOwnerName } from '../lib/links.js';
import { defaultBackground } from '../lib/backgrounds.js';
import { autoFromParties, cleanAvailability, sameMap } from '../lib/scoring.js';
import { changeWrite } from '../lib/availDiff.js';
import { groupChanges, groupCopy, partyLayerChanges } from '../lib/partyFold.js';
import { effect } from '@preact/signals';
import { healChanges } from '../lib/twoDevices.js';
import { todayYmd, ukTodayYmd } from '../lib/dates.js';

// A quiet safety cap, matching validSlot in firestore.rules. Not a feature: nobody
// should ever reach it. A free and a paid version could lower it later.
export const MAX_OWNED = 50;
const SLOTS = Array.from({ length: MAX_OWNED }, (_, i) => String(i + 1));

export function userError(message, code = 'gt/user') {
  const e = new Error(message);
  e.userMessage = message;
  e.code = code;
  return e;
}
function requireOnline() {
  if (navigator.onLine === false) throw userError('You need to be online to do that.');
}
// On one bar of signal the phone still says it's online, and Firestore waits for ever.
// Creating or joining a group gives up on its checks after READ_MS ("taking a while, try
// again"), and stops waiting for its save after WRITE_MS: the save is kept on this phone and
// finishes by itself when the signal is back, so the screen moves on and says so.
const READ_MS = 8000;
const WRITE_MS = 8000;
const uid = () => user.value.uid;
const calRef = (calId) => doc(db, 'calendars', calId);
const memberRef = (calId, id = uid()) => doc(db, 'calendars', calId, 'members', id);
const denied = (err) => err && err.code === 'permission-denied';

export async function readMaster() {
  try {
    const snap = await getDoc(doc(db, 'users', uid(), 'private', 'availability'));
    if (snap.exists()) return cleanAvailability(snap.data());
  } catch { /* fall through */ }
  return { days: {}, repeat: {}, auto: {} };
}

/**
 * The days I'm at a confirmed party, across every calendar I'm in.
 * Returns null until all my calendars have loaded, so nothing is wiped by mistake.
 * Party days are UK dates, so whether one has passed goes by the UK date, the same as the
 * scheduled job: a phone in Sydney that has reached tomorrow keeps tonight's UK party (beta round 4).
 */
export function partyDays() {
  if (!user.value) return null;
  const all = myCalendarIds().map((id) => calendars.value[id]);
  if (all.some((c) => !c || c.status === 'loading' || (c.status === 'ok' && !c.partiesLoaded))) return null;
  return autoFromParties(all.flatMap((c) => (c.status === 'ok' ? c.parties : [])), uid(), ukTodayYmd());
}

/**
 * The public face of an invite: the group's name and its owner's first name, so the
 * sign in and join pages can say "started by Olive" even when a link lost its hints.
 * The rules check the name is the first word of the name the owner goes by in the group
 * (beta round 4), so ownerName must be that member name, as it is on the server.
 */
function inviteDoc(calId, calName, ownerName) {
  const owner = inviteOwnerName(ownerName);
  return { calId, calName, ...(owner ? { ownerName: owner } : {}), createdAt: serverTimestamp() };
}
/**
 * The owner's name in the group, as the server has it (the rules compare the invite with it),
 * read from the phone's copy only when the server can't be reached. '' leaves the name off.
 */
async function ownerNameOf(calId, cal) {
  if (!cal || !cal.ownerId) return '';
  const ref = memberRef(calId, cal.ownerId);
  try {
    const snap = await inTime(getDocFromServer(ref), 3000);
    return snap.exists() ? snap.data().displayName || '' : '';
  } catch { /* no signal: the phone's copy (the group screen keeps the members loaded) */ }
  try {
    const snap = await getDocFromCache(ref);
    return snap.exists() ? snap.data().displayName || '' : '';
  } catch { return ''; }
}

function memberCopy(role, token) {
  const p = profile.value;
  return {
    uid: uid(), displayName: p.displayName, photoV: p.photoV || 0, birthday: p.birthday || null, role,
    joinedAt: serverTimestamp(), inviteToken: token,
  };
}

/**
 * Which of my slots are taken. A slot belongs to a calendar I created
 * and is only freed when that calendar is deleted (the rules refuse otherwise),
 * so this simply tries to free each one whose calendar I can no longer see.
 */
export async function ownedSlots() {
  const snap = await getDocs(collection(db, 'users', uid(), 'owned'));
  const used = {};
  await Promise.all(snap.docs.map(async (slot) => {
    const { calId } = slot.data();
    try {
      const cal = await getDocFromServer(calRef(calId));
      if (cal.exists() && cal.data().ownerId === uid()) { used[slot.id] = calId; return; }
    } catch (err) { if (!denied(err)) { used[slot.id] = calId; return; } }
    await deleteDoc(slot.ref).catch(() => { used[slot.id] = calId; });
  }));
  return used;
}

/** Returns { id, saved }: saved is 'queued' when it's only on this phone so far. */
export async function createCalendar(name, { home = false } = {}) {
  requireOnline();
  const clean = name.trim().replace(/\s+/g, ' ').slice(0, 60);
  if (!clean) throw userError('Please give your group a name.');
  const [used, photo, av] = await inTime(Promise.all([ownedSlots(), readMyPhoto(), readMaster()]), READ_MS);
  // Everyone's own Get Together always takes slot 1, so it can only ever be made once.
  const slot = home ? (used['1'] ? null : '1') : SLOTS.find((s) => !used[s]);
  if (!slot) throw userError(`You've created ${MAX_OWNED} groups that are still going, which is the most one person can run. Delete one to make room. You can still join as many as you like.`, 'gt/limit');

  const ref = doc(collection(db, 'calendars'));
  const token = randomToken(24);
  const batch = writeBatch(db);
  batch.set(doc(db, 'users', uid(), 'owned', slot), { calId: ref.id });
  batch.set(ref, {
    name: clean, ownerId: uid(), ownerSlot: slot, createdAt: serverTimestamp(), inviteToken: token, background: defaultBackground(clean),
  });
  batch.set(memberRef(ref.id), memberCopy('admin', token));
  batch.set(doc(db, 'invites', token), inviteDoc(ref.id, clean, profile.value.displayName));
  batch.set(doc(db, 'calendars', ref.id, 'availability', uid()), { ...groupCopy(av), updatedAt: serverTimestamp() });
  if (photo) batch.set(doc(db, 'calendars', ref.id, 'photos', uid()), { data: photo, v: profile.value.photoV || 0 });
  batch.update(doc(db, 'users', uid()), { calendarIds: arrayUnion(ref.id), ...(home ? { homeCalId: ref.id } : {}) });
  const saved = await settle(batch.commit(), WRITE_MS);
  return { id: ref.id, saved };
}

/**
 * Everyone starts with their own blank Get Together, made the first time they
 * sign in. It is theirs to rename, fill with people, or leave alone.
 */
let makingHome = false;
export async function ensureHomeCalendar() {
  const p = profile.value;
  if (makingHome || !user.value || !p || !p.displayName || p.homeCalId || navigator.onLine === false) return;
  makingHome = true;
  try {
    const used = await ownedSlots();
    if (used['1']) { await updateDoc(doc(db, 'users', uid()), { homeCalId: used['1'] }); return; }
    const first = p.displayName.split(' ')[0];
    await createCalendar(`${first}'s Get Together`, { home: true });
  } catch (err) {
    console.warn('Home calendar not created yet', err && (err.code || err.message));
  } finally { makingHome = false; }
}

export { tokenFromInput } from '../lib/links.js';

export async function previewInvite(token) {
  requireOnline();
  const snap = await getDocFromServer(doc(db, 'invites', token));
  // A reset invite is kept as a "revoked" marker, so its token can never be reused.
  if (!snap.exists() || snap.data().revoked) return null;
  return snap.data();
}

/** Returns { calId, saved }: saved is 'queued' when the join is only on this phone so far. */
export async function joinCalendar(token) {
  requireOnline();
  // The checks before joining, in one go so a weak signal can't hold them up for ever.
  const checks = async () => {
    const invite = await previewInvite(token);
    if (!invite) throw userError('This invite link no longer works. Ask your friend for a new one.', 'gt/invite-gone');
    const { calId } = invite;
    if (myCalendarIds().includes(calId)) return { calId, already: true };
    // Already a member (for example on another device)? Just put it back on my list.
    try {
      const existing = await getDocFromServer(memberRef(calId));
      if (existing.exists()) return { calId, member: true };
    } catch (err) { if (!denied(err)) throw err; }
    const [photo, av] = await Promise.all([readMyPhoto(), readMaster()]);
    return { calId, photo, av };
  };
  const { calId, already, member, photo, av } = await inTime(checks(), READ_MS);
  if (already) return { calId, saved: 'saved' };
  if (member) return { calId, saved: await settle(updateDoc(doc(db, 'users', uid()), { calendarIds: arrayUnion(calId) }), WRITE_MS) };

  const batch = writeBatch(db);
  batch.set(memberRef(calId), memberCopy('member', token));
  // Party days go in as plain marks: the group never sees which days are parties.
  batch.set(doc(db, 'calendars', calId, 'availability', uid()), { ...groupCopy(av), updatedAt: serverTimestamp() });
  if (photo) batch.set(doc(db, 'calendars', calId, 'photos', uid()), { data: photo, v: profile.value.photoV || 0 });
  batch.update(doc(db, 'users', uid()), { calendarIds: arrayUnion(calId) });
  let saved;
  try { saved = await settle(batch.commit(), WRITE_MS); }
  catch (err) {
    if (denied(err)) throw userError('This invite link no longer works. Ask your friend for a new one.', 'gt/invite-gone');
    throw err;
  }
  return { calId, saved };
}

async function deleteAll(refs, size = 399) {
  // 399 is a multiple of 3, so a member always travels with their dates and photo.
  for (let i = 0; i < refs.length; i += size) {
    const batch = writeBatch(db);
    refs.slice(i, i + size).forEach((r) => batch.delete(r));
    await batch.commit();
  }
}

/** Queues the writes that take me out of one calendar's parties. */
async function detachFromParties(calId, batch, isAdmin) {
  const parties = await getDocs(collection(db, 'calendars', calId, 'parties'));
  parties.forEach((p) => {
    const data = p.data();
    const mine = data.createdBy === uid();
    const voted = data.votes && uid() in data.votes;
    // Only the organiser or an admin is allowed to touch "confirmed by".
    const confirmed = data.confirmedBy === uid() && (mine || isAdmin);
    if (!mine && !voted && !confirmed) return;
    const change = {};
    if (mine) change.createdBy = null;
    if (confirmed) change.confirmedBy = null;
    if (voted) change[`votes.${uid()}`] = deleteField();
    batch.update(p.ref, change);
  });
}

/**
 * Leave a calendar. The owner must name another member to take over
 * (they are made admin if they aren't already).
 */
export async function leaveCalendar(calId, { newOwnerId = null } = {}) {
  requireOnline();
  // On one bar of signal the reads give up after READ_MS with a plain message, and the saves
  // stop being waited for after WRITE_MS: 'queued' means done on this phone, finishing when
  // the signal is back (beta round 3). Returns 'saved' or 'queued'.
  const [calSnap, meSnap] = await inTime(Promise.all([getDocFromServer(calRef(calId)), getDocFromServer(memberRef(calId))]), READ_MS);
  const cal = calSnap.data();
  if (cal && cal.ownerId === uid()) {
    if (!newOwnerId) throw userError('Choose someone to take over as admin first.', 'gt/needs-owner');
    const next = await inTime(getDocFromServer(memberRef(calId, newOwnerId)), READ_MS);
    if (!next.exists()) throw userError('That person is no longer in the group.');
    // Handing over first, on its own, while I'm still an admin: the invite page then says who
    // runs the group now ("started by Dee"), not me, once I've gone (beta round 2). If leaving
    // then fails, I'm simply a member who can try again.
    const handover = writeBatch(db);
    if (next.data().role !== 'admin') handover.update(memberRef(calId, newOwnerId), { role: 'admin' });
    // The calendar keeps using one of my slots until it is deleted.
    handover.update(calRef(calId), { ownerId: newOwnerId });
    handover.set(doc(db, 'invites', cal.inviteToken), inviteDoc(calId, cal.name, next.data().displayName || ''));
    // If it's still on its way, the leave below is queued behind it and the two arrive in order.
    await settle(handover.commit(), WRITE_MS);
  }
  const batch = writeBatch(db);
  await inTime(detachFromParties(calId, batch, meSnap.exists() && meSnap.data().role === 'admin'), READ_MS);
  batch.delete(memberRef(calId));
  batch.delete(doc(db, 'calendars', calId, 'photos', uid()));
  batch.delete(doc(db, 'calendars', calId, 'availability', uid()));
  batch.update(doc(db, 'users', uid()), { calendarIds: arrayRemove(calId) });
  expectGone(calId);
  const commit = batch.commit();
  // Refused later, once the signal is back: the group comes back on my list.
  commit.catch(() => expectGone(calId, false));
  return settle(commit, WRITE_MS);
}

/**
 * Owner only. Removes the calendar and everything in it.
 *
 * It takes several writes, so it starts with one that closes the group: the invite link
 * stops working and the calendar is marked "deleting", which members' phones treat as
 * gone and the rules treat as closed to new members and parties. Then everything inside
 * is removed, and last the calendar itself. If the app is closed or the signal drops part
 * way, the owner's phone finishes the job next time it sees the group (resumeDeletes in
 * calendars.js), and each step is safe to run again.
 */
export async function deleteCalendar(calId) {
  requireOnline();
  // My own deletion: no "you're no longer in" message for it.
  expectGone(calId);
  try { return await deleteEverything(calId); } catch (err) { expectGone(calId, false); throw err; }
}
/**
 * Returns 'saved', or 'queued' when the signal was too weak to wait for: the group is closed
 * (or closing) on this phone and the rest finishes by itself (resumeDelete), so the button
 * never stays greyed out (beta round 3).
 */
async function deleteEverything(calId) {
  let cal;
  try { cal = (await inTime(getDocFromServer(calRef(calId)), READ_MS)).data(); }
  catch (err) {
    // The rules refuse to read a group that no longer exists: my other device has just finished
    // deleting it (beta round 5). Nothing left to do.
    if (denied(err)) return 'saved';
    throw err;
  }
  if (!cal) return 'saved'; // already gone
  if (cal.ownerId !== uid()) throw userError('Only the owner can delete this group.');
  if (!cal.deleting) {
    const batch = writeBatch(db);
    // The invite is kept as a "revoked" marker so its token can never be reused.
    const invite = await inTime(getDocFromServer(doc(db, 'invites', cal.inviteToken)), READ_MS).catch(() => null);
    if (!invite || !invite.exists() || !invite.data().revoked) batch.set(doc(db, 'invites', cal.inviteToken), { calId, revoked: true });
    batch.update(calRef(calId), { deleting: true, updatedAt: serverTimestamp() });
    // Asks the scheduled job to take this group's parties off everyone's dates in their other
    // groups (their own phones do it too, but only when they next open the app).
    queuePartyDays(batch, calId);
    const closing = batch.commit();
    if ((await settle(closing, WRITE_MS)) === 'queued') {
      // Still on its way: the clearing out follows by itself once it arrives.
      closing.then(() => clearOut(calId)).catch((err) => console.warn('Group deletion not finished yet', err && (err.code || err.message)));
      return 'queued';
    }
  }
  // The group is closed now. Clearing out what's in it can take a while on a weak signal: it
  // carries on (and resumeDelete picks it up next time if the app is closed part way).
  return settle(clearOut(calId), WRITE_MS);
}
/**
 * Has this group gone (as far as I'm concerned)? The rules refuse to read a group once it has
 * been deleted, or once I'm no longer in it, so a refusal means yes.
 */
async function groupGone(calId) {
  try { return !(await inTime(getDocFromServer(calRef(calId)), READ_MS)).exists(); }
  catch (err) { if (denied(err)) return true; throw err; }
}
/**
 * Clears out a closed group. My other device can be doing the same at the same moment (it
 * finishes a deletion it sees stopped part way), and whichever finishes first deletes the group:
 * the other one's next write is then refused. That is the job done, not a failure (beta round 5).
 */
async function clearOut(calId) {
  try { await clearOutSteps(calId); }
  catch (err) {
    if (denied(err) && await groupGone(calId).catch(() => false)) return;
    throw err;
  }
}
async function clearOutSteps(calId) {
  const base = ['calendars', calId];
  // Invites I sent to this group stop showing on friends' Home pages. (Ones other members sent
  // disappear by themselves: the app hides invites to a group that has closed.)
  const sent = await getDocs(query(collection(db, 'directInvites'), where('fromUid', '==', uid()), where('calId', '==', calId))).catch(() => null);
  if (sent) await Promise.all(sent.docs.map((d) => deleteDoc(d.ref).catch(() => {})));
  for (const sub of ['parties', 'assets']) {
    const snap = await getDocs(collection(db, ...base, sub));
    await deleteAll(snap.docs.map((d) => d.ref));
  }
  // Each member goes together with their dates and photo.
  const members = await getDocs(collection(db, ...base, 'members'));
  const others = members.docs.filter((d) => d.id !== uid());
  await deleteAll(others.flatMap((d) => [d.ref, doc(db, ...base, 'availability', d.id), doc(db, ...base, 'photos', d.id)]));
  const mySlots = await getDocs(collection(db, 'users', uid(), 'owned'));
  const batch = writeBatch(db);
  batch.delete(doc(db, ...base, 'availability', uid()));
  batch.delete(doc(db, ...base, 'photos', uid()));
  batch.delete(memberRef(calId));
  batch.delete(calRef(calId));
  mySlots.forEach((slot) => { if (slot.data().calId === calId) batch.delete(slot.ref); });
  batch.update(doc(db, 'users', uid()), { calendarIds: arrayRemove(calId) });
  await batch.commit();
}

/**
 * Asks the scheduled job to work out everyone's party days again for this group (a party
 * moved, sent back to a vote or called off, or the group deleted), so their other groups stop
 * showing them busy on a day they're no longer going out. Their own phones do it too, but only
 * when they next open the app. One request per group can be waiting.
 */
export function queuePartyDays(batch, calId) {
  batch.set(doc(db, 'outbox', `${calId}_party_days`), { type: 'party_days', calId, by: uid(), at: serverTimestamp() });
}

/* ---------- Admin tools ---------- */

export async function renameCalendar(calId, name) {
  const clean = name.trim().replace(/\s+/g, ' ').slice(0, 60);
  if (!clean) throw userError('Please give your group a name.');
  const cal = calendars.value[calId].data;
  const batch = writeBatch(db);
  const change = { name: clean, updatedAt: serverTimestamp() };
  // Renaming to a name with its own built-in picture ("When's the Party") picks that picture up,
  // unless someone has already chosen a background.
  const suggested = defaultBackground(clean);
  const current = cal.background || {};
  if (suggested.type === 'builtin' && current.type === 'gradient' && current.id === 'party') change.background = { ...suggested, v: Date.now() };
  batch.update(calRef(calId), change);
  batch.set(doc(db, 'invites', cal.inviteToken), inviteDoc(calId, clean, await ownerNameOf(calId, cal)));
  return settle(batch.commit());
}

/** Returns { token, saved }: saved is 'queued' when the new link is only on this phone so far. */
export async function resetInvite(calId) {
  requireOnline();
  const cal = (await inTime(getDocFromServer(calRef(calId)), READ_MS)).data();
  const token = randomToken(24);
  const batch = writeBatch(db);
  queueInviteReset(batch, calId, cal, token, await ownerNameOf(calId, cal));
  return { token, saved: await settle(batch.commit(), WRITE_MS) };
}

function queueInviteReset(batch, calId, cal, token, ownerName) {
  batch.update(calRef(calId), { inviteToken: token, updatedAt: serverTimestamp() });
  batch.set(doc(db, 'invites', cal.inviteToken), { calId, revoked: true });
  batch.set(doc(db, 'invites', token), inviteDoc(calId, cal.name, ownerName));
}

/** background: { type: 'gradient' | 'builtin', id } or { type: 'custom', data } */
export async function setBackground(calId, background) {
  const batch = writeBatch(db);
  const asset = doc(db, 'calendars', calId, 'assets', 'background');
  if (background.type === 'custom') {
    const v = Date.now();
    batch.set(asset, { data: background.data, v, updatedAt: serverTimestamp() });
    batch.update(calRef(calId), { background: { type: 'custom', id: '', v }, updatedAt: serverTimestamp() });
  } else {
    batch.delete(asset);
    batch.update(calRef(calId), { background: { type: background.type, id: background.id, v: Date.now() }, updatedAt: serverTimestamp() });
  }
  return settle(batch.commit());
}

export function setRole(calId, memberId, role) {
  return settle(updateDoc(memberRef(calId, memberId), { role }));
}

/**
 * Removes a member, their dates and their photo, and resets the invite in the
 * same step so they can't walk back in with the old link. The scheduled job
 * then takes their votes off this calendar's parties.
 */
export async function removeMember(calId, memberId) {
  requireOnline();
  const cal = (await inTime(getDocFromServer(calRef(calId)), READ_MS)).data();
  const batch = writeBatch(db);
  batch.delete(memberRef(calId, memberId));
  batch.delete(doc(db, 'calendars', calId, 'photos', memberId));
  batch.delete(doc(db, 'calendars', calId, 'availability', memberId));
  queueInviteReset(batch, calId, cal, randomToken(24), await ownerNameOf(calId, cal));
  batch.set(doc(db, 'outbox', `${calId}_${memberId}_member_removed`), {
    type: 'member_removed', calId, uid: memberId, by: uid(), at: serverTimestamp(),
  });
  // 'saved', or 'queued' when it's only on this phone so far.
  return settle(batch.commit(), WRITE_MS);
}

/* ---------- My dates ---------- */

/**
 * Saves changes to my dates (see src/lib/availDiff.js) to my own copy and mirrors them
 * to every calendar I'm in. Only the days and patterns that changed are written, so a
 * second phone on the same account can't overwrite this one (or the other way round),
 * and a half-finished save never wipes anything. Each calendar is written on its own,
 * so one I've just been removed from can't stop the rest from saving.
 */
/**
 * Returns 'saved', 'queued' (only on this phone so far) or 'partly' (saved, but a group I'm still
 * in refused its copy: never shown as Saved, beta round 4). A refusal of my own copy throws
 * (code 'permission-denied'). Options, for answers that come back after this has returned:
 * onGroupsRefused(calIds) when groups I'm still in refuse their copy, and onLateRefusal(err)
 * when a change kept on this phone is refused once the signal is back.
 */
export async function saveAvailabilityChanges(diff, { onGroupsRefused, onLateRefusal } = {}) {
  if (!diff || !Object.keys(diff).length) return 'saved';
  const stamp = serverTimestamp();
  const { data, fields } = changeWrite(diff, deleteField(), { updatedAt: stamp });
  // My groups get the same change with my party days folded in (see src/lib/partyFold.js).
  const group = changeWrite(groupChanges(await masterForFold(), diff), deleteField(), { updatedAt: stamp });
  const batch = writeBatch(db);
  batch.set(doc(db, 'users', uid(), 'private', 'availability'), data, { mergeFields: fields });
  // "Last updated" only needs to be roughly right (it drives the 30 day nudge), so write it at most daily.
  const last = profile.value && profile.value.datesUpdatedAt && profile.value.datesUpdatedAt.toMillis ? profile.value.datesUpdatedAt.toMillis() : 0;
  if (Date.now() - last > 86400000) batch.update(doc(db, 'users', uid()), { datesUpdatedAt: stamp });
  const master = batch.commit();
  // A group that refuses its copy because I've just been removed from it doesn't matter. One
  // I'm still in does: the person is told, rather than shown Saved (beta round 4).
  const groups = Promise.all(myCalendarIds().map((calId) => setDoc(doc(db, 'calendars', calId, 'availability', uid()), group.data, { mergeFields: group.fields })
    .then(() => null, async (err) => {
      if (!denied(err)) throw err;
      return (await stillMember(calId)) ? calId : null;
    }))).then((ids) => ids.filter(Boolean));
  // Only once my own copy has it: if that was refused too, the refusal is what gets explained.
  const both = Promise.all([master, groups]);
  let refusedGroups = [];
  both.then(([, ids]) => { refusedGroups = ids; if (ids.length && onGroupsRefused) onGroupsRefused(ids); }, () => {});
  const saved = await settle(both);
  if (saved === 'queued' && onLateRefusal) master.catch((err) => { if (denied(err)) onLateRefusal(err); });
  return saved === 'saved' && refusedGroups.length ? 'partly' : saved;
}

/** Am I still in this group, as the server has it? Yes when it can't be told (so nothing is called saved that might not be). */
async function stillMember(calId) {
  try { return (await inTime(getDocFromServer(memberRef(calId)), 4000)).exists(); } catch { return true; }
}

/**
 * My master copy as it is now, for folding party days into a change. The screen saving it
 * is listening to it, so it's normally already on the phone. null if it can't be had (then
 * the change goes out as it is, and the next party days update puts those days right).
 */
async function masterForFold() {
  const ref = doc(db, 'users', uid(), 'private', 'availability');
  try { const snap = await getDocFromCache(ref); return cleanAvailability(snap.exists() ? snap.data() : {}); } catch { /* not on this phone */ }
  try { return await inTime(readMaster(), 4000); } catch { return null; }
}

/* ---------- Parties make me busy everywhere ---------- */

// When I'm going to a confirmed party in one calendar, my other calendars show
// that day as Busy (and never why). This keeps that layer in step. My own copy keeps it as a
// layer of its own; my groups' copies only get those days folded into my ordinary marks, so
// nothing there says which days are parties (src/lib/partyFold.js). The scheduled job does
// the same for people whose phones are closed when a party changes.
let knownAuto = null;
let autoTimer = null;
// Copies saved before beta round 2 carry the party layer itself: each phone rewrites them
// once, folded, without it. v2 (beta rounds 4 and 5): once more, as party days are now only
// folded in inside the months I've answered myself, so ones folded in further ahead come out.
const foldedKey = (id) => `gt.partyFold2.${id}`;
const isFolded = (id) => { try { return localStorage.getItem(foldedKey(id)) === '1'; } catch { return false; } };
export function startPartyDays() {
  effect(() => {
    const want = user.value && profile.value ? partyDays() : null;
    clearTimeout(autoTimer);
    if (!want) { if (!user.value) knownAuto = null; return; }
    const target = cleanAvailability({ auto: want }, ukTodayYmd()).auto;
    const me = uid();
    if (knownAuto && sameMap(knownAuto, target) && isFolded(me)) return;
    autoTimer = setTimeout(async () => {
      try {
        // Read for real (not the empty fallback readMaster gives): the party days are folded
        // into my own marks, so they must be the real ones.
        const snap = await getDoc(doc(db, 'users', me, 'private', 'availability'));
        const master = cleanAvailability(snap.exists() ? snap.data() : {}, ukTodayYmd());
        if (!sameMap(master.auto, target) || !isFolded(me)) {
          await savePartyDays(master, target);
          try { localStorage.setItem(foldedKey(me), '1'); } catch { /* ignore */ }
        }
        knownAuto = target;
      } catch (err) { console.warn('Party days not updated', err && (err.code || err.message)); }
    }, 2500);
  });
}

/** Replaces the party layer on my own copy, and the party days (folded) in every calendar. */
function savePartyDays(master, auto) {
  const stamp = serverTimestamp();
  const writes = [setDoc(doc(db, 'users', uid(), 'private', 'availability'), { auto, updatedAt: stamp }, { mergeFields: ['auto', 'updatedAt'] })];
  const { data, fields } = changeWrite(partyLayerChanges(master, auto), deleteField(), { updatedAt: stamp });
  for (const calId of myCalendarIds()) {
    writes.push(setDoc(doc(db, 'calendars', calId, 'availability', uid()), data, { mergeFields: fields })
      .catch((err) => { if (!denied(err)) throw err; }));
  }
  return settle(Promise.all(writes));
}

/* ---------- Group copies kept up to date with my master copy ---------- */

// A group's copy of my dates is written whole when I join or start it, and after that only
// gets each change as it's made, sent to the groups this phone knows about at that moment. So
// dates marked with no signal on one phone, while I joined a group on my other device, never
// reached that group (beta round 2). To put that right, each time this device first sees a
// group on my list (a group joined anywhere, or every group the first time this version runs
// here) it waits for its own unsent changes to reach the server, then compares that group's
// copy with my master copy and writes only what's missing. Both devices do this, so whichever
// write came last, the copy ends up right. It costs two reads per group, once per device.
// v2 (beta round 4): every group is checked once more, as the rules used to refuse the copies
// of someone with a repeating pattern on every weekday, so their groups never got them.
const checkedKey = (id) => `gt.copiesChecked2.${id}`;
function checkedIds(me) {
  try { const v = JSON.parse(localStorage.getItem(checkedKey(me)) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
function markChecked(me, ids, still) {
  try { localStorage.setItem(checkedKey(me), JSON.stringify([...new Set([...checkedIds(me), ...ids])].filter((id) => still.includes(id)))); } catch { /* ignore */ }
}
let healTimer = null;
let healing = false;
let healAgain = false;
export function startCopyCheck() {
  effect(() => {
    const ids = user.value && profile.value ? myCalendarIds() : null;
    clearTimeout(healTimer);
    if (!ids || !ids.length) return;
    const done = checkedIds(uid());
    // A group I've left is forgotten, so if I join it again its copy is checked again.
    if (done.some((id) => !ids.includes(id))) markChecked(uid(), [], ids);
    if (ids.every((id) => done.includes(id))) return;
    healTimer = setTimeout(runCopyCheck, 3000);
  });
}
async function runCopyCheck() {
  if (healing) { healAgain = true; return; }
  healing = true;
  try {
    const me = uid();
    await waitForPendingWrites(db);
    if (!user.value || user.value.uid !== me) return;
    const ids = myCalendarIds();
    const done = new Set(checkedIds(me));
    const todo = ids.filter((id) => !done.has(id));
    const ok = [];
    for (const calId of todo) {
      try {
        // The copy first, then the master: if my other device saves in between, its change is
        // already on the master, so it's what gets written.
        const copy = await getDocFromServer(doc(db, 'calendars', calId, 'availability', me));
        const master = await getDocFromServer(doc(db, 'users', me, 'private', 'availability'));
        // No master copy (nothing ever marked): nothing to compare with, so nothing is touched.
        if (copy.exists() && master.exists()) {
          const diff = healChanges(master.data(), copy.data(), todayYmd());
          if (Object.keys(diff).length) {
            const { data, fields } = changeWrite(diff, deleteField(), { updatedAt: serverTimestamp() });
            await setDoc(copy.ref, data, { mergeFields: fields });
          }
        }
        ok.push(calId);
      } catch (err) {
        // Removed from it meanwhile: nothing to put right. Anything else (a refusal while I'm
        // still in it, too) is tried again next time.
        if (denied(err) && !(await stillMember(calId))) ok.push(calId);
        else console.warn('Group copy not checked', err && (err.code || err.message));
      }
    }
    markChecked(me, ok, myCalendarIds());
  } catch (err) {
    console.warn('Group copies not checked', err && (err.code || err.message));
  } finally {
    healing = false;
    if (healAgain) { healAgain = false; healTimer = setTimeout(runCopyCheck, 3000); }
  }
}

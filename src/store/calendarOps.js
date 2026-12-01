// Everything that changes calendars: create, join, leave, delete and the admin tools.
import {
  doc, collection, writeBatch, getDocs, getDoc, getDocFromCache, getDocFromServer, updateDoc, deleteDoc, setDoc, serverTimestamp,
  arrayUnion, arrayRemove, deleteField,
} from 'firebase/firestore';
import { db } from '../firebase.js';
import { user, profile } from './session.js';
import { calendars, expectGone, myCalendarIds } from './calendars.js';
import { readMyPhoto, settle } from './profile.js';
import { inTime } from '../lib/settle.js';
import { randomToken } from '../lib/util.js';
import { firstName } from '../lib/links.js';
import { defaultBackground } from '../lib/backgrounds.js';
import { autoFromParties, cleanAvailability, sameMap } from '../lib/scoring.js';
import { changeWrite } from '../lib/availDiff.js';
import { effect } from '@preact/signals';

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
 */
export function partyDays() {
  if (!user.value) return null;
  const all = myCalendarIds().map((id) => calendars.value[id]);
  if (all.some((c) => !c || c.status === 'loading' || (c.status === 'ok' && !c.partiesLoaded))) return null;
  return autoFromParties(all.flatMap((c) => (c.status === 'ok' ? c.parties : [])), uid());
}

/**
 * The public face of an invite: the group's name and its owner's first name, so the
 * sign in and join pages can say "started by Olive" even when a link lost its hints.
 */
function inviteDoc(calId, calName, ownerName) {
  const owner = firstName(ownerName).slice(0, 30);
  return { calId, calName, ...(owner ? { ownerName: owner } : {}), createdAt: serverTimestamp() };
}
/** The owner's name from what this phone already has (the group screen keeps the members loaded). */
async function ownerNameOf(calId, cal) {
  if (!cal || !cal.ownerId) return '';
  if (cal.ownerId === uid()) return (profile.value && profile.value.displayName) || '';
  try {
    const snap = await getDocFromCache(memberRef(calId, cal.ownerId));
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
  if (!clean) throw userError('Please give your calendar a name.');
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
  batch.set(doc(db, 'calendars', ref.id, 'availability', uid()), { ...av, updatedAt: serverTimestamp() });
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
  batch.set(doc(db, 'calendars', calId, 'availability', uid()), { ...av, updatedAt: serverTimestamp() });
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
  const [calSnap, meSnap] = await Promise.all([getDocFromServer(calRef(calId)), getDocFromServer(memberRef(calId))]);
  const cal = calSnap.data();
  const batch = writeBatch(db);
  if (cal && cal.ownerId === uid()) {
    if (!newOwnerId) throw userError('Choose someone to take over as admin first.', 'gt/needs-owner');
    const next = await getDocFromServer(memberRef(calId, newOwnerId));
    if (!next.exists()) throw userError('That person is no longer in the calendar.');
    if (next.data().role !== 'admin') batch.update(memberRef(calId, newOwnerId), { role: 'admin' });
    // The calendar keeps using one of my slots until it is deleted.
    batch.update(calRef(calId), { ownerId: newOwnerId });
  }
  await detachFromParties(calId, batch, meSnap.exists() && meSnap.data().role === 'admin');
  batch.delete(memberRef(calId));
  batch.delete(doc(db, 'calendars', calId, 'photos', uid()));
  batch.delete(doc(db, 'calendars', calId, 'availability', uid()));
  batch.update(doc(db, 'users', uid()), { calendarIds: arrayRemove(calId) });
  expectGone(calId);
  try { await batch.commit(); } catch (err) { expectGone(calId, false); throw err; }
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
  try { await deleteEverything(calId); } catch (err) { expectGone(calId, false); throw err; }
}
async function deleteEverything(calId) {
  const cal = (await getDocFromServer(calRef(calId))).data();
  if (!cal) return; // already gone
  if (cal.ownerId !== uid()) throw userError('Only the owner can delete this calendar.');
  const base = ['calendars', calId];
  if (!cal.deleting) {
    const batch = writeBatch(db);
    // The invite is kept as a "revoked" marker so its token can never be reused.
    const invite = await getDocFromServer(doc(db, 'invites', cal.inviteToken)).catch(() => null);
    if (!invite || !invite.exists() || !invite.data().revoked) batch.set(doc(db, 'invites', cal.inviteToken), { calId, revoked: true });
    batch.update(calRef(calId), { deleting: true, updatedAt: serverTimestamp() });
    await batch.commit();
  }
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

/* ---------- Admin tools ---------- */

export async function renameCalendar(calId, name) {
  const clean = name.trim().replace(/\s+/g, ' ').slice(0, 60);
  if (!clean) throw userError('Please give your calendar a name.');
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

export async function resetInvite(calId) {
  requireOnline();
  const cal = (await getDocFromServer(calRef(calId))).data();
  const token = randomToken(24);
  const batch = writeBatch(db);
  queueInviteReset(batch, calId, cal, token, await ownerNameOf(calId, cal));
  await batch.commit();
  return token;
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
  const cal = (await getDocFromServer(calRef(calId))).data();
  const batch = writeBatch(db);
  batch.delete(memberRef(calId, memberId));
  batch.delete(doc(db, 'calendars', calId, 'photos', memberId));
  batch.delete(doc(db, 'calendars', calId, 'availability', memberId));
  queueInviteReset(batch, calId, cal, randomToken(24), await ownerNameOf(calId, cal));
  batch.set(doc(db, 'outbox', `${calId}_${memberId}_member_removed`), {
    type: 'member_removed', calId, uid: memberId, by: uid(), at: serverTimestamp(),
  });
  await batch.commit();
}

/* ---------- My dates ---------- */

/**
 * Saves changes to my dates (see src/lib/availDiff.js) to my own copy and mirrors them
 * to every calendar I'm in. Only the days and patterns that changed are written, so a
 * second phone on the same account can't overwrite this one (or the other way round),
 * and a half-finished save never wipes anything. Each calendar is written on its own,
 * so one I've just been removed from can't stop the rest from saving.
 */
export async function saveAvailabilityChanges(diff) {
  if (!diff || !Object.keys(diff).length) return 'saved';
  const stamp = serverTimestamp();
  const { data, fields } = changeWrite(diff, deleteField(), { updatedAt: stamp });
  const batch = writeBatch(db);
  batch.set(doc(db, 'users', uid(), 'private', 'availability'), data, { mergeFields: fields });
  // "Last updated" only needs to be roughly right (it drives the 30 day nudge), so write it at most daily.
  const last = profile.value && profile.value.datesUpdatedAt && profile.value.datesUpdatedAt.toMillis ? profile.value.datesUpdatedAt.toMillis() : 0;
  if (Date.now() - last > 86400000) batch.update(doc(db, 'users', uid()), { datesUpdatedAt: stamp });
  const writes = [batch.commit()];
  for (const calId of myCalendarIds()) {
    writes.push(setDoc(doc(db, 'calendars', calId, 'availability', uid()), data, { mergeFields: fields })
      .catch((err) => { if (!denied(err)) throw err; }));
  }
  return settle(Promise.all(writes));
}

/* ---------- Parties make me busy everywhere ---------- */

// When I'm going to a confirmed party in one calendar, my other calendars show
// that day as Busy (and never why). This keeps that layer in step. Only the party
// layer is written, whole, so it can never undo a date being marked at the same time.
let knownAuto = null;
let autoTimer = null;
export function startPartyDays() {
  effect(() => {
    const want = user.value && profile.value ? partyDays() : null;
    clearTimeout(autoTimer);
    if (!want) { if (!user.value) knownAuto = null; return; }
    const target = cleanAvailability({ auto: want }).auto;
    if (knownAuto && sameMap(knownAuto, target)) return;
    autoTimer = setTimeout(async () => {
      try {
        const master = await readMaster();
        if (!sameMap(master.auto, target)) await savePartyDays(target);
        knownAuto = target;
      } catch (err) { console.warn('Party days not updated', err && (err.code || err.message)); }
    }, 2500);
  });
}

/** Replaces the party layer (and nothing else) on my own copy and in every calendar. */
function savePartyDays(auto) {
  const data = { auto, updatedAt: serverTimestamp() };
  const opts = { mergeFields: ['auto', 'updatedAt'] };
  const writes = [setDoc(doc(db, 'users', uid(), 'private', 'availability'), data, opts)];
  for (const calId of myCalendarIds()) {
    writes.push(setDoc(doc(db, 'calendars', calId, 'availability', uid()), data, opts)
      .catch((err) => { if (!denied(err)) throw err; }));
  }
  return settle(Promise.all(writes));
}

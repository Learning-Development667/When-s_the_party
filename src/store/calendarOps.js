// Everything that changes calendars: create, join, leave, delete and the admin tools.
import {
  doc, collection, writeBatch, getDocs, getDoc, getDocFromServer, updateDoc, deleteDoc, serverTimestamp,
  arrayUnion, arrayRemove, deleteField,
} from 'firebase/firestore';
import { db } from '../firebase.js';
import { user, profile } from './session.js';
import { calendars, myCalendarIds } from './calendars.js';
import { readMyPhoto, settle } from './profile.js';
import { randomToken } from '../lib/util.js';
import { defaultBackground } from '../lib/backgrounds.js';
import { hasAnyDates, cleanAvailability } from '../lib/scoring.js';

export const MAX_OWNED = 3;

export function userError(message, code = 'gt/user') {
  const e = new Error(message);
  e.userMessage = message;
  e.code = code;
  return e;
}
function requireOnline() {
  if (navigator.onLine === false) throw userError('You need to be online to do that.');
}
const uid = () => user.value.uid;
const calRef = (calId) => doc(db, 'calendars', calId);
const memberRef = (calId, id = uid()) => doc(db, 'calendars', calId, 'members', id);
const denied = (err) => err && err.code === 'permission-denied';

export async function readMaster() {
  try {
    const snap = await getDoc(doc(db, 'users', uid(), 'private', 'availability'));
    if (snap.exists()) return cleanAvailability(snap.data());
  } catch { /* fall through */ }
  return { days: {}, repeat: {} };
}

function memberCopy(role, token, av) {
  const p = profile.value;
  return {
    uid: uid(), displayName: p.displayName, photoV: p.photoV || 0, birthday: p.birthday || null, role,
    joinedAt: serverTimestamp(), inviteToken: token, hasDates: hasAnyDates(av), datesUpdatedAt: p.datesUpdatedAt || null,
  };
}

/** Which of my three owner slots are taken. Frees any whose calendar has gone. */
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

export async function createCalendar(name) {
  requireOnline();
  const clean = name.trim().replace(/\s+/g, ' ').slice(0, 60);
  if (!clean) throw userError('Please give your calendar a name.');
  const used = await ownedSlots();
  const slot = ['1', '2', '3'].find((s) => !used[s]);
  if (!slot) throw userError(`You can own up to ${MAX_OWNED} calendars. Delete one, or hand one over, to make room. You can still join as many as you like.`, 'gt/limit');

  const ref = doc(collection(db, 'calendars'));
  const token = randomToken(24);
  const [photo, av] = await Promise.all([readMyPhoto(), readMaster()]);
  const batch = writeBatch(db);
  batch.set(doc(db, 'users', uid(), 'owned', slot), { calId: ref.id });
  batch.set(ref, {
    name: clean, ownerId: uid(), ownerSlot: slot, createdAt: serverTimestamp(), inviteToken: token, background: defaultBackground(clean),
  });
  batch.set(memberRef(ref.id), memberCopy('admin', token, av));
  batch.set(doc(db, 'invites', token), { calId: ref.id, calName: clean, createdAt: serverTimestamp() });
  batch.set(doc(db, 'calendars', ref.id, 'availability', uid()), { ...av, updatedAt: serverTimestamp() });
  if (photo) batch.set(doc(db, 'calendars', ref.id, 'photos', uid()), { data: photo });
  batch.update(doc(db, 'users', uid()), { calendarIds: arrayUnion(ref.id) });
  await batch.commit();
  return ref.id;
}

/** Accepts a full invite link or just the code. */
export function tokenFromInput(text) {
  const t = (text || '').trim();
  const m = /\/join\/([A-Za-z0-9_-]+)/.exec(t);
  if (m) return m[1];
  return /^[A-Za-z0-9_-]{10,64}$/.test(t) ? t : null;
}

export async function previewInvite(token) {
  requireOnline();
  const snap = await getDocFromServer(doc(db, 'invites', token));
  if (!snap.exists()) return null;
  return snap.data();
}

export async function joinCalendar(token) {
  requireOnline();
  const invite = await previewInvite(token);
  if (!invite) throw userError('This invite link no longer works. Ask your friend for a new one.', 'gt/invite-gone');
  const { calId } = invite;
  if (myCalendarIds().includes(calId)) return calId;
  // Already a member (for example on another device)? Just put it back on my list.
  try {
    const existing = await getDocFromServer(memberRef(calId));
    if (existing.exists()) { await updateDoc(doc(db, 'users', uid()), { calendarIds: arrayUnion(calId) }); return calId; }
  } catch (err) { if (!denied(err)) throw err; }

  const [photo, av] = await Promise.all([readMyPhoto(), readMaster()]);
  const batch = writeBatch(db);
  batch.set(memberRef(calId), memberCopy('member', token, av));
  batch.set(doc(db, 'calendars', calId, 'availability', uid()), { ...av, updatedAt: serverTimestamp() });
  if (photo) batch.set(doc(db, 'calendars', calId, 'photos', uid()), { data: photo });
  batch.update(doc(db, 'users', uid()), { calendarIds: arrayUnion(calId) });
  try { await batch.commit(); }
  catch (err) {
    if (denied(err)) throw userError('This invite link no longer works. Ask your friend for a new one.', 'gt/invite-gone');
    throw err;
  }
  return calId;
}

async function deleteAll(refs) {
  for (let i = 0; i < refs.length; i += 400) {
    const batch = writeBatch(db);
    refs.slice(i, i + 400).forEach((r) => batch.delete(r));
    await batch.commit();
  }
}

/** Queues the writes that take me out of one calendar's parties. */
async function detachFromParties(calId, batch) {
  const parties = await getDocs(collection(db, 'calendars', calId, 'parties'));
  parties.forEach((p) => {
    const data = p.data();
    const mine = data.createdBy === uid();
    const voted = data.votes && uid() in data.votes;
    if (!mine && !voted) return;
    const change = {};
    if (mine) change.createdBy = null;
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
  const cal = (await getDocFromServer(calRef(calId))).data();
  const batch = writeBatch(db);
  if (cal && cal.ownerId === uid()) {
    if (!newOwnerId) throw userError('Choose someone to take over as admin first.', 'gt/needs-owner');
    const next = await getDocFromServer(memberRef(calId, newOwnerId));
    if (!next.exists()) throw userError('That person is no longer in the calendar.');
    if (next.data().role !== 'admin') batch.update(memberRef(calId, newOwnerId), { role: 'admin' });
    batch.update(calRef(calId), { ownerId: newOwnerId, ownerSlot: '' });
    if (cal.ownerSlot) batch.delete(doc(db, 'users', uid(), 'owned', cal.ownerSlot));
  }
  await detachFromParties(calId, batch);
  batch.delete(memberRef(calId));
  batch.delete(doc(db, 'calendars', calId, 'photos', uid()));
  batch.delete(doc(db, 'calendars', calId, 'availability', uid()));
  batch.update(doc(db, 'users', uid()), { calendarIds: arrayRemove(calId) });
  await batch.commit();
}

/** Owner only. Removes the calendar and everything in it. */
export async function deleteCalendar(calId) {
  requireOnline();
  const cal = (await getDocFromServer(calRef(calId))).data();
  if (!cal || cal.ownerId !== uid()) throw userError('Only the owner can delete this calendar.');
  const base = ['calendars', calId];
  for (const sub of ['parties', 'availability', 'photos', 'assets']) {
    const snap = await getDocs(collection(db, ...base, sub));
    await deleteAll(snap.docs.map((d) => d.ref));
  }
  const members = await getDocs(collection(db, ...base, 'members'));
  await deleteAll(members.docs.filter((d) => d.id !== uid()).map((d) => d.ref));
  const batch = writeBatch(db);
  batch.delete(doc(db, 'invites', cal.inviteToken));
  batch.delete(memberRef(calId));
  batch.delete(calRef(calId));
  if (cal.ownerSlot) batch.delete(doc(db, 'users', uid(), 'owned', cal.ownerSlot));
  batch.update(doc(db, 'users', uid()), { calendarIds: arrayRemove(calId) });
  await batch.commit();
}

/* ---------- Admin tools ---------- */

export async function renameCalendar(calId, name) {
  const clean = name.trim().replace(/\s+/g, ' ').slice(0, 60);
  if (!clean) throw userError('Please give your calendar a name.');
  const cal = calendars.value[calId].data;
  const batch = writeBatch(db);
  batch.update(calRef(calId), { name: clean, updatedAt: serverTimestamp() });
  batch.set(doc(db, 'invites', cal.inviteToken), { calId, calName: clean, createdAt: serverTimestamp() });
  return settle(batch.commit());
}

export async function resetInvite(calId) {
  requireOnline();
  const cal = (await getDocFromServer(calRef(calId))).data();
  const token = randomToken(24);
  const batch = writeBatch(db);
  batch.update(calRef(calId), { inviteToken: token, updatedAt: serverTimestamp() });
  batch.delete(doc(db, 'invites', cal.inviteToken));
  batch.set(doc(db, 'invites', token), { calId, calName: cal.name, createdAt: serverTimestamp() });
  await batch.commit();
  return token;
}

/** background: { type: 'gradient' | 'builtin', id } or { type: 'custom', data } */
export async function setBackground(calId, background) {
  const batch = writeBatch(db);
  const asset = doc(db, 'calendars', calId, 'assets', 'background');
  if (background.type === 'custom') {
    batch.set(asset, { data: background.data, updatedAt: serverTimestamp() });
    batch.update(calRef(calId), { background: { type: 'custom', id: '', v: Date.now() }, updatedAt: serverTimestamp() });
  } else {
    batch.delete(asset);
    batch.update(calRef(calId), { background: { type: background.type, id: background.id, v: Date.now() }, updatedAt: serverTimestamp() });
  }
  return settle(batch.commit());
}

export function setRole(calId, memberId, role) {
  return settle(updateDoc(memberRef(calId, memberId), { role }));
}

export async function removeMember(calId, memberId) {
  requireOnline();
  const batch = writeBatch(db);
  batch.delete(memberRef(calId, memberId));
  batch.delete(doc(db, 'calendars', calId, 'photos', memberId));
  batch.delete(doc(db, 'calendars', calId, 'availability', memberId));
  await batch.commit();
}

/* ---------- My dates ---------- */

/** Saves my dates once and mirrors them to every calendar I'm in. */
export async function saveAvailability(av) {
  const clean = cleanAvailability(av);
  const has = hasAnyDates(clean);
  const ids = myCalendarIds();
  const stamp = serverTimestamp();
  const chunks = [];
  for (let i = 0; i < Math.max(ids.length, 1); i += 150) chunks.push(ids.slice(i, i + 150));
  const commits = chunks.map((chunk, index) => {
    const batch = writeBatch(db);
    if (index === 0) {
      batch.set(doc(db, 'users', uid(), 'private', 'availability'), { ...clean, updatedAt: stamp });
      batch.update(doc(db, 'users', uid()), { datesUpdatedAt: stamp });
    }
    for (const calId of chunk) {
      batch.set(doc(db, 'calendars', calId, 'availability', uid()), { ...clean, updatedAt: stamp });
      batch.update(memberRef(calId), { hasDates: has, datesUpdatedAt: stamp });
    }
    return batch.commit();
  });
  return settle(Promise.all(commits));
}

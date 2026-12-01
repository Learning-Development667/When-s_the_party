// Inviting someone who already uses the app, straight to their home page (no link needed).
//
// An invite is a small record: which calendar, its current invite code, who sent it,
// and who it's for (their account, or their email address). The receiver sees it on
// their home page and joins with one tap, through the same checked route as an invite
// link, so a reset link also cancels any invites that haven't been accepted yet.
// Nobody can search for other people: an email invite only reaches someone if the
// sender already knows their exact, verified address.
import { signal, effect } from '@preact/signals';
import {
  collection, deleteDoc, doc, getDoc, getDocFromCache, getDocs, onSnapshot, query, serverTimestamp, setDoc, where,
} from 'firebase/firestore';
import { db } from '../firebase.js';
import { user, profile } from './session.js';
import { joinCalendar } from './calendarOps.js';
import { myCalendarIds } from './calendars.js';
import { settle } from '../lib/settle.js';
import { checkInvites } from '../lib/inviteCheck.js';

/**
 * Invites waiting for me: [{ id, calId, calName, fromName, token, ownerName }]. calName and
 * ownerName are the group's real ones, from its invite (what joining actually joins), never
 * just what the sender's invite says. Invites to a group that has closed, or whose link has
 * been reset, aren't shown (and are tidied away).
 */
export const myInvites = signal([]);

/**
 * What an invite really leads to: { calName, ownerName } from the group's own invite (the same
 * record joining checks), or null when that link has been reset or the group deleted, and
 * undefined when it can't be checked right now (no signal). Read once per invite.
 */
const realCache = new Map();
async function realGroup(inv) {
  if (realCache.has(inv.token)) return realCache.get(inv.token);
  try {
    const snap = await getDoc(doc(db, 'invites', inv.token));
    const d = snap.exists() ? snap.data() : null;
    const out = d && !d.revoked && d.calId === inv.calId ? { calName: d.calName, ownerName: d.ownerName || '' } : null;
    realCache.set(inv.token, out);
    return out;
  } catch { return undefined; }
}
const dropInvite = (inv) => deleteDoc(doc(db, 'directInvites', inv.id)).catch(() => {});

const cleanEmail = (e) => String(e || '').trim().toLowerCase();
export const looksLikeEmail = (e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail(e));

let stops = [];
export function startDirectInvites() {
  effect(() => {
    stops.forEach((s) => s());
    stops = [];
    const u = user.value;
    if (!u) { myInvites.value = []; return; }
    const found = { uid: [], email: [] };
    let round = 0;
    const publish = async () => {
      const seen = new Set();
      const mine = myCalendarIds();
      const list = [...found.uid, ...found.email]
        .filter((i) => !seen.has(i.calId) && seen.add(i.calId) && !mine.includes(i.calId));
      const n = ++round;
      const checked = await checkInvites(list, realGroup, dropInvite);
      if (n === round && user.value === u) myInvites.value = checked;
    };
    const listen = (key, q) => stops.push(onSnapshot(q, (snap) => {
      found[key] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      publish();
    }, () => { found[key] = []; publish(); }));
    listen('uid', query(collection(db, 'directInvites'), where('toUid', '==', u.uid)));
    // Email invites only reach a confirmed email address (Google and Apple ones are).
    if (u.email && u.emailVerified) listen('email', query(collection(db, 'directInvites'), where('toEmail', '==', cleanEmail(u.email))));
  });
  // Re-check when my list of calendars changes (an invite to one I've now joined disappears).
  effect(() => {
    const ids = (profile.value && profile.value.calendarIds) || [];
    const now = myInvites.peek(); // peek: reading it normally would make this re-run itself
    const left = now.filter((i) => !ids.includes(i.calId));
    if (left.length !== now.length) myInvites.value = left;
  });
}

/**
 * The invite's details. The rules check the group's name and my name against the group's
 * own records, so they come from there: my name as it is in this group (it's normally the
 * same as my profile, but a name change on a phone with no signal can lag behind).
 */
async function base(calId, cal) {
  let fromName = (profile.value && profile.value.displayName) || '';
  const ref = doc(db, 'calendars', calId, 'members', user.value.uid);
  try { const snap = await getDocFromCache(ref); if (snap.exists()) fromName = snap.data().displayName || fromName; }
  catch {
    try { const snap = await getDoc(ref); if (snap.exists()) fromName = snap.data().displayName || fromName; } catch { /* use my profile name */ }
  }
  return {
    calId, calName: String(cal.name || ''), token: cal.inviteToken,
    fromUid: user.value.uid, fromName: String(fromName),
    createdAt: serverTimestamp(),
  };
}

/**
 * Sends an invite. Returns 'sent', 'already' (one is waiting for them), or 'queued' (no
 * signal: it's kept on this phone and goes when the signal is back; if one was already
 * waiting, the server quietly keeps that one, which comes to the same thing for them).
 */
async function sendInvite(id, data) {
  try { return (await settle(setDoc(doc(db, 'directInvites', id), data))) === 'queued' ? 'queued' : 'sent'; }
  catch (err) { if (err && err.code === 'permission-denied') return 'already'; throw err; }
}

/** Invites someone I share another calendar with. */
export const inviteMember = async (calId, cal, toUid) => sendInvite(`${calId}_${toUid}`, { ...(await base(calId, cal)), toUid });

/** Invites an email address. */
export async function inviteEmail(calId, cal, email) {
  const toEmail = cleanEmail(email);
  return sendInvite(`${calId}~${toEmail}`, { ...(await base(calId, cal)), toEmail });
}

/** Joins the calendar, then tidies the invite away. Returns { calId, saved } like joinCalendar. */
export async function acceptInvite(inv) {
  try {
    const joined = await joinCalendar(inv.token);
    deleteDoc(doc(db, 'directInvites', inv.id)).catch(() => {});
    return joined;
  } catch (err) {
    if (err && err.code === 'gt/invite-gone') {
      deleteDoc(doc(db, 'directInvites', inv.id)).catch(() => {});
      err.userMessage = `This invite to ${inv.calName} has expired. Ask ${inv.fromName} to invite you again.`;
    }
    throw err;
  }
}

/**
 * Says no to an invite. Not waited on for ever: offline it's done on this phone and reaches the
 * server later, so the other invites' buttons don't stay greyed out (beta round 3).
 */
export const declineInvite = (inv) => settle(deleteDoc(doc(db, 'directInvites', inv.id)));

/**
 * People I already share a calendar with, who aren't in this one yet: [{ uid, name, calNames }].
 * Read fresh when the invite sheet opens.
 */
export async function peopleIKnow(calId) {
  const me = user.value.uid;
  const here = new Set();
  const people = new Map();
  await Promise.all(myCalendarIds().map(async (id) => {
    try {
      const snap = await getDocs(collection(db, 'calendars', id, 'members'));
      for (const d of snap.docs) {
        if (id === calId) { here.add(d.id); continue; }
        if (d.id === me) continue;
        const p = people.get(d.id) || { uid: d.id, name: d.data().displayName || 'Someone', photoV: d.data().photoV || 0 };
        people.set(d.id, p);
      }
    } catch { /* a calendar I've just left */ }
  }));
  return [...people.values()].filter((p) => !here.has(p.uid)).sort((a, b) => a.name.localeCompare(b.name));
}

/** Invites I've sent for this calendar that haven't been accepted yet: Set of uids and emails. */
export async function pendingFor(calId) {
  const snap = await getDocs(query(collection(db, 'directInvites'), where('fromUid', '==', user.value.uid), where('calId', '==', calId)));
  return new Set(snap.docs.map((d) => d.data().toUid || d.data().toEmail));
}

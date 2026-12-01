// Saving my profile. A copy of my name, birthday and photo lives in every
// calendar I belong to, so other members can see them (and nobody else can).
import { doc, writeBatch, updateDoc, serverTimestamp, getDoc } from 'firebase/firestore';
import { db } from '../firebase.js';
import { user, profile, goodbyeIfAccountGone } from './session.js';
import { settle } from '../lib/settle.js';

export const DEFAULT_NOTIFY = { partyNew: true, voteClosing: true, partyConfirmed: true, birthdays: true, nudges: true };
// F1 is optional (added for a tester who works in F1): off unless someone turns it on.
export const DEFAULT_OVERLAYS = { f1: false, bankHolidays: true, special: true, birthdays: true };

const pad = (n) => String(n).padStart(2, '0');

// Waits for a write, but not for ever: offline writes are queued and sync later.
// Lives in lib/settle.js (so it can be tested); kept here for the screens that import it from here.
export { settle };

export function cleanBirthday(b) {
  if (!b || !b.d || !b.m) return null;
  const d = Number(b.d); const m = Number(b.m);
  if (!(m >= 1 && m <= 12) || !(d >= 1 && d <= 31)) return null;
  // Day and month only. A year is never asked for or stored.
  return { d, m };
}

/**
 * Only the fields given are saved: displayName or birthday left out (undefined) stay as
 * they are, so saving here can't put back something changed on my other device since the
 * form opened (beta round 2). The first save (no profile yet) writes everything.
 * photo: undefined = leave as it is, null = remove, data URL = new photo.
 */
export async function saveProfile({ displayName, birthday, photo }) {
  const u = user.value;
  const prev = profile.value || null;
  const change = {};
  if (!prev || displayName !== undefined) change.displayName = String(displayName || '').trim().replace(/\s+/g, ' ').slice(0, 40);
  if (!prev || birthday !== undefined) {
    const bday = cleanBirthday(birthday);
    change.birthday = bday;
    change.birthdayKey = bday ? `${pad(bday.m)}-${pad(bday.d)}` : null;
  }
  if (!prev || photo !== undefined) change.photoV = photo === undefined ? 0 : photo === null ? 0 : Date.now();
  if (prev && !Object.keys(change).length) return 'saved';
  // A first profile for an account deleted on another device would be data nobody can ever sign
  // in to delete: check the account is still there, and say goodbye if not (beta round 5).
  if (!prev && await goodbyeIfAccountGone()) return new Promise(() => {}); // the page is reloading
  const calIds = (prev && prev.calendarIds) || [];

  const batch = writeBatch(db);
  const userRef = doc(db, 'users', u.uid);
  const base = { ...change, updatedAt: serverTimestamp() };
  if (!prev) {
    batch.set(userRef, {
      ...base, calendarIds: [], notify: DEFAULT_NOTIFY, overlays: DEFAULT_OVERLAYS, theme: 'system',
      tourSeen: false, fcmTokens: {}, datesUpdatedAt: null, createdAt: serverTimestamp(),
    });
  } else {
    batch.update(userRef, base);
  }
  const photoRef = doc(db, 'users', u.uid, 'private', 'photo');
  if (photo === null) batch.delete(photoRef);
  else if (photo) batch.set(photoRef, { data: photo, v: change.photoV, updatedAt: serverTimestamp() });
  const writes = [batch.commit()];

  // The copy in each calendar gets the same fields (never birthdayKey, which is mine only).
  const copyChange = {};
  for (const k of ['displayName', 'birthday', 'photoV']) if (k in change) copyChange[k] = change[k];
  // Each calendar gets its own write, so one I've just been removed from can't block the rest.
  for (const calId of calIds) {
    const copy = writeBatch(db);
    copy.update(doc(db, 'calendars', calId, 'members', u.uid), copyChange);
    const ref = doc(db, 'calendars', calId, 'photos', u.uid);
    if (photo === null) copy.delete(ref);
    else if (photo) copy.set(ref, { data: photo, v: change.photoV });
    writes.push(copy.commit().catch((err) => { if (!err || err.code !== 'permission-denied') throw err; }));
  }
  return settle(Promise.all(writes));
}

export function updateSettings(patch) {
  return settle(updateDoc(doc(db, 'users', user.value.uid), patch));
}

export async function readMyPhoto() {
  try {
    const snap = await getDoc(doc(db, 'users', user.value.uid, 'private', 'photo'));
    return snap.exists() ? snap.data().data : null;
  } catch { return null; }
}

/* ---------- Theme ---------- */
export function applyTheme(theme) {
  const t = theme === 'light' || theme === 'dark' ? theme : 'system';
  try { localStorage.setItem('gt.theme', t); } catch { /* ignore */ }
  if (t === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', t);
  const dark = t === 'dark' || (t === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#1E0B3A' : '#F3EEFB');
}
export function currentTheme() {
  try { return localStorage.getItem('gt.theme') || 'system'; } catch { return 'system'; }
}

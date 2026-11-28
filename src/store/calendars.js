// Live data: the list of my calendars (for Home) and the full detail of the one that is open.
import { signal, effect } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import {
  doc, collection, onSnapshot, query, where, orderBy, updateDoc, arrayRemove, waitForPendingWrites, getDocFromServer,
} from 'firebase/firestore';
import { db } from '../firebase.js';
import { user, profile } from './session.js';
import { todayYmd } from '../lib/dates.js';

/** calId -> { id, status: 'loading' | 'ok' | 'gone', data, parties: [], bg } */
export const calendars = signal({});
const subs = new Map();

function patch(id, changes) {
  const prev = calendars.value[id] || { id, status: 'loading', data: null, parties: [], bg: null };
  calendars.value = { ...calendars.value, [id]: { ...prev, ...changes } };
}

function subscribe(id) {
  const entry = { stops: [], stopBg: null, bgV: null, retried: false };
  subs.set(id, entry);
  patch(id, {});

  const listenDoc = () => onSnapshot(doc(db, 'calendars', id), (snap) => {
    if (!snap.exists()) {
      // Deleted by its owner (or not yet synced from the server).
      if (!snap.metadata.fromCache) forget(id);
      return;
    }
    const data = snap.data();
    patch(id, { status: 'ok', data });
    const bg = data.background || {};
    if (bg.type === 'custom') {
      if (entry.bgV !== bg.v || !entry.stopBg) {
        entry.bgV = bg.v;
        if (!entry.stopBg) {
          entry.stopBg = onSnapshot(doc(db, 'calendars', id, 'assets', 'background'), (s) => {
            patch(id, { bg: s.exists() ? s.data().data : null });
          }, () => {});
        }
      }
    } else if (entry.stopBg) { entry.stopBg(); entry.stopBg = null; patch(id, { bg: null }); }
  }, async (err) => {
    if (err.code !== 'permission-denied') return;
    // Either I was removed, or my own join has not reached the server yet.
    if (!entry.retried) {
      entry.retried = true;
      try {
        await waitForPendingWrites(db);
        await getDocFromServer(doc(db, 'calendars', id));
        if (subs.get(id) === entry) entry.stops.push(listenDoc());
        return;
      } catch (e) { if (e.code !== 'permission-denied') return; }
    }
    forget(id);
  });

  entry.stops.push(listenDoc());
  entry.stops.push(onSnapshot(
    query(collection(db, 'calendars', id, 'parties'), where('date', '>=', todayYmd()), orderBy('date')),
    (snap) => patch(id, { parties: snap.docs.map((d) => ({ id: d.id, ...d.data() })) }),
    () => {},
  ));
}

function unsubscribe(id) {
  const entry = subs.get(id);
  if (!entry) return;
  entry.stops.forEach((s) => s());
  if (entry.stopBg) entry.stopBg();
  subs.delete(id);
  const next = { ...calendars.value };
  delete next[id];
  calendars.value = next;
}

/** The calendar has gone, or I am no longer in it: tidy my list. */
function forget(id) {
  patch(id, { status: 'gone' });
  const u = user.value;
  if (u) updateDoc(doc(db, 'users', u.uid), { calendarIds: arrayRemove(id) }).catch(() => {});
}

export function startCalendars() {
  effect(() => {
    const ids = user.value && profile.value ? (profile.value.calendarIds || []) : [];
    for (const id of [...subs.keys()]) if (!ids.includes(id)) unsubscribe(id);
    for (const id of ids) if (!subs.has(id)) subscribe(id);
  });
}

export const myCalendarIds = () => (profile.value && profile.value.calendarIds) || [];

/* ---------- The open calendar ---------- */

const details = new Map();

function getDetail(calId) {
  let d = details.get(calId);
  if (d) return d;
  d = {
    refs: 0,
    members: signal(null),      // array once loaded
    photos: signal({}),         // uid -> data URL
    availability: signal(null), // uid -> { days, repeat } once loaded
    parties: signal(null),      // array once loaded
    stops: [],
  };
  const base = ['calendars', calId];
  d.stops.push(onSnapshot(collection(db, ...base, 'members'), (snap) => {
    d.members.value = snap.docs.map((x) => x.data()).sort((a, b) => (a.displayName || '').localeCompare(b.displayName || ''));
  }, () => { if (d.members.value === null) d.members.value = []; }));
  d.stops.push(onSnapshot(collection(db, ...base, 'photos'), (snap) => {
    const out = {};
    snap.forEach((x) => { out[x.id] = x.data().data; });
    d.photos.value = out;
  }, () => {}));
  d.stops.push(onSnapshot(collection(db, ...base, 'availability'), (snap) => {
    const out = {};
    snap.forEach((x) => { out[x.id] = x.data(); });
    d.availability.value = out;
  }, () => { if (d.availability.value === null) d.availability.value = {}; }));
  d.stops.push(onSnapshot(query(collection(db, ...base, 'parties'), orderBy('date')), (snap) => {
    d.parties.value = snap.docs.map((x) => ({ id: x.id, ...x.data() }));
  }, () => { if (d.parties.value === null) d.parties.value = []; }));
  details.set(calId, d);
  scheduleClose(calId, d);
  return d;
}

function scheduleClose(calId, d) {
  // Keep it warm for a moment so moving between screens doesn't reload everything.
  setTimeout(() => {
    if (d.refs > 0 || details.get(calId) !== d) return;
    d.stops.forEach((s) => s());
    details.delete(calId);
  }, 30000);
}

/** Subscribes to everything inside one calendar while the calling screen is shown. */
export function useCalendarDetail(calId) {
  const d = getDetail(calId);
  useEffect(() => {
    const held = getDetail(calId);
    held.refs += 1;
    return () => { held.refs -= 1; if (held.refs <= 0) scheduleClose(calId, held); };
  }, [calId]);
  return d;
}

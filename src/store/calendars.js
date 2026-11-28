// Live data: the list of my calendars (for Home) and the full detail of the one that is open.
import { signal, effect } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import {
  doc, collection, onSnapshot, query, where, orderBy, updateDoc, arrayRemove, waitForPendingWrites, getDocFromServer, getDocFromCache,
} from 'firebase/firestore';
import { db } from '../firebase.js';
import { user, profile } from './session.js';
import { addDays, todayYmd } from '../lib/dates.js';

/**
 * Photos and backgrounds are big, so they are not watched live. Each carries a
 * version number: the copy saved on the device is used unless the version has
 * changed, which keeps data use (and the free plan) comfortable.
 */
async function loadImage(ref, version) {
  try {
    const cached = await getDocFromCache(ref);
    if (cached.exists() && (cached.data().v || 0) === (version || 0)) return cached.data().data;
  } catch { /* not saved on this device yet */ }
  try {
    const fresh = await getDocFromServer(ref);
    return fresh.exists() ? fresh.data().data : null;
  } catch {
    try { const old = await getDocFromCache(ref); return old.exists() ? old.data().data : null; } catch { return null; }
  }
}
const isImage = (v) => typeof v === 'string' && /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(v);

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
      if (entry.bgV !== bg.v) {
        entry.bgV = bg.v;
        loadImage(doc(db, 'calendars', id, 'assets', 'background'), bg.v).then((data) => {
          if (subs.get(id) === entry && entry.bgV === bg.v) patch(id, { bg: isImage(data) ? data : null });
        });
      }
    } else if (entry.bgV !== null) { entry.bgV = null; patch(id, { bg: null }); }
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
    (snap) => patch(id, { parties: snap.docs.map((d) => ({ id: d.id, ...d.data() })), partiesLoaded: true }),
    () => patch(id, { partiesLoaded: true }),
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
  const photoVersions = {}; // uid -> version loaded (or loading)
  d.stops.push(onSnapshot(collection(db, ...base, 'members'), (snap) => {
    const list = snap.docs.map((x) => x.data()).sort((a, b) => (a.displayName || '').localeCompare(b.displayName || ''));
    d.members.value = list;
    const present = new Set(list.map((m) => m.uid));
    const next = { ...d.photos.value };
    let changed = false;
    for (const id of Object.keys(next)) if (!present.has(id)) { delete next[id]; delete photoVersions[id]; changed = true; }
    for (const m of list) {
      const v = m.photoV || 0;
      if (photoVersions[m.uid] === v) continue;
      photoVersions[m.uid] = v;
      if (!v) { if (next[m.uid]) { delete next[m.uid]; changed = true; } continue; }
      loadImage(doc(db, ...base, 'photos', m.uid), v).then((data) => {
        if (photoVersions[m.uid] !== v) return;
        const now = { ...d.photos.value };
        if (isImage(data)) now[m.uid] = data; else delete now[m.uid];
        d.photos.value = now;
      });
    }
    if (changed) d.photos.value = next;
  }, () => { if (d.members.value === null) d.members.value = []; }));
  d.stops.push(onSnapshot(collection(db, ...base, 'availability'), (snap) => {
    const out = {};
    snap.forEach((x) => { out[x.id] = x.data(); });
    d.availability.value = out;
  }, () => { if (d.availability.value === null) d.availability.value = {}; }));
  // Parties from the last six months onwards: older ones aren't worth the reads.
  d.stops.push(onSnapshot(query(collection(db, ...base, 'parties'), where('date', '>=', addDays(todayYmd(), -183)), orderBy('date')), (snap) => {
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

// Live data: the list of my calendars (for Home) and the full detail of the one that is open.
import { signal, effect } from '@preact/signals';
import { useEffect, useMemo } from 'preact/hooks';
import {
  doc, collection, onSnapshot, query, where, orderBy, updateDoc, arrayRemove, waitForPendingWrites, getDocFromServer, getDocFromCache,
} from 'firebase/firestore';
import { db } from '../firebase.js';
import { user, profile } from './session.js';
import { addDays, todayYmd, ukTodayYmd } from '../lib/dates.js';
import { toast } from '../ui/kit.jsx';
import { navigate, route } from '../router.js';
import { goneWording, leftElsewhere, resumeDeleteIn } from '../lib/groupGone.js';

/**
 * Groups I've been taken out of (removed by an admin, or deleted by the owner), by id,
 * with their name, so opening an old link says "You're no longer in Skidz" rather than
 * a vague "not in this calendar". Kept on this device only, the last 20. Each is the name,
 * or { n: name, w: 'deleted' } when the group is known to have been deleted by its owner.
 */
const GONE_KEY = 'gt.goneGroups';
function goneList() {
  try { const v = JSON.parse(localStorage.getItem(GONE_KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}
export function goneName(id) {
  const n = goneList()[id];
  return typeof n === 'string' ? n : n && typeof n.n === 'string' ? n.n : '';
}
/**
 * Why it went: 'deleted' (by its owner), 'deleted-mine' (I deleted it, on another device),
 * 'left' (I left it on another device), or '' (removed by an admin, or not sure which).
 */
export function goneWhy(id) { const n = goneList()[id]; return n && typeof n.w === 'string' ? n.w : ''; }
function rememberGone(id, name, why = '') {
  try {
    const clean = String(name).slice(0, 60);
    const all = { ...goneList(), [id]: why ? { n: clean, w: why } : clean };
    const keys = Object.keys(all);
    for (const k of keys.slice(0, Math.max(0, keys.length - 20))) delete all[k];
    localStorage.setItem(GONE_KEY, JSON.stringify(all));
  } catch { /* ignore */ }
}
/** Leaving or deleting a group myself: no "you're no longer in" message for it. */
const leaving = new Set();
export function expectGone(id, on = true) { if (on) leaving.add(id); else leaving.delete(id); }

/**
 * Who ran each of my groups when this phone last saw it, so that when one is handed to me
 * (its owner left, or deleted their account) I'm told once: "Alex handed Alex's Get Together
 * to you." Kept on this device only.
 */
const OWNERS_KEY = 'gt.groupOwners';
function ownersSeen() {
  try { const v = JSON.parse(localStorage.getItem(OWNERS_KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}
function noticeOwner(id, data) {
  const me = myUid();
  if (!me || !data || typeof data.ownerId !== 'string') return;
  const seen = ownersSeen();
  const before = seen[id];
  if (before === data.ownerId) return;
  try {
    const keep = Object.fromEntries(Object.entries({ ...seen, [id]: data.ownerId }).slice(-60));
    localStorage.setItem(OWNERS_KEY, JSON.stringify(keep));
  } catch { /* ignore */ }
  if (!before || before === me || data.ownerId !== me) return;
  handedToMe(id, data, before);
}
async function handedToMe(id, data, fromId) {
  let from = '';
  try {
    const snap = await getDocFromCache(doc(db, 'calendars', id, 'members', fromId));
    if (snap.exists()) from = String(snap.data().displayName || '').split(' ')[0];
  } catch { /* not on this phone */ }
  const name = data.name || 'this group';
  // Still named after the person who ran it ("Alex's Get Together")? Offer to rename it.
  const mine = String((profile.value && profile.value.displayName) || '').split(' ')[0];
  const named = /'s Get Together$/.test(name) && !(mine && name.startsWith(`${mine}'s `));
  toast(`${from ? `${from} handed ${name} to you` : `${name} is yours now`}. You run it${named ? ', and can rename it' : ''}.`, {
    duration: 10000,
    action: named ? { label: 'Rename', run: () => navigate(`/c/${id}?settings=1`) } : null,
  });
}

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
      if (!snap.metadata.fromCache) forget(id, undefined, 'deleted');
      return;
    }
    const data = snap.data();
    if (data.deleting) {
      // Its owner has started deleting it. Members see it as gone straight away. If I'm the
      // owner and it isn't being deleted on this phone right now, it's my other device (or this
      // one, before the app was closed): say so, and finish the job if it has stopped part way.
      if (leaving.has(id)) return;
      if (myUid() && data.ownerId === myUid()) {
        patch(id, { status: 'gone', data });
        goneMine(id, data.name, 'deleted-mine');
        // Not while my other device is still at it, or the two get in each other's way (beta round 5).
        const wait = resumeDeleteIn(data.updatedAt && data.updatedAt.toMillis ? data.updatedAt.toMillis() : 0);
        if (!wait) resumeDelete(id);
        else setTimeout(() => { if (subs.get(id) === entry) resumeDelete(id); }, wait);
      } else forget(id, data.name, 'deleted');
      return;
    }
    noticeOwner(id, data);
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
    entry.refused = true;
    // Either I was removed, or my own join has not reached the server yet.
    if (!entry.retried) {
      entry.retried = true;
      try {
        await waitForPendingWrites(db);
        await getDocFromServer(doc(db, 'calendars', id));
        entry.refused = false;
        if (subs.get(id) === entry) entry.stops.push(listenDoc());
        return;
      } catch (e) { if (e.code !== 'permission-denied') return; }
    }
    // Or I left it on my other device: leaving takes it off my list in the same save, while an
    // admin removing me can't touch my list (beta round 5).
    const name = (calendars.value[id] && calendars.value[id].data && calendars.value[id].data.name) || '';
    if (!leaving.has(id) && await leftOnMyOtherDevice(id)) { goneMine(id, name, 'left'); patch(id, { status: 'gone' }); return; }
    forget(id);
  });

  entry.stops.push(listenDoc());
  // Parties still to come. From the day before the UK date (and the phone's, if that's earlier),
  // so a party that is today in the UK is loaded on a phone that is already on tomorrow, and
  // the screens then judge them by the UK date (src/lib/parties.js).
  const from = addDays([todayYmd(), ukTodayYmd()].sort()[0], -1);
  entry.stops.push(onSnapshot(
    query(collection(db, 'calendars', id, 'parties'), where('date', '>=', from), orderBy('date')),
    (snap) => patch(id, { parties: snap.docs.map((d) => ({ id: d.id, ...d.data() })), partiesLoaded: true }),
    () => patch(id, { partiesLoaded: true }),
  ));
}

function unsubscribe(id, { profileHere = false } = {}) {
  const entry = subs.get(id);
  if (!entry) return;
  // Taken off my list while it was open and fine here, and not by this phone: I left it on my
  // other device (beta round 5). Not when my whole profile has gone, nor while a refusal is
  // being looked into (that works out for itself whether I left or was removed).
  const prev = calendars.value[id];
  if (profileHere && leftElsewhere({ status: prev && prev.status, refused: !!entry.refused, leavingHere: leaving.has(id) })) {
    goneMine(id, (prev.data && prev.data.name) || '', 'left');
  }
  entry.stops.forEach((s) => s());
  if (entry.stopBg) entry.stopBg();
  subs.delete(id);
  const next = { ...calendars.value };
  delete next[id];
  calendars.value = next;
}

const myUid = () => user.value && user.value.uid;
/** A deletion of mine that stopped part way (the app closed, or the signal dropped): finish it. */
const resuming = new Set();
async function resumeDelete(id) {
  if (resuming.has(id) || navigator.onLine === false) return;
  resuming.add(id);
  try {
    const { deleteCalendar } = await import('./calendarOps.js');
    await deleteCalendar(id);
  } catch (err) {
    console.warn('Group deletion not finished yet', err && (err.code || err.message));
  } finally { resuming.delete(id); }
}

/**
 * The calendar has gone, or I am no longer in it: tidy my list. why: 'deleted' when its owner
 * deleted it (then everyone is told that, not that they're no longer in it), otherwise ''.
 */
function forget(id, knownName, why = '') {
  const prev = calendars.value[id];
  const name = (prev && prev.data && prev.data.name) || knownName;
  const byMe = leaving.has(id);
  leaving.delete(id);
  if (!byMe && name && myCalendarIds().includes(id) && !(prev && prev.status === 'gone')) {
    rememberGone(id, name, why);
    toast(goneWording(why, name).toast, { duration: 6000 });
  }
  patch(id, { status: 'gone' });
  // Taken off my list a few seconds later, so my other devices find out for themselves that I
  // was removed (and don't take a list change from this phone for me leaving, beta round 5).
  const u = user.value;
  if (u) setTimeout(() => { if (user.value === u) updateDoc(doc(db, 'users', u.uid), { calendarIds: arrayRemove(id) }).catch(() => {}); }, FORGET_MS);
}
const FORGET_MS = 4000;

/** Is this group off my list on the server? Only asked once the group has refused me. */
async function leftOnMyOtherDevice(id) {
  const u = user.value;
  if (!u) return false;
  try {
    const snap = await getDocFromServer(doc(db, 'users', u.uid));
    return snap.exists() && !(snap.data().calendarIds || []).includes(id);
  } catch { return false; }
}

/**
 * A group of mine went because of something I did on another device (deleted it, or left it):
 * said once, plainly, and if it's open on this phone, back to Home (beta round 5).
 */
const announced = new Set();
function goneMine(id, name, why) {
  if (announced.has(id)) return;
  announced.add(id);
  if (name) rememberGone(id, name, why);
  if (name) toast(goneWording(why, name).toast, { duration: 7000 });
  const r = route.value;
  if (r.params && r.params.calId === id) navigate('/', { replace: true });
}

export function startCalendars() {
  effect(() => {
    // My profile has gone (signing out, or the account deleted elsewhere): not "you left" for each.
    const profileHere = !!(user.value && profile.value);
    const ids = profileHere ? (profile.value.calendarIds || []) : [];
    for (const id of [...subs.keys()]) if (!ids.includes(id)) unsubscribe(id, { profileHere });
    for (const id of ids) if (!subs.has(id)) subscribe(id);
  });
}

export const myCalendarIds = () => (profile.value && profile.value.calendarIds) || [];

/* ---------- The open calendar ---------- */

/*
 * The members, dates and parties of the group on screen. Kept warm for 30 seconds after the
 * last screen lets go, so moving between screens doesn't reload everything.
 *
 * Only started once the group is on my list: before that the rules refuse every listener, and
 * a refused listener never recovers. A detail whose listener fails is never handed out again
 * (beta round 3): it stops, leaves the cache, and the screens holding it are moved to a fresh
 * one once this phone's own writes (a join that is still on its way) have reached the server.
 */
const details = new Map();
/** Bumped when a detail has failed and is worth starting again: the screens then pick up a new one. */
export const detailEpoch = signal(0);
/** calId -> { n, at }: recent failures, so a group that keeps refusing isn't retried for ever. */
const failures = new Map();
const MAX_RETRIES = 3;

function makeDetail() {
  return {
    refs: 0,
    failed: false,
    members: signal(null),      // array once loaded
    photos: signal({}),         // uid -> data URL
    availability: signal(null), // uid -> { days, repeat } once loaded
    parties: signal(null),      // array once loaded
    // Has the server confirmed the parties list (not just the phone's own copy)? A party missing
    // from a list that only came from the phone may simply be too new to be on it (beta round 5).
    partiesSynced: signal(false),
    seenParties: new Set(),     // party ids this list has had: one that goes was really deleted
    stops: [],
  };
}

/** A detail with no listeners, for a group I'm not in (yet): nothing loads, nothing is cached. */
const idle = new Map();
function idleDetail(calId) {
  let d = idle.get(calId);
  if (!d) { d = { ...makeDetail(), idle: true }; idle.set(calId, d); if (idle.size > 20) idle.delete(idle.keys().next().value); }
  return d;
}

/**
 * What to do when one of a detail's listeners fails: 'retry' while the group is still on my
 * list and it hasn't failed MAX_RETRIES times in the last minute, otherwise 'give-up'.
 * Exported for the unit tests.
 */
export function afterDetailFailure(calId, onList, now = Date.now()) {
  const prev = failures.get(calId);
  const n = prev && now - prev.at < 60000 ? prev.n + 1 : 1;
  failures.set(calId, { n, at: now });
  return onList && n <= MAX_RETRIES ? 'retry' : 'give-up';
}

function failDetail(calId, d) {
  if (d.failed) return;
  d.failed = true;
  d.stops.forEach((s) => s());
  d.stops = [];
  if (details.get(calId) === d) details.delete(calId);
  if (afterDetailFailure(calId, myCalendarIds().includes(calId)) === 'retry') {
    // Most often my own join hasn't reached the server yet: wait for it, then start again.
    waitForPendingWrites(db).catch(() => {}).then(() => {
      setTimeout(() => { detailEpoch.value += 1; }, 300 * (failures.get(calId) || { n: 1 }).n);
    });
    return;
  }
  // Still refused (removed, or the group has gone): show what there is rather than a spinner.
  if (d.members.value === null) d.members.value = [];
  if (d.availability.value === null) d.availability.value = {};
  if (d.parties.value === null) d.parties.value = [];
  d.partiesSynced.value = true;
}

/** Exported for the unit tests. */
export function getDetail(calId) {
  let d = details.get(calId);
  if (d && !d.failed) return d;
  d = makeDetail();
  const fail = () => failDetail(calId, d);
  const base = ['calendars', calId];
  const photoVersions = {}; // uid -> version loaded (or loading)
  d.stops.push(onSnapshot(collection(db, ...base, 'members'), (snap) => {
    if (!snap.metadata.fromCache) failures.delete(calId);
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
  }, fail));
  d.stops.push(onSnapshot(collection(db, ...base, 'availability'), (snap) => {
    const out = {};
    snap.forEach((x) => { out[x.id] = x.data(); });
    d.availability.value = out;
  }, fail));
  // Parties from the last six months onwards: older ones aren't worth the reads.
  // With metadata changes, so the moment the server confirms the list is known even when
  // nothing in it changed (partiesSynced); the list itself only changes when a party does.
  d.stops.push(onSnapshot(query(collection(db, ...base, 'parties'), where('date', '>=', addDays(todayYmd(), -183)), orderBy('date')), { includeMetadataChanges: true }, (snap) => {
    if (d.parties.value === null || snap.docChanges().length) {
      d.parties.value = snap.docs.map((x) => ({ id: x.id, ...x.data() }));
      for (const x of snap.docs) d.seenParties.add(x.id);
    }
    d.partiesSynced.value = !snap.metadata.fromCache;
  }, fail));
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

/**
 * Subscribes to everything inside one calendar while the calling screen is shown. Nothing is
 * started until the group is on my list; the moment it is (a join from a party link), or after
 * a failed listener, the screen is handed a fresh detail with no reload.
 */
export function useCalendarDetail(calId) {
  const member = myCalendarIds().includes(calId);
  const epoch = detailEpoch.value;
  const d = useMemo(() => (member ? getDetail(calId) : idleDetail(calId)), [calId, member, epoch]);
  useEffect(() => {
    if (d.idle) return undefined;
    d.refs += 1;
    return () => { d.refs -= 1; if (d.refs <= 0) scheduleClose(calId, d); };
  }, [d]);
  return d;
}

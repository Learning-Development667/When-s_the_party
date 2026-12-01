// Scheduled jobs for The Get Together. Run by .github/workflows/scheduled.yml.
//
//   node scripts/jobs/run.mjs outbox   every 15 minutes: party pushes and vote reminders
//   node scripts/jobs/run.mjs daily    once a day: birthday reminders, 30 day nudges, tidy up, unfinished group deletions
//   node scripts/jobs/run.mjs weekly   once a week: refresh F1 and bank holiday data, sweep up leftovers
//   node scripts/jobs/run.mjs all      everything (handy for a manual run)
//
// This repository is public, so the logs are too: only ever log counts,
// never names, titles, ids or device tokens.

import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { getAuth } from 'firebase-admin/auth';
import * as msg from './messages.mjs';
import { parseF1, parseBankHolidays } from '../../src/lib/overlays.js';
import { createHash } from 'node:crypto';
import { addDays } from '../../src/lib/dates.js';
import { withKnownF1 } from '../../src/lib/f1Known.js';

const DRY = process.env.DRY_RUN === '1';
const VERBOSE = DRY && process.env.VERBOSE === '1';
const HOUR = 3600000;
const DAY = 24 * HOUR;

if (DRY) {
  initializeApp({ projectId: process.env.GCLOUD_PROJECT || 'demo-get-together' });
} else {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) { console.log('FIREBASE_SERVICE_ACCOUNT is not set. Nothing to do. See SETUP.md.'); process.exit(0); }
  let account;
  try { account = JSON.parse(raw); } catch { console.error('FIREBASE_SERVICE_ACCOUNT is not valid JSON. Paste the whole key file. See SETUP.md.'); process.exit(1); }
  initializeApp({ credential: cert(account), projectId: account.project_id });
}
const db = getFirestore();
db.settings({ ignoreUndefinedProperties: true });

/* ---------- Helpers ---------- */

async function loadUsers(uids) {
  const out = [];
  for (let i = 0; i < uids.length; i += 100) {
    const refs = uids.slice(i, i + 100).map((id) => db.doc(`users/${id}`));
    if (!refs.length) continue;
    const snaps = await db.getAll(...refs);
    for (const s of snaps) if (s.exists) out.push({ uid: s.id, ...s.data() });
  }
  return out;
}

async function memberUsers(calId) {
  const members = await db.collection(`calendars/${calId}/members`).select('displayName').get();
  const names = Object.fromEntries(members.docs.map((d) => [d.id, d.get('displayName')]));
  return { users: await loadUsers(members.docs.map((d) => d.id)), names };
}

// Only codes that mean "this device has gone". A badly formed message must never wipe a group's devices.
const DEAD_TOKEN = new Set(['messaging/registration-token-not-registered', 'messaging/invalid-registration-token']);
const short = (text) => createHash('sha256').update(text).digest('hex').slice(0, 20);

/** Sends one notification to a list of people. Returns how many devices accepted it. */
async function push(users, pref, exclude, note) {
  const recipients = msg.recipientsFor(users, pref, exclude);
  const tokens = [];
  const owner = new Map();
  for (const u of users) for (const [key, t] of Object.entries((u && u.fcmTokens) || {})) if (t && t.token) owner.set(t.token, { uid: u.uid, key });
  for (const r of recipients) tokens.push(...r.tokens);
  if (!tokens.length) return 0;
  if (DRY) { if (VERBOSE) console.log('[dry run]', JSON.stringify(note), '->', tokens.length, 'device(s)'); return tokens.length; }

  const data = { title: String(note.title), body: String(note.body), url: String(note.url || '/'), tag: String(note.tag || 'gt') };
  let delivered = 0;
  const dead = [];
  for (let i = 0; i < tokens.length; i += 500) {
    const chunk = tokens.slice(i, i + 500);
    const res = await getMessaging().sendEachForMulticast({
      tokens: chunk,
      // The store apps show this themselves. The web app's service worker reads the same fields.
      notification: { title: data.title, body: data.body },
      data,
      android: { priority: 'high', notification: { tag: data.tag } },
      apns: { payload: { aps: { sound: 'default', 'thread-id': data.tag } } },
      webpush: { headers: { Urgency: 'high', TTL: '86400' } },
    });
    res.responses.forEach((r, n) => {
      if (r.success) delivered += 1;
      else if (r.error && DEAD_TOKEN.has(r.error.code)) dead.push(chunk[n]);
    });
  }
  // Forget devices that have uninstalled or signed out.
  for (const token of dead) {
    const o = owner.get(token);
    if (o) await db.doc(`users/${o.uid}`).update({ [`fcmTokens.${o.key}`]: FieldValue.delete() }).catch(() => {});
  }
  return delivered;
}

/* ---------- Every 15 minutes: party pushes and vote reminders ---------- */

/** Takes a removed (or vanished) member's votes and name off a calendar's parties. */
async function scrubMember(calId, uid) {
  const parties = await db.collection(`calendars/${calId}/parties`).get();
  let changed = 0;
  for (const p of parties.docs) {
    const data = p.data();
    const patch = {};
    if (data.votes && uid in data.votes) patch[`votes.${uid}`] = FieldValue.delete();
    if (data.createdBy === uid) patch.createdBy = null;
    if (data.confirmedBy === uid) patch.confirmedBy = null;
    if (Object.keys(patch).length) { await p.ref.update(patch); changed += 1; }
  }
  return changed;
}

async function handleOutbox(item) {
  const { type, calId, partyId, by } = item;
  const ok = (v) => typeof v === 'string' && v && !v.includes('/');
  if (type === 'member_removed') {
    if (!ok(calId) || !ok(item.uid) || !ok(by)) return 0;
    const calRef = db.doc(`calendars/${calId}`);
    const [bySnap, goneSnap] = await db.getAll(calRef.collection('members').doc(by), calRef.collection('members').doc(item.uid));
    // Only an admin may ask, and only for someone who really has gone.
    if (!bySnap.exists || bySnap.get('role') !== 'admin' || goneSnap.exists) return 0;
    await scrubMember(calId, item.uid);
    return 0;
  }
  if (![calId, partyId, by].every(ok)) return 0;
  const calRef = db.doc(`calendars/${calId}`);
  const partyRef = calRef.collection('parties').doc(partyId);
  const [calSnap, partySnap, bySnap] = await db.getAll(calRef, partyRef, calRef.collection('members').doc(by));
  // The sender must still be a member, and the party must still exist.
  if (!calSnap.exists || !partySnap.exists || !bySnap.exists) return 0;
  const cal = calSnap.data();
  const party = partySnap.data();
  if (!party.voteDeadline || !party.voteDeadline.toMillis) return 0;

  const logRef = db.doc(`notifyLog/${calId}_${partyId}`);
  const log = (await logRef.get()).data() || {};
  const deadlineMs = party.voteDeadline.toMillis();

  // Keep the "voting closes in 24 hours" reminder in step with the deadline.
  const remRef = db.doc(`reminders/${calId}_${partyId}`);
  const dueAt = deadlineMs - DAY;
  // Only written when something has changed, to keep well inside the free daily write allowance.
  if (dueAt > Date.now()) {
    if (log.reminderFor !== deadlineMs && log.reminderSetFor !== deadlineMs) {
      await remRef.set({ calId, partyId, dueAt: Timestamp.fromMillis(dueAt), deadline: party.voteDeadline });
      await logRef.set({ reminderSetFor: deadlineMs, at: FieldValue.serverTimestamp() }, { merge: true });
    }
  } else if (log.reminderSetFor) {
    await remRef.delete();
    await logRef.set({ reminderSetFor: null, at: FieldValue.serverTimestamp() }, { merge: true });
  }

  const url = `/c/${calId}/party/${partyId}`;
  let sent = 0;
  if (type === 'party_nominated' && !log.nominated && party.createdBy === by) {
    const { users } = await memberUsers(calId);
    sent += await push(users, 'partyNew', [by], {
      ...msg.partyNominated({ calName: cal.name, partyTitle: party.title, date: party.date, deadline: msg.londonDate(party.voteDeadline.toDate()), by: bySnap.get('displayName') }),
      url, tag: `party-${partyId}`,
    });
    await logRef.set({ nominated: true, at: FieldValue.serverTimestamp() }, { merge: true });
  }
  if (type === 'party_confirmed' && party.status === 'confirmed') {
    const confirmedMs = party.confirmedAt && party.confirmedAt.toMillis ? party.confirmedAt.toMillis() : 0;
    const times = log.confirmCount || 0;
    // At most three "it's on" pushes per party, however often it is re-opened.
    if (log.confirmedFor !== confirmedMs && times < 3) {
      const { users } = await memberUsers(calId);
      sent += await push(users, 'partyConfirmed', [party.confirmedBy].filter(Boolean), {
        ...msg.partyConfirmed({ calName: cal.name, partyTitle: party.title, date: party.date, time: party.time, place: party.place }),
        url, tag: `party-${partyId}`,
      });
      await logRef.set({ confirmedFor: confirmedMs, confirmCount: times + 1, at: FieldValue.serverTimestamp() }, { merge: true });
    }
  }
  return sent;
}

/** Notifies people about invites sent to them in the app (once each). Logs counts only. */
async function runDirectInvites() {
  const snap = await db.collection('directInvites').where('createdAt', '>', Timestamp.fromMillis(Date.now() - 2 * DAY)).limit(200).get();
  let sent = 0;
  for (const d of snap.docs) {
    const inv = d.data();
    if (inv.notifiedAt) continue;
    try {
      let uid = inv.toUid || null;
      if (!uid && inv.toEmail) {
        // Only a confirmed address counts, matching the security rules.
        const found = await getAuth().getUserByEmail(inv.toEmail).catch(() => null);
        uid = found && found.emailVerified ? found.uid : null;
      }
      if (uid) {
        const users = await loadUsers([uid]);
        sent += await push(users, 'partyNew', [], { ...msg.directInvite({ from: inv.fromName, calName: inv.calName }), url: '/', tag: `invite-${inv.calId}` });
      }
    } catch (err) { console.error('An invite notification failed:', err.code || err.name); }
    await d.ref.update({ notifiedAt: FieldValue.serverTimestamp() }).catch(() => {});
  }
  if (snap.size) console.log(`Invites: ${snap.size} checked, ${sent} notification(s) sent.`);
}

async function runOutbox() {
  await runDirectInvites();
  const snap = await db.collection('outbox').orderBy('at').limit(200).get();
  let sent = 0; let failed = 0;
  for (const d of snap.docs) {
    try { sent += await handleOutbox(d.data()); }
    catch (err) { failed += 1; console.error('An outbox item failed:', err.code || err.name); }
    await d.ref.delete();
  }

  const due = await db.collection('reminders').where('dueAt', '<=', Timestamp.now()).limit(100).get();
  let reminded = 0;
  for (const r of due.docs) {
    try {
      const { calId, partyId, deadline } = r.data();
      const calRef = db.doc(`calendars/${calId}`);
      const [calSnap, partySnap] = await db.getAll(calRef, calRef.collection('parties').doc(partyId));
      if (calSnap.exists && partySnap.exists) {
        const party = partySnap.data();
        const same = party.voteDeadline && deadline && party.voteDeadline.toMillis() === deadline.toMillis();
        if (same && party.voteDeadline.toMillis() > Date.now()) {
          const { users } = await memberUsers(calId);
          const waiting = users.filter((u) => !(party.votes && u.uid in party.votes));
          reminded += await push(waiting, 'voteClosing', [], {
            ...msg.voteClosing({ calName: calSnap.get('name'), partyTitle: party.title, date: party.date }),
            url: `/c/${calId}/party/${partyId}`, tag: `vote-${partyId}`,
          });
          await db.doc(`notifyLog/${calId}_${partyId}`).set({ reminderFor: deadline.toMillis(), at: FieldValue.serverTimestamp() }, { merge: true });
        }
      }
    } catch (err) { failed += 1; console.error('A vote reminder failed:', err.code || err.name); }
    await r.ref.delete();
  }
  console.log(`Outbox: ${snap.size} request(s) handled, ${sent + reminded} push(es) accepted, ${failed} failure(s).`);
}

/* ---------- Daily: birthdays, nudges, tidy up ---------- */

async function runBirthdays() {
  // Normally sent exactly 7 days ahead. If a daily run is ever missed, the
  // next one still catches it (and says how long is left).
  const today = msg.londonToday();
  const dayOf = {};
  for (let n = 7; n >= 1; n--) for (const key of msg.birthdayKeysFor(addDays(today, n))) dayOf[key] = n;
  const snap = await db.collection('users').where('birthdayKey', 'in', Object.keys(dayOf)).get();
  for (const b of snap.docs) {
    const daysAway = dayOf[b.get('birthdayKey')];
    const target = addDays(today, daysAway);
    // The log id is scrambled so it doesn't hold a readable user id.
    const logRef = db.doc(`birthdayLog/${short(`${b.id}_${target}`)}`);
    if ((await logRef.get()).exists) continue;
    const seen = new Set([b.id]);
    for (const calId of (b.get('calendarIds') || []).slice(0, 50)) {
      if (typeof calId !== 'string' || !calId || calId.includes('/')) continue;
      const calRef = db.doc(`calendars/${calId}`);
      const [calSnap, memberSnap] = await db.getAll(calRef, calRef.collection('members').doc(b.id));
      // Only people who really share a calendar with them are told.
      if (!calSnap.exists || !memberSnap.exists) continue;
      const { users } = await memberUsers(calId);
      const fresh = users.filter((u) => !seen.has(u.uid));
      fresh.forEach((u) => seen.add(u.uid));
      await push(fresh, 'birthdays', [], {
        ...msg.birthdaySoon({ name: memberSnap.get('displayName'), date: target, calName: calSnap.get('name'), daysAway }),
        url: `/c/${calId}`, tag: `birthday-${short(b.id)}`,
      });
    }
    await logRef.set({ at: FieldValue.serverTimestamp() });
  }
  // Public logs: say only that it ran. A count on a given day would hint at someone's birthday.
  console.log('Birthdays: checked.');
}

async function runNudges() {
  const cutoff = Timestamp.fromMillis(Date.now() - 30 * DAY);
  const [stale, never] = await Promise.all([
    db.collection('users').where('datesUpdatedAt', '<', cutoff).limit(500).get(),
    db.collection('users').where('datesUpdatedAt', '==', null).limit(500).get(),
  ]);
  const candidates = [...stale.docs, ...never.docs.filter((d) => { const c = d.get('createdAt'); return c && c.toMillis && c.toMillis() < cutoff.toMillis(); })];
  let sent = 0;
  for (const d of candidates) {
    const u = { uid: d.id, ...d.data() };
    const ids = u.calendarIds || [];
    if (!ids.length) continue;
    if (u.lastNudgeAt && u.lastNudgeAt.toMillis && u.lastNudgeAt.toMillis() > cutoff.toMillis()) continue;
    if (!msg.recipientsFor([u], 'nudges').length) continue;
    // The list of calendars is the user's own note. Check real membership
    // before a calendar's name goes anywhere near a notification.
    const mine = [];
    for (const id of ids.slice(0, 20)) {
      if (typeof id !== 'string' || !id || id.includes('/')) continue;
      const calRef = db.doc(`calendars/${id}`);
      const [calSnap, memberSnap] = await db.getAll(calRef, calRef.collection('members').doc(u.uid));
      if (calSnap.exists && memberSnap.exists) mine.push({ id, name: calSnap.get('name') });
      if (mine.length >= 3) break;
    }
    if (!mine.length) continue;
    const calNames = mine.map((c) => c.name);
    const count = await push([u], 'nudges', [], { ...msg.datesNudge({ calNames }), url: mine.length === 1 ? `/c/${mine[0].id}` : '/', tag: 'nudge' });
    if (count) { sent += count; await d.ref.update({ lastNudgeAt: FieldValue.serverTimestamp() }); }
  }
  console.log(`Nudges: ${sent ? 'sent' : 'none needed'}.`);
}

async function deleteQuery(query) {
  const snap = await query.get();
  for (const d of snap.docs) await d.ref.delete();
  return snap.size;
}

async function runTidy() {
  const outbox = await deleteQuery(db.collection('outbox').where('at', '<', Timestamp.fromMillis(Date.now() - 2 * DAY)).limit(300));
  const reminders = await deleteQuery(db.collection('reminders').where('dueAt', '<', Timestamp.fromMillis(Date.now() - 3 * DAY)).limit(300));
  const logs = await deleteQuery(db.collection('notifyLog').where('at', '<', Timestamp.fromMillis(Date.now() - 400 * DAY)).limit(300));
  const birthdays = await deleteQuery(db.collection('birthdayLog').where('at', '<', Timestamp.fromMillis(Date.now() - 21 * DAY)).limit(300));
  const invites = await deleteQuery(db.collection('directInvites').where('createdAt', '<', Timestamp.fromMillis(Date.now() - 30 * DAY)).limit(300));
  console.log(`Tidy: removed ${outbox + reminders + logs + birthdays + invites} old record(s).`);
}

/**
 * A group whose owner started deleting it more than a day ago and never finished (their
 * phone has not been back online since). The app finishes the job itself when it can;
 * this is the safety net, so nothing of a deleted group lingers.
 */
async function runStalledDeletes() {
  const snap = await db.collection('calendars').where('deleting', '==', true).limit(50).get();
  let finished = 0;
  for (const cal of snap.docs) {
    const data = cal.data();
    const since = data.updatedAt && data.updatedAt.toMillis ? data.updatedAt.toMillis() : 0;
    if (Date.now() - since < DAY) continue;
    if (DRY) { finished += 1; continue; }
    if (data.inviteToken) await db.doc(`invites/${data.inviteToken}`).set({ calId: cal.id, revoked: true });
    const people = await db.collection('users').where('calendarIds', 'array-contains', cal.id).select().get();
    for (const u of people.docs) await u.ref.update({ calendarIds: FieldValue.arrayRemove(cal.id) });
    if (data.ownerId && data.ownerSlot) {
      const slot = db.doc(`users/${data.ownerId}/owned/${data.ownerSlot}`);
      const s = await slot.get();
      if (s.exists && s.get('calId') === cal.id) await slot.delete();
    }
    await db.recursiveDelete(cal.ref);
    finished += 1;
  }
  console.log(`Unfinished group deletions: ${finished ? `finished ${finished}` : 'none'}.`);
}

/* ---------- Weekly: refresh F1 and bank holidays ---------- */

async function getJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'the-get-together-jobs', Accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function runWeekly() {
  const today = msg.londonToday();
  const from = addDays(today, -7);
  try {
    const year = Number(today.slice(0, 4));
    const current = await getJson('https://api.jolpi.ca/ergast/f1/current.json');
    const next = await getJson(`https://api.jolpi.ca/ergast/f1/${year + 1}.json`).catch(() => null);
    const seen = new Set();
    // Next season from the live data if it has it, otherwise the announced calendar we know.
    const races = withKnownF1([...parseF1(current), ...parseF1(next)]).filter((r) => r.e >= from && !seen.has(r.e) && seen.add(r.e));
    if (races.length || parseF1(current).length) {
      await db.doc('public/f1').set({ races, updatedAt: FieldValue.serverTimestamp() });
      console.log(`F1: saved ${races.length} upcoming race weekend(s).`);
    } else console.log('F1: nothing returned, kept the existing data.');
  } catch (err) { console.error('F1 refresh failed:', err.message); process.exitCode = 1; }

  try {
    const days = parseBankHolidays(await getJson('https://www.gov.uk/bank-holidays.json')).filter((r) => r.d >= from && r.d <= addDays(today, 800));
    if (days.length) {
      await db.doc('public/bankHolidays').set({ days, updatedAt: FieldValue.serverTimestamp() });
      console.log(`Bank holidays: saved ${days.length} day(s).`);
    } else console.log('Bank holidays: nothing returned, kept the existing data.');
  } catch (err) { console.error('Bank holiday refresh failed:', err.message); process.exitCode = 1; }
}

/* ---------- Weekly: sweep up anything left behind ---------- */

// Privacy safety net. Removes memberships, dates, photos and votes belonging
// to accounts that no longer exist, anything left under a calendar whose main
// document has gone, and owner slots left by deleted accounts.
async function runSweep() {
  let removed = 0;
  const members = await db.collectionGroup('members').select('uid').get();
  const calIds = [...new Set(members.docs.map((d) => d.ref.parent.parent.id))];
  const calExists = {};
  for (let i = 0; i < calIds.length; i += 100) {
    const snaps = await db.getAll(...calIds.slice(i, i + 100).map((id) => db.doc(`calendars/${id}`)));
    snaps.forEach((s) => { calExists[s.id] = s.exists; });
  }
  const uids = [...new Set(members.docs.map((d) => d.id))];
  const userExists = {};
  for (let i = 0; i < uids.length; i += 100) {
    const snaps = await db.getAll(...uids.slice(i, i + 100).map((id) => db.doc(`users/${id}`)));
    snaps.forEach((s) => { userExists[s.id] = s.exists; });
  }
  const deadCalendars = new Set();
  for (const m of members.docs) {
    const calId = m.ref.parent.parent.id;
    if (!calExists[calId]) { deadCalendars.add(calId); continue; }
    if (userExists[m.id]) continue;
    // Never leave a calendar without its owner: those are left for a person to sort out.
    const cal = await db.doc(`calendars/${calId}`).get();
    if (cal.get('ownerId') === m.id) continue;
    await m.ref.delete();
    await db.doc(`calendars/${calId}/availability/${m.id}`).delete();
    await db.doc(`calendars/${calId}/photos/${m.id}`).delete();
    await scrubMember(calId, m.id);
    removed += 1;
  }
  for (const calId of deadCalendars) {
    for (const sub of ['parties', 'availability', 'photos', 'assets', 'members']) {
      removed += await deleteQuery(db.collection(`calendars/${calId}/${sub}`).limit(500));
    }
  }
  const slots = await db.collectionGroup('owned').get();
  for (const slot of slots.docs) {
    const owner = slot.ref.parent.parent.id;
    if (!(owner in userExists)) userExists[owner] = (await db.doc(`users/${owner}`).get()).exists;
    if (!userExists[owner]) { await slot.ref.delete(); removed += 1; }
  }
  console.log(`Sweep: ${removed ? 'tidied up leftovers' : 'nothing to tidy'}.`);
}

/* ---------- Run ---------- */

const TASKS = {
  outbox: [runOutbox],
  daily: [runOutbox, runBirthdays, runNudges, runTidy, runStalledDeletes],
  weekly: [runWeekly, runSweep],
  all: [runOutbox, runBirthdays, runNudges, runTidy, runStalledDeletes, runWeekly, runSweep],
};

const task = process.argv[2] || 'outbox';
if (!TASKS[task]) { console.error(`Unknown task "${task}". Use one of: ${Object.keys(TASKS).join(', ')}.`); process.exit(1); }
for (const step of TASKS[task]) {
  try { await step(); }
  catch (err) { console.error(`${step.name} failed:`, err.code || err.message); process.exitCode = 1; }
}
console.log(`Done: ${task}${DRY ? ' (dry run, nothing was sent)' : ''}.`);

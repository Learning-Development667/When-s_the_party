// Security rules tests. Run with: npm run test:rules (starts the Firestore emulator).
// The headline: someone who is not a member of a calendar can read nothing in it.
import { readFileSync } from 'node:fs';
import { describe, it, beforeAll, beforeEach, afterAll } from 'vitest';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import {
  addDoc,
  doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, collectionGroup, writeBatch, query, where,
  serverTimestamp, Timestamp, deleteField, arrayUnion,
} from 'firebase/firestore';

const TOKEN = 'currentInviteToken123456';
const OLD_TOKEN = 'oldInviteToken1234567890';
let env;

const member = (uid, role = 'member', extra = {}) => ({
  uid, displayName: uid, photoV: 0, birthday: null, role, joinedAt: Timestamp.now(), inviteToken: TOKEN, ...extra,
});
/** A member doc as the app writes it (the join time must be the server's). */
const joining = (uid, role = 'member', extra = {}) => member(uid, role, { joinedAt: serverTimestamp(), ...extra });
const calendar = (ownerId, ownerSlot = '1', extra = {}) => ({
  name: "When's the Party", ownerId, ownerSlot, createdAt: Timestamp.fromMillis(1000), inviteToken: TOKEN, background: { type: 'gradient', id: 'party', v: 0 }, ...extra,
});
const party = (createdBy, extra = {}) => ({
  title: 'Summer bash', date: '2027-06-12', time: '19:00', place: 'The garden', details: 'Bring a bottle',
  voteDeadline: Timestamp.fromMillis(Date.now() + 7 * 86400000), status: 'proposed', createdBy, createdAt: Timestamp.fromMillis(2000),
  confirmedBy: null, confirmedAt: null, votes: {}, ...extra,
});
const userDoc = (name, extra = {}) => ({ displayName: name, birthday: null, calendarIds: [], fcmTokens: {}, ...extra });
/** A party as the app writes it. */
const nominating = (uid, extra = {}) => ({ ...party(uid), createdAt: serverTimestamp(), votes: { [uid]: 'going' }, ...extra });
const PHOTO = 'data:image/webp;base64,AAAA';

const as = (uid) => env.authenticatedContext(uid).firestore();
const anon = () => env.unauthenticatedContext().firestore();

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-get-together',
    firestore: { rules: readFileSync('firestore.rules', 'utf8') },
  });
});
afterAll(async () => { await env.cleanup(); });

// World: alice owns cal1 (admin), bob is a member, dave is a second admin.
// carol is signed in but not a member. cal2 belongs to carol alone.
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const b = writeBatch(db);
    b.set(doc(db, 'users/alice'), userDoc('Alice', { calendarIds: ['cal1'] }));
    b.set(doc(db, 'users/alice/private/photo'), { data: PHOTO });
    b.set(doc(db, 'users/alice/private/availability'), { days: { '2027-06-12': 'b' }, repeat: {} });
    b.set(doc(db, 'users/alice/owned/1'), { calId: 'cal1' });
    b.set(doc(db, 'users/bob'), userDoc('Bob', { calendarIds: ['cal1'] }));
    b.set(doc(db, 'users/carol'), userDoc('Carol', { calendarIds: ['cal2'] }));
    b.set(doc(db, 'users/carol/owned/1'), { calId: 'cal2' });
    b.set(doc(db, 'users/dave'), userDoc('Dave', { calendarIds: ['cal1'] }));
    b.set(doc(db, 'users/erin'), userDoc('Erin'));
    b.set(doc(db, 'calendars/cal1'), calendar('alice'));
    b.set(doc(db, 'calendars/cal1/members/alice'), member('alice', 'admin'));
    b.set(doc(db, 'calendars/cal1/members/bob'), member('bob'));
    b.set(doc(db, 'calendars/cal1/members/dave'), member('dave', 'admin'));
    b.set(doc(db, 'calendars/cal1/photos/alice'), { data: PHOTO });
    b.set(doc(db, 'calendars/cal1/availability/alice'), { days: { '2027-06-12': 'b' }, repeat: { 2: 'b' } });
    b.set(doc(db, 'calendars/cal1/availability/bob'), { days: {}, repeat: {} });
    b.set(doc(db, 'calendars/cal1/assets/background'), { data: PHOTO });
    b.set(doc(db, 'calendars/cal1/parties/p1'), party('bob', { votes: { bob: 'going' } }));
    b.set(doc(db, 'calendars/cal1/parties/closed'), party('bob', { voteDeadline: Timestamp.fromMillis(Date.now() - 1000), votes: { bob: 'going' } }));
    b.set(doc(db, `invites/${TOKEN}`), { calId: 'cal1', calName: "When's the Party", createdAt: Timestamp.now() });
    b.set(doc(db, 'calendars/cal2'), calendar('carol', '1', { name: 'Carol only', inviteToken: 'carolsInviteToken1234567' }));
    b.set(doc(db, 'calendars/cal2/members/carol'), member('carol', 'admin'));
    b.set(doc(db, 'outbox/cal1_p1_party_nominated'), { type: 'party_nominated', calId: 'cal1', partyId: 'p1', by: 'bob', at: Timestamp.now() });
    b.set(doc(db, `invites/${OLD_TOKEN}`), { calId: 'cal1', revoked: true });
    b.set(doc(db, 'public/f1'), { races: [] });
    b.set(doc(db, 'reminders/r1'), { calId: 'cal1' });
    await b.commit();
  });
});

describe('a non-member can read nothing in a calendar', () => {
  for (const [who, getDb] of [['signed in non-member', () => as('carol')], ['signed out visitor', anon]]) {
    it(`${who}: cannot read the calendar itself`, async () => {
      await assertFails(getDoc(doc(getDb(), 'calendars/cal1')));
    });
    it(`${who}: cannot list calendars`, async () => {
      await assertFails(getDocs(collection(getDb(), 'calendars')));
      await assertFails(getDocs(query(collection(getDb(), 'calendars'), where('ownerId', '==', 'alice'))));
    });
    for (const sub of ['members', 'photos', 'availability', 'assets', 'parties']) {
      it(`${who}: cannot list ${sub}`, async () => {
        await assertFails(getDocs(collection(getDb(), `calendars/cal1/${sub}`)));
      });
    }
    it(`${who}: cannot fetch single documents`, async () => {
      const db = getDb();
      await assertFails(getDoc(doc(db, 'calendars/cal1/members/alice')));
      await assertFails(getDoc(doc(db, 'calendars/cal1/photos/alice')));
      await assertFails(getDoc(doc(db, 'calendars/cal1/availability/alice')));
      await assertFails(getDoc(doc(db, 'calendars/cal1/assets/background')));
      await assertFails(getDoc(doc(db, 'calendars/cal1/parties/p1')));
    });
    it(`${who}: cannot use collection group queries to peek`, async () => {
      const db = getDb();
      await assertFails(getDocs(collectionGroup(db, 'members')));
      await assertFails(getDocs(collectionGroup(db, 'availability')));
      await assertFails(getDocs(collectionGroup(db, 'parties')));
      await assertFails(getDocs(collectionGroup(db, 'photos')));
      await assertFails(getDocs(query(collectionGroup(db, 'members'), where('uid', '==', 'alice'))));
    });
    it(`${who}: cannot read other people's accounts`, async () => {
      const db = getDb();
      await assertFails(getDoc(doc(db, 'users/alice')));
      await assertFails(getDocs(collection(db, 'users')));
      await assertFails(getDoc(doc(db, 'users/alice/private/photo')));
      await assertFails(getDoc(doc(db, 'users/alice/private/availability')));
      await assertFails(getDoc(doc(db, 'users/alice/private/imported')));
      await assertFails(getDoc(doc(db, 'users/alice/owned/1')));
    });
    it(`${who}: cannot list invites or read the outbox or server collections`, async () => {
      const db = getDb();
      await assertFails(getDocs(collection(db, 'invites')));
      await assertFails(getDoc(doc(db, 'outbox/cal1_p1_party_nominated')));
      await assertFails(getDocs(collection(db, 'outbox')));
      await assertFails(getDoc(doc(db, 'reminders/r1')));
      await assertFails(getDoc(doc(db, 'notifyLog/x')));
    });
    it(`${who}: cannot write anything into the calendar`, async () => {
      const db = getDb();
      await assertFails(updateDoc(doc(db, 'calendars/cal1'), { name: 'Hacked' }));
      await assertFails(deleteDoc(doc(db, 'calendars/cal1')));
      await assertFails(setDoc(doc(db, 'calendars/cal1/availability/carol'), { days: {}, repeat: {} }));
      await assertFails(setDoc(doc(db, 'calendars/cal1/photos/carol'), { data: PHOTO }));
      await assertFails(setDoc(doc(db, 'calendars/cal1/parties/x'), nominating('carol')));
      await assertFails(updateDoc(doc(db, 'calendars/cal1/parties/p1'), { 'votes.carol': 'going' }));
      await assertFails(deleteDoc(doc(db, 'calendars/cal1/members/bob')));
      await assertFails(setDoc(doc(db, 'calendars/cal1/assets/background'), { data: PHOTO }));
      await assertFails(deleteDoc(doc(db, `invites/${TOKEN}`)));
      await assertFails(setDoc(doc(db, `invites/${TOKEN}`), { calId: 'cal1', revoked: true }));
    });
  }

  it('a signed out visitor can fetch an invite only by its exact token, and never list or change one', async () => {
    // So the sign in page can say an old link has expired before anyone signs up.
    await assertSucceeds(getDoc(doc(anon(), `invites/${TOKEN}`)));
    await assertSucceeds(getDoc(doc(anon(), `invites/${OLD_TOKEN}`)));
    await assertFails(getDocs(collection(anon(), 'invites')));
    await assertFails(setDoc(doc(anon(), `invites/${TOKEN}`), { calId: 'cal1', revoked: true }));
    await assertFails(setDoc(doc(anon(), 'invites/someBrandNewToken1234567'), { calId: 'cal1', calName: 'x', createdAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(anon(), `invites/${TOKEN}`)));
    // The invite never opens the calendar itself.
    await assertFails(getDoc(doc(anon(), 'calendars/cal1')));
  });
  it('a non-member cannot ask for notifications to be sent to a calendar', async () => {
    await assertFails(setDoc(doc(as('carol'), 'outbox/cal1_p1_party_nominated'), { type: 'party_nominated', calId: 'cal1', partyId: 'p1', by: 'carol', at: serverTimestamp() }));
    await assertFails(setDoc(doc(as('carol'), 'outbox/cal1_bob_member_removed'), { type: 'member_removed', calId: 'cal1', uid: 'bob', by: 'carol', at: serverTimestamp() }));
  });
});

describe('members', () => {
  it('can read everything in their own calendar', async () => {
    const db = as('bob');
    await assertSucceeds(getDoc(doc(db, 'calendars/cal1')));
    await assertSucceeds(getDocs(collection(db, 'calendars/cal1/members')));
    await assertSucceeds(getDocs(collection(db, 'calendars/cal1/photos')));
    await assertSucceeds(getDocs(collection(db, 'calendars/cal1/availability')));
    await assertSucceeds(getDoc(doc(db, 'calendars/cal1/assets/background')));
    await assertSucceeds(getDocs(collection(db, 'calendars/cal1/parties')));
  });
  it('cannot read a calendar they are not in', async () => {
    await assertFails(getDoc(doc(as('bob'), 'calendars/cal2')));
    await assertFails(getDocs(collection(as('bob'), 'calendars/cal2/members')));
  });
  it('can read and write only their own account', async () => {
    const db = as('bob');
    await assertSucceeds(getDoc(doc(db, 'users/bob')));
    await assertSucceeds(updateDoc(doc(db, 'users/bob'), { displayName: 'Bobby' }));
    await assertFails(updateDoc(doc(db, 'users/alice'), { displayName: 'Hacked' }));
    await assertSucceeds(setDoc(doc(db, 'users/bob/private/photo'), { data: PHOTO }));
    await assertFails(setDoc(doc(db, 'users/alice/private/photo'), { data: PHOTO }));
  });
  it('cannot store a birthday with a year', async () => {
    const db = as('bob');
    await assertSucceeds(updateDoc(doc(db, 'users/bob'), { birthday: { d: 14, m: 6 }, birthdayKey: '06-14' }));
    await assertFails(updateDoc(doc(db, 'users/bob'), { birthday: { d: 14, m: 6, y: 1990 }, birthdayKey: '06-14' }));
    await assertFails(updateDoc(doc(db, 'users/bob'), { birthday: { d: 40, m: 6 }, birthdayKey: '06-40' }));
    // The search key the reminder job uses can't be pointed at a different day.
    await assertFails(updateDoc(doc(db, 'users/bob'), { birthdayKey: '12-25' }));
    await assertFails(updateDoc(doc(db, 'users/bob'), { birthday: null }));
    await assertSucceeds(updateDoc(doc(db, 'users/bob'), { birthday: null, birthdayKey: null }));
    await assertSucceeds(updateDoc(doc(db, 'calendars/cal1/members/bob'), { birthday: { d: 14, m: 6 } }));
    await assertFails(updateDoc(doc(db, 'calendars/cal1/members/bob'), { birthday: { d: 14, m: 6, year: 1990 } }));
  });
  it('can update their own profile copy but not their role', async () => {
    const db = as('bob');
    await assertSucceeds(updateDoc(doc(db, 'calendars/cal1/members/bob'), { displayName: 'Bobby', photoV: 5 }));
    await assertFails(updateDoc(doc(db, 'calendars/cal1/members/bob'), { role: 'admin' }));
    await assertFails(updateDoc(doc(db, 'calendars/cal1/members/alice'), { displayName: 'Hacked' }));
  });
  it('cannot do admin jobs', async () => {
    const db = as('bob');
    await assertFails(updateDoc(doc(db, 'calendars/cal1'), { name: 'Renamed' }));
    await assertFails(updateDoc(doc(db, 'calendars/cal1'), { inviteToken: 'brandNewInviteToken123456' }));
    await assertFails(setDoc(doc(db, 'calendars/cal1/assets/background'), { data: PHOTO }));
    await assertFails(deleteDoc(doc(db, 'calendars/cal1/members/dave')));
    await assertFails(updateDoc(doc(db, 'calendars/cal1/members/dave'), { role: 'member' }));
    await assertFails(deleteDoc(doc(db, 'calendars/cal1')));
    await assertFails(updateDoc(doc(db, `invites/${TOKEN}`), { calId: 'cal1', revoked: true }));
    await assertFails(deleteDoc(doc(db, 'calendars/cal1/availability/alice')));
    await assertFails(deleteDoc(doc(db, 'calendars/cal1/photos/alice')));
  });
  it('can leave', async () => {
    const db = as('bob');
    const b = writeBatch(db);
    b.delete(doc(db, 'calendars/cal1/members/bob'));
    b.delete(doc(db, 'calendars/cal1/availability/bob'));
    b.delete(doc(db, 'calendars/cal1/photos/bob'));
    await assertSucceeds(b.commit());
    await assertFails(getDoc(doc(db, 'calendars/cal1')));
  });
});

describe('availability', () => {
  it('members can save only their own dates', async () => {
    const db = as('bob');
    await assertSucceeds(setDoc(doc(db, 'calendars/cal1/availability/bob'), { days: { '2027-01-01': 'b' }, repeat: { 2: 'm' }, updatedAt: serverTimestamp() }));
    await assertFails(setDoc(doc(db, 'calendars/cal1/availability/alice'), { days: {}, repeat: {} }));
  });
  it('saves only what changed, so two phones can mark dates at once', async () => {
    const db = as('alice');
    const ref = doc(db, 'calendars/cal1/availability/alice');
    // Phone A marks one day and phone B another: both are kept.
    await assertSucceeds(setDoc(ref, { days: { '2027-06-14': 'b' }, updatedAt: serverTimestamp() }, { mergeFields: ['days.2027-06-14', 'updatedAt'] }));
    await assertSucceeds(setDoc(ref, { days: { '2027-06-15': 'm' }, repeat: { 3: 'e' } }, { mergeFields: ['days.2027-06-15', 'repeat.3'] }));
    await assertSucceeds(setDoc(ref, { days: { '2027-06-12': deleteField() } }, { mergeFields: ['days.2027-06-12'] }));
    await assertSucceeds(setDoc(ref, { cycle: { 2: { s: 'b', on: 1, off: 1, from: '2026-12-01' } }, mode: 'free' }, { mergeFields: ['cycle.2', 'mode'] }));
    // Party days are folded into days: a group copy never carries the party layer itself.
    await assertFails(setDoc(ref, { auto: { '2027-06-20': 'b' } }, { mergeFields: ['auto'] }));
    await assertSucceeds(setDoc(ref, { days: { '2027-06-20': 'b' }, auto: deleteField() }, { mergeFields: ['days.2027-06-20', 'auto'] }));
    const after = (await getDoc(ref)).data();
    if (after.days['2027-06-12'] || after.days['2027-06-14'] !== 'b' || after.days['2027-06-15'] !== 'm' || after.repeat['2'] !== 'b' || after.repeat['3'] !== 'e') {
      throw new Error(`unexpected merge result ${JSON.stringify(after)}`);
    }
    // The result is checked, so a change still can't carry a reason or free text.
    await assertFails(setDoc(ref, { days: { '2027-06-16': 'Dentist' } }, { mergeFields: ['days.2027-06-16'] }));
    await assertFails(setDoc(ref, { reason: 'Dentist' }, { mergeFields: ['reason'] }));
    await assertFails(setDoc(ref, { cycle: { 2: { s: 'b', on: 1, off: 1, from: '2026-12-01', why: 'Pub quiz' } } }, { mergeFields: ['cycle.2'] }));
    await assertFails(updateDoc(ref, { 'days.Dentist': 'b' }));
    // A first change can create the document (days and repeat are optional).
    await assertSucceeds(setDoc(doc(as('bob'), 'users/bob/private/availability'), { days: { '2027-01-01': 'b' } }, { mergeFields: ['days.2027-01-01'] }));
    await assertFails(setDoc(doc(as('bob'), 'users/bob/private/availability'), { repeat: { 9: 'b' } }, { mergeFields: ['repeat.9'] }));
  });
  it('there is nowhere to store a reason', async () => {
    const db = as('bob');
    await assertFails(setDoc(doc(db, 'calendars/cal1/availability/bob'), { days: {}, repeat: {}, reason: 'Dentist' }));
    await assertFails(setDoc(doc(db, 'calendars/cal1/availability/bob'), { days: {}, repeat: {}, notes: { '2027-01-01': 'Dentist' } }));
    await assertFails(setDoc(doc(db, 'users/bob/private/availability'), { days: {}, repeat: {}, reason: 'Dentist' }));
    // A status can't be swapped for free text, and neither can a date.
    await assertFails(setDoc(doc(db, 'calendars/cal1/availability/bob'), { days: { '2027-01-01': 'Dentist at 3pm' }, repeat: {} }));
    await assertFails(setDoc(doc(db, 'calendars/cal1/availability/bob'), { days: { 'Dentist at 3pm': 'b' }, repeat: {} }));
    await assertFails(setDoc(doc(db, 'calendars/cal1/availability/bob'), { days: { '2027-01-01-dentist': 'b' }, repeat: {} }));
    await assertFails(setDoc(doc(db, 'calendars/cal1/availability/bob'), { days: {}, repeat: { 2: 'Football' } }));
    await assertFails(setDoc(doc(db, 'calendars/cal1/availability/bob'), { days: {}, repeat: {}, updatedAt: 'x'.repeat(5000) }));
    await assertFails(setDoc(doc(db, 'users/bob/private/availability'), { days: { '2027-01-01': 'Dentist' }, repeat: {} }));
    await assertSucceeds(setDoc(doc(db, 'users/bob/private/availability'), { days: { '2027-01-01': 'b', '2027-01-02': 'f' }, repeat: { 0: 'e' }, updatedAt: serverTimestamp() }));
  });
  it('can say "I mark my free days", and nothing else', async () => {
    const db = as('bob');
    await assertSucceeds(setDoc(doc(db, 'calendars/cal1/availability/bob'), { days: { '2027-01-01': 'f' }, repeat: { 5: 'f' }, mode: 'free' }));
    await assertSucceeds(setDoc(doc(db, 'users/bob/private/availability'), { days: {}, repeat: {}, mode: 'busy' }));
    await assertFails(setDoc(doc(db, 'calendars/cal1/availability/bob'), { days: {}, repeat: {}, mode: 'Off to Spain' }));
    await assertFails(setDoc(doc(db, 'calendars/cal1/availability/bob'), { days: {}, repeat: {}, mode: true }));
  });
  it('can say how far ahead they have checked, as a year and month only (beta rounds 4 and 5)', async () => {
    const db = as('bob');
    const copy = doc(db, 'calendars/cal1/availability/bob');
    await assertSucceeds(setDoc(copy, { days: { '2027-01-01': 'b' }, repeat: {}, thru: '2027-03' }));
    await assertSucceeds(setDoc(doc(db, 'users/bob/private/availability'), { thru: '2027-04' }, { mergeFields: ['thru'] }));
    await assertSucceeds(setDoc(copy, { thru: '2027-04' }, { mergeFields: ['thru'] }));
    await assertSucceeds(setDoc(copy, { thru: deleteField() }, { mergeFields: ['thru'] }));
    await assertFails(setDoc(copy, { thru: '2027-03 at Gran\'s' }, { mergeFields: ['thru'] }));
    await assertFails(setDoc(copy, { thru: '2027-13' }, { mergeFields: ['thru'] }));
    await assertFails(setDoc(copy, { thru: '2027-03-31' }, { mergeFields: ['thru'] }));
    await assertFails(setDoc(copy, { thru: 202703 }, { mergeFields: ['thru'] }));
    await assertFails(setDoc(doc(db, 'calendars/cal1/availability/alice'), { thru: '2027-03' }, { mergeFields: ['thru'] }));
  });
  it('half days are a status letter too', async () => {
    const db = as('bob');
    await assertSucceeds(setDoc(doc(db, 'calendars/cal1/availability/bob'), { days: { '2027-01-01': 'a', '2027-01-02': 'e' }, repeat: { 3: 'a' }, cycle: { 2: { s: 'a', on: 1, off: 1, from: '2026-12-01' } } }));
    await assertFails(setDoc(doc(db, 'calendars/cal1/availability/bob'), { days: { '2027-01-01': 'am' }, repeat: {} }));
  });
  it('a repeating cycle is only a status, two week counts and a start date', async () => {
    const db = as('bob');
    await assertSucceeds(setDoc(doc(db, 'calendars/cal1/availability/bob'), { days: {}, repeat: {}, cycle: { 2: { s: 'e', on: 3, off: 1, from: '2026-12-01' } } }));
    await assertFails(setDoc(doc(db, 'calendars/cal1/availability/bob'), { days: {}, repeat: {}, cycle: { 2: { s: 'e', on: 3, off: 1, from: '2026-12-01', why: 'Pub quiz' } } }));
    await assertFails(setDoc(doc(db, 'calendars/cal1/availability/bob'), { days: {}, repeat: {}, cycle: { 2: { s: 'Pub quiz', on: 3, off: 1, from: '2026-12-01' } } }));
    await assertFails(setDoc(doc(db, 'calendars/cal1/availability/bob'), { days: {}, repeat: {}, cycle: { 2: { s: 'e', on: 50, off: 1, from: '2026-12-01' } } }));
    await assertFails(setDoc(doc(db, 'calendars/cal1/availability/bob'), { days: {}, repeat: {}, cycle: { 9: { s: 'e', on: 3, off: 1, from: '2026-12-01' } } }));
  });
  it('a pattern carried over a switch of marking way says what its off weeks are, as a status letter only', async () => {
    const db = as('bob');
    await assertSucceeds(setDoc(doc(db, 'calendars/cal1/availability/bob'), { days: {}, repeat: {}, mode: 'free', cycle: { 1: { s: 'b', on: 3, off: 1, from: '2026-11-30', o: 'f' } } }));
    await assertSucceeds(setDoc(doc(db, 'users/bob/private/availability'), { cycle: { 1: { s: 'f', on: 1, off: 3, from: '2026-11-30', until: '2027-03-01', o: 'b' } } }, { mergeFields: ['cycle.1'] }));
    await assertFails(setDoc(doc(db, 'calendars/cal1/availability/bob'), { days: {}, repeat: {}, cycle: { 1: { s: 'b', on: 3, off: 1, from: '2026-11-30', o: 'Night shift' } } }));
    await assertFails(setDoc(doc(db, 'calendars/cal1/availability/bob'), { days: {}, repeat: {}, cycle: { 1: { s: 'b', on: 3, off: 1, from: '2026-11-30', o: 1 } } }));
  });
  it('my record of imported days is mine alone, and only dates with a status letter', async () => {
    const mine = doc(as('bob'), 'users/bob/private/imported');
    await assertSucceeds(setDoc(mine, { days: { '2027-01-08': 'b', '2027-01-09': 'm' } }));
    await assertSucceeds(getDoc(mine));
    await assertSucceeds(setDoc(mine, { days: {} }));
    // Capitals are days I said no to (beta round 4).
    await assertSucceeds(setDoc(mine, { days: { '2027-01-08': 'b', '2027-01-15': 'B', '2027-01-16': 'E' } }));
    await assertFails(setDoc(mine, { days: { '2027-01-08': 'X' } }));
    await assertFails(setDoc(mine, { days: { '2027-01-08': 'F' } }));
    await assertFails(setDoc(mine, { days: { '2027-01-08': 'Edinburgh' } }));
    await assertFails(setDoc(mine, { days: { '2027-01-08': 'b' }, titles: { '2027-01-08': 'Edinburgh' } }));
    await assertFails(setDoc(mine, { days: { Edinburgh: 'b' } }));
    await assertFails(getDoc(doc(as('carol'), 'users/bob/private/imported')));
    await assertFails(setDoc(doc(as('carol'), 'users/bob/private/imported'), { days: {} }));
    await assertFails(setDoc(doc(as('bob'), 'users/bob/private/somethingElse'), { days: {} }));
    await assertSucceeds(deleteDoc(mine));
  });
  it('a repeating pattern can have an end date, and nothing else is added', async () => {
    const db = as('bob');
    await assertSucceeds(setDoc(doc(db, 'calendars/cal1/availability/bob'), { days: {}, repeat: {}, cycle: { 2: { s: 'b', on: 1, off: 0, from: '2026-12-01', until: '2027-03-30' } } }));
    await assertSucceeds(setDoc(doc(db, 'calendars/cal1/availability/bob'), { days: {}, repeat: {}, cycle: { 2: { s: 'e', on: 3, off: 1, from: '2026-12-01', until: '2027-03-30' } } }));
    await assertFails(setDoc(doc(db, 'calendars/cal1/availability/bob'), { days: {}, repeat: {}, cycle: { 2: { s: 'b', on: 1, off: 0, from: '2026-12-01', until: 'Easter' } } }));
    // An end date before the start isn't checked here any more (beta round 4: it cost too much
    // of the rules' allowance). The app reads such a pattern as having no end date.
    await assertFails(setDoc(doc(db, 'calendars/cal1/availability/bob'), { days: {}, repeat: {}, cycle: { 2: { s: 'b', on: 1, off: 0, from: '2026-12-01', until: 20270330 } } }));
    await assertFails(setDoc(doc(db, 'calendars/cal1/availability/bob'), { days: {}, repeat: {}, cycle: { 2: { s: 'b', on: 1, off: -1, from: '2026-12-01' } } }));
  });
  it('the "at a party" layer is a status letter too, never the party itself, and only in my private copy', async () => {
    const db = as('bob');
    const master = doc(db, 'users/bob/private/availability');
    await assertSucceeds(setDoc(master, { days: {}, repeat: {}, auto: { '2027-06-12': 'b', '2027-06-13': 'm' } }));
    await assertFails(setDoc(master, { days: {}, repeat: {}, auto: { '2027-06-12': 'Summer bash at the garden' } }));
    await assertFails(setDoc(master, { days: {}, repeat: {}, auto: { 'Summer bash': 'b' } }));
    await assertFails(setDoc(master, { days: {}, repeat: {}, auto: { '2027-06-12': 'e' } }));
    await assertFails(setDoc(master, { days: {}, repeat: {}, auto: 'cal2/p9' }));
  });
  it("a group's copy can't mark a day as a party day (beta round 2): party days are plain marks there", async () => {
    const db = as('bob');
    const copy = doc(db, 'calendars/cal1/availability/bob');
    await assertFails(setDoc(copy, { days: {}, repeat: {}, auto: { '2027-06-12': 'b' } }));
    await assertFails(setDoc(copy, { auto: { '2027-06-13': 'm' } }, { mergeFields: ['auto'] }));
    await assertSucceeds(setDoc(copy, { days: { '2027-06-12': 'b', '2027-06-13': 'm' }, repeat: {} }));
    // Older versions sent an empty layer when joining: still fine.
    await assertSucceeds(setDoc(copy, { days: {}, repeat: {}, auto: {} }));
    // A copy saved before this change still has the layer: any save has to take it away.
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'calendars/cal1/availability/bob'), { days: {}, repeat: {}, auto: { '2027-06-12': 'b' } });
    });
    await assertFails(setDoc(copy, { days: { '2027-06-14': 'b' } }, { mergeFields: ['days.2027-06-14'] }));
    await assertSucceeds(setDoc(copy, { days: { '2027-06-12': 'b', '2027-06-14': 'b' }, auto: deleteField() }, { mergeFields: ['days.2027-06-12', 'days.2027-06-14', 'auto'] }));
  });
});

// Rules may only evaluate 1,000 expressions per write. A shift worker with a pattern on all seven
// days was refused (beta round 4), so the biggest writes the app really makes are tried here.
describe('the biggest real writes fit within the rules\' limits (beta round 4)', () => {
  const ymd = (i) => new Date(Date.UTC(2026, 11, 1) + i * 86400000).toISOString().slice(0, 10);
  const fullDays = () => Object.fromEntries(Array.from({ length: 420 }, (_, i) => [ymd(i), 'bmeaf'[i % 5]]));
  const fullAuto = () => Object.fromEntries(Array.from({ length: 60 }, (_, i) => [ymd(i + 30), i % 2 ? 'b' : 'm']));
  // A pattern on every weekday, each with an end date and its off weeks spelled out, the
  // biggest numbers allowed, and every weekday repeating too.
  const fullCycles = () => Object.fromEntries(Array.from({ length: 7 }, (_, i) => [String(i), { s: 'f', on: 12, off: 12, from: ymd(i), until: '2027-11-30', o: 'b' }]));
  const fullRepeat = { 0: 'b', 1: 'm', 2: 'e', 3: 'a', 4: 'f', 5: 'b', 6: 'm' };
  const fullDates = (extra = {}) => ({ days: fullDays(), repeat: fullRepeat, cycle: fullCycles(), mode: 'free', updatedAt: serverTimestamp(), ...extra });

  it('my own copy, with every day, pattern and party day there can be', async () => {
    const db = as('bob');
    const b = writeBatch(db);
    b.set(doc(db, 'users/bob/private/availability'), fullDates({ auto: fullAuto() }));
    b.update(doc(db, 'users/bob'), { datesUpdatedAt: serverTimestamp() });
    await assertSucceeds(b.commit());
    // A change to one pattern still checks the whole result, and still fits.
    await assertSucceeds(setDoc(doc(db, 'users/bob/private/availability'), { cycle: { 3: { s: 'e', on: 3, off: 1, from: '2026-12-03', until: '2027-02-04', o: 'f' } } }, { mergeFields: ['cycle.3'] }));
  });
  it("a group's copy, saved, and sent whole when joining", async () => {
    await assertSucceeds(setDoc(doc(as('bob'), 'calendars/cal1/availability/bob'), fullDates()));
    await assertSucceeds(setDoc(doc(as('bob'), 'calendars/cal1/availability/bob'), { cycle: { 3: { s: 'b', on: 1, off: 2, from: '2026-12-03', until: '2027-02-04', o: 'm' } } }, { mergeFields: ['cycle.3'] }));
    const db = as('erin');
    const b = writeBatch(db);
    b.set(doc(db, 'calendars/cal1/members/erin'), joining('erin', 'member', { birthday: { d: 14, m: 6 } }));
    b.set(doc(db, 'calendars/cal1/availability/erin'), fullDates());
    b.set(doc(db, 'calendars/cal1/photos/erin'), { data: PHOTO, v: 1 });
    b.update(doc(db, 'users/erin'), { calendarIds: arrayUnion('cal1') });
    await assertSucceeds(b.commit());
  });
  it('the patterns are still checked: nothing but a letter, two week counts and dates gets in', async () => {
    const db = as('bob');
    const ref = doc(db, 'users/bob/private/availability');
    const ok = { s: 'b', on: 3, off: 1, from: '2026-12-01', until: '2027-03-30', o: 'f' };
    await assertSucceeds(setDoc(ref, { cycle: { 2: ok } }, { mergeFields: ['cycle.2'] }));
    const bad = [
      { s: 'bb' }, { s: '' }, { s: 'x' }, { s: 1 }, { o: 'bf' }, { o: 'Night shift' }, { o: true }, { o: 'b|' },
      { on: 0 }, { on: 13 }, { on: 3.5 }, { on: '3' }, { on: -1 }, { off: 13 }, { off: -1 }, { off: -90 }, { off: '1' }, { off: 1.5 },
      { from: '2026-1-01' }, { from: '2026-12-01|' }, { from: 20261201 }, { from: 'Dentist at 3' },
      { until: '2027-03-30x' }, { until: 'Easter' }, { until: null }, { why: 'Pub quiz' },
    ];
    for (const change of bad) {
      await assertFails(setDoc(ref, { cycle: { 2: { ...ok, ...change } } }, { mergeFields: ['cycle.2'] }));
    }
    // Each part is required.
    for (const key of ['s', 'on', 'off', 'from']) {
      const c = { ...ok }; delete c[key];
      await assertFails(setDoc(ref, { cycle: { 2: c } }, { mergeFields: ['cycle.2'] }));
    }
  });
  it('a party with 30 replies: voting, moving and confirming', async () => {
    const votes = Object.fromEntries(Array.from({ length: 29 }, (_, i) => [`friend${i}`, ['going', 'maybe', 'cant'][i % 3]]));
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'calendars/cal1/parties/big'), party('bob', { votes: { ...votes, bob: 'going' }, details: 'x'.repeat(2000) }));
    });
    const ref = (uid) => doc(as(uid), 'calendars/cal1/parties/big');
    await assertSucceeds(updateDoc(ref('alice'), { 'votes.alice': 'maybe', date: '2027-06-12' }));
    await assertSucceeds(updateDoc(ref('dave'), { status: 'confirmed', confirmedBy: 'dave', confirmedAt: serverTimestamp(), date: '2027-06-12' }));
    await assertSucceeds(updateDoc(ref('bob'), { date: '2027-07-03', votes: { bob: 'going' }, status: 'proposed', confirmedBy: null, confirmedAt: null, updatedAt: serverTimestamp() }));
  });
  it('a full update of my profile copy in a group', async () => {
    const db = as('bob');
    const b = writeBatch(db);
    b.update(doc(db, 'calendars/cal1/members/bob'), { displayName: 'Bob the Builder', birthday: { d: 29, m: 2 }, photoV: Date.now() });
    b.set(doc(db, 'calendars/cal1/photos/bob'), { data: PHOTO, v: Date.now() });
    await assertSucceeds(b.commit());
  });
});

describe('invites and joining', () => {
  const joinBatch = (uid, token, role = 'member') => {
    const db = as(uid);
    const b = writeBatch(db);
    b.set(doc(db, `calendars/cal1/members/${uid}`), joining(uid, role, { inviteToken: token }));
    b.set(doc(db, `calendars/cal1/availability/${uid}`), { days: {}, repeat: {} });
    b.set(doc(db, `calendars/cal1/photos/${uid}`), { data: PHOTO });
    b.update(doc(db, `users/${uid}`), { calendarIds: arrayUnion('cal1') });
    return b.commit();
  };
  it('a signed in person with the token can see the invite and join', async () => {
    await assertSucceeds(getDoc(doc(as('erin'), `invites/${TOKEN}`)));
    await assertSucceeds(joinBatch('erin', TOKEN));
    await assertSucceeds(getDoc(doc(as('erin'), 'calendars/cal1')));
  });
  it('cannot join with a wrong token or no token', async () => {
    await assertFails(joinBatch('erin', 'wrongInviteToken12345678'));
    await assertFails(setDoc(doc(as('erin'), 'calendars/cal1/members/erin'), joining('erin', 'member', { inviteToken: null })));
    await assertFails(setDoc(doc(as('erin'), 'calendars/cal1/members/erin'), joining('erin', 'member', { inviteToken: OLD_TOKEN })));
  });
  it('cannot join as an admin or add somebody else', async () => {
    await assertFails(joinBatch('erin', TOKEN, 'admin'));
    await assertFails(setDoc(doc(as('erin'), 'calendars/cal1/members/carol'), joining('carol')));
  });
  it('only the current token works: a reset invite stops working at once', async () => {
    const NEW = 'brandNewInviteToken123456';
    const db = as('alice');
    const b = writeBatch(db);
    b.update(doc(db, 'calendars/cal1'), { inviteToken: NEW });
    b.set(doc(db, `invites/${TOKEN}`), { calId: 'cal1', revoked: true });
    b.set(doc(db, `invites/${NEW}`), { calId: 'cal1', calName: "When's the Party", ownerName: 'alice', createdAt: serverTimestamp() });
    await assertSucceeds(b.commit());
    await assertFails(joinBatch('erin', TOKEN));
    await assertSucceeds(joinBatch('erin', NEW));
  });
  it("an invite may carry the owner's first name, short, and nothing else", async () => {
    const reset = (token, extra) => {
      const db = as('alice');
      const b = writeBatch(db);
      b.update(doc(db, 'calendars/cal1'), { inviteToken: token });
      b.set(doc(db, `invites/${TOKEN}`), { calId: 'cal1', revoked: true });
      b.set(doc(db, `invites/${token}`), { calId: 'cal1', calName: "When's the Party", createdAt: serverTimestamp(), ...extra });
      return b.commit();
    };
    await assertFails(reset('tooLongOwnerNameToken1234', { ownerName: 'x'.repeat(31) }));
    await assertFails(reset('numberOwnerNameToken12345', { ownerName: 42 }));
    await assertFails(reset('extraFieldInviteToken1234', { ownerName: 'alice', email: 'alice@example.com' }));
    await assertSucceeds(reset('goodOwnerNameInviteToken1', { ownerName: 'alice' }));
  });
  it("the owner's name on an invite is the first word of the name the owner really goes by in the group (beta round 4)", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'calendars/cal1/members/alice'), { displayName: 'Alice Jones' });
    });
    const reset = (token, ownerName, by = 'alice') => {
      const db = as(by);
      const b = writeBatch(db);
      b.update(doc(db, 'calendars/cal1'), { inviteToken: token });
      b.set(doc(db, `invites/${TOKEN}`), { calId: 'cal1', revoked: true });
      b.set(doc(db, `invites/${token}`), { calId: 'cal1', calName: "When's the Party", ownerName, createdAt: serverTimestamp() });
      return b.commit();
    };
    // Nobody can say the group was started by someone else: not the owner, not another admin.
    await assertFails(reset('spoofOwnerNameToken123456', 'Bob'));
    await assertFails(reset('spoofOwnerNameToken654321', 'dave', 'dave'));
    await assertFails(reset('fullOwnerNameToken1234567', 'Alice Jones'));
    // Another admin can name the real owner.
    await assertSucceeds(reset('realOwnerNameToken1234567', 'Alice', 'dave'));
    // Renaming the group keeps the same rule.
    const rename = (ownerName) => {
      const db = as('dave');
      const b = writeBatch(db);
      b.update(doc(db, 'calendars/cal1'), { name: 'Big night out' });
      b.set(doc(db, 'invites/realOwnerNameToken1234567'), { calId: 'cal1', calName: 'Big night out', ownerName, createdAt: serverTimestamp() });
      return b.commit();
    };
    await assertFails(rename('Dave'));
    await assertSucceeds(rename('Alice'));
  });
  it('a used token can never be claimed by another calendar', async () => {
    // Carol runs cal2 and knows cal1's old and current tokens.
    const db = as('carol');
    for (const token of [OLD_TOKEN, TOKEN]) {
      const b = writeBatch(db);
      b.update(doc(db, 'calendars/cal2'), { inviteToken: token });
      b.set(doc(db, `invites/${token}`), { calId: 'cal2', calName: "When's the Party", createdAt: serverTimestamp() });
      await assertFails(b.commit());
    }
    // A revoked invite can't be brought back, even by its own admins.
    await assertFails(setDoc(doc(as('alice'), `invites/${OLD_TOKEN}`), { calId: 'cal1', calName: 'x', createdAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(as('alice'), `invites/${OLD_TOKEN}`)));
  });
  it('nobody can forge an invite for a calendar they do not run', async () => {
    const FRESH = 'someBrandNewToken1234567';
    await assertFails(setDoc(doc(as('carol'), `invites/${FRESH}`), { calId: 'cal1', calName: 'x', createdAt: serverTimestamp() }));
    await assertFails(setDoc(doc(as('bob'), `invites/${FRESH}`), { calId: 'cal1', calName: 'x', createdAt: serverTimestamp() }));
    // An admin cannot publish an invite that does not match the calendar's token.
    await assertFails(setDoc(doc(as('alice'), `invites/${FRESH}`), { calId: 'cal1', calName: 'x', createdAt: serverTimestamp() }));
  });
});

describe('creating calendars: three per person, enforced here', () => {
  const create = (uid, calId, slot, { withSlot = true, withMember = true, ownerId = uid, role = 'admin' } = {}) => {
    const db = as(uid);
    const token = `token-for-${calId}-0123456789`;
    const b = writeBatch(db);
    if (withSlot) b.set(doc(db, `users/${uid}/owned/${slot}`), { calId });
    b.set(doc(db, `calendars/${calId}`), { ...calendar(ownerId, slot, { inviteToken: token }), createdAt: serverTimestamp() });
    if (withMember) b.set(doc(db, `calendars/${calId}/members/${uid}`), joining(uid, role, { inviteToken: token }));
    b.set(doc(db, `invites/${token}`), { calId, calName: 'New', createdAt: serverTimestamp() });
    b.update(doc(db, `users/${uid}`), { calendarIds: arrayUnion(calId) });
    return b.commit();
  };
  it('a proper create works and makes the creator admin', async () => {
    await assertSucceeds(create('erin', 'new1', '1'));
    await assertSucceeds(getDoc(doc(as('erin'), 'calendars/new1')));
  });
  it('fails without an owner slot, with a made-up slot, or without the admin member doc', async () => {
    await assertFails(create('erin', 'new1', '1', { withSlot: false }));
    await assertFails(create('erin', 'new1', '51'));
    await assertFails(create('erin', 'new1', '01'));
    await assertFails(create('erin', 'new1', 'x'));
    await assertFails(create('erin', 'new1', '0'));
    await assertFails(create('erin', 'new1', '1', { withMember: false }));
    await assertFails(create('erin', 'new1', '1', { role: 'member' }));
    await assertFails(create('erin', 'new1', '1', { ownerId: 'alice' }));
  });
  it('more than three calendars is fine, a taken slot is refused, and 50 is the safety cap', async () => {
    await assertSucceeds(create('erin', 'new1', '1'));
    await assertSucceeds(create('erin', 'new2', '2'));
    await assertSucceeds(create('erin', 'new3', '3'));
    await assertSucceeds(create('erin', 'new4', '4'));
    await assertSucceeds(create('erin', 'new50', '50'));
    await assertFails(create('erin', 'new5', '1'));
    await assertFails(create('erin', 'new5', '50'));
    await assertFails(create('erin', 'new51', '51'));
  });
  it('a slot cannot be re-pointed or freed while its calendar is still mine', async () => {
    await assertSucceeds(create('erin', 'new1', '1'));
    await assertFails(updateDoc(doc(as('erin'), 'users/erin/owned/1'), { calId: 'other' }));
    await assertFails(deleteDoc(doc(as('erin'), 'users/erin/owned/1')));
    // A slot cannot be claimed for a calendar that already exists.
    await assertFails(setDoc(doc(as('erin'), 'users/erin/owned/2'), { calId: 'cal1' }));
    await assertFails(setDoc(doc(as('erin'), 'users/erin/owned/2'), { calId: 'new1' }));
  });
  it('deleting the calendar frees the slot', async () => {
    await assertSucceeds(create('erin', 'new1', '1'));
    const db = as('erin');
    const b = writeBatch(db);
    b.delete(doc(db, 'calendars/new1/members/erin'));
    b.delete(doc(db, 'calendars/new1'));
    b.delete(doc(db, 'users/erin/owned/1'));
    await assertSucceeds(b.commit());
    await assertSucceeds(create('erin', 'new5', '1'));
  });
  it('nobody can overwrite an existing calendar by creating over it', async () => {
    await assertFails(create('erin', 'cal1', '1'));
  });
  it('handing a calendar to someone else does not free the slot, so the limit cannot be dodged', async () => {
    await assertSucceeds(create('erin', 'new1', '1'));
    // Bob joins, is made admin, and takes over.
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'calendars/new1/members/bob'), member('bob', 'admin'));
    });
    const erin = as('erin');
    const hand = writeBatch(erin);
    hand.update(doc(erin, 'calendars/new1'), { ownerId: 'bob' });
    hand.delete(doc(erin, 'calendars/new1/members/erin'));
    await assertSucceeds(hand.commit());
    // The slot is still taken, and trying to free it in the same batch as the handover fails too.
    await assertFails(deleteDoc(doc(erin, 'users/erin/owned/1')));
    await assertFails(create('erin', 'again', '1'));
    await assertSucceeds(create('erin', 'new2', '2'));
    await assertSucceeds(create('erin', 'new3', '3'));
    await assertFails(create('erin', 'new4', '1'));
    await assertFails(create('erin', 'new4', '2'));
    // Handing it back changes nothing: Bob still can't give Erin a free slot.
    await assertFails(updateDoc(doc(as('bob'), 'calendars/new1'), { ownerId: 'erin', ownerSlot: '' }));
    await assertFails(updateDoc(doc(as('bob'), 'calendars/new1'), { ownerSlot: '2' }));
    // Once the new owner deletes it, Erin gets her slot back.
    const bob = as('bob');
    const del = writeBatch(bob);
    del.delete(doc(bob, 'calendars/new1/members/bob'));
    del.delete(doc(bob, 'calendars/new1'));
    await assertSucceeds(del.commit());
    await assertSucceeds(deleteDoc(doc(erin, 'users/erin/owned/1')));
    await assertSucceeds(create('erin', 'new5', '1'));
  });
  it('the owner cannot delete their own profile while they still own a calendar', async () => {
    await assertFails(deleteDoc(doc(as('alice'), 'users/alice')));
    await assertSucceeds(deleteDoc(doc(as('bob'), 'users/bob')));
  });
});

describe('admins and the owner', () => {
  it('admins can rename, set a background and change roles', async () => {
    const db = as('dave');
    await assertSucceeds(updateDoc(doc(db, 'calendars/cal1'), { name: 'Renamed', updatedAt: serverTimestamp() }));
    await assertSucceeds(setDoc(doc(db, 'calendars/cal1/assets/background'), { data: PHOTO, v: 2, updatedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(doc(db, 'calendars/cal1'), { background: { type: 'custom', id: '', v: 2 } }));
    await assertSucceeds(updateDoc(doc(db, 'calendars/cal1/members/bob'), { role: 'admin' }));
    await assertSucceeds(updateDoc(doc(db, 'calendars/cal1/members/bob'), { role: 'member' }));
  });
  it('admins can remove a member and their data', async () => {
    const db = as('dave');
    const b = writeBatch(db);
    b.delete(doc(db, 'calendars/cal1/members/bob'));
    b.delete(doc(db, 'calendars/cal1/availability/bob'));
    b.delete(doc(db, 'calendars/cal1/photos/bob'));
    await assertSucceeds(b.commit());
    await assertFails(getDoc(doc(as('bob'), 'calendars/cal1')));
  });
  it('admins cannot change another member\'s profile, only their role', async () => {
    await assertFails(updateDoc(doc(as('dave'), 'calendars/cal1/members/bob'), { displayName: 'Renamed by admin' }));
  });
  it('the owner cannot be demoted or removed by another admin', async () => {
    const db = as('dave');
    await assertFails(updateDoc(doc(db, 'calendars/cal1/members/alice'), { role: 'member' }));
    await assertFails(deleteDoc(doc(db, 'calendars/cal1/members/alice')));
  });
  it('an admin cannot seize ownership or change the creation date', async () => {
    const db = as('dave');
    await assertFails(updateDoc(doc(db, 'calendars/cal1'), { ownerId: 'dave' }));
    await assertFails(updateDoc(doc(db, 'calendars/cal1'), { createdAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(db, 'calendars/cal1'), { ownerSlot: '2' }));
  });
  it('the owner cannot just walk away', async () => {
    await assertFails(deleteDoc(doc(as('alice'), 'calendars/cal1/members/alice')));
    await assertFails(updateDoc(doc(as('alice'), 'calendars/cal1/members/alice'), { role: 'member' }));
  });
  it('the owner can hand over to another admin and leave in one go', async () => {
    const db = as('alice');
    const b = writeBatch(db);
    b.update(doc(db, 'calendars/cal1'), { ownerId: 'dave' });
    b.delete(doc(db, 'calendars/cal1/members/alice'));
    await assertSucceeds(b.commit());
  });
  it('the owner can hand over first, naming the new owner on the invite page, then leave (beta round 2)', async () => {
    const db = as('alice');
    const hand = writeBatch(db);
    hand.update(doc(db, 'calendars/cal1/members/bob'), { role: 'admin' });
    hand.update(doc(db, 'calendars/cal1'), { ownerId: 'bob' });
    hand.set(doc(db, `invites/${TOKEN}`), { calId: 'cal1', calName: "When's the Party", ownerName: 'bob', createdAt: serverTimestamp() });
    await assertSucceeds(hand.commit());
    const leave = writeBatch(db);
    leave.delete(doc(db, 'calendars/cal1/members/alice'));
    leave.delete(doc(db, 'calendars/cal1/availability/alice'));
    leave.delete(doc(db, 'calendars/cal1/photos/alice'));
    leave.update(doc(db, 'users/alice'), { calendarIds: [] });
    await assertSucceeds(leave.commit());
  });
  it('the owner cannot hand over to a plain member or a stranger', async () => {
    await assertFails(updateDoc(doc(as('alice'), 'calendars/cal1'), { ownerId: 'bob' }));
    await assertFails(updateDoc(doc(as('alice'), 'calendars/cal1'), { ownerId: 'carol' }));
  });
  it('only the owner can delete the calendar', async () => {
    await assertFails(deleteDoc(doc(as('dave'), 'calendars/cal1')));
    const db = as('alice');
    const b = writeBatch(db);
    b.delete(doc(db, 'calendars/cal1/members/bob'));
    b.delete(doc(db, 'calendars/cal1/availability/bob'));
    b.delete(doc(db, 'calendars/cal1/members/dave'));
    b.delete(doc(db, 'calendars/cal1/parties/p1'));
    b.delete(doc(db, 'calendars/cal1/assets/background'));
    b.set(doc(db, `invites/${TOKEN}`), { calId: 'cal1', revoked: true });
    b.delete(doc(db, 'calendars/cal1/members/alice'));
    b.delete(doc(db, 'calendars/cal1'));
    b.delete(doc(db, 'users/alice/owned/1'));
    await assertSucceeds(b.commit());
  });
  it('deleting starts by closing the group: no new members or parties, and it can be finished later', async () => {
    // Only the owner can start it (not another admin), and only with nothing else changed.
    await assertFails(updateDoc(doc(as('dave'), 'calendars/cal1'), { deleting: true }));
    await assertFails(updateDoc(doc(as('alice'), 'calendars/cal1'), { deleting: 'yes' }));
    await assertFails(updateDoc(doc(as('alice'), 'calendars/cal1'), { deleting: true, name: 'Renamed' }));
    const db = as('alice');
    const first = writeBatch(db);
    first.set(doc(db, `invites/${TOKEN}`), { calId: 'cal1', revoked: true });
    first.update(doc(db, 'calendars/cal1'), { deleting: true, updatedAt: serverTimestamp() });
    await assertSucceeds(first.commit());
    // Once started it can't be undone, and the group takes no changes.
    await assertFails(updateDoc(doc(as('alice'), 'calendars/cal1'), { deleting: false }));
    await assertFails(updateDoc(doc(as('dave'), 'calendars/cal1'), { name: 'Still here' }));
    // Nobody can join with the old token, even going round the invite.
    await assertFails(setDoc(doc(as('carol'), 'calendars/cal1/members/carol'), joining('carol')));
    await assertFails(setDoc(doc(as('bob'), 'calendars/cal1/parties/new'), nominating('bob')));
    // The owner can still finish the job, in as many steps as it takes.
    await assertSucceeds(deleteDoc(doc(db, 'calendars/cal1/parties/p1')));
    await assertSucceeds(deleteDoc(doc(db, 'calendars/cal1/assets/background')));
    const mid = writeBatch(db);
    mid.delete(doc(db, 'calendars/cal1/members/bob'));
    mid.delete(doc(db, 'calendars/cal1/availability/bob'));
    mid.delete(doc(db, 'calendars/cal1/members/dave'));
    await assertSucceeds(mid.commit());
    const last = writeBatch(db);
    last.delete(doc(db, 'calendars/cal1/availability/alice'));
    last.delete(doc(db, 'calendars/cal1/members/alice'));
    last.delete(doc(db, 'calendars/cal1'));
    last.delete(doc(db, 'users/alice/owned/1'));
    await assertSucceeds(last.commit());
  });
  it('a background must be a small image', async () => {
    const db = as('alice');
    await assertFails(setDoc(doc(db, 'calendars/cal1/assets/background'), { data: 'not an image' }));
    await assertFails(setDoc(doc(db, 'calendars/cal1/assets/background'), { data: 'data:image/webp;base64,' + 'A'.repeat(460000) }));
    await assertFails(setDoc(doc(db, 'calendars/cal1/assets/other'), { data: PHOTO }));
  });
  it('an image can never point a member\'s phone at another website', async () => {
    const sneaky = 'data:image/png;base64,AAAA"), url("https://evil.example/p.png';
    await assertFails(setDoc(doc(as('alice'), 'calendars/cal1/assets/background'), { data: sneaky }));
    await assertFails(setDoc(doc(as('alice'), 'calendars/cal1/photos/alice'), { data: sneaky }));
    await assertFails(setDoc(doc(as('alice'), 'users/alice/private/photo'), { data: sneaky }));
    await assertFails(setDoc(doc(as('alice'), 'calendars/cal1/photos/alice'), { data: 'https://evil.example/p.png' }));
  });
  it('an admin cannot wipe a member\'s dates or photo unless they are removing them', async () => {
    const db = as('dave');
    await assertFails(deleteDoc(doc(db, 'calendars/cal1/availability/bob')));
    await assertFails(deleteDoc(doc(db, 'calendars/cal1/availability/alice')));
    await assertFails(deleteDoc(doc(db, 'calendars/cal1/photos/alice')));
  });
  it('if only the calendar document is deleted, what is left behind is locked', async () => {
    await assertSucceeds(deleteDoc(doc(as('alice'), 'calendars/cal1')));
    for (const who of ['alice', 'bob', 'dave']) {
      await assertFails(getDocs(collection(as(who), 'calendars/cal1/members')));
      await assertFails(getDocs(collection(as(who), 'calendars/cal1/availability')));
      await assertFails(getDoc(doc(as(who), 'calendars/cal1/parties/p1')));
      await assertFails(setDoc(doc(as(who), `calendars/cal1/availability/${who}`), { days: {}, repeat: {} }));
    }
  });
  it('oversized or wrongly typed fields are refused', async () => {
    const big = 'x'.repeat(5000);
    const alice = as('alice');
    await assertFails(updateDoc(doc(alice, 'calendars/cal1'), { background: { type: 'gradient', id: big, v: 0 } }));
    await assertFails(updateDoc(doc(alice, 'calendars/cal1'), { updatedAt: big }));
    await assertFails(updateDoc(doc(alice, 'calendars/cal1'), { extra: big }));
    const bob = as('bob');
    await assertFails(updateDoc(doc(bob, 'calendars/cal1/members/bob'), { datesUpdatedAt: big }));
    await assertFails(updateDoc(doc(bob, 'calendars/cal1/members/bob'), { photoV: big }));
    await assertFails(updateDoc(doc(bob, 'calendars/cal1/members/bob'), { joinedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(bob, 'calendars/cal1/parties/p1'), { updatedAt: big }));
    await assertFails(updateDoc(doc(bob, 'calendars/cal1/parties/p1'), { confirmedAt: big }));
    await assertFails(updateDoc(doc(bob, 'calendars/cal1/parties/p1'), { details: 'x'.repeat(2001) }));
    await assertFails(setDoc(doc(bob, 'calendars/cal1/photos/bob'), { data: PHOTO, updatedAt: big }));
    await assertFails(updateDoc(doc(bob, 'users/bob'), { anything: big }));
    await assertFails(updateDoc(doc(bob, 'users/bob'), { theme: big }));
    await assertFails(updateDoc(doc(bob, 'users/bob'), { notify: { partyNew: big } }));
    await assertFails(updateDoc(doc(bob, 'users/bob'), { calendarIds: [big] }));
    await assertFails(updateDoc(doc(bob, 'users/bob'), { datesUpdatedAt: big }));
    await assertSucceeds(updateDoc(doc(bob, 'users/bob'), { theme: 'dark', notify: { partyNew: false }, overlays: { f1: false }, tourSeen: true, datesUpdatedAt: serverTimestamp(), homeCalId: 'cal1' }));
    await assertFails(updateDoc(doc(bob, 'users/bob'), { homeCalId: big }));
  });
  it('one notification or calendar-layer switch can be saved on its own (beta round 3)', async () => {
    const bob = as('bob');
    await assertSucceeds(updateDoc(doc(bob, 'users/bob'), { notify: { partyNew: true, voteClosing: true }, overlays: { f1: false, bankHolidays: true } }));
    await assertSucceeds(updateDoc(doc(bob, 'users/bob'), { 'notify.partyConfirmed': false }));
    await assertSucceeds(updateDoc(doc(bob, 'users/bob'), { 'overlays.bankHolidays': false }));
    await assertSucceeds(updateDoc(doc(bob, 'users/bob'), { 'overlays.f1': true }));
    // The other switches stay as they were.
    const saved = (await getDoc(doc(bob, 'users/bob'))).data();
    if (saved.notify.partyNew !== true || saved.notify.partyConfirmed !== false || saved.overlays.f1 !== true || saved.overlays.bankHolidays !== false) {
      throw new Error(`switches not kept: ${JSON.stringify({ notify: saved.notify, overlays: saved.overlays })}`);
    }
    await assertFails(updateDoc(doc(bob, 'users/bob'), { 'notify.everything': true }));
    await assertFails(updateDoc(doc(bob, 'users/bob'), { 'overlays.f1': 'yes' }));
    await assertFails(updateDoc(doc(as('alice'), 'users/bob'), { 'notify.nudges': false }));
  });
});

describe('parties and votes', () => {
  it('any member can nominate a party in their own name', async () => {
    const db = as('bob');
    await assertSucceeds(setDoc(doc(db, 'calendars/cal1/parties/new'), nominating('bob')));
    await assertFails(setDoc(doc(db, 'calendars/cal1/parties/fake'), nominating('bob', { createdBy: 'alice' })));
    await assertFails(setDoc(doc(db, 'calendars/cal1/parties/pre'), nominating('bob', { status: 'confirmed' })));
    await assertFails(setDoc(doc(db, 'calendars/cal1/parties/stuffed'), nominating('bob', { votes: { alice: 'going' } })));
    await assertFails(setDoc(doc(db, 'calendars/cal1/parties/bad'), nominating('bob', { date: 'next Friday' })));
    await assertFails(setDoc(doc(db, 'calendars/cal1/parties/old'), nominating('bob', { createdAt: Timestamp.fromMillis(5) })));
    await assertFails(setDoc(doc(db, 'calendars/cal1/parties/badvote'), nominating('bob', { votes: { bob: 'definitely' } })));
  });
  it('members can cast and change only their own vote', async () => {
    const db = as('alice');
    await assertSucceeds(updateDoc(doc(db, 'calendars/cal1/parties/p1'), { 'votes.alice': 'maybe' }));
    await assertSucceeds(updateDoc(doc(db, 'calendars/cal1/parties/p1'), { 'votes.alice': 'cant' }));
    await assertFails(updateDoc(doc(db, 'calendars/cal1/parties/p1'), { 'votes.bob': 'cant' }));
    await assertFails(updateDoc(doc(db, 'calendars/cal1/parties/p1'), { 'votes.alice': 'definitely' }));
    await assertFails(updateDoc(doc(db, 'calendars/cal1/parties/p1'), { 'votes.bob': deleteField() }));
  });
  it('votes close at the deadline, but a vote can still be withdrawn', async () => {
    await assertFails(updateDoc(doc(as('alice'), 'calendars/cal1/parties/closed'), { 'votes.alice': 'going' }));
    await assertFails(updateDoc(doc(as('bob'), 'calendars/cal1/parties/closed'), { 'votes.bob': 'cant' }));
    await assertSucceeds(updateDoc(doc(as('bob'), 'calendars/cal1/parties/closed'), { 'votes.bob': deleteField() }));
  });
  it('once a party is confirmed, people can still say they\'re going after voting closed', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'calendars/cal1/parties/onclosed'), party('bob', { status: 'confirmed', confirmedBy: 'bob', confirmedAt: Timestamp.now(), voteDeadline: Timestamp.fromMillis(Date.now() - 1000), votes: { bob: 'going' } }));
    });
    await assertSucceeds(updateDoc(doc(as('alice'), 'calendars/cal1/parties/onclosed'), { 'votes.alice': 'going' }));
    await assertFails(updateDoc(doc(as('alice'), 'calendars/cal1/parties/onclosed'), { 'votes.bob': 'cant' }));
  });
  it('only the organiser or an admin can edit, confirm or delete', async () => {
    // Erin joins as a plain member.
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'calendars/cal1/members/erin'), member('erin'));
    });
    const erin = as('erin');
    await assertFails(updateDoc(doc(erin, 'calendars/cal1/parties/p1'), { title: 'Hijacked' }));
    await assertFails(updateDoc(doc(erin, 'calendars/cal1/parties/p1'), { status: 'confirmed', confirmedBy: 'erin' }));
    await assertFails(deleteDoc(doc(erin, 'calendars/cal1/parties/p1')));
    // Organiser.
    await assertSucceeds(updateDoc(doc(as('bob'), 'calendars/cal1/parties/p1'), { title: 'Summer bash 2', updatedAt: serverTimestamp() }));
    // Admin confirms.
    await assertSucceeds(updateDoc(doc(as('dave'), 'calendars/cal1/parties/p1'), { status: 'confirmed', confirmedBy: 'dave', confirmedAt: serverTimestamp() }));
    // Editing never lets you rewrite other people's votes or the organiser.
    await assertFails(updateDoc(doc(as('dave'), 'calendars/cal1/parties/p1'), { votes: {} }));
    // Moving the party to a new date may clear everyone's replies (only then, and only by whoever runs it).
    await assertFails(updateDoc(doc(erin, 'calendars/cal1/parties/p1'), { date: '2027-09-11', votes: { erin: 'going' } }));
    await assertSucceeds(updateDoc(doc(as('dave'), 'calendars/cal1/parties/p1'), { date: '2027-09-11', votes: { dave: 'going' }, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as('dave'), 'calendars/cal1/parties/p1'), { createdBy: 'dave' }));
    // Nobody can say somebody else confirmed it.
    await assertFails(updateDoc(doc(as('dave'), 'calendars/cal1/parties/p1'), { confirmedBy: 'alice' }));
    await assertFails(updateDoc(doc(as('bob'), 'calendars/cal1/parties/p1'), { status: 'proposed', confirmedBy: 'bob' }));
    await assertSucceeds(updateDoc(doc(as('bob'), 'calendars/cal1/parties/p1'), { status: 'proposed', confirmedBy: null, confirmedAt: null }));
    await assertSucceeds(deleteDoc(doc(as('bob'), 'calendars/cal1/parties/p1')));
  });
  it('an organiser cannot sneak in a late vote while editing a closed party', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'calendars/cal1/parties/closed2'), party('alice', { voteDeadline: Timestamp.fromMillis(Date.now() - 1000), votes: {} }));
    });
    await assertFails(updateDoc(doc(as('alice'), 'calendars/cal1/parties/closed2'), { title: 'Edited', 'votes.alice': 'going' }));
    await assertSucceeds(updateDoc(doc(as('alice'), 'calendars/cal1/parties/closed2'), { title: 'Edited' }));
  });
  it('an organiser who leaves can take their name off', async () => {
    await assertSucceeds(updateDoc(doc(as('bob'), 'calendars/cal1/parties/p1'), { createdBy: null, 'votes.bob': deleteField() }));
  });
  it("an admin moving someone else's party keeps the organiser Going, without putting themselves down (beta round 2)", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'calendars/cal1/parties/p1'), party('bob', { votes: { bob: 'going', dave: 'cant', alice: 'maybe' } }));
    });
    const dave = as('dave');
    const move = { date: '2027-09-11', status: 'proposed', confirmedBy: null, confirmedAt: null, updatedAt: serverTimestamp() };
    // Only the organiser, only as Going, and only while moving it.
    await assertFails(updateDoc(doc(dave, 'calendars/cal1/parties/p1'), { ...move, votes: { bob: 'cant' } }));
    await assertFails(updateDoc(doc(dave, 'calendars/cal1/parties/p1'), { ...move, votes: { bob: 'going', alice: 'going' } }));
    await assertFails(updateDoc(doc(dave, 'calendars/cal1/parties/p1'), { votes: { bob: 'going' } }));
    await assertSucceeds(updateDoc(doc(dave, 'calendars/cal1/parties/p1'), { ...move, votes: { bob: 'going' } }));
  });
  it('a confirm can never move the party: one from a phone that missed a move is refused (beta round 3)', async () => {
    const confirmOn = (date) => ({ status: 'confirmed', confirmedBy: 'bob', confirmedAt: serverTimestamp(), date });
    // Moved on another phone to 11 September, while this phone still showed 12 June.
    await assertSucceeds(updateDoc(doc(as('bob'), 'calendars/cal1/parties/p1'), { date: '2027-09-11', votes: { bob: 'going' }, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as('bob'), 'calendars/cal1/parties/p1'), confirmOn('2027-06-12')));
    // Confirming on the date it's really on works.
    await assertSucceeds(updateDoc(doc(as('bob'), 'calendars/cal1/parties/p1'), confirmOn('2027-09-11')));
    // Once confirmed, moving it still works (it goes back to a vote), as before.
    await assertSucceeds(updateDoc(doc(as('bob'), 'calendars/cal1/parties/p1'), { date: '2027-09-18', votes: { bob: 'going' }, status: 'proposed', confirmedBy: null, confirmedAt: null, updatedAt: serverTimestamp() }));
  });
  it('moving a party always clears the replies: nobody stays Going for a date they never answered (beta round 4)', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'calendars/cal1/parties/p1'), party('bob', { votes: { bob: 'going', alice: 'going' } }));
      await setDoc(doc(ctx.firestore(), 'calendars/cal1/parties/on'), party('bob', { status: 'confirmed', confirmedBy: 'bob', confirmedAt: Timestamp.now(), votes: { bob: 'going', alice: 'going' } }));
    });
    const move = { date: '2027-03-06', updatedAt: serverTimestamp() };
    // A tampered app moving it and keeping Alice down as Going, by the organiser or an admin.
    await assertFails(updateDoc(doc(as('bob'), 'calendars/cal1/parties/p1'), move));
    await assertFails(updateDoc(doc(as('dave'), 'calendars/cal1/parties/p1'), move));
    await assertFails(updateDoc(doc(as('bob'), 'calendars/cal1/parties/on'), move));
    await assertFails(updateDoc(doc(as('bob'), 'calendars/cal1/parties/on'), { ...move, status: 'proposed', confirmedBy: null, confirmedAt: null }));
    // The app's own move clears them.
    await assertSucceeds(updateDoc(doc(as('bob'), 'calendars/cal1/parties/on'), { ...move, votes: { bob: 'going' }, status: 'proposed', confirmedBy: null, confirmedAt: null }));
  });
  it('a vote carries the date it was cast for: one that arrives after the party moved is refused (beta round 5)', async () => {
    // Moved from 12 June to 11 September while Alice's phone (and Bob's other phone) had no signal.
    await assertSucceeds(updateDoc(doc(as('bob'), 'calendars/cal1/parties/p1'), { date: '2027-09-11', votes: { bob: 'going' }, updatedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(as('alice'), 'calendars/cal1/parties/p1'), { 'votes.alice': 'going', date: '2027-06-12' }));
    await assertFails(updateDoc(doc(as('alice'), 'calendars/cal1/parties/p1'), { 'votes.alice': deleteField(), date: '2027-06-12' }));
    // The organiser's own old vote can't move it back to the date it was cast for, nor can an admin's.
    await assertFails(updateDoc(doc(as('bob'), 'calendars/cal1/parties/p1'), { 'votes.bob': 'maybe', date: '2027-06-12' }));
    await assertFails(updateDoc(doc(as('dave'), 'calendars/cal1/parties/p1'), { 'votes.dave': 'going', date: '2027-06-12' }));
    // Answering for the date it's on now works.
    await assertSucceeds(updateDoc(doc(as('alice'), 'calendars/cal1/parties/p1'), { 'votes.alice': 'going', date: '2027-09-11' }));
    await assertSucceeds(updateDoc(doc(as('bob'), 'calendars/cal1/parties/p1'), { 'votes.bob': 'maybe', date: '2027-09-11' }));
    await assertSucceeds(updateDoc(doc(as('dave'), 'calendars/cal1/parties/p1'), { 'votes.dave': 'cant', date: '2027-09-11' }));
  });
  it('a vote that reaches the server after voting closed is refused, but withdrawing still works (beta round 5)', async () => {
    await assertFails(updateDoc(doc(as('alice'), 'calendars/cal1/parties/closed'), { 'votes.alice': 'going', date: '2027-06-12' }));
    await assertSucceeds(updateDoc(doc(as('bob'), 'calendars/cal1/parties/closed'), { 'votes.bob': deleteField(), date: '2027-06-12' }));
  });
  it('a member who does not run a party cannot move it keeping the organiser', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'calendars/cal1/members/erin'), member('erin'));
    });
    await assertFails(updateDoc(doc(as('erin'), 'calendars/cal1/parties/p1'), { date: '2027-09-11', votes: { bob: 'going' } }));
  });
});

describe('notification requests and shared data', () => {
  it('a member can ask for a push for a real party in their own calendar, as themselves', async () => {
    const db = as('bob');
    const ok = { type: 'party_nominated', calId: 'cal1', partyId: 'p1', by: 'bob', at: serverTimestamp() };
    await assertSucceeds(setDoc(doc(db, 'outbox/cal1_p1_party_nominated'), ok));
    // Asking again just replaces the same request: it can't be queued twice.
    await assertSucceeds(setDoc(doc(db, 'outbox/cal1_p1_party_nominated'), ok));
    await assertFails(setDoc(doc(db, 'outbox/anything-else'), ok));
    await assertFails(setDoc(doc(db, 'outbox/cal1_p1_party_nominated'), { ...ok, by: 'alice' }));
    await assertFails(setDoc(doc(db, 'outbox/cal1_p1_spam'), { ...ok, type: 'spam' }));
    await assertFails(setDoc(doc(db, 'outbox/cal2_p1_party_nominated'), { ...ok, calId: 'cal2' }));
    await assertFails(setDoc(doc(db, 'outbox/cal1_nope_party_nominated'), { ...ok, partyId: 'nope' }));
    await assertFails(setDoc(doc(db, 'outbox/cal1_p1_party_nominated'), { ...ok, title: 'Custom text' }));
    await assertFails(setDoc(doc(db, 'outbox/cal1_p1_party_nominated'), { ...ok, at: Timestamp.fromMillis(5) }));
    await assertFails(getDoc(doc(db, 'outbox/cal1_p1_party_nominated')));
    await assertFails(deleteDoc(doc(db, 'outbox/cal1_p1_party_nominated')));
  });
  it('any member can ask for party days to be worked out again for their group, and nothing else', async () => {
    const ask = { type: 'party_days', calId: 'cal1', by: 'bob', at: serverTimestamp() };
    await assertSucceeds(setDoc(doc(as('bob'), 'outbox/cal1_party_days'), ask));
    await assertSucceeds(setDoc(doc(as('bob'), 'outbox/cal1_party_days'), ask));
    await assertFails(setDoc(doc(as('bob'), 'outbox/cal1_p1_party_days'), ask));
    await assertFails(setDoc(doc(as('bob'), 'outbox/cal1_party_days'), { ...ask, partyId: 'p1' }));
    await assertFails(setDoc(doc(as('bob'), 'outbox/cal1_party_days'), { ...ask, uid: 'alice' }));
    await assertFails(setDoc(doc(as('bob'), 'outbox/cal1_party_days'), { ...ask, by: 'alice' }));
    await assertFails(setDoc(doc(as('carol'), 'outbox/cal1_party_days'), { ...ask, by: 'carol' }));
    // Calling a party off asks in the same step.
    const db = as('bob');
    const b = writeBatch(db);
    b.delete(doc(db, 'calendars/cal1/parties/p1'));
    b.set(doc(db, 'outbox/cal1_party_days'), ask);
    await assertSucceeds(b.commit());
    // So does the owner closing the group to delete it.
    const a = as('alice');
    const close = writeBatch(a);
    close.update(doc(a, 'calendars/cal1'), { deleting: true, updatedAt: serverTimestamp() });
    close.set(doc(a, `invites/${TOKEN}`), { calId: 'cal1', revoked: true });
    close.set(doc(a, 'outbox/cal1_party_days'), { ...ask, by: 'alice' });
    await assertSucceeds(close.commit());
  });
  it('calling a party off can ask for a "called off" push carrying its title and date, only in the same step and only by whoever runs it', async () => {
    const ask = { type: 'party_cancelled', calId: 'cal1', partyId: 'p1', title: 'Summer bash', date: '2027-06-12', by: 'bob', at: serverTimestamp() };
    // Not while the party is still there.
    await assertFails(setDoc(doc(as('bob'), 'outbox/cal1_p1_party_cancelled'), ask));
    // Not by a member who doesn't run it, even deleting it in the same step (the delete fails too).
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'calendars/cal1/members/erin'), member('erin'));
    });
    const e = as('erin');
    const eb = writeBatch(e);
    eb.delete(doc(e, 'calendars/cal1/parties/p1'));
    eb.set(doc(e, 'outbox/cal1_p1_party_cancelled'), { ...ask, by: 'erin' });
    await assertFails(eb.commit());
    // Shape: no extra fields, a real date, the fixed id, as myself.
    for (const bad of [{ ...ask, uid: 'alice' }, { ...ask, date: 'soon' }, { ...ask, title: '' }, { ...ask, title: 'x'.repeat(81) }, { ...ask, by: 'alice' }]) {
      const db = as('bob');
      const b = writeBatch(db);
      b.delete(doc(db, 'calendars/cal1/parties/p1'));
      b.set(doc(db, 'outbox/cal1_p1_party_cancelled'), bad);
      await assertFails(b.commit());
    }
    const db = as('bob');
    const wrongId = writeBatch(db);
    wrongId.delete(doc(db, 'calendars/cal1/parties/p1'));
    wrongId.set(doc(db, 'outbox/cal1_other_party_cancelled'), ask);
    await assertFails(wrongId.commit());
    // The organiser, deleting it, with party days worked out again.
    const b = writeBatch(db);
    b.delete(doc(db, 'calendars/cal1/parties/p1'));
    b.set(doc(db, 'outbox/cal1_p1_party_cancelled'), ask);
    b.set(doc(db, 'outbox/cal1_party_days'), { type: 'party_days', calId: 'cal1', by: 'bob', at: serverTimestamp() });
    await assertSucceeds(b.commit());
  });
  it('an admin can call off someone else\'s party with the push request', async () => {
    const db = as('dave');
    const b = writeBatch(db);
    b.delete(doc(db, 'calendars/cal1/parties/p1'));
    b.set(doc(db, 'outbox/cal1_p1_party_cancelled'), { type: 'party_cancelled', calId: 'cal1', partyId: 'p1', title: 'Summer bash', date: '2027-06-12', by: 'dave', at: serverTimestamp() });
    await assertSucceeds(b.commit());
  });
  it('the other requests still cannot carry a title or date', async () => {
    const ok = { type: 'party_updated', calId: 'cal1', partyId: 'p1', by: 'bob', at: serverTimestamp() };
    await assertSucceeds(setDoc(doc(as('bob'), 'outbox/cal1_p1_party_updated'), ok));
    await assertFails(setDoc(doc(as('bob'), 'outbox/cal1_p1_party_updated'), { ...ok, title: 'Custom' }));
    await assertFails(setDoc(doc(as('bob'), 'outbox/cal1_p1_party_updated'), { ...ok, date: '2027-06-12' }));
    await assertFails(setDoc(doc(as('bob'), 'outbox/cal1_p1_party_cancelled'), { ...ok, type: 'party_cancelled' }));
  });
  it('only an admin can ask for a removed member to be tidied away, and only once they are gone', async () => {
    const ask = { type: 'member_removed', calId: 'cal1', uid: 'bob', by: 'dave', at: serverTimestamp() };
    await assertFails(setDoc(doc(as('dave'), 'outbox/cal1_bob_member_removed'), ask)); // Bob is still a member
    const db = as('dave');
    const b = writeBatch(db);
    b.delete(doc(db, 'calendars/cal1/members/bob'));
    b.delete(doc(db, 'calendars/cal1/availability/bob'));
    b.delete(doc(db, 'calendars/cal1/photos/bob'));
    b.set(doc(db, 'outbox/cal1_bob_member_removed'), ask);
    await assertSucceeds(b.commit());
    await assertFails(setDoc(doc(as('erin'), 'outbox/cal1_zed_member_removed'), { ...ask, uid: 'zed', by: 'erin' }));
  });
  it('shared reference data is read only, and only when signed in', async () => {
    await assertSucceeds(getDoc(doc(as('bob'), 'public/f1')));
    await assertFails(getDoc(doc(anon(), 'public/f1')));
    await assertFails(setDoc(doc(as('bob'), 'public/f1'), { races: [] }));
  });
  it('anything not listed in the rules is closed', async () => {
    await assertFails(setDoc(doc(as('bob'), 'somewhere/else'), { a: 1 }));
    await assertFails(getDoc(doc(as('bob'), 'somewhere/else')));
  });
});

describe('feedback', () => {
  const fb = (uid, extra = {}) => ({ uid, name: 'Bob', email: null, mood: 4, topic: 'idea', text: 'Love it', page: '/', version: '1.0.0', device: 'test', screen: '390x844', at: serverTimestamp(), ...extra });
  it('a signed in person can send it, about themselves only', async () => {
    await assertSucceeds(addDoc(collection(as('bob'), 'feedback'), fb('bob')));
    await assertSucceeds(addDoc(collection(as('bob'), 'feedback'), fb('bob', { topic: 'safety' })));
    await assertFails(addDoc(collection(as('bob'), 'feedback'), fb('bob', { topic: 'spam' })));
    await assertFails(addDoc(collection(as('bob'), 'feedback'), fb('alice')));
    await assertFails(addDoc(collection(anon(), 'feedback'), fb('bob')));
  });
  it('only the expected fields, sensible sizes', async () => {
    await assertFails(addDoc(collection(as('bob'), 'feedback'), fb('bob', { mood: 9 })));
    await assertFails(addDoc(collection(as('bob'), 'feedback'), fb('bob', { text: '' })));
    await assertFails(addDoc(collection(as('bob'), 'feedback'), fb('bob', { extra: 'x' })));
  });
  it('nobody can read it through the app', async () => {
    await assertFails(getDocs(collection(as('bob'), 'feedback')));
  });
  it('a report names the group and the person or party, as a safety report only (beta round 5)', async () => {
    const report = (extra) => fb('bob', { topic: 'safety', calId: 'cal1', ...extra });
    await assertSucceeds(addDoc(collection(as('bob'), 'feedback'), report({ aboutUid: 'alice' })));
    await assertSucceeds(addDoc(collection(as('bob'), 'feedback'), report({ partyId: 'p1' })));
    await assertSucceeds(addDoc(collection(as('bob'), 'feedback'), report({ partyId: 'p1', aboutUid: 'dave' })));
    // Someone no longer in the group can still report it.
    await assertSucceeds(addDoc(collection(as('carol'), 'feedback'), { ...report({ aboutUid: 'alice' }), uid: 'carol' }));
    // Only as a safety report, always with a group and someone or something in it, never about themselves.
    await assertFails(addDoc(collection(as('bob'), 'feedback'), report({ aboutUid: 'alice', topic: 'idea' })));
    await assertFails(addDoc(collection(as('bob'), 'feedback'), report({})));
    await assertFails(addDoc(collection(as('bob'), 'feedback'), fb('bob', { topic: 'safety', aboutUid: 'alice' })));
    await assertFails(addDoc(collection(as('bob'), 'feedback'), report({ aboutUid: 'bob' })));
    await assertFails(addDoc(collection(as('bob'), 'feedback'), report({ aboutUid: 'x'.repeat(129) })));
    await assertFails(addDoc(collection(as('bob'), 'feedback'), report({ partyId: 7 })));
    await assertFails(addDoc(collection(as('bob'), 'feedback'), report({ aboutUid: 'alice', about: 'x' })));
  });
});

describe('people I have hidden (beta round 5)', () => {
  it('only I can keep and read my list, of ids only', async () => {
    await assertSucceeds(setDoc(doc(as('bob'), 'users/bob/private/hidden'), { uids: ['alice', 'carol'] }));
    await assertSucceeds(getDoc(doc(as('bob'), 'users/bob/private/hidden')));
    await assertFails(getDoc(doc(as('alice'), 'users/bob/private/hidden')));
    await assertFails(setDoc(doc(as('alice'), 'users/bob/private/hidden'), { uids: [] }));
    await assertFails(setDoc(doc(as('bob'), 'users/bob/private/hidden'), { uids: ['alice'], why: 'rude' }));
    await assertFails(setDoc(doc(as('bob'), 'users/bob/private/hidden'), { uids: ['alice is rude'] }));
    await assertFails(setDoc(doc(as('bob'), 'users/bob/private/hidden'), { uids: ['x'.repeat(129)] }));
    await assertFails(setDoc(doc(as('bob'), 'users/bob/private/hidden'), { uids: ['bob'] }));
    await assertFails(setDoc(doc(as('bob'), 'users/bob/private/hidden'), { uids: Array.from({ length: 201 }, (_, i) => `u${i}`) }));
    await assertSucceeds(deleteDoc(doc(as('bob'), 'users/bob/private/hidden')));
  });
  it('someone I have hidden can no longer invite my account', async () => {
    const inv = (by, extra) => ({ calId: 'cal1', calName: "When's the Party", token: TOKEN, fromUid: by, fromName: by, createdAt: serverTimestamp(), ...extra });
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'users/carol/private/hidden'), { uids: ['bob'] }));
    await assertFails(setDoc(doc(as('bob'), 'directInvites/cal1_carol'), inv('bob', { toUid: 'carol' })));
    // Anyone else in the group still can.
    await assertSucceeds(setDoc(doc(as('alice'), 'directInvites/cal1_carol'), inv('alice', { toUid: 'carol' })));
    // And bob can still invite people who haven't hidden him.
    await assertSucceeds(setDoc(doc(as('bob'), 'directInvites/cal1_erin'), inv('bob', { toUid: 'erin' })));
  });
});

describe('inviting someone who already uses the app', () => {
  // fromName is the sender's name in the group (the test members are named after their ids).
  const inv = (by, extra) => ({ calId: 'cal1', calName: "When's the Party", token: TOKEN, fromUid: by, fromName: by, createdAt: serverTimestamp(), ...extra });
  const asEmail = (uid, email, verified = true) => env.authenticatedContext(uid, { email, email_verified: verified }).firestore();
  it('any member can invite another person, with the current invite code only', async () => {
    await assertSucceeds(setDoc(doc(as('bob'), 'directInvites/cal1_carol'), inv('bob', { toUid: 'carol' })));
    await assertFails(setDoc(doc(as('bob'), 'directInvites/cal1_erin'), inv('bob', { toUid: 'erin', token: OLD_TOKEN })));
    await assertFails(setDoc(doc(as('carol'), 'directInvites/cal1_erin'), inv('carol', { toUid: 'erin' })));
    await assertFails(setDoc(doc(as('bob'), 'directInvites/cal1_bob'), inv('bob', { toUid: 'bob' })));
    await assertFails(setDoc(doc(as('bob'), 'directInvites/whatever'), inv('bob', { toUid: 'erin' })));
    await assertFails(setDoc(doc(as('bob'), 'directInvites/cal1_erin'), inv('alice', { toUid: 'erin' })));
    await assertFails(setDoc(doc(as('bob'), 'directInvites/cal1_erin'), inv('bob', { toUid: 'erin', note: 'hi' })));
  });
  it("can't pretend to come from someone else or name a different group (beta round 2)", async () => {
    // Bob is in cal1 as "bob". He can't sign an invite as Alice, or call cal1 by Carol's group's name.
    await assertFails(setDoc(doc(as('bob'), 'directInvites/cal1_erin'), inv('bob', { toUid: 'erin', fromName: 'alice' })));
    await assertFails(setDoc(doc(as('bob'), 'directInvites/cal1_erin'), inv('bob', { toUid: 'erin', calName: 'Carol only' })));
    await assertFails(setDoc(doc(as('bob'), 'directInvites/cal1_erin'), inv('bob', { toUid: 'erin', fromName: 'Alice', calName: "Carol's Get Together" })));
    await assertSucceeds(setDoc(doc(as('bob'), 'directInvites/cal1_erin'), inv('bob', { toUid: 'erin' })));
    // Nor invite to a group that is being deleted.
    await env.withSecurityRulesDisabled(async (ctx) => { await updateDoc(doc(ctx.firestore(), 'calendars/cal1'), { deleting: true }); });
    await assertFails(setDoc(doc(as('bob'), 'directInvites/cal1_carol'), inv('bob', { toUid: 'carol' })));
  });
  it('only the sender and the receiver can see it, and either can delete it; it is never edited', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), 'directInvites/cal1_carol'), { ...inv('bob', { toUid: 'carol' }), createdAt: Timestamp.now() }); });
    await assertSucceeds(getDoc(doc(as('carol'), 'directInvites/cal1_carol')));
    await assertSucceeds(getDoc(doc(as('bob'), 'directInvites/cal1_carol')));
    await assertFails(getDoc(doc(as('erin'), 'directInvites/cal1_carol')));
    await assertSucceeds(getDocs(query(collection(as('carol'), 'directInvites'), where('toUid', '==', 'carol'))));
    await assertFails(getDocs(collection(as('erin'), 'directInvites')));
    await assertFails(updateDoc(doc(as('carol'), 'directInvites/cal1_carol'), { calName: 'x' }));
    await assertFails(deleteDoc(doc(as('erin'), 'directInvites/cal1_carol')));
    await assertSucceeds(deleteDoc(doc(as('carol'), 'directInvites/cal1_carol')));
  });
  it('an email invite only reaches a confirmed address', async () => {
    await assertSucceeds(setDoc(doc(as('bob'), 'directInvites/cal1~erin@example.com'), inv('bob', { toEmail: 'erin@example.com' })));
    await assertFails(setDoc(doc(as('bob'), 'directInvites/cal1~Erin@Example.com'), inv('bob', { toEmail: 'Erin@Example.com' })));
    await assertSucceeds(getDoc(doc(asEmail('erin', 'Erin@example.com'), 'directInvites/cal1~erin@example.com')));
    await assertFails(getDoc(doc(asEmail('mallory', 'erin@example.com', false), 'directInvites/cal1~erin@example.com')));
    await assertSucceeds(getDocs(query(collection(asEmail('erin', 'erin@example.com'), 'directInvites'), where('toEmail', '==', 'erin@example.com'))));
  });
});

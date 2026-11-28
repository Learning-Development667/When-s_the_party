// Security rules tests. Run with: npm run test:rules (starts the Firestore emulator).
// The headline: someone who is not a member of a calendar can read nothing in it.
import { readFileSync } from 'node:fs';
import { describe, it, beforeAll, beforeEach, afterAll } from 'vitest';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import {
  doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, collectionGroup, writeBatch, query, where,
  serverTimestamp, Timestamp, deleteField, arrayUnion,
} from 'firebase/firestore';

const TOKEN = 'currentInviteToken123456';
const OLD_TOKEN = 'oldInviteToken1234567890';
let env;

const member = (uid, role = 'member', extra = {}) => ({
  uid, displayName: uid, photoV: 0, birthday: null, role, joinedAt: Timestamp.now(), inviteToken: TOKEN, hasDates: false, datesUpdatedAt: null, ...extra,
});
const calendar = (ownerId, ownerSlot = '1', extra = {}) => ({
  name: "When's the Party", ownerId, ownerSlot, createdAt: Timestamp.fromMillis(1000), inviteToken: TOKEN, background: { type: 'gradient', id: 'party', v: 0 }, ...extra,
});
const party = (createdBy, extra = {}) => ({
  title: 'Summer bash', date: '2027-06-12', time: '19:00', place: 'The garden', details: 'Bring a bottle',
  voteDeadline: Timestamp.fromMillis(Date.now() + 7 * 86400000), status: 'proposed', createdBy, createdAt: Timestamp.fromMillis(2000),
  confirmedBy: null, confirmedAt: null, votes: {}, ...extra,
});
const userDoc = (name, extra = {}) => ({ displayName: name, birthday: null, calendarIds: [], fcmTokens: {}, ...extra });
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
    b.set(doc(db, 'outbox/o1'), { type: 'party_nominated', calId: 'cal1', partyId: 'p1', by: 'bob', at: Timestamp.now() });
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
      await assertFails(getDoc(doc(db, 'users/alice/owned/1')));
    });
    it(`${who}: cannot list invites or read the outbox or server collections`, async () => {
      const db = getDb();
      await assertFails(getDocs(collection(db, 'invites')));
      await assertFails(getDoc(doc(db, 'outbox/o1')));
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
      await assertFails(setDoc(doc(db, 'calendars/cal1/parties/x'), party('carol')));
      await assertFails(updateDoc(doc(db, 'calendars/cal1/parties/p1'), { 'votes.carol': 'going' }));
      await assertFails(deleteDoc(doc(db, 'calendars/cal1/members/bob')));
      await assertFails(setDoc(doc(db, 'calendars/cal1/assets/background'), { data: PHOTO }));
      await assertFails(deleteDoc(doc(db, `invites/${TOKEN}`)));
    });
  }

  it('a signed out visitor cannot fetch an invite, even with the token', async () => {
    await assertFails(getDoc(doc(anon(), `invites/${TOKEN}`)));
  });
  it('a non-member cannot ask for notifications to be sent to a calendar', async () => {
    await assertFails(setDoc(doc(as('carol'), 'outbox/x'), { type: 'party_nominated', calId: 'cal1', partyId: 'p1', by: 'carol', at: serverTimestamp() }));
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
    await assertSucceeds(updateDoc(doc(db, 'users/bob'), { birthday: { d: 14, m: 6 } }));
    await assertFails(updateDoc(doc(db, 'users/bob'), { birthday: { d: 14, m: 6, y: 1990 } }));
    await assertFails(updateDoc(doc(db, 'users/bob'), { birthday: { d: 40, m: 6 } }));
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
    await assertFails(deleteDoc(doc(db, `invites/${TOKEN}`)));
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
  it('there is nowhere to store a reason', async () => {
    const db = as('bob');
    await assertFails(setDoc(doc(db, 'calendars/cal1/availability/bob'), { days: {}, repeat: {}, reason: 'Dentist' }));
    await assertFails(setDoc(doc(db, 'calendars/cal1/availability/bob'), { days: {}, repeat: {}, notes: { '2027-01-01': 'Dentist' } }));
    await assertFails(setDoc(doc(db, 'users/bob/private/availability'), { days: {}, repeat: {}, reason: 'Dentist' }));
  });
});

describe('invites and joining', () => {
  const joinBatch = (uid, token, role = 'member') => {
    const db = as(uid);
    const b = writeBatch(db);
    b.set(doc(db, `calendars/cal1/members/${uid}`), member(uid, role, { inviteToken: token }));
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
    await assertFails(setDoc(doc(as('erin'), 'calendars/cal1/members/erin'), member('erin', 'member', { inviteToken: null })));
  });
  it('cannot join as an admin or add somebody else', async () => {
    await assertFails(joinBatch('erin', TOKEN, 'admin'));
    await assertFails(setDoc(doc(as('erin'), 'calendars/cal1/members/carol'), member('carol')));
  });
  it('only the current token works: a reset invite stops working at once', async () => {
    const NEW = 'brandNewInviteToken123456';
    const db = as('alice');
    const b = writeBatch(db);
    b.update(doc(db, 'calendars/cal1'), { inviteToken: NEW });
    b.delete(doc(db, `invites/${TOKEN}`));
    b.set(doc(db, `invites/${NEW}`), { calId: 'cal1', calName: "When's the Party", createdAt: serverTimestamp() });
    await assertSucceeds(b.commit());
    await assertFails(joinBatch('erin', TOKEN));
    await assertSucceeds(joinBatch('erin', NEW));
  });
  it('nobody can forge an invite for a calendar they do not run', async () => {
    await assertFails(setDoc(doc(as('carol'), `invites/${OLD_TOKEN}`), { calId: 'cal1', calName: 'x', createdAt: serverTimestamp() }));
    await assertFails(setDoc(doc(as('bob'), `invites/${OLD_TOKEN}`), { calId: 'cal1', calName: 'x', createdAt: serverTimestamp() }));
    // An admin cannot publish an invite that does not match the calendar's token.
    await assertFails(setDoc(doc(as('alice'), `invites/${OLD_TOKEN}`), { calId: 'cal1', calName: 'x', createdAt: serverTimestamp() }));
  });
});

describe('creating calendars: three per person, enforced here', () => {
  const create = (uid, calId, slot, { withSlot = true, withMember = true, ownerId = uid, role = 'admin' } = {}) => {
    const db = as(uid);
    const token = `token-for-${calId}-0123456789`;
    const b = writeBatch(db);
    if (withSlot) b.set(doc(db, `users/${uid}/owned/${slot}`), { calId });
    b.set(doc(db, `calendars/${calId}`), { ...calendar(ownerId, slot, { inviteToken: token }), createdAt: serverTimestamp() });
    if (withMember) b.set(doc(db, `calendars/${calId}/members/${uid}`), member(uid, role, { inviteToken: token }));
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
    await assertFails(create('erin', 'new1', '4'));
    await assertFails(create('erin', 'new1', '0'));
    await assertFails(create('erin', 'new1', '1', { withMember: false }));
    await assertFails(create('erin', 'new1', '1', { role: 'member' }));
    await assertFails(create('erin', 'new1', '1', { ownerId: 'alice' }));
  });
  it('a fourth calendar is refused', async () => {
    await assertSucceeds(create('erin', 'new1', '1'));
    await assertSucceeds(create('erin', 'new2', '2'));
    await assertSucceeds(create('erin', 'new3', '3'));
    await assertFails(create('erin', 'new4', '1'));
    await assertFails(create('erin', 'new4', '2'));
    await assertFails(create('erin', 'new4', '3'));
    await assertFails(create('erin', 'new4', '4'));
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
});

describe('admins and the owner', () => {
  it('admins can rename, set a background and change roles', async () => {
    const db = as('dave');
    await assertSucceeds(updateDoc(doc(db, 'calendars/cal1'), { name: 'Renamed', updatedAt: serverTimestamp() }));
    await assertSucceeds(setDoc(doc(db, 'calendars/cal1/assets/background'), { data: PHOTO, updatedAt: serverTimestamp() }));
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
    await assertFails(updateDoc(doc(db, 'calendars/cal1'), { ownerId: 'dave', ownerSlot: '' }));
    await assertFails(updateDoc(doc(db, 'calendars/cal1'), { createdAt: serverTimestamp() }));
  });
  it('the owner cannot just walk away', async () => {
    await assertFails(deleteDoc(doc(as('alice'), 'calendars/cal1/members/alice')));
    await assertFails(updateDoc(doc(as('alice'), 'calendars/cal1/members/alice'), { role: 'member' }));
  });
  it('the owner can hand over to another admin and leave in one go', async () => {
    const db = as('alice');
    const b = writeBatch(db);
    b.update(doc(db, 'calendars/cal1'), { ownerId: 'dave', ownerSlot: '' });
    b.delete(doc(db, 'calendars/cal1/members/alice'));
    b.delete(doc(db, 'users/alice/owned/1'));
    await assertSucceeds(b.commit());
  });
  it('the owner cannot hand over to a plain member or a stranger', async () => {
    await assertFails(updateDoc(doc(as('alice'), 'calendars/cal1'), { ownerId: 'bob', ownerSlot: '' }));
    await assertFails(updateDoc(doc(as('alice'), 'calendars/cal1'), { ownerId: 'carol', ownerSlot: '' }));
  });
  it('only the owner can delete the calendar', async () => {
    await assertFails(deleteDoc(doc(as('dave'), 'calendars/cal1')));
    const db = as('alice');
    const b = writeBatch(db);
    b.delete(doc(db, 'calendars/cal1/members/bob'));
    b.delete(doc(db, 'calendars/cal1/members/dave'));
    b.delete(doc(db, 'calendars/cal1/parties/p1'));
    b.delete(doc(db, 'calendars/cal1/assets/background'));
    b.delete(doc(db, `invites/${TOKEN}`));
    b.delete(doc(db, 'calendars/cal1/members/alice'));
    b.delete(doc(db, 'calendars/cal1'));
    b.delete(doc(db, 'users/alice/owned/1'));
    await assertSucceeds(b.commit());
  });
  it('a background must be a small image', async () => {
    const db = as('alice');
    await assertFails(setDoc(doc(db, 'calendars/cal1/assets/background'), { data: 'not an image' }));
    await assertFails(setDoc(doc(db, 'calendars/cal1/assets/background'), { data: 'data:image/webp;base64,' + 'A'.repeat(460000) }));
    await assertFails(setDoc(doc(db, 'calendars/cal1/assets/other'), { data: PHOTO }));
  });
});

describe('parties and votes', () => {
  it('any member can nominate a party in their own name', async () => {
    const db = as('bob');
    await assertSucceeds(setDoc(doc(db, 'calendars/cal1/parties/new'), { ...party('bob'), createdAt: serverTimestamp() }));
    await assertFails(setDoc(doc(db, 'calendars/cal1/parties/fake'), party('alice')));
    await assertFails(setDoc(doc(db, 'calendars/cal1/parties/pre'), party('bob', { status: 'confirmed' })));
    await assertFails(setDoc(doc(db, 'calendars/cal1/parties/stuffed'), party('bob', { votes: { alice: 'going' } })));
    await assertFails(setDoc(doc(db, 'calendars/cal1/parties/bad'), party('bob', { date: 'next Friday' })));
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
    await assertFails(updateDoc(doc(as('dave'), 'calendars/cal1/parties/p1'), { createdBy: 'dave' }));
    await assertSucceeds(deleteDoc(doc(as('bob'), 'calendars/cal1/parties/p1')));
  });
  it('an organiser who leaves can take their name off', async () => {
    await assertSucceeds(updateDoc(doc(as('bob'), 'calendars/cal1/parties/p1'), { createdBy: null, 'votes.bob': deleteField() }));
  });
});

describe('notification requests and shared data', () => {
  it('a member can ask for a push for their own calendar, as themselves', async () => {
    const db = as('bob');
    await assertSucceeds(setDoc(doc(db, 'outbox/a'), { type: 'party_nominated', calId: 'cal1', partyId: 'p1', by: 'bob', at: serverTimestamp() }));
    await assertFails(setDoc(doc(db, 'outbox/b'), { type: 'party_nominated', calId: 'cal1', partyId: 'p1', by: 'alice', at: serverTimestamp() }));
    await assertFails(setDoc(doc(db, 'outbox/c'), { type: 'spam', calId: 'cal1', partyId: 'p1', by: 'bob', at: serverTimestamp() }));
    await assertFails(setDoc(doc(db, 'outbox/d'), { type: 'party_nominated', calId: 'cal2', partyId: 'p1', by: 'bob', at: serverTimestamp() }));
    await assertFails(setDoc(doc(db, 'outbox/e'), { type: 'party_nominated', calId: 'cal1', partyId: 'p1', by: 'bob', at: serverTimestamp(), title: 'Custom text' }));
    await assertFails(getDoc(doc(db, 'outbox/a')));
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

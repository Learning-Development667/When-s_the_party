// Fills the local test emulators with a realistic group for the device checks:
// Mark's "When's the Party" with four friends, busy dates, a confirmed party and
// one being voted on. Prints { calId, partyId, partyDate, month } as JSON.
// Usage (emulators running): node tests/devices/seed.mjs
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, writeBatch, Timestamp } from 'firebase/firestore';
import { addDays, dowOf, todayYmd } from '../../src/lib/dates.js';

const AUTH = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key';
async function makeUser(who) {
  const res = await fetch(AUTH, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: `${who}@devices.test`, password: 'devices-demo', returnSecureToken: true }) });
  const body = await res.json();
  if (!body.localId) throw new Error(`Could not create ${who}: ${JSON.stringify(body)}`);
  return body.localId;
}

const today = todayYmd();
const now = Timestamp.now();
const pad = (n) => String(n).padStart(2, '0');
const range = (from, to) => { const out = {}; for (let d = from; d <= to; d = addDays(d, 1)) out[d] = 'b'; return out; };
// The next Saturday at least three weeks away, for the party.
let partyDate = addDays(today, 21);
while (dowOf(partyDate) !== 6) partyDate = addDays(partyDate, 1);
const brunchDate = addDays(partyDate, 14);

const people = [
  { who: 'mark', name: 'Mark Brown', birthday: { d: 14, m: 12 }, days: {}, repeat: { 2: 'b' } },
  { who: 'sam', name: 'Sam Taylor', birthday: { d: Number(addDays(today, 9).slice(8)), m: Number(addDays(today, 9).slice(5, 7)) }, days: range(addDays(today, 7), addDays(today, 15)), repeat: {} },
  { who: 'priya', name: 'Priya Shah', birthday: null, days: { ...range(addDays(today, 20), addDays(today, 24)), [addDays(partyDate, 1)]: 'm' }, repeat: { 5: 'e' } },
  { who: 'jo', name: 'Jo Williams-Fitzgerald', birthday: null, days: {}, repeat: {} },
  { who: 'alex', name: 'Alex Kim', birthday: { d: 2, m: 3 }, days: range(addDays(today, 40), addDays(today, 52)), repeat: {} },
];
for (const p of people) p.uid = await makeUser(p.who);
const [mark, sam, priya, jo] = people;

const env = await initializeTestEnvironment({ projectId: 'demo-get-together', firestore: { host: '127.0.0.1', port: 8080 } });
const calId = 'whensthepartydemo';
const partyId = 'christmasdrinks';
const token = 'demoInviteToken0123456789';
await env.withSecurityRulesDisabled(async (ctx) => {
  const db = ctx.firestore();
  const b = writeBatch(db);
  b.set(doc(db, 'calendars', calId), { name: "When's the Party", ownerId: mark.uid, ownerSlot: '1', createdAt: now, inviteToken: token, background: { type: 'builtin', id: 'whens-the-party', v: 0 } });
  b.set(doc(db, 'invites', token), { calId, calName: "When's the Party", createdAt: now });
  b.set(doc(db, 'users', mark.uid, 'owned', '1'), { calId });
  for (const p of people) {
    const key = p.birthday ? `${pad(p.birthday.m)}-${pad(p.birthday.d)}` : null;
    b.set(doc(db, 'users', p.uid), {
      displayName: p.name, birthday: p.birthday, birthdayKey: key, photoV: 0, calendarIds: [calId], homeCalId: p === mark ? calId : null,
      notify: { partyNew: true, voteClosing: true, partyConfirmed: true, birthdays: true, nudges: true },
      overlays: { f1: true, bankHolidays: true, special: true, birthdays: true }, theme: 'system', tourSeen: true, fcmTokens: {},
      datesUpdatedAt: now, createdAt: now,
    });
    const av = { days: p.days, repeat: p.repeat, auto: {}, updatedAt: now };
    b.set(doc(db, 'users', p.uid, 'private', 'availability'), av);
    b.set(doc(db, 'calendars', calId, 'availability', p.uid), av);
    b.set(doc(db, 'calendars', calId, 'members', p.uid), { uid: p.uid, displayName: p.name, photoV: 0, birthday: p.birthday, role: p === mark ? 'admin' : 'member', joinedAt: now, inviteToken: token });
  }
  const deadline = (ymd) => Timestamp.fromDate(new Date(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8), 23, 59));
  b.set(doc(db, 'calendars', calId, 'parties', partyId), {
    title: 'Christmas drinks at The Crown', date: partyDate, time: '19:30', place: 'The Crown, High Street',
    details: 'Secret Santa, £15 limit. Bring your gift wrapped!', voteDeadline: deadline(addDays(partyDate, -3)), status: 'confirmed',
    createdBy: mark.uid, createdAt: now, confirmedBy: mark.uid, confirmedAt: now, votes: { [mark.uid]: 'going', [sam.uid]: 'going', [priya.uid]: 'maybe', [jo.uid]: 'cant' },
  });
  b.set(doc(db, 'calendars', calId, 'parties', 'newyearbrunch'), {
    title: 'New Year brunch', date: brunchDate, time: '11:00', place: '', details: '', voteDeadline: deadline(addDays(brunchDate, -2)), status: 'proposed',
    createdBy: sam.uid, createdAt: now, confirmedBy: null, confirmedAt: null, votes: { [sam.uid]: 'going', [mark.uid]: 'maybe' },
  });
  await b.commit();
});
await env.cleanup();
console.log(JSON.stringify({ calId, partyId, partyDate, month: partyDate.slice(0, 7) }));

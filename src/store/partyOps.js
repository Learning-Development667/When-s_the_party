// Nominating, voting on and confirming parties.
import { doc, collection, writeBatch, updateDoc, deleteDoc, deleteField, serverTimestamp, Timestamp } from 'firebase/firestore';
import { db } from '../firebase.js';
import { user } from './session.js';
import { settle } from './profile.js';
import { addDays, londonEndOfDay, todayYmd } from '../lib/dates.js';

const uid = () => user.value.uid;
const partyRef = (calId, id) => doc(db, 'calendars', calId, 'parties', id);

/** Voting closes at 23:59 UK time on the chosen day, whatever time zone the phone is in. */
export function deadlineFrom(ymd) {
  return Timestamp.fromDate(londonEndOfDay(ymd));
}

function clean(fields) {
  return {
    title: fields.title.trim().replace(/\s+/g, ' ').slice(0, 80),
    date: fields.date,
    time: fields.time || '',
    place: (fields.place || '').trim().slice(0, 120),
    details: (fields.details || '').trim().slice(0, 2000),
    voteDeadline: deadlineFrom(fields.deadline),
  };
}

function ask(batch, type, calId, partyId) {
  // A request for the scheduled job to send a push. The app can never read these back.
  // The id is fixed, so a party can only have one request of each kind waiting.
  batch.set(doc(db, 'outbox', `${calId}_${partyId}_${type}`), { type, calId, partyId, by: uid(), at: serverTimestamp() });
}

/** Returns { id, saved }: saved is 'queued' when the party is only on this phone so far. */
export async function nominateParty(calId, fields) {
  const ref = doc(collection(db, 'calendars', calId, 'parties'));
  const batch = writeBatch(db);
  batch.set(ref, {
    ...clean(fields), status: 'proposed', createdBy: uid(), createdAt: serverTimestamp(),
    confirmedBy: null, confirmedAt: null, votes: { [uid()]: 'going' },
  });
  ask(batch, 'party_nominated', calId, ref.id);
  const saved = await settle(batch.commit());
  return { id: ref.id, saved };
}

/**
 * Saves changes to a party. Moving it to a new date clears everyone's replies (they
 * answered for the old date) and puts it back to a vote, with the person moving it going.
 */
export async function updateParty(calId, party, fields) {
  const batch = writeBatch(db);
  const moved = fields.date !== party.date;
  const keep = moved ? {} : { voteDeadline: party.voteDeadline };
  const changes = { ...clean(fields), ...(fields.deadlineTouched || moved ? {} : keep), updatedAt: serverTimestamp() };
  if (moved) Object.assign(changes, { votes: { [uid()]: 'going' }, status: 'proposed', confirmedBy: null, confirmedAt: null });
  batch.update(partyRef(calId, party.id), changes);
  ask(batch, 'party_updated', calId, party.id);
  return settle(batch.commit());
}

/** value: 'going' | 'maybe' | 'cant' | null (withdraw) */
export function castVote(calId, partyId, value) {
  return settle(updateDoc(partyRef(calId, partyId), { [`votes.${uid()}`]: value || deleteField() }));
}

export async function confirmParty(calId, partyId) {
  const batch = writeBatch(db);
  batch.update(partyRef(calId, partyId), { status: 'confirmed', confirmedBy: uid(), confirmedAt: serverTimestamp() });
  ask(batch, 'party_confirmed', calId, partyId);
  return settle(batch.commit());
}

/** Back to voting. If voting had already closed, it reopens until the day before the party (or today). */
export function reopenParty(calId, party) {
  const changes = { status: 'proposed', confirmedBy: null, confirmedAt: null };
  const closed = party.voteDeadline && party.voteDeadline.toMillis && party.voteDeadline.toMillis() <= Date.now();
  if (closed) {
    const today = todayYmd();
    const before = addDays(party.date, -1);
    changes.voteDeadline = deadlineFrom(before > today ? before : today);
  }
  return settle(updateDoc(partyRef(calId, party.id), changes));
}

export function deleteParty(calId, partyId) {
  return settle(deleteDoc(partyRef(calId, partyId)));
}

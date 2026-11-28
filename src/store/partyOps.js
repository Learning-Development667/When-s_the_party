// Nominating, voting on and confirming parties.
import { doc, collection, writeBatch, updateDoc, deleteDoc, deleteField, serverTimestamp, Timestamp } from 'firebase/firestore';
import { db } from '../firebase.js';
import { user } from './session.js';
import { settle } from './profile.js';
import { parts } from '../lib/dates.js';

const uid = () => user.value.uid;
const partyRef = (calId, id) => doc(db, 'calendars', calId, 'parties', id);

/** Voting closes at the end of the chosen day. */
export function deadlineFrom(ymd) {
  const p = parts(ymd);
  return Timestamp.fromDate(new Date(p.y, p.m - 1, p.d, 23, 59, 0));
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

export async function nominateParty(calId, fields) {
  const ref = doc(collection(db, 'calendars', calId, 'parties'));
  const batch = writeBatch(db);
  batch.set(ref, {
    ...clean(fields), status: 'proposed', createdBy: uid(), createdAt: serverTimestamp(),
    confirmedBy: null, confirmedAt: null, votes: { [uid()]: 'going' },
  });
  ask(batch, 'party_nominated', calId, ref.id);
  await settle(batch.commit());
  return ref.id;
}

export async function updateParty(calId, partyId, fields) {
  const batch = writeBatch(db);
  batch.update(partyRef(calId, partyId), { ...clean(fields), updatedAt: serverTimestamp() });
  ask(batch, 'party_updated', calId, partyId);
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

export function reopenParty(calId, partyId) {
  return settle(updateDoc(partyRef(calId, partyId), { status: 'proposed', confirmedBy: null, confirmedAt: null }));
}

export function deleteParty(calId, partyId) {
  return settle(deleteDoc(partyRef(calId, partyId)));
}

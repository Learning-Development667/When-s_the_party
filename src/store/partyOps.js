// Nominating, voting on and confirming parties.
import { doc, collection, writeBatch, updateDoc, deleteField, serverTimestamp, Timestamp, getDocFromServer } from 'firebase/firestore';
import { db } from '../firebase.js';
import { user } from './session.js';
import { settle } from './profile.js';
import { addDays, londonEndOfDay, ukTodayYmd } from '../lib/dates.js';
import { isTidyUp, votesAfterMove } from '../lib/parties.js';
import { inTime } from '../lib/settle.js';
import { partyChange, partyChangeText, voteRefusalText } from '../lib/twoDevices.js';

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

/**
 * Asks the scheduled job to work out party days again for everyone in this group: a confirmed
 * party that is sent back to a vote or called off no longer makes the people going busy in
 * their other groups (src/lib/partyFold.js). One request per group can be waiting. Moving a
 * party asks too, through party_updated.
 */
function askPartyDays(batch, calId) {
  batch.set(doc(db, 'outbox', `${calId}_party_days`), { type: 'party_days', calId, by: uid(), at: serverTimestamp() });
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
 * Saves changes to a party. edits holds only what was changed in the form (partyEdits in
 * src/lib/parties.js), so an edit made on another phone meanwhile is never undone. Moving it
 * to a new date clears everyone's replies (they answered for the old date) and puts it back
 * to a vote, with the organiser still Going (votesAfterMove).
 */
export async function updateParty(calId, party, edits) {
  const batch = writeBatch(db);
  const changes = {};
  if ('title' in edits) changes.title = edits.title.trim().replace(/\s+/g, ' ').slice(0, 80);
  if ('date' in edits) changes.date = edits.date;
  if ('time' in edits) changes.time = edits.time || '';
  if ('place' in edits) changes.place = (edits.place || '').trim().slice(0, 120);
  if ('details' in edits) changes.details = (edits.details || '').trim().slice(0, 2000);
  if (edits.deadline) changes.voteDeadline = deadlineFrom(edits.deadline);
  const moved = 'date' in changes && changes.date !== party.date;
  if (moved) Object.assign(changes, { votes: votesAfterMove(party), status: 'proposed', confirmedBy: null, confirmedAt: null });
  changes.updatedAt = serverTimestamp();
  batch.update(partyRef(calId, party.id), changes);
  ask(batch, 'party_updated', calId, party.id);
  return settle(batch.commit());
}

/**
 * value: 'going' | 'maybe' | 'cant' | null (withdraw). The vote carries the date it was cast for
 * (shownDate), as a confirm does: the rules refuse it if the party has moved meanwhile, so a
 * vote kept on a phone with no signal can't land on a new date nobody answered (beta round 5).
 * A refusal says why in plain words (voteRefusalText); one that comes back after the phone has
 * moved on (the vote was kept on the phone) goes to onLateRefusal.
 */
export async function castVote(calId, partyId, value, shownDate, { onLateRefusal } = {}) {
  const commit = updateDoc(partyRef(calId, partyId), { [`votes.${uid()}`]: value || deleteField(), ...(shownDate ? { date: shownDate } : {}) });
  const explain = async (err) => {
    if (!err || (err.code !== 'permission-denied' && err.code !== 'not-found')) return err;
    try {
      const snap = await inTime(getDocFromServer(partyRef(calId, partyId)), 4000);
      const text = voteRefusalText({ date: shownDate }, snap.exists() ? snap.data() : null, Date.now());
      if (!text) return err;
      const e = new Error(text);
      e.userMessage = text;
      e.code = 'gt/party-changed';
      return e;
    } catch { return err; }
  };
  let saved;
  try { saved = await settle(commit); }
  catch (err) { throw await explain(err); }
  if (saved === 'queued' && onLateRefusal) {
    commit.catch(async (err) => {
      const e = await explain(err);
      if (e && e.userMessage) onLateRefusal(e.userMessage);
    });
  }
  return saved;
}

/**
 * A change refused because the party moved or was called off on another phone first: the
 * plain reason, read from the server, instead of "You don't have permission" (beta round 3).
 */
async function explainRefusal(err, calId, partyId, shown, kind) {
  if (!err || (err.code !== 'permission-denied' && err.code !== 'not-found')) return err;
  try {
    const snap = await inTime(getDocFromServer(partyRef(calId, partyId)), 4000);
    const live = snap.exists() ? snap.data() : null;
    const why = partyChange(shown, live);
    if (!why) return err;
    const e = new Error(partyChangeText(why, kind, live));
    e.userMessage = e.message;
    e.code = 'gt/party-changed';
    return e;
  } catch { return err; }
}

/**
 * Confirms the party on the date the person saw (shownDate). The date is written too, and the
 * rules refuse a confirm that changes the date, so if the party was moved on another phone
 * meanwhile the confirm is refused rather than landing on a date nobody replied to.
 */
export async function confirmParty(calId, partyId, shownDate, { onLateRefusal } = {}) {
  const batch = writeBatch(db);
  batch.update(partyRef(calId, partyId), {
    status: 'confirmed', confirmedBy: uid(), confirmedAt: serverTimestamp(), ...(shownDate ? { date: shownDate } : {}),
  });
  ask(batch, 'party_confirmed', calId, partyId);
  const commit = batch.commit();
  let saved;
  try { saved = await settle(commit); }
  catch (err) { throw await explainRefusal(err, calId, partyId, { date: shownDate }, 'confirm'); }
  // Kept on this phone with no signal: if the party moved meanwhile, the server refuses it once
  // the signal is back, and onLateRefusal gets the reason so the screen can say so.
  if (saved === 'queued' && onLateRefusal) {
    commit.catch(async (err) => {
      const e = await explainRefusal(err, calId, partyId, { date: shownDate }, 'confirm');
      if (e && e.userMessage) onLateRefusal(e.userMessage);
    });
  }
  return saved;
}

/**
 * Back to voting. If voting had already closed, it reopens until the day before the party (or
 * today, both UK days). Everyone told it was on hears it isn't confirmed any more.
 */
export function reopenParty(calId, party) {
  const changes = { status: 'proposed', confirmedBy: null, confirmedAt: null };
  const closed = party.voteDeadline && party.voteDeadline.toMillis && party.voteDeadline.toMillis() <= Date.now();
  if (closed) {
    const today = ukTodayYmd();
    const before = addDays(party.date, -1);
    changes.voteDeadline = deadlineFrom(before > today ? before : today);
  }
  const batch = writeBatch(db);
  batch.update(partyRef(calId, party.id), changes);
  ask(batch, 'party_updated', calId, party.id);
  askPartyDays(batch, calId);
  return settle(batch.commit()).catch(async (err) => { throw await explainRefusal(err, calId, party.id, { date: party.date }, 'reopen'); });
}

/**
 * Calls a party off. The request for the "called off" push carries the party's title and
 * date, as the party itself will have gone by the time the job runs. A party whose day has
 * already gone is only taken off the list: no push is asked for (isTidyUp).
 */
export function deleteParty(calId, party) {
  const batch = writeBatch(db);
  batch.delete(partyRef(calId, party.id));
  if (!isTidyUp(party, ukTodayYmd())) {
    batch.set(doc(db, 'outbox', `${calId}_${party.id}_party_cancelled`), {
      type: 'party_cancelled', calId, partyId: party.id, title: party.title, date: party.date, by: uid(), at: serverTimestamp(),
    });
  }
  askPartyDays(batch, calId);
  return settle(batch.commit()).catch(async (err) => { throw await explainRefusal(err, calId, party.id, {}, 'remove'); });
}

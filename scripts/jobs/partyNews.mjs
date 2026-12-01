// Which follow-up push a party needs, worked out from what people were last told about it.
// Pure, so it's covered by unit tests (tests/unit/jobs.test.js); run.mjs does the reading,
// sending and saving.
//
// notifyLog/{calId}_{partyId}.told is { date, on, state }: the date people were last told,
// whether they were ever told "It's on", and whether that was a confirmed party or a vote.

/** What people were last told about a party, or null if nobody has been told anything. */
export function toldBefore(log = {}) {
  if (log.told && typeof log.told === 'object') return log.told;
  // Older logs don't say which date: no move can be spotted, the rest works.
  if (log.confirmedFor) return { date: null, on: true, state: 'confirmed' };
  if (log.nominated) return { date: null, on: false, state: 'proposed' };
  return null;
}

/**
 * After a party_updated request (an edit, a move, or Back to voting) or a party_cancelled one
 * (with the party's date and the UK date, for a party_cancelled):
 * returns { kind: 'moved' | 'reopened' | 'cancelled', pref, told } or null for no push.
 * party is the party now (null when it has been called off). told is what to save as told
 * next (null to forget the party). pref is the notification setting it goes out under:
 * news about a party people were told is on goes with "Party confirmed", otherwise with
 * "New party suggested".
 */
export function partyNews({ type, party, log, date = '', ukToday = '' }) {
  const told = toldBefore(log);
  if (!told) return null;
  const pref = told.on ? 'partyConfirmed' : 'partyNew';
  // A suggestion that's withdrawn needs no push; a party people were told is on does, unless
  // its day has already gone: removing last month's party is tidying up, not calling it off
  // (beta rounds 4 and 5). date is the party's own (it has gone by now), ukToday the UK date.
  if (type === 'party_cancelled') {
    if (date && ukToday && date < ukToday) return null;
    return told.on ? { kind: 'cancelled', pref, told: null } : null;
  }
  if (type !== 'party_updated' || !party) return null;
  const next = { date: party.date, on: told.on, state: party.status };
  if (told.date && party.date !== told.date) return { kind: 'moved', pref, told: next };
  if (told.state === 'confirmed' && party.status === 'proposed') return { kind: 'reopened', pref: 'partyConfirmed', told: next };
  return null;
}

/**
 * Should a "voting closes in 24 hours" reminder still go? Only for a party still up for a
 * vote, with the same deadline it was set for, still ahead, and a party day not yet past.
 */
export function reminderWanted(party, deadlineMs, { now = Date.now(), ukToday } = {}) {
  if (!party || party.status !== 'proposed') return false;
  const ms = party.voteDeadline && party.voteDeadline.toMillis ? party.voteDeadline.toMillis() : null;
  if (ms == null || ms !== deadlineMs || ms <= now) return false;
  return !ukToday || party.date >= ukToday;
}

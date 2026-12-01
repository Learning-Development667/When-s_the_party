// Small rules about parties, shared by every screen so they all agree.
// Parties are UK events: every `today` here is the UK date (ukTodayYmd / useUkToday), so a
// friend in New York or Sydney sees the same past, voting and deadline as friends in the UK.
import { fmtDay, isValidYmd, londonEndOfDay, londonMoment } from './dates.js';

/** Is voting still open (before the deadline)? */
export const votingOpen = (party) => {
  const d = party.voteDeadline && party.voteDeadline.toDate ? party.voteDeadline.toDate() : null;
  return !d || d.getTime() > Date.now();
};

/** A party people can still vote on: suggested, not yet happened, deadline not passed. */
export const openForVotes = (party, today) => party.status === 'proposed' && party.date >= today && votingOpen(party);

/** A party waiting for my vote. */
export const needsMyVote = (party, me, today) => openForVotes(party, today) && !(party.votes && party.votes[me]);

/** Can I vote (or change my vote) now? Open voting, or a confirmed party that hasn't happened yet. */
export const canVoteNow = (party, today) => party.date >= today && (party.status === 'confirmed' || votingOpen(party));

/**
 * What's stopping the Suggest or Edit party form from saving, first problem first.
 * Each problem names the box it is about (title, date or deadline), so the message can
 * be tied to that box and the cursor put back in it.
 * party: the party being edited (or null for a new one). parties: the group's parties.
 */
export function partyProblems({ title, date, deadline, today, party = null, existingDeadline = '', parties = [] }) {
  const out = [];
  if (!String(title || '').trim()) out.push({ field: 'title', text: 'Give it a name.' });
  if (!isValidYmd(date)) out.push({ field: 'date', text: 'Choose a date.' });
  else if (date < today && (!party || date !== party.date)) out.push({ field: 'date', text: 'The date has already passed.' });
  const moved = !!party && isValidYmd(date) && date !== party.date;
  // A confirmed party keeps its date: no voting deadline to worry about unless it moves.
  const askDeadline = !party || moved || party.status !== 'confirmed';
  // One party a day: suggest a different date, or vote on the one already there.
  const clash = isValidYmd(date) && parties.find((p) => p.date === date && (!party || p.id !== party.id) && p.status !== 'cancelled');
  if (clash) out.push({ field: 'date', text: `"${clash.title}" is already on ${fmtDay(date)}. Pick another day, or vote on that one.` });
  if (askDeadline) {
    if (!isValidYmd(deadline)) out.push({ field: 'deadline', text: 'Choose when voting closes.' });
    else if (isValidYmd(date) && deadline > date) out.push({ field: 'deadline', text: 'Voting should close on or before the party date.' });
    else if ((!party || moved || deadline !== existingDeadline) && deadline < today) out.push({ field: 'deadline', text: 'Voting can\'t close in the past.' });
  }
  return { problems: out, moved, askDeadline };
}

/**
 * What a party card says about my reply: 'needed' while voting is open and I haven't replied
 * (the same parties the Parties badge and Vote now count), 'going?' for a confirmed party
 * still to come that I haven't answered, otherwise null.
 */
export function myReplyPrompt(party, me, today) {
  if (needsMyVote(party, me, today)) return 'needed';
  if (party.status === 'confirmed' && party.date >= today && !(party.votes && party.votes[me])) return 'going?';
  return null;
}

/**
 * The next confirmed party across my groups for Home's countdown, skipping any I've said I
 * can't make. A party counts until the end of its UK day. cals: calendar entries
 * ({ id, status, data, parties }). Returns { when, start, party, cal } or null.
 */
export function nextPartyFor(cals, me, now = Date.now()) {
  let best = null;
  for (const cal of cals) {
    if (!cal || cal.status !== 'ok') continue;
    for (const p of cal.parties || []) {
      if (p.status !== 'confirmed') continue;
      if (p.votes && p.votes[me] === 'cant') continue;
      const when = londonEndOfDay(p.date).getTime();
      if (when < now) continue;
      if (!best || when < best.when) best = { when, party: p, cal, start: londonMoment(p.date, p.time || '00:00').getTime() };
    }
  }
  return best;
}

/**
 * The replies a party keeps when it moves to a new date. Everyone answered for the old date,
 * so they're cleared, but whoever suggested it stays Going: the organiser moving their own
 * party, or an admin moving it for them (the admin isn't put down as Going for it, and
 * says again on the new date like everyone else).
 */
export function votesAfterMove(party) {
  // An organiser who has left: nobody is put down as Going without saying so.
  return party.createdBy ? { [party.createdBy]: 'going' } : {};
}

const FORM_FIELDS = ['title', 'date', 'time', 'place', 'details'];
const norm = (k, v) => (k === 'title' ? String(v || '').trim().replace(/\s+/g, ' ') : k === 'place' || k === 'details' ? String(v || '').trim() : String(v || ''));

/**
 * Only what the person changed in the Edit party form, compared with the party as the form
 * opened (base), so saving the place never undoes a move made on another phone meanwhile.
 * deadline is sent when it was changed, or with a move (the form picks a fresh one).
 * Returns { title?, date?, time?, place?, details?, deadline? }.
 */
export function partyEdits(base, form, baseDeadline = '') {
  const out = {};
  for (const k of FORM_FIELDS) if (norm(k, form[k]) !== norm(k, base[k])) out[k] = form[k];
  if (form.deadline && ('date' in out || form.deadline !== baseDeadline)) out.deadline = form.deadline;
  return out;
}

const deadlineMs = (party) => (party.voteDeadline && party.voteDeadline.toMillis ? party.voteDeadline.toMillis()
  : party.voteDeadline && party.voteDeadline.toDate ? party.voteDeadline.toDate().getTime() : Infinity);

/**
 * The votes waiting for me across my groups, the one closing soonest first (then the earliest
 * party), so Home's "What's next" never chases a party weeks away while a sooner vote closes
 * (beta round 4). items: [{ party, cal }]. Returns the same items, filtered and sorted.
 */
export function votesWaiting(items, me, today) {
  return items.filter(({ party }) => needsMyVote(party, me, today))
    .sort((a, b) => deadlineMs(a.party) - deadlineMs(b.party) || String(a.party.date).localeCompare(String(b.party.date)));
}

/**
 * Has the Suggest or Edit party form been changed from how it opened? start: the form's values
 * as it opened ({ title, date, time, place, details, deadline }). The date and time count as
 * much as the name (beta round 4); the voting deadline counts once it has been changed by hand.
 */
export function partyFormChanged(start, form, { touchedDeadline = false } = {}) {
  const now = { ...form, deadline: touchedDeadline ? form.deadline : start.deadline };
  return Object.keys(partyEdits(start, now, start.deadline || '')).length > 0;
}

/**
 * A party that isn't in the group's list: what the party page should say (beta round 5).
 * 'gone' (called off) only once the server has confirmed the list, or this list had the party
 * and lost it. Otherwise the list is only the phone's own copy and the party may be too new
 * for it: 'loading' while there's hope, 'not-here' with no signal (or after a long wait).
 */
export function missingParty({ synced, seen = false, online = true, waitedLong = false }) {
  if (synced || seen) return 'gone';
  return !online || waitedLong ? 'not-here' : 'loading';
}

/**
 * Is deleting this party tidying up rather than calling it off? True once its UK day has gone
 * (today: the UK date): nobody is told, and the screen asks "Remove this party?" (beta rounds
 * 4 and 5).
 */
export const isTidyUp = (party, today) => !!party && typeof party.date === 'string' && !!today && party.date < today;

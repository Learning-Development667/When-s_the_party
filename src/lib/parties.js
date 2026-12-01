// Small rules about parties, shared by every screen so they all agree.
import { fmtDay, isValidYmd } from './dates.js';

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

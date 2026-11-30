// Small rules about parties, shared by every screen so they all agree.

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

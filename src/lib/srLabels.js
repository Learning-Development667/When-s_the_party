// Words for screen readers only, kept apart so they can be tested (beta round 5).

/**
 * The Home "Next party" card's name: everything the card shows, not just the title.
 * group, title: names. day: the long date ("Saturday 14 March"). time: the time words
 * ("7:30pm", maybe "7:30pm UK time") or ''. when: "in 19 days", "tomorrow" or "today".
 * now: true once it has started.
 */
export function nextPartyLabel({ group, title, day, time, when, now = false }) {
  const parts = [`Next party, ${group}: ${title}`, time ? `${day} at ${time}` : day];
  parts.push(now ? 'it\'s party time' : when);
  return parts.filter(Boolean).join(', ');
}

const VOTE_WORDS = { going: 'Going', maybe: 'Maybe', cant: 'Can\'t' };

/**
 * What a screen reader hears once a vote has gone in. value: the new vote ('going', 'maybe',
 * 'cant') or null when withdrawn. saved: what settle() said ('saved' or 'queued').
 */
export function voteSavedText(value, saved) {
  const what = value ? `Your vote is ${VOTE_WORDS[value] || value}.` : 'Your vote is withdrawn.';
  return saved === 'queued' ? `${what} It's saved on this phone and goes to your group when you're back online.` : `${what} Saved.`;
}

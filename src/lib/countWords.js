// Counts in words, so every number on screen reads right and agrees with the others
// (beta round 3: "1 of 2 have added dates", "Top 5 best dates" over two rows).
import { answeredForAll } from './scoring.js';

/** "has" for one, "have" for any other number: "1 of 2 has added dates". */
export const hasHave = (n) => (n === 1 ? 'has' : 'have');

/** The Dates tab's line: "All 4 have added dates", "Both have added dates", "1 of 2 has added dates", or just me. */
export function addedDatesLine(total, added) {
  if (total === 1) return added ? 'You\'ve added your dates' : 'You haven\'t added dates yet';
  if (added >= total) return total === 2 ? 'Both have added dates' : `All ${total} have added dates`;
  if (added === 0) return 'Nobody has added dates yet';
  return `${added} of ${total} ${hasHave(added)} added dates`;
}

/** "Top 5 best dates" only when there are 5; "Best dates" for fewer, "Best date" for one. */
export const topTitle = (n) => (n === 5 ? 'Top 5 best dates' : n === 1 ? 'Best date' : 'Best dates');

/**
 * "Based on all 4 people" or "Based on 2 of 4 people · 2 haven't added dates for these days",
 * and never "Based on 0 of 4 people": nobody has answered for every one of the days.
 */
export function basedOnLine(scores, total) {
  const n = answeredForAll(scores);
  if (total === 1) return n ? 'Based on your dates' : 'You haven\'t added dates for these days yet';
  if (n >= total) return total === 2 ? 'Based on both of you' : `Based on all ${total} people`;
  if (n === 0) return 'Nobody has added dates for all of these days yet';
  const k = total - n;
  return `Based on ${n} of ${total} people · ${k} ${k === 1 ? 'hasn\'t' : 'haven\'t'} added dates for these days`;
}

/** The heading over people who haven't added dates for a day: one person or more. */
export const waitingTitle = (n) => (n === 1 ? 'Hasn\'t added dates' : 'Haven\'t added dates');

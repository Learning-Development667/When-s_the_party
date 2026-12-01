// What one of my own days says about itself, in the day panel in My dates. Pure, unit tested.
import { STATUS_LABEL } from './scoring.js';

/**
 * The line under the date: [before, the bold words, after].
 * current: what the day counts as for me (b, m, e, a or f). source: where that comes from
 * (markSource: 'hand', 'pattern', 'party', 'blank' or 'unset'; 'unset' has its own notice).
 * A blank day is never "Marked as": nothing was marked, it only counts as free (or busy,
 * when I mark the days I'm free).
 */
export function dayMarkLine(current, source) {
  const word = STATUS_LABEL[current] || 'Free';
  if (source === 'blank') {
    return current === 'b'
      ? ['', 'Not marked', ' (counts as busy, as you mark the days you\'re free)']
      : ['', 'Not marked', ' (counts as free)'];
  }
  if (source === 'pattern') return ['Marked as ', word, ' by your weekly pattern'];
  if (source === 'party') return ['Marked as ', word, ' because you\'re going to a party'];
  return ['Marked as ', word, ''];
}

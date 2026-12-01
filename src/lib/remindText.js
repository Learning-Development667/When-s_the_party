// The words for "Remind them": who it's for, by first name, and what to add. Kept apart from
// the button (src/ui/remind.jsx) so the wording can be tested on its own.
import { firstName } from './links.js';
import { MONTHS } from './dates.js';

/**
 * First names, except where two of them are the same: then those people keep their full names,
 * so a reminder never says "Sam and Sam" (beta round 5). Used by every reminder and the
 * must-have filter chip.
 */
export function shortNames(names) {
  const list = (names || []).map((n) => String(n || '').trim()).filter(Boolean);
  const firsts = list.map(firstName);
  return list.map((n, i) => (firsts.filter((f) => f === firsts[i]).length > 1 ? n : firsts[i]));
}

/** Up to this many first names in a reminder; more than that and it's for "everyone". */
export const MAX_NAMES = 6;

/** "Fred", "Fred and Gina", "Fred, Gina and Hal" (up to 6), or '' for more. */
export function namesList(names) {
  const n = names.filter(Boolean);
  if (!n.length || n.length > MAX_NAMES) return '';
  if (n.length === 1) return n[0];
  return `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`;
}

/**
 * The message: who it's for (by first name, up to 6), what to do and the group's link.
 * month ("December"): they've added dates, just not for that month, so ask for that.
 */
export function remindMessage({ names = [], group, url, month = '' }) {
  const who = namesList(shortNames(names));
  const what = month ? `your dates for ${month}` : 'your dates';
  const ask = `${who ? `${who}, can you` : 'Can you'} add ${what} on The Get Together${group ? ` for "${group}"` : ''}?`;
  return `${ask} Then we can find a day everyone can make: ${url}`;
}

/** Who the button names: "Mia", "Mia and Ravi", or "the 5" (it always says who it chases). */
export function remindWho(names) {
  const n = shortNames(names);
  if (n.length === 1) return n[0];
  if (n.length === 2) return `${n[0]} and ${n[1]}`;
  return `the ${n.length}`;
}

/**
 * The month to ask for, from scoreDay results: when every one of them who hasn't answered
 * has added some dates (just not for this month) and the days are all in one month, its
 * name ("December"); otherwise '' and the reminder asks for their dates in general.
 */
export function remindMonth(scores) {
  const list = [].concat(scores || []).filter(Boolean);
  if (!list.length) return '';
  const key = list[0].ymd.slice(0, 7);
  if (list.some((s) => s.ymd.slice(0, 7) !== key)) return '';
  const waiting = list.flatMap((s) => [...s.free, ...s.maybe, ...s.busy]).filter((e) => e.noDates);
  if (!waiting.length || !waiting.every((e) => e.partial)) return '';
  return MONTHS[Number(key.slice(5, 7)) - 1];
}

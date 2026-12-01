// Party days in my groups' copies of my dates, without saying they're party days.
//
// When I'm going to a confirmed party in one group, my other groups see that day as Busy
// (Might go: Maybe), and never why. My own master copy (users/{uid}/private/availability,
// which only I can read) keeps those days in a layer of their own ("auto"), so My dates can
// show them as party days and they can come off again when the party moves or is called off.
//
// The copies my groups read (calendars/{id}/availability/{uid}) have no such layer. There the
// party days are folded into the ordinary day marks, as plain status letters, so nothing in
// the saved data marks a day as a party day (beta round 2, privacy). The result is what my
// groups saw before: a party day beats a routine mark exactly as statusOn says.
//
// Only inside the range I've answered myself (beta rounds 4 and 5). A party day is folded in
// only where my groups would already count me as having answered that day: marking busy days,
// a month up to how far ahead I've answered (my own marks, patterns and "checked up to" month,
// never the party days); marking free days, a month I've filled in with a Free mark, or a day
// I've marked or have a pattern on. Outside that range the day is simply left out, so it reads
// "hasn't added dates" like the rest of that month. Folding it in there would make my groups
// count me as having filled in the whole month (a month of false "Everyone free"), and keeping
// a note of my horizon beside a busy day past it would tell them it's a party.
//
// Used by the app (src/store/calendarOps.js) and by the scheduled job (scripts/jobs/run.mjs),
// so both write the same thing.
import { applyDiff } from './availDiff.js';
import { answeredOn, freeCoverage, partyBeats } from './scoring.js';

/**
 * The day marks my groups get: my own marks with the party days folded in, inside the range
 * I've answered myself (see above). When I mark my free days, a party can beat a Free mark; if
 * that was the only Free mark in its month, the Free mark is kept instead, so the month still
 * counts as filled in (otherwise the rest of the month would quietly turn from busy to "hasn't
 * added dates").
 */
export function foldedDays(av) {
  const src = av || {};
  const days = { ...(src.days || {}) };
  const free = src.mode === 'free';
  // What I've answered myself: my marks without the party layer (or any vote).
  const mine = { ...src, auto: {} };
  delete mine.vote;
  const beaten = {}; // month -> the first party day in it that beat a Free mark
  for (const [ymd, party] of Object.entries(src.auto || {})) {
    if (party !== 'b' && party !== 'm') continue;
    if (!answeredOn(mine, ymd)) continue; // not answered yet: left out, so it reads that way
    const mark = days[ymd];
    if (!mark) { days[ymd] = party; continue; }
    if (!partyBeats(party, mark, free)) continue;
    days[ymd] = party;
    const month = ymd.slice(0, 7);
    if (mark === 'f' && (!beaten[month] || ymd < beaten[month])) beaten[month] = ymd;
  }
  if (free && Object.keys(beaten).length) {
    const before = freeCoverage({ ...src, days: { ...(src.days || {}) } });
    const after = freeCoverage({ ...src, days });
    if (before !== 'all' && after !== 'all') {
      for (const [month, ymd] of Object.entries(beaten)) if (before.has(month) && !after.has(month)) days[ymd] = 'f';
    }
  }
  return days;
}

/** A whole group copy of my dates (for joining or starting a group): no party layer. */
export function groupCopy(av) {
  const out = { ...(av || {}) };
  delete out.auto;
  out.days = foldedDays(av);
  if (!out.repeat) out.repeat = {};
  return out;
}

/**
 * The change to write to a group copy for a change to my dates (see availDiff.js), given my
 * master copy before it. Every party day is written again too, as a change elsewhere (a new
 * mark on that day, switching how I mark, the last Free mark in a month going) can change
 * what it folds to. `auto: null` takes away the old party layer that copies used to carry.
 */
export function groupChanges(before, diff) {
  const out = { ...(diff || {}), auto: null };
  if (!before) return out;
  const after = applyDiff(before, diff);
  const days = foldedDays(after);
  for (const ymd of Object.keys(after.auto || {})) out[`days.${ymd}`] = days[ymd] || null;
  return out;
}

/**
 * The change to write to every group copy when my party days change from `master.auto` to
 * `auto`: each day that was or is a party day gets what it folds to now (my own mark again
 * once the party has gone), and the old party layer is taken away.
 */
export function partyLayerChanges(master, auto) {
  const src = master || {};
  const days = foldedDays({ ...src, auto: auto || {} });
  const out = { auto: null };
  for (const ymd of new Set([...Object.keys(src.auto || {}), ...Object.keys(auto || {})])) {
    out[`days.${ymd}`] = days[ymd] || null;
  }
  return out;
}

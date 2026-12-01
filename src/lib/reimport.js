// Importing from the phone calendar again. Days brought in by an import are remembered in a
// private record of my own (users/{uid}/private/imported: { days: { 'YYYY-MM-DD': status } }),
// which only I can read and which is never copied to my groups. So importing again can take
// off marks whose plans have moved or been cancelled, and update ones that changed, without
// touching anything I marked by hand. Pure functions, unit tested.
//
// In the record, a small letter (b, m, e, a) is a day the import marked. A capital (B, M, E, A)
// is a day I said no to (beta round 4): I unticked it in "Check the days", or set it back to
// Free by hand after it was imported. It isn't offered again unless what's on it changes to
// something else, and it's forgotten once there's nothing on it.
import { importableDay } from './scoring.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const STATUS = new Set(['b', 'm', 'e', 'a']);
const SAID_NO = new Set(['B', 'M', 'E', 'A']);

/**
 * The imported days that are still exactly as the import left them (from `today` on).
 * A day I've changed by hand since is mine now, so it drops out of the record.
 */
export function stillImported(av, record, today) {
  const out = {};
  const days = (av && av.days) || {};
  for (const [d, s] of Object.entries((record && record.days) || {})) {
    if (DAY.test(d) && d >= today && STATUS.has(s) && days[d] === s) out[d] = s;
  }
  return out;
}

/**
 * The days I've said no to (from `today` on), as { day: the status I said no to }: ones I
 * unticked before (capitals in the record), and imported days I've since set back to Free by
 * hand (the import's mark has gone and no mark of mine has taken its place).
 */
export function saidNo(av, record, today) {
  const out = {};
  const days = (av && av.days) || {};
  for (const [d, s] of Object.entries((record && record.days) || {})) {
    if (!DAY.test(d) || d < today) continue;
    if (SAID_NO.has(s)) out[d] = s.toLowerCase();
    else if (STATUS.has(s) && !(d in days)) out[d] = s;
  }
  return out;
}

/**
 * What importing again would do. `found` is what the chosen calendars and kinds of event
 * have now ({ day: status }, before anything is unticked), for the days from `from` to `to`.
 * `everything` is the same for every event the phone has, before any switches (beta round 4):
 * a day is only "nothing on now" if it isn't in there, and an imported day only changes if
 * it has really changed, not just because its calendar or kind is switched off.
 *   add:     days to mark: new ones (that I haven't marked myself or said no to), and imported
 *            ones whose status has changed (a trip cut to an evening);
 *   changed: which of those were imported before (so the sheet can say "was Busy");
 *   clear:   imported days with nothing on them now, to take off.
 */
export function reimportPlan(av, record, found, { from, to, everything = found }) {
  const ours = stillImported(av, record, from);
  const no = saidNo(av, record, from);
  const all = everything || found || {};
  const add = {}; const changed = {}; const clear = [];
  for (const [d, s] of Object.entries(found || {})) {
    if (d < from || d > to) continue;
    if (ours[d]) {
      if (ours[d] !== s && all[d] !== ours[d]) { add[d] = s; changed[d] = ours[d]; }
    } else if (no[d] === s) continue;
    else if (importableDay(av, d, s)) add[d] = s;
  }
  for (const d of Object.keys(ours)) if (d <= to && !(d in all)) clear.push(d);
  return { add, changed, clear: clear.sort() };
}

/** My availability with these days' own marks taken off (back to blank, or to a pattern). */
export function clearDays(av, days) {
  if (!days || !days.length) return av;
  const left = { ...((av && av.days) || {}) };
  for (const d of days) delete left[d];
  return { ...av, days: left };
}

/**
 * The record after an import: what's still mine from before (less what was cleared), plus
 * the days just marked, as they ended up in `after` (a day the import couldn't change isn't kept).
 * Days I said no to are kept as capitals: ones from before while something is still on them
 * (`everything`, as for reimportPlan), and the days I unticked this time (`skipped`: { day: status }).
 */
export function nextRecord(before, record, after, { added = {}, cleared = [], skipped = {}, everything = null, today }) {
  const out = stillImported(before, record, today);
  for (const d of cleared) delete out[d];
  for (const [d, s] of Object.entries(added)) {
    if (after && after.days && after.days[d] === s) out[d] = s; else delete out[d];
  }
  for (const [d, s] of Object.entries(saidNo(before, record, today))) {
    if (!(d in out) && (!everything || d in everything)) out[d] = s.toUpperCase();
  }
  for (const [d, s] of Object.entries(skipped)) {
    if (DAY.test(d) && d >= today && STATUS.has(s) && !(out[d] && STATUS.has(out[d]))) out[d] = s.toUpperCase();
  }
  return out;
}

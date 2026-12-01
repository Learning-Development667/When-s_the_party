// Importing from the phone calendar again. Days brought in by an import are remembered in a
// private record of my own (users/{uid}/private/imported: { days: { 'YYYY-MM-DD': status } }),
// which only I can read and which is never copied to my groups. So importing again can take
// off marks whose plans have moved or been cancelled, and update ones that changed, without
// touching anything I marked by hand. Pure functions, unit tested.
import { importableDay } from './scoring.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const STATUS = new Set(['b', 'm', 'e', 'a']);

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
 * What importing again would do. `found` is everything the chosen calendars have now
 * ({ day: status }, before anything is unticked), for the days from `from` to `to`.
 *   add:     days to mark: new ones (that I haven't marked myself), and imported ones whose
 *            status has changed (a trip cut to an evening);
 *   changed: which of those were imported before (so the sheet can say "was Busy");
 *   clear:   imported days with nothing on them now, to take off.
 */
export function reimportPlan(av, record, found, { from, to }) {
  const ours = stillImported(av, record, from);
  const add = {}; const changed = {}; const clear = [];
  for (const [d, s] of Object.entries(found || {})) {
    if (d < from || d > to) continue;
    if (ours[d]) {
      if (ours[d] !== s) { add[d] = s; changed[d] = ours[d]; }
    } else if (importableDay(av, d, s)) add[d] = s;
  }
  for (const d of Object.keys(ours)) if (d <= to && !(found && d in found)) clear.push(d);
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
 */
export function nextRecord(before, record, after, { added = {}, cleared = [], today }) {
  const out = stillImported(before, record, today);
  for (const d of cleared) delete out[d];
  for (const [d, s] of Object.entries(added)) {
    if (after && after.days && after.days[d] === s) out[d] = s; else delete out[d];
  }
  return out;
}

// My dates are saved change by change, not as a whole document, so two phones on the
// same account can't overwrite each other (v1.12.60). A change is a flat map of field
// paths to their new value, with null meaning "remove it":
//   'days.2026-12-14' -> 'b'      a day
//   'repeat.2'        -> 'm'      every Tuesday
//   'cycle.2'         -> {...}    some Tuesdays (always written whole)
//   'mode'            -> 'free'   marking free days (null = marking busy days)
//   'thru'            -> '2027-03' checked up to the end of March (null = not said)
// The "at a party" layer (auto) is never part of a change: it is written on its own,
// whole, from the parties themselves.
import { addDays } from './dates.js';

const MAPS = ['days', 'repeat', 'cycle'];
const same = (a, b) => (a && typeof a === 'object' ? JSON.stringify(a) === JSON.stringify(b) : a === b);
const orNull = (v) => (v === undefined ? null : v);

/** The changes that turn availability `a` into `b` (both already cleaned). */
export function availDiff(a, b) {
  const out = {};
  const x = a || {}; const y = b || {};
  for (const map of MAPS) {
    const from = x[map] || {}; const to = y[map] || {};
    for (const k of new Set([...Object.keys(from), ...Object.keys(to)])) {
      if (!same(from[k], to[k])) out[`${map}.${k}`] = orNull(to[k]);
    }
  }
  for (const key of ['mode', 'thru']) if ((x[key] || null) !== (y[key] || null)) out[key] = y[key] || null;
  return out;
}

/** The value at one path ('days.2026-12-14', 'mode' ...), or null. */
export function valueAt(av, path) {
  if (!av) return null;
  const dot = path.indexOf('.');
  if (dot < 0) return orNull(av[path]);
  const map = av[path.slice(0, dot)];
  return map ? orNull(map[path.slice(dot + 1)]) : null;
}

/** Availability with the changes laid on top. Never changes `av` itself. */
export function applyDiff(av, diff) {
  const src = av || {};
  const out = { ...src };
  for (const map of [...MAPS, 'auto']) if (src[map]) out[map] = { ...src[map] };
  for (const [path, value] of Object.entries(diff || {})) {
    const dot = path.indexOf('.');
    if (dot < 0) {
      if (value === null) delete out[path]; else out[path] = value;
      continue;
    }
    const map = path.slice(0, dot); const key = path.slice(dot + 1);
    if (!MAPS.includes(map)) continue;
    out[map] = out[map] || {};
    if (value === null) delete out[map][key]; else out[map][key] = value;
  }
  return out;
}

/** Later changes win over earlier ones. */
export const mergeDiffs = (...diffs) => Object.assign({}, ...diffs.filter(Boolean));

/** The changes that put the given paths back to how they are in `before` (for Undo). */
export function restorePaths(before, paths) {
  const out = {};
  for (const p of paths) out[p] = valueAt(before, p);
  return out;
}

/**
 * Old entries still on the server copy: days before yesterday, and repeating cycles
 * that have ended. Removing them one by one is safe whatever the other phone is doing.
 */
export function staleChanges(raw, today) {
  const out = {};
  if (!raw) return out;
  const keepFrom = addDays(today, -1);
  for (const k of Object.keys(raw.days || {})) if (!(k >= keepFrom)) out[`days.${k}`] = null;
  for (const [k, c] of Object.entries(raw.cycle || {})) {
    if (c && typeof c.until === 'string' && c.until < keepFrom) out[`cycle.${k}`] = null;
  }
  if (typeof raw.thru === 'string' && raw.thru < keepFrom.slice(0, 7)) out.thru = null;
  return out;
}

/**
 * The Firestore write for a set of changes: nested data plus the exact field paths to
 * touch (for setDoc's mergeFields). Removals use `remove` (deleteField() in the app),
 * passed in so this stays testable without Firebase. A cycle is replaced whole, so an
 * old end date can't survive inside a new pattern.
 */
export function changeWrite(diff, remove, extra = {}) {
  const data = { ...extra };
  const fields = Object.keys(extra);
  for (const [path, value] of Object.entries(diff || {})) {
    const dot = path.indexOf('.');
    const v = value === null ? remove : value;
    if (dot < 0) data[path] = v;
    else {
      const map = path.slice(0, dot);
      data[map] = data[map] || {};
      data[map][path.slice(dot + 1)] = v;
    }
    fields.push(path);
  }
  return { data, fields };
}

/**
 * What a phone left unsent last time. Current phones keep only the changes
 * ({ v: 2, diff }). Older versions kept the whole of My dates: from one of those only
 * the days and patterns it adds or changes are taken, never its blanks, so an old copy
 * can't wipe out what was marked since on another phone.
 */
export function pendingFrom(stored, base, clean) {
  if (!stored || typeof stored !== 'object') return {};
  if (stored.v === 2) return stored.diff && typeof stored.diff === 'object' ? stored.diff : {};
  const all = availDiff(base, clean(stored));
  const out = {};
  for (const [k, v] of Object.entries(all)) if (v !== null) out[k] = v;
  return out;
}

// Two devices signed in to the same account (beta round 2, "twophones"): small checks that
// stop one device quietly undoing what the other has just done. Pure, so they can be tested.
import { availDiff, valueAt } from './availDiff.js';
import { groupCopy } from './partyFold.js';
import { cleanAvailability } from './scoring.js';

const same = (a, b) => (a && typeof a === 'object' ? JSON.stringify(a) === JSON.stringify(b) : (a ?? null) === (b ?? null));
const cleanName = (s) => String(s || '').trim().replace(/\s+/g, ' ');

/**
 * What the profile form should save: only the fields changed since the form opened, so a
 * name changed on my other phone meanwhile isn't put back by saving a birthday here.
 * form and start are { name, day, month } as strings; photo is the form's photo (undefined
 * = untouched). Returns { displayName?, birthday?, photo? }: a field left out stays as it is.
 */
export function profileChanges(form, start, photo) {
  const out = {};
  const f = form || {}; const s = start || {};
  if (cleanName(f.name) !== cleanName(s.name)) out.displayName = f.name;
  if ((f.day || '') !== (s.day || '') || (f.month || '') !== (s.month || '')) {
    out.birthday = f.day && f.month ? { d: Number(f.day), m: Number(f.month) } : null;
  }
  if (photo !== undefined) out.photo = photo;
  return out;
}

/**
 * Brings the parts of an open profile form I haven't touched up to date with my profile as it
 * is now (changed on another device). Fields I've edited keep my edit. Returns the new
 * { form, start }, or null when nothing needs to change.
 */
export function followProfile(form, start, live) {
  const f = { ...form }; const s = { ...start };
  let moved = false;
  if (form.name === start.name && live.name !== start.name) { f.name = live.name; s.name = live.name; moved = true; }
  // Day and month go together: if either has been edited here, both stay as they are on screen.
  const bdayUntouched = form.day === start.day && form.month === start.month;
  if (bdayUntouched && (live.day !== start.day || live.month !== start.month)) {
    f.day = live.day; f.month = live.month; s.day = live.day; s.month = live.month; moved = true;
  }
  return moved ? { form: f, start: s } : null;
}

/**
 * Undo for one device's change, given what the change wrote (path -> value) and how things
 * are now. A path is only put back while it still holds what this device wrote: if my other
 * device has changed it since, its change stays. Returns { diff, skipped } where diff puts
 * back the paths that can be, and skipped lists the ones changed elsewhere.
 */
export function undoChanges(before, wrote, now) {
  const diff = {};
  const skipped = [];
  for (const [path, value] of Object.entries(wrote || {})) {
    if (same(valueAt(now, path), value)) diff[path] = valueAt(before, path);
    else skipped.push(path);
  }
  return { diff, skipped };
}

/**
 * What a group's copy of my dates is missing compared with my master copy: the changes that
 * bring it up to date (days, weekly patterns, some-weeks patterns, the way I mark). Both are
 * tidied the same way first (old days dropped), so only real differences are written. The
 * party layer is left to the party days code (partyFold.js).
 */
export function healChanges(master, copy, today) {
  const want = cleanAvailability(groupCopy(cleanAvailability(master || {}, today)), today);
  const have = cleanAvailability({ ...(copy || {}), auto: {} }, today);
  return availDiff(have, want);
}

/** The Appearance choice to show: the one saved on the account (it follows me between devices). */
export function themeShown(synced, stored) {
  const ok = (t) => t === 'light' || t === 'dark' || t === 'system';
  if (ok(synced)) return synced;
  return ok(stored) ? stored : 'system';
}

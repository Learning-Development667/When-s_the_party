// Two devices signed in to the same account (beta round 2, "twophones"): small checks that
// stop one device quietly undoing what the other has just done. Pure, so they can be tested.
import { availDiff, valueAt } from './availDiff.js';
import { groupCopy } from './partyFold.js';
import { cleanAvailability, markingMode, setMarkingMode } from './scoring.js';
import { fmtDay } from './dates.js';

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

/**
 * Switching the way I mark days, once the question has been answered: worked out from my dates
 * as they are now (latest), not the copy the question was written from, so a day marked on my
 * other device while it was open is kept. null when they're already marked that way.
 */
export function switchedWay(latest, next) {
  if (markingMode(latest) === next) return null;
  return setMarkingMode(latest, next);
}

/**
 * A text box that follows a value changed elsewhere (a group's name renamed on another phone)
 * until it's typed in. start is what the box opened with. Returns the new { value, start }
 * when the box was untouched and the live value has moved, otherwise null.
 */
export function followField(value, start, live) {
  if (live == null || value !== start || live === start) return null;
  return { value: live, start: live };
}

/** Has the box really been changed: different from what it opened with and from the live value? */
export function fieldEdited(value, start, live) {
  const v = cleanName(value);
  return v !== '' && v !== cleanName(start) && v !== cleanName(live);
}

/**
 * What has happened to a party since a question about it opened (shown is { date, status } as
 * the question showed it; live is the party now, or null if it has gone): 'gone', 'moved',
 * 'status' (confirmed or sent back to a vote), or null when nothing that matters has changed.
 */
export function partyChange(shown, live) {
  if (!live) return 'gone';
  if (shown.date && live.date !== shown.date) return 'moved';
  if (shown.status && live.status !== shown.status) return 'status';
  return null;
}

/**
 * The words for a question about a party that was overtaken by another phone, so nothing was
 * done. why is from partyChange; kind is 'confirm', 'reopen' or 'remove'.
 */
export function partyChangeText(why, kind, live) {
  if (why === 'gone' || !live) return 'This party has been called off.';
  const look = kind === 'confirm' ? 'Have a look before confirming.' : kind === 'remove' ? 'Have a look before calling it off.' : 'Have a look before changing it.';
  if (why === 'moved') return `This party has just moved to ${fmtDay(live.date, { weekday: 'long', month: 'long' })}. ${look}`;
  if (live.status === 'confirmed') return kind === 'confirm' ? 'Someone has just confirmed this party, so it\'s already on.' : `This party has just been confirmed. ${look}`;
  return kind === 'reopen' ? 'This party has just gone back to voting already.' : `This party has just gone back to voting. ${look}`;
}

/**
 * Why a vote was refused, in plain words (beta round 5), or null if it isn't one of these:
 * the party was called off, moved after the vote was cast (shown.date), or voting closed
 * before the vote reached the group. live is the party now (null if gone); now is in ms.
 */
export function voteRefusalText(shown, live, now) {
  const why = partyChange({ date: shown && shown.date }, live);
  if (why === 'gone') return 'This party has been called off.';
  if (why === 'moved') return `This party moved to ${fmtDay(live.date, { weekday: 'long', month: 'long' })}. Please answer again.`;
  const deadline = live && live.voteDeadline && live.voteDeadline.toMillis ? live.voteDeadline.toMillis() : null;
  if (live && live.status !== 'confirmed' && deadline != null && deadline <= now) return 'Your vote didn\'t reach the group before voting closed.';
  return null;
}

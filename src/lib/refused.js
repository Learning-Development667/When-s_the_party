// When the server refuses a change to my dates (beta round 4). A shift worker's seven
// repeating patterns were refused by the security rules, and every change made after that was
// sent along with the refused one, so nothing saved again on that phone. Now the refused part
// is found and left out, so the rest is saved and later changes aren't held back, and the
// person is told in plain words what couldn't be saved. Pure, so it can be tested.
import { fmtDay } from './dates.js';

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const pick = (diff, keys) => Object.fromEntries(keys.map((k) => [k, diff[k]]));

/**
 * Sends a change that was refused, in smaller and smaller parts, until only the refused
 * paths are left out. save(part) saves a smaller change ('saved', 'queued' or 'partly') or
 * throws; isRefused(err) says whether an error is a refusal (anything else, such as a lost
 * signal, leaves those paths unsent, to be tried again later). known: the whole change has
 * already been refused, so it isn't sent whole again.
 * Returns { refused, unsent, result }: result is the worst of the saves that went through.
 */
export async function isolateRefused(diff, save, isRefused, { known = false } = {}) {
  const refused = [];
  const unsent = [];
  const results = [];
  const run = async (keys, alreadyRefused) => {
    if (!keys.length) return;
    if (!alreadyRefused) {
      try { results.push(await save(pick(diff, keys))); return; } catch (err) {
        if (!isRefused(err)) { unsent.push(...keys); return; }
      }
    }
    if (keys.length === 1) { refused.push(keys[0]); return; }
    const mid = Math.ceil(keys.length / 2);
    await run(keys.slice(0, mid), false);
    await run(keys.slice(mid), false);
  };
  await run(Object.keys(diff || {}), known);
  const result = results.includes('partly') ? 'partly' : results.includes('queued') ? 'queued' : 'saved';
  return { refused, unsent, result };
}

/** One changed path in words: 'days.2027-01-05' is "Tuesday 5 January", 'cycle.2' "the repeating pattern on Tuesdays". */
export function describeChange(path) {
  const dot = String(path).indexOf('.');
  const map = dot < 0 ? path : path.slice(0, dot);
  const key = dot < 0 ? '' : path.slice(dot + 1);
  if (map === 'days' && /^\d{4}-\d{2}-\d{2}$/.test(key)) return fmtDay(key, { weekday: 'long', month: 'long' });
  const dayName = DAY_NAMES[Number(key)];
  if (map === 'repeat' && dayName && /^[0-6]$/.test(key)) return `every ${dayName}`;
  if (map === 'cycle' && dayName && /^[0-6]$/.test(key)) return `the repeating pattern on ${dayName}s`;
  if (map === 'mode') return 'the way you mark days';
  return 'a change';
}

/** What to tell the person when some of their changes couldn't be saved. */
export function refusedText(paths) {
  const list = [...new Set((paths || []).map(describeChange))];
  if (!list.length) return '';
  const shown = list.length > 3 ? [...list.slice(0, 3), `${list.length - 3} more`] : list;
  const words = shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}` : shown[0];
  const one = list.length === 1;
  return `${words.charAt(0).toUpperCase()}${words.slice(1)} couldn't be saved, so ${one ? 'it has' : 'they have'} been put back as ${one ? 'it was' : 'they were'}. Your other changes are saved. Please try again, and if it keeps happening, tell us with Give feedback on the home screen.`;
}

/** What to tell the person when some of their groups didn't take a change (they're still in them). */
export function groupsRefusedText(names) {
  const list = (names || []).filter(Boolean);
  const words = !list.length ? 'One of your groups'
    : list.length === 1 ? list[0]
      : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
  return `Your dates are saved, but ${words} didn't take the change, so ${list.length > 1 ? 'they may show' : 'it may show'} your older dates. Please try again, and if it keeps happening, tell us with Give feedback on the home screen.`;
}

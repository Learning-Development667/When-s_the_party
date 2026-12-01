// How availability becomes a score. Pure functions, covered by unit tests.
import { dowOf, addDays, todayYmd, daysBetween, isValidYmd } from './dates.js';

/**
 * b = busy, m = maybe, e = evening only free, f = free (only stored to override a day that would otherwise be marked).
 *
 * An availability record has three layers. The first that has an answer wins:
 *   days    what I marked myself, date by date
 *   auto    days I'm at a confirmed party in any of my calendars (kept in step by the app)
 *   repeat  my weekly pattern, either every week (repeat) or in a cycle (cycle):
 *           cycle[dow] = { s, on, off, from, until?, o? } means "s for `on` weeks, then blank for
 *           `off` weeks, starting on the date `from` (a date on that weekday), and repeat",
 *           up to and including the date `until` when there is one. off = 0 is every week
 *           (used for an every-week pattern with an end date). `o`, when there is one, is what
 *           the off weeks are instead of blank: switching between marking busy and free days
 *           sets it, so the off weeks keep meaning what they meant (see setMarkingMode).
 * and then a default for days with no answer at all:
 *   mode    absent: I mark the days I'm busy, so a blank day is free.
 *           'free': I mark the days I'm free, so a blank day is busy
 *           (only once I've marked something, so choosing it never blanks out the group).
 *   thru    'YYYY-MM': marking busy days, I've checked up to the end of that month, so my blank
 *           days up to then are an answer ("I'm free on the other days up to March"), not just
 *           days I haven't got to yet (beta rounds 4 and 5; see busyHorizon).
 */
export const STATUSES = ['b', 'm', 'e', 'a'];
// e = free in the afternoon and evening only (busy in the morning), a = free in the morning only.
// One name for half days everywhere (AM free, PM free), always explained with the same words.
export const STATUS_LABEL = { b: 'Busy', m: 'Maybe', e: 'PM free', a: 'AM free', f: 'Free' };
/** What a half day means, in the same words wherever it's explained. */
export const STATUS_ABOUT = { a: 'free in the morning, busy from the afternoon', e: 'free in the afternoon and evening, busy in the morning' };
/** The short name with a hint, for choosing (chips, lists): "AM free (morning)". */
export const STATUS_FULL = { b: 'Busy', m: 'Maybe', a: 'AM free (morning)', e: 'PM free (afternoon and evening)', f: 'Free' };

const freeMode = (av) => !!av && av.mode === 'free';
/** What a blank day means for my own editing: busy when I mark my free days, otherwise free. */
const modeDefault = (av) => (freeMode(av) ? 'b' : 'f');

/** Keeps only valid entries and drops dates that have passed. */
export function cleanAvailability(av, today = todayYmd()) {
  const days = {};
  const repeat = {};
  const auto = {};
  const src = av || {};
  const free = src.mode === 'free';
  const keepFrom = addDays(today, -1);
  for (const [k, v] of Object.entries(src.auto || {})) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(k) && k >= keepFrom && (v === 'b' || v === 'm')) auto[k] = v;
  }
  for (const [k, v] of Object.entries(src.days || {})) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(k) && k >= keepFrom && (v === 'b' || v === 'm' || v === 'e' || v === 'a' || v === 'f')) days[k] = v;
  }
  // Free patterns are kept in either way of marking: while marking busy days they change
  // nothing, but they're there again if I switch back (setMarkingMode).
  for (const [k, v] of Object.entries(src.repeat || {})) {
    if (/^[0-6]$/.test(k) && (STATUSES.includes(v) || v === 'f')) repeat[k] = v;
  }
  const cycle = {};
  for (const [k, c] of Object.entries(src.cycle || {})) {
    if (!/^[0-6]$/.test(k) || !c || typeof c !== 'object') continue;
    const okStatus = STATUSES.includes(c.s) || c.s === 'f';
    const n = (v, min = 1) => Number.isInteger(v) && v >= min && v <= 12;
    if (okStatus && n(c.on) && n(c.off, 0) && isValidYmd(c.from) && dowOf(c.from) === Number(k)) {
      const until = isValidYmd(c.until) && c.until >= c.from ? c.until : null;
      if (until && until < keepFrom) { delete repeat[k]; continue; } // it has ended: nothing left to keep
      cycle[k] = { s: c.s, on: c.on, off: c.off, from: c.from };
      if (until) cycle[k].until = until;
      if (c.off > 0 && (STATUSES.includes(c.o) || c.o === 'f')) cycle[k].o = c.o;
      delete repeat[k]; // a weekday is either every week or in a cycle
    }
  }
  // A "free" mark is only kept where the day would otherwise be something else. While marking
  // busy days, Free marks on blank days are kept too: they're the free days I marked when I
  // marked free days, so switching back puts them (and the months they fill in) back as they were.
  // (Tapping a blank day Free while marking busy days never makes one: see applyBrush.)
  for (const [k, v] of Object.entries(days)) {
    if (v === 'f' && (auto[k] || weeklyOn({ repeat, cycle }, k) || (free ? 'b' : null)) === 'f') delete days[k];
  }
  const out = { days, repeat, auto };
  if (Object.keys(cycle).length) out.cycle = cycle;
  if (free) out.mode = 'free';
  // How far ahead I've checked: kept in either way of marking (it only counts while marking
  // busy days, and is back in force if I switch back), and dropped once its month has gone.
  if (validThru(src.thru) && src.thru >= keepFrom.slice(0, 7)) out.thru = src.thru;
  return out;
}

/** A 'checked up to' month as saved: 'YYYY-MM'. */
export const validThru = (t) => typeof t === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(t);
/** My 'checked up to' month, when it counts: marking busy days, and not over yet. */
const thruOf = (av, month) => (av && !freeMode(av) && validThru(av.thru) && (!month || av.thru >= month) ? av.thru : null);

export function hasAnyDates(av, today = todayYmd()) {
  if (!av) return false;
  return Object.keys(av.days || {}).length > 0 || Object.keys(av.repeat || {}).length > 0 || Object.keys(av.cycle || {}).length > 0
    || !!thruOf(av, today.slice(0, 7));
}

/**
 * The people who haven't added any dates yet (no day marked from today on, no weekly
 * pattern), in the group's order. One count for the Dates tab's "15 of 18 have added dates",
 * the People tab's "3 still to add dates" and its reminder, so the numbers always agree.
 * Replies to a party aren't dates: someone who has only voted still counts as not added, and
 * so does someone whose only marks are party days (those are only folded into a group's copy
 * inside the months they've answered themselves: see partyFold.js). Saying how far ahead
 * they've checked ("free on the other days up to March") counts as adding dates.
 */
export function withoutDates(members, availability, today = todayYmd()) {
  return (members || []).filter((m) => {
    const av = cleanAvailability(availability ? availability[m.uid] : null, today);
    return !(Object.keys(av.days).some((k) => k >= today) || Object.keys(av.repeat).length || Object.keys(av.cycle || {}).length
      || thruOf(av, today.slice(0, 7)));
  });
}

/**
 * Is a cycle "on" for this date? Weeks are counted from its start date; before it, and
 * after its end date (if it has one), it's off. off = 0 means every week.
 */
export function cycleOnFor(c, ymd) {
  if (!c || ymd < c.from) return false;
  if (c.until && ymd > c.until) return false;
  if (!c.off) return true;
  const week = Math.floor(daysBetween(c.from, ymd) / 7);
  return week % (c.on + c.off) < c.on;
}

/** My weekly pattern for a date: a cycle if that weekday has one, otherwise every week. */
export function weeklyOn(av, ymd) {
  const dow = String(dowOf(ymd));
  const c = av.cycle && av.cycle[dow];
  if (c) {
    if (cycleOnFor(c, ymd)) return c.s;
    // An off week inside the pattern's dates, when the pattern says what its off weeks are.
    return c.o && ymd >= c.from && !(c.until && ymd > c.until) ? c.o : null;
  }
  return (av.repeat && av.repeat[dow]) || null;
}

/** What a day falls back to when I haven't marked it myself: a party I'm at, then my weekly pattern. */
function baseOn(av, ymd) {
  return (av.auto && av.auto[ymd]) || weeklyOn(av, ymd) || null;
}

/**
 * A member's status on a date: my own mark, then a party I'm going to, then my weekly pattern,
 * then the blank-day default. `own` is for my own editing view, where a blank day in
 * "mark my free days" is busy even before I've marked anything.
 */
export function statusOn(av, ymd, { own = false } = {}) {
  if (!av) return 'f';
  // This group's own confirmed party: the reply (Going, Maybe, Can't) is what counts here.
  const vote = !own && av.vote && av.vote[ymd];
  if (vote) return vote;
  const explicit = av.days && av.days[ymd];
  if (explicit) {
    // A party in another group beats a mark that was only routine: Going (busy) beats Maybe,
    // a part day, and a Free mark made while marking free days; Might go (maybe) beats a part
    // day or that kind of Free mark. When marking busy days, a Free mark on a party day can only
    // be someone freeing it up on purpose, so it stays. My own view always shows my own marks.
    const party = !own && av.auto && av.auto[ymd];
    if (party && partyBeats(party, explicit, freeMode(av))) return party;
    return explicit;
  }
  // Marking free days: blank days are busy only in the months I've actually filled in.
  // In a month I haven't touched, nothing has been said yet, so for others it counts as
  // free (shown as "hasn't added dates"), instead of quietly making the year busy.
  const blank = freeMode(av) && (own || coveredOn(av, ymd)) ? 'b' : 'f';
  return baseOn(av, ymd) || blank;
}

/** Does a party day ('b' Going, 'm' Might go) beat what I marked by hand? */
export function partyBeats(party, mark, free) {
  if (party === 'b') return mark === 'm' || mark === 'e' || mark === 'a' || (mark === 'f' && free);
  if (party === 'm') return mark === 'e' || mark === 'a' || (mark === 'f' && free);
  return false;
}

const covers = new WeakMap();
/**
 * In "mark free days", the months I've filled in: a Set of 'YYYY-MM', or 'all' when a
 * weekly Free pattern covers every month. Only Free fills in a month: a Free mark, or a Free
 * pattern made while marking free days (from its start to its end date, or every month if it
 * has none). Busy, Maybe and part days don't: they say what one day is, not that I've gone
 * through the month, and they are often left over from marking busy days. Nor does a pattern
 * the switch carried over from marking busy days (its off weeks free, `o` 'f'): it keeps its
 * own days as they were, nothing more.
 */
export const fillsMonths = (c) => !!c && c.s === 'f' && (!c.o || c.o === 'b');
export function freeCoverage(av) {
  if (!av) return new Set();
  if (covers.has(av)) return covers.get(av);
  let out;
  const freeCycles = Object.values(av.cycle || {}).filter(fillsMonths);
  const pattern = Object.values(av.repeat || {}).some((v) => v === 'f') || freeCycles.some((c) => !c.until);
  if (pattern) out = 'all';
  else {
    out = new Set();
    for (const [k, v] of Object.entries(av.days || {})) if (v === 'f') out.add(k.slice(0, 7));
    // A free pattern with an end date covers the months from its start to its end.
    for (const c of freeCycles) {
      let [y, m] = c.from.slice(0, 7).split('-').map(Number);
      const last = c.until.slice(0, 7);
      for (let i = 0; i < 36; i++) {
        const key = `${y}-${String(m).padStart(2, '0')}`;
        out.add(key);
        if (key >= last) break;
        m += 1; if (m > 12) { m = 1; y += 1; }
      }
    }
  }
  covers.set(av, out);
  return out;
}
const coveredOn = (av, ymd) => { const c = freeCoverage(av); return c === 'all' || c.has(ymd.slice(0, 7)); };

const horizons = new WeakMap();
/**
 * Marking busy days: how far ahead I've answered, as 'YYYY-MM' (to the end of that month),
 * 'all', or null for nothing. People fill in the next few months, not the whole year, so one
 * busy mark in December doesn't mean they've looked at next summer. It runs to the end of the
 * latest month I've marked anything in (busy, maybe, a part day or a Free mark), or the month a
 * weekly pattern ends, or the month I've said I'm free on the other days up to (thru), whichever
 * is later. A weekly pattern with no end answers every month. Party days don't count: the app
 * adds those, not me. (In a group's copy, party days only appear inside this horizon, so there
 * they never stretch it either: see partyFold.js.)
 */
export function busyHorizon(av) {
  if (!av) return null;
  if (horizons.has(av)) return horizons.get(av);
  let out = null;
  const cycles = Object.values(av.cycle || {}).filter((c) => c && c.from);
  if (Object.keys(av.repeat || {}).length || cycles.some((c) => !c.until)) out = 'all';
  else {
    const later = (m) => { if (!out || m > out) out = m; };
    for (const k of Object.keys(av.days || {})) later(k.slice(0, 7));
    for (const c of cycles) later(c.until.slice(0, 7));
    if (validThru(av.thru)) later(av.thru);
  }
  horizons.set(av, out);
  return out;
}

/**
 * Has this person actually answered for this day? False when they've added no dates at
 * all, they mark free days and haven't filled in this month, or they mark busy days and
 * this day is past the last month they've filled in (busyHorizon). Unanswered days still
 * count as free, but the group is told, and days people have answered rank first.
 */
export function answeredOn(av, ymd) {
  if (!av) return false;
  if ((av.vote && av.vote[ymd]) || (av.days && av.days[ymd]) || (av.auto && av.auto[ymd]) || weeklyOn(av, ymd)) return true;
  if (freeMode(av)) return coveredOn(av, ymd);
  return inHorizon(av, ymd);
}

/** Which way I mark my dates: 'busy' (the default) or 'free'. */
export const markingMode = (av) => (freeMode(av) ? 'free' : 'busy');

/**
 * Switches between marking busy days and marking free days, keeping every mark and pattern,
 * so switching back puts everything exactly as it was:
 *   - day marks and weekly patterns all stay, Free ones included (while marking busy days
 *     they change nothing, but they're back in force if I switch back);
 *   - a "some weeks" pattern keeps what its off weeks meant: they were blank, and blank means
 *     the opposite in the other way of marking, so they're written down (`o`): a busy 3 weeks
 *     in 4 rota stays busy 3 weeks, then free 1 week. Switching back, a free `o` (or a Free
 *     pattern's busy one) is just blank again, so it goes. Patterns carried over from marking
 *     busy days never fill in months (freeCoverage).
 * What does change is what a blank day means, which the switch dialog says.
 */
export function setMarkingMode(av, mode) {
  const free = mode === 'free';
  const oldBlank = modeDefault(av);
  const newBlank = free ? 'b' : 'f';
  const next = { days: { ...(av.days || {}) }, repeat: { ...(av.repeat || {}) }, auto: av.auto || {}, cycle: {} };
  for (const [k, c] of Object.entries(av.cycle || {})) {
    if (!c) continue;
    const out = { ...c };
    delete out.o;
    const o = c.o || (oldBlank === newBlank ? null : oldBlank);
    // Written down only where blank wouldn't say the same: free off weeks while marking busy
    // days are just blank, and so are busy off weeks of a Free pattern (it fills in its months).
    const plain = free ? o === 'b' && c.s === 'f' : o === 'f';
    if (c.off > 0 && o && !plain) out.o = o;
    next.cycle[k] = out;
  }
  if (free) next.mode = 'free';
  if (av.thru) next.thru = av.thru;
  return cleanAvailability(next, '1970-01-02');
}

/**
 * The repeating "some weeks" patterns, in words, for the switch dialog, with weekdays that
 * share a pattern together: ["Weekdays: busy 3 weeks, then free 1 week", "Saturdays: ..."].
 * Off weeks are blank unless the pattern says.
 */
const lowName = (st) => (st === 'a' || st === 'e' ? STATUS_LABEL[st] : STATUS_LABEL[st].toLowerCase());
export function rotaLines(av) {
  const blank = modeDefault(av);
  const weeks = (n) => `${n} ${n === 1 ? 'week' : 'weeks'}`;
  const groups = new Map();
  for (const d of [1, 2, 3, 4, 5, 6, 0]) {
    const c = av && av.cycle && av.cycle[String(d)];
    if (!c || !(c.off > 0)) continue;
    const words = `${lowName(c.s)} ${weeks(c.on)}, then ${lowName(c.o || blank)} ${weeks(c.off)}`;
    groups.set(words, [...(groups.get(words) || []), d]);
  }
  return [...groups].map(([words, days]) => `${daysFilterName(days)}: ${words}`);
}

/**
 * In a party's own group, the reply to it is what counts that day: Going is free (it's the
 * party, not busy because of it), Might go is maybe, and Can't is busy, whatever else is marked.
 * Their "busy at a party" mark only matters to their other groups. Kept in a layer of its own
 * (vote), which is never saved, so it never changes which months someone has filled in.
 * Parties still being voted on count too, so a party sent back to a vote never shows someone as
 * Going and busy at once (beta round 2), and a Can't counts as busy on that day everywhere in the
 * group (the party page, the Dates tab and its day panel, the Best date and the Suggest form),
 * so nothing calls someone free right under their Can't (beta rounds 3 and 5). The vote layer
 * is only ever worked out inside this group, so other groups never see it.
 * cantIsBusy: false only to leave a Can't on a party still being voted on out (kept for tests).
 */
const VOTE_STATUS = { going: 'f', maybe: 'm', cant: 'b' };
export function withOwnParties(availability, parties, { cantIsBusy = true } = {}) {
  const own = (parties || []).filter((p) => (p.status === 'confirmed' || p.status === 'proposed') && p.votes && p.date);
  if (!own.length) return availability;
  const out = { ...availability };
  // Confirmed parties last, so on a day with both their reply is the one that counts.
  for (const p of [...own].sort((a, b) => (a.status === 'confirmed') - (b.status === 'confirmed'))) {
    for (const [uid, v] of Object.entries(p.votes)) {
      if (!VOTE_STATUS[v]) continue;
      // A party still being voted on: the reply says whether someone can come that day (so a
      // busy day left over from it being confirmed before can't show next to "Going").
      if (p.status === 'proposed' && v === 'cant' && !cantIsBusy) continue;
      const av = out[uid] || { days: {} };
      out[uid] = { ...av, vote: { ...(av.vote || {}), [p.date]: VOTE_STATUS[v] } };
    }
  }
  return out;
}

/**
 * Where my status on a day comes from: 'hand' (I marked it), 'party', 'pattern' (weekly or
 * cycle), 'blank', or 'unset': I haven't answered for that month yet, so my groups see that I
 * haven't added dates for it. Marking free days, that's a month with no day marked Free;
 * marking busy days, a month past how far ahead I've answered (busyHorizon), so My dates shows
 * those days the way my groups see them, not as Free (beta round 5).
 */
export function markSource(av, ymd) {
  if (!av) return 'blank';
  if (av.vote && av.vote[ymd]) return 'party';
  if (av.days && av.days[ymd]) return 'hand';
  if (av.auto && av.auto[ymd]) return 'party';
  if (weeklyOn(av, ymd)) return 'pattern';
  if (freeMode(av) ? !coveredOn(av, ymd) : !inHorizon(av, ymd)) return 'unset';
  return 'blank';
}

/** Marking busy days: is this day's month within how far ahead I've answered? */
function inHorizon(av, ymd) {
  const h = busyHorizon(av);
  return h === 'all' || (!!h && ymd.slice(0, 7) <= h);
}

/**
 * Marking busy days, the month I've answered up to as far as my groups can tell: 'all', a
 * 'YYYY-MM', or null (nothing yet). Marking free days: null (they go by Free marks instead).
 */
export function answeredUpTo(av) {
  return av && !freeMode(av) ? busyHorizon(av) : null;
}

/** The month `n` months after 'YYYY-MM'. */
export function monthPlus(key, n) {
  const [y, m] = key.split('-').map(Number);
  const i = y * 12 + (m - 1) + n;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
}

/**
 * Marking busy days, when I tap Done: the month to offer for "I'm free on the other days up
 * to ..." (`ahead` months after this one), or null when I've already answered that far (or I
 * mark free days, where a Free mark fills in a month instead).
 */
export function thruOffer(av, thisMonth, ahead = 2) {
  if (av && freeMode(av)) return null;
  const h = busyHorizon(av);
  const want = monthPlus(thisMonth, ahead);
  if (h === 'all' || (h && h >= want)) return null;
  return want;
}

/** True when a day is marked only because I'm going to a confirmed party. */
export function isAutoDay(av, ymd) {
  return !!av && !(av.days && av.days[ymd]) && !!(av.auto && av.auto[ymd]);
}

/**
 * Paints one day with a brush ('b', 'm', 'e' or 'clear' for free) and returns new availability.
 * With `toggle`, tapping a day that already has that status puts it back to a blank day
 * (free when I mark busy days, busy when I mark free days).
 */
/**
 * Can a calendar import mark this day? Only a day that is free and that the person
 * hasn't marked by hand. (When marking free days, blank days already count as busy in the
 * months filled in; in other months nothing has been said yet, so those days can be imported.)
 */
export function importableDay(av, ymd, status) {
  if (av && av.days && av.days[ymd]) return false;
  // A month not filled in: nothing said yet, so anything comes in. Only a Free mark fills
  // in a month, so busy, maybe and half days stay marks of their own (see freeCoverage).
  if (markSource(av, ymd) === 'unset') return true;
  return statusOn(av, ymd, { own: true }) === 'f';
}

export function applyBrush(av, ymd, brush, { toggle = false } = {}) {
  const days = { ...(av.days || {}) };
  const repeat = av.repeat || {};
  const auto = av.auto || {};
  const blank = modeDefault(av);
  const base = baseOn({ repeat, auto, cycle: av.cycle }, ymd) || blank;
  const current = days[ymd] || base;
  let target = brush === 'clear' ? 'f' : brush;
  // Marking free days, in a month I haven't filled in: Busy has to be kept as a mark of its
  // own, or my groups would still see "hasn't added dates" for that day. Tapping it again clears it.
  const unsetDay = freeMode(av) && !baseOn({ repeat, auto, cycle: av.cycle }, ymd) && !coveredOn(av, ymd);
  if (unsetDay && target === 'b') {
    if (toggle && days[ymd] === 'b') delete days[ymd]; else days[ymd] = 'b';
  } else {
    if (toggle && target !== blank && current === target) target = blank;
    if (target === base) delete days[ymd]; else days[ymd] = target;
  }
  const out = { days, repeat, auto };
  if (av.cycle) out.cycle = av.cycle;
  if (freeMode(av)) out.mode = 'free';
  if (av.thru) out.thru = av.thru;
  return out;
}

/**
 * "I'm free on the other days up to March": how far ahead I've checked, while marking busy days.
 * month 'YYYY-MM', or null to take it away. Only ever moves it, never any marks.
 */
export function setThru(av, month) {
  const out = { ...(av || {}) };
  if (validThru(month)) out.thru = month; else delete out.thru;
  return out;
}

/** Sets or clears a repeating weekday (0 = Sunday). Overrides that no longer do anything are dropped. */
export function setRepeat(av, dow, status) {
  const repeat = { ...(av.repeat || {}) };
  const cycle = { ...(av.cycle || {}) };
  delete cycle[String(dow)]; // every week replaces any cycle on that weekday
  const auto = av.auto || {};
  const blank = modeDefault(av);
  const allowed = status && status !== blank && (STATUSES.includes(status) || (status === 'f' && freeMode(av)));
  if (allowed) repeat[String(dow)] = status; else delete repeat[String(dow)];
  return tidyWeekday(av, dow, { repeat, cycle, auto, blank });
}

/**
 * Sets a cycle on a weekday: { s, on, off, from, until?, o? }, for example Evening only for 3 weeks,
 * then blank for 1 week, starting Tuesday 1 December, until 31 March. null removes it.
 * off = 0 is every week (an every-week pattern with an end date). until null or absent: no end.
 */
export function setCycle(av, dow, c) {
  const repeat = { ...(av.repeat || {}) };
  const cycle = { ...(av.cycle || {}) };
  delete repeat[String(dow)];
  const blank = modeDefault(av);
  // A pattern of blank days does nothing, unless its off weeks say something else (o).
  if (c && c.s && (c.s !== blank || (c.off > 0 && c.o && c.o !== blank))) {
    cycle[String(dow)] = { s: c.s, on: c.on, off: c.off, from: c.from };
    if (c.until && isValidYmd(c.until) && c.until >= c.from) cycle[String(dow)].until = c.until;
    // What the off weeks are, when the pattern says (kept as I change its other parts). Marking
    // free days, a Maybe or part day pattern's off weeks are busy, as its sentence says, even in
    // months not filled in (only a Free pattern fills in months, so blank there isn't busy yet).
    const o = c.o || (blank === 'b' && c.s !== 'f' ? 'b' : null);
    if (c.off > 0 && o && !(blank === 'f' && o === 'f')) cycle[String(dow)].o = o;
  } else delete cycle[String(dow)];
  return tidyWeekday(av, dow, { repeat, cycle, auto: av.auto || {}, blank });
}

/** Drops my own marks on that weekday that no longer change anything. */
function tidyWeekday(av, dow, { repeat, cycle, auto, blank }) {
  const days = { ...(av.days || {}) };
  for (const [k, v] of Object.entries(days)) {
    if (dowOf(k) !== Number(dow)) continue;
    if (v === (baseOn({ repeat, auto, cycle }, k) || blank)) delete days[k];
  }
  const out = { days, repeat, auto };
  if (Object.keys(cycle).length) out.cycle = cycle;
  if (freeMode(av)) out.mode = 'free';
  if (av.thru) out.thru = av.thru;
  return out;
}

/**
 * The days I should show as busy because of parties: Going to a confirmed
 * party is busy, Maybe is maybe. Takes the upcoming parties from all my calendars.
 */
export function autoFromParties(parties, uid, today = todayYmd()) {
  const auto = {};
  for (const p of parties) {
    if (!p || p.status !== 'confirmed' || !p.date || p.date < today) continue;
    const vote = p.votes && p.votes[uid];
    if (vote === 'going') auto[p.date] = 'b';
    else if (vote === 'maybe' && auto[p.date] !== 'b') auto[p.date] = 'm';
  }
  return auto;
}

/** Same days, same statuses? (Order doesn't matter.) */
export function sameMap(a, b) {
  const ka = Object.keys(a || {}); const kb = Object.keys(b || {});
  return ka.length === kb.length && ka.every((k) => a[k] === b[k]);
}

/** The time-of-day filter: 'any', 'day' (a brunch or daytime do) or 'evening'. `true` is the old Evening switch. */
export const whenOf = (when) => (when === true ? 'evening' : when === 'day' || when === 'evening' ? when : 'any');

/**
 * What a party's start time means for half days (beta round 4): from 5pm it's an evening do
 * (PM free counts as free, AM free as busy), starting before 1pm it's a daytime do (AM free
 * counts as free, PM free as half), otherwise, or with no time, 'any' (both count as half).
 */
export function whenOfTime(time) {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(time || ''));
  if (!m) return 'any';
  const mins = Number(m[1]) * 60 + Number(m[2]);
  if (mins >= 17 * 60) return 'evening';
  if (mins < 13 * 60) return 'day';
  return 'any';
}

/** The time the Suggest form starts with: lunchtime when looking for daytime dates, otherwise 7pm. */
export const defaultPartyTime = (when) => (whenOf(when) === 'day' ? '12:30' : '19:00');

/** How half days were counted for a party's time, or '' when it doesn't matter. */
export function halfDayRule(when) {
  const w = whenOf(when);
  if (w === 'evening') return 'For an evening party, PM free counts as free and AM free as busy.';
  if (w === 'day') return 'For a daytime party, AM free counts as free and PM free as half.';
  return '';
}

/**
 * free 1, maybe 0.5, busy 0. Half days count 0.5 at any time of day. Planning an evening
 * do: PM free counts as free and AM free as busy. Planning a daytime do: AM free counts as
 * free, and PM free as half (they can make the afternoon part).
 */
export function valueOf(status, when = 'any') {
  const w = whenOf(when);
  if (status === 'b') return 0;
  if (status === 'm') return 0.5;
  if (status === 'e') return w === 'evening' ? 1 : 0.5;
  if (status === 'a') return w === 'evening' ? 0 : w === 'day' ? 1 : 0.5;
  return 1;
}

/**
 * People first. best = everyone free. good = only one person can't fully make it
 * (in a group of 3 or more), or 80%+ overall. ok = 60 to 79%. low = under 60%.
 * `short` is how many people are not fully free; `count` is the group size.
 * (scoreDay turns best into open when some of "everyone" haven't added dates for the day.)
 */
export function levelOf(pct, everyoneFree, short = Infinity, count = 0) {
  if (everyoneFree) return 'best';
  if (count >= 3 && short <= 1) return 'good';
  if (pct >= 80) return 'good';
  if (pct >= 60) return 'ok';
  return 'low';
}
/**
 * The colours. open: nobody is busy, but some haven't added dates for the day, so it isn't
 * "Everyone free" (no star; a dashed mint outline instead).
 */
export const LEVEL_LABEL = { best: 'Everyone free', open: 'Nobody busy so far', good: 'Nearly everyone free', ok: 'Some can\'t make it', low: 'Many can\'t make it' };

/**
 * The count for a day, the same everywhere: `sure` of `count` free, plus `waiting` who haven't
 * added dates for it (they count as free, but nobody calls them free). Shown as "2/3 +1?".
 */
export function countParts(s) {
  const waiting = (s && s.unanswered) || 0;
  return { sure: s ? s.free.length - waiting : 0, count: s ? s.count : 0, waiting };
}
export function countLabel(s) {
  const { sure, count, waiting } = countParts(s);
  return `${sure}/${count}${waiting ? ` +${waiting}?` : ''}`;
}

/**
 * The words for one day, from the actual people, always in step with the colour (levelOf):
 * mint "Everyone free", dashed mint "Nobody busy so far", green "Nearly everyone", amber
 * "Some can't", grey "Many can't" (or something more exact that still means that).
 */
export function dayLabel(s) {
  if (!s || !s.count) return '';
  const waiting = s.unanswered || 0;
  if (s.count === 1) {
    if (waiting) return 'No dates added yet';
    if (s.everyoneFree) return 'Free';
    return s.busy.length ? 'Busy' : STATUS_LABEL[s.maybe[0] && s.maybe[0].status] || 'Maybe';
  }
  if (s.level === 'best') return 'Everyone free';
  if (s.level === 'open') return waiting >= s.count ? 'No dates added yet' : 'Nobody busy so far';
  if (s.level === 'good') return waiting ? 'Nearly everyone free so far' : 'Nearly everyone free';
  // Amber and grey from here. The words describe the people, not just the colour (beta round
  // 5): a day that is grey because of lots of Maybes says so, and "Many can't make it" needs at
  // least a quarter of the group to be busy.
  const halves = s.maybe.filter((e) => e.status === 'a' || e.status === 'e').length;
  const maybes = s.maybe.length - halves;
  const busy = s.busy.length;
  if (!busy) {
    // Nobody busy, but nobody sure either: everyone is a maybe or only free for part of the day.
    if (!s.free.length) return maybes ? 'Nobody sure yet' : 'Only free for part of the day';
    if (!maybes) return 'Some free for part of the day';
    return s.level === 'low' ? 'Lots of maybes' : 'Nobody busy, some maybes';
  }
  if (busy * 2 > s.count) return 'Most can\'t make it';
  // More unsure than busy: the maybes are the story.
  if (maybes && maybes >= busy) return s.level === 'low' ? 'Lots of maybes' : 'Some maybes';
  // "Half" only when exactly half have said they're free: people who haven't added dates are
  // never counted as free in the line under it (beta round 3: "Half can make it" over "1 of 4 free").
  if (s.level === 'low') {
    if ((s.free.length - waiting) * 2 === s.count) return 'Half can make it';
    if (busy * 2 === s.count) return 'Half can\'t make it';
    return busy * 4 >= s.count ? 'Many can\'t make it' : 'Some can\'t make it';
  }
  return 'Some can\'t make it';
}

/**
 * Scores one day.
 * members: [{ uid, ... }], availability: { uid: { days, repeat } }
 */
export function scoreDay(members, availability, ymd, { when = 'any', evening = false } = {}) {
  const free = []; const maybe = []; const busy = [];
  const w = evening ? 'evening' : whenOf(when);
  let total = 0;
  for (const m of members) {
    const av = availability ? availability[m.uid] : null;
    const status = statusOn(av, ymd);
    const value = valueOf(status, w);
    total += value;
    // noDates: hasn't answered for this day; partial: has added some dates, just not for this month.
    // chosen: free because they said so (a Free mark, a party, a pattern), not just a blank day.
    const src = markSource(av, ymd);
    const entry = { uid: m.uid, status, noDates: !answeredOn(av, ymd), partial: hasAnyDates(av), chosen: src !== 'blank' && src !== 'unset' };
    if (value === 1) free.push(entry); else if (value === 0) busy.push(entry); else maybe.push(entry);
  }
  const count = members.length;
  const pct = count ? Math.round((total / count) * 100) : 0;
  // everyoneFree: everyone counts as free, including people who haven't added dates for the day.
  const everyoneFree = count > 0 && free.length === count;
  const unanswered = free.filter((e) => e.noDates).length;
  let level = levelOf(pct, everyoneFree, count - free.length, count);
  // Not "Everyone free" when some of them haven't said.
  if (level === 'best' && unanswered) level = 'open';
  // Nor "Nearly everyone free" when fewer than half have actually said they're free: then it
  // is only green because of the people who haven't answered, and a day must never look
  // better after someone answers Busy (beta round 2: 0 of 4 free, 1 busy, 3 not answered was
  // green). Amber, "Some can't make it", is what's known.
  const sureFree = free.length - unanswered;
  if (level === 'good' && unanswered && sureFree * 2 < count) level = 'ok';
  // The same day counting only what people have actually said: people who haven't added dates
  // for it count as not free. Used to rank days people filled in above days that only look free.
  const surePct = count ? Math.round(((total - unanswered) / count) * 100) : 0;
  const sureLevel = levelOf(surePct, count > 0 && sureFree === count, count - sureFree, count);
  return { ymd, total, count, pct, everyoneFree, unanswered, level, surePct, sureLevel, free, maybe, busy };
}

/**
 * People first: "All 4 can make it" or "3 of 5 free, 1 PM free, 1 busy". People who haven't
 * added dates for the day are never counted in "free": "2 of 3 free, 1 hasn't added dates",
 * the same numbers as countLabel's "2/3 +1?". forDay says "for this day" after them, where a
 * group-wide "15 of 18 have added dates" is on the same screen (beta round 3).
 */
export function peopleLine(s, { forDay = false } = {}) {
  if (!s || !s.count) return '';
  const { sure, waiting } = countParts(s);
  if (waiting >= s.count) return s.count === 1 ? 'No dates added for this day yet' : 'Nobody has added dates for this day yet';
  if (s.count === 1) return dayLabel(s);
  if (s.everyoneFree && !waiting) return s.count === 2 ? 'Both can make it' : `All ${s.count} can make it`;
  const bits = [`${sure} of ${s.count} free`];
  const part = { m: 0, e: 0, a: 0 };
  for (const e of s.maybe) part[e.status in part ? e.status : 'm'] += 1;
  if (part.e) bits.push(`${part.e} PM free`);
  if (part.a) bits.push(`${part.a} AM free`);
  if (part.m) bits.push(`${part.m} maybe`);
  if (s.busy.length) bits.push(`${s.busy.length} busy`);
  if (waiting) bits.push(`${waiting} ${waiting === 1 ? 'hasn\'t' : 'haven\'t'} added dates${forDay ? ' for this day' : ''}`);
  return bits.join(', ');
}

/** Short label for a chip: "free" (just me), "all 4" or "both" (everyone has said they're free), or countLabel's "3/4" or "2/4 +1?". */
export function shortLine(s) {
  if (s.count === 1) return s.unanswered ? 'no dates' : s.everyoneFree ? 'free' : s.busy.length ? 'busy' : 'maybe';
  if (s.level === 'best') return s.count === 2 ? 'both' : `all ${s.count}`;
  return countLabel(s);
}

/**
 * days: weekdays to keep (0 = Sunday), [] for every day. when: 'any', 'day' or 'evening'.
 * from / to: a date range. mustHave: people who must be free.
 */
export const DEFAULT_FILTERS = { days: [], from: '', to: '', when: 'any', mustHave: [] };

/** Filters as saved, including the old Weekends only and Evening switches, in today's shape. */
export function normalizeFilters(saved) {
  const f = saved && typeof saved === 'object' ? saved : {};
  let days = Array.isArray(f.days) ? [...new Set(f.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))] : [];
  if (!days.length && f.weekends === true) days = [6, 0];
  return {
    days,
    from: typeof f.from === 'string' ? f.from : '',
    to: typeof f.to === 'string' ? f.to : '',
    when: f.when ? whenOf(f.when) : whenOf(f.evening === true),
    mustHave: Array.isArray(f.mustHave) ? f.mustHave.filter((x) => typeof x === 'string') : [],
  };
}

/** The weekdays a filter keeps, from either shape. */
const filterDays = (f) => (f.days && f.days.length ? f.days : f.weekends ? [6, 0] : []);

export function activeFilterCount(f) {
  return (filterDays(f).length ? 1 : 0) + (f.from || f.to ? 1 : 0) + (whenOf(f.when || f.evening === true) !== 'any' ? 1 : 0) + (f.mustHave && f.mustHave.length ? 1 : 0);
}

/** "Saturdays", "Fridays and Saturdays", "Weekends", "Weekdays" or "Mon, Wed and Fri" for a day filter. */
export function daysFilterName(days) {
  const set = new Set(days || []);
  const names = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
  const order = [1, 2, 3, 4, 5, 6, 0].filter((d) => set.has(d));
  if (!order.length || order.length === 7) return 'Every day';
  if (order.length === 2 && set.has(6) && set.has(0)) return 'Weekends';
  if (order.length === 5 && !set.has(6) && !set.has(0)) return 'Weekdays';
  if (order.length <= 2) return order.map((d) => names[d]).join(' and ');
  const short = order.map((d) => names[d].slice(0, 3));
  return `${short.slice(0, -1).join(', ')} and ${short[short.length - 1]}`;
}

/** "Only weekends", "Only Saturdays", "Only Mon, Wed and Fri": the days filter after "Only" (beta round 5). */
export function onlyDaysText(days) {
  const name = daysFilterName(days);
  return `Only ${name === 'Weekends' || name === 'Weekdays' || name === 'Every day' ? name.toLowerCase() : name}`;
}

/** "1 filter on", "2 filters on". */
export const filtersOnText = (n) => `${n} ${n === 1 ? 'filter' : 'filters'} on`;

/** Does this day survive the filters? `score` is the day's scoreDay result. */
export function passesFilters(ymd, score, filters) {
  const f = filters || DEFAULT_FILTERS;
  const keep = filterDays(f);
  if (keep.length && !keep.includes(dowOf(ymd))) return false;
  if (f.from && ymd < f.from) return false;
  if (f.to && ymd > f.to) return false;
  if (f.mustHave && f.mustHave.length) {
    const freeIds = new Set(score.free.map((x) => x.uid));
    for (const id of f.mustHave) {
      // Someone who has left the calendar no longer blocks anything.
      const known = freeIds.has(id) || score.maybe.some((x) => x.uid === id) || score.busy.some((x) => x.uid === id);
      if (known && !freeIds.has(id)) return false;
    }
  }
  return true;
}

/**
 * Scores every day in `days` (from today onwards) and applies the filters.
 * Returns { byDay: { ymd: score & { pass } }, counted, answeredIn, total }:
 * counted is how many have added dates for at least one of the days still to come (the same
 * idea of "added dates" as each day's count, so "15 of 18 have added dates" never sits next to
 * a day where 4 haven't), answeredIn the same but only for the days the filters keep.
 */
export function scoreRange(members, availability, days, filters = DEFAULT_FILTERS, today = todayYmd()) {
  const byDay = {};
  const when = whenOf(filters.when || filters.evening === true);
  const answered = new Set();
  const ahead = new Set();
  for (const ymd of days) {
    const s = scoreDay(members, availability, ymd, { when });
    s.past = ymd < today;
    s.pass = !s.past && passesFilters(ymd, s, filters);
    byDay[ymd] = s;
    if (s.past) continue;
    for (const e of [...s.free, ...s.maybe, ...s.busy]) {
      if (e.noDates) continue;
      ahead.add(e.uid);
      if (s.pass) answered.add(e.uid);
    }
  }
  return { byDay, counted: ahead.size, answeredIn: answered.size, total: members.length };
}

/** How many of the group have answered for every one of these days (scoreDay results). */
export function answeredForAll(scores) {
  if (!scores || !scores.length) return 0;
  const missing = new Set();
  for (const s of scores) for (const e of [...s.free, ...s.maybe, ...s.busy]) if (e.noDates) missing.add(e.uid);
  return Math.max(0, scores[0].count - missing.size);
}

/** Who hasn't answered for a day (or any of several days): their uids, for a reminder. */
export function unansweredIds(scores) {
  const out = new Set();
  for (const s of [].concat(scores || [])) if (s) for (const e of [...s.free, ...s.maybe, ...s.busy]) if (e.noDates) out.add(e.uid);
  return [...out];
}

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const weekKey = (ymd) => addDays(ymd, -((dowOf(ymd) + 6) % 7));
const LEVEL_RANK = { best: 4, open: 3, good: 2, ok: 1, low: 0 };
/**
 * Family days: Christmas Eve, Christmas Day, Boxing Day and New Year's Day. People rarely
 * mark them, but hardly anyone is really free for a party. (New Year's Eve is a real party
 * night, so it isn't one.)
 */
const FAMILY_DAYS = new Set(['12-24', '12-25', '12-26', '01-01']);
export const isFamilyDay = (ymd) => FAMILY_DAYS.has(String(ymd).slice(5));
/**
 * A family day that looks free only because people left it blank: unless most of the free
 * people marked it free on purpose (a Free mark, a party, a pattern), it goes to the back.
 */
export function quietFamilyDay(s) {
  if (!s || !isFamilyDay(s.ymd)) return false;
  const chosen = s.free.filter((e) => e.chosen).length;
  return chosen * 2 <= s.free.length;
}
/**
 * The warning on a quiet family day, true whatever the counts (beta round 5): "Nobody has
 * marked it busy" only when nobody has marked it busy or maybe.
 * name: "Boxing Day", or null for "that day" (the Suggest form, where the date is just above).
 */
export function familyDayNote(s, name = null) {
  const day = name || 'that day';
  if (s && !s.busy.length && !s.maybe.length) {
    return `Nobody has marked ${name || 'it'} busy, but most people have family plans ${name ? 'then' : 'that day'}. Check with everyone before suggesting it.`;
  }
  return `Most people have family plans on ${day}, even if they haven't marked it. Check with everyone before suggesting it.`;
}
/** Days someone has actually said they're free on (not just free because they haven't answered). */
export const someoneSure = (s) => !!s && s.free.length - (s.unanswered || 0) > 0;
/** Friday and Saturday are party nights, Sunday next, then weeknights; family days left blank come last. */
const sureRank = (s) => LEVEL_RANK[s.sureLevel || s.level];
const bandOf = (s) => `${s.sureLevel || s.level}|${s.level}`;
const partyTier = (s) => { if (quietFamilyDay(s)) return -1; const w = dowOf(s.ymd); return w === 5 || w === 6 ? 2 : w === 0 ? 1 : 0; };

/**
 * The best dates, the way a person would pick them:
 *   1. what people have actually said: the colour and score counting people who haven't
 *      added dates for the day as not free (sureLevel, surePct), so a day people filled in
 *      where nearly everyone is free beats a day that only looks free because it's blank;
 *   2. then the colour as shown (everyone free, nobody busy so far, nearly everyone, some),
 *      never a day most can't do;
 *   3. fewer people who haven't answered, then the higher score;
 *   4. at least `notice` days away (a party needs a bit of warning) before sooner days;
 *   5. Friday and Saturday, then Sunday, then weeknights (family days left blank last: Christmas Eve,
 *      Christmas Day, Boxing Day and New Year's Day);
 *   6. the soonest week, then the earliest date.
 * No more than `perWeek` from one week, unless that would mean showing a worse day instead.
 * `exclude` is a list of dates to leave out (days that already have a party).
 */
export function topDates(byDay, { limit = 5, perWeek = 2, from = todayYmd(), notice = 7, exclude = [] } = {}) {
  const soon = notice > 0 ? addDays(from, notice) : from;
  const skip = new Set(exclude);
  const ranked = Object.values(byDay)
    .filter((s) => s.pass && s.ymd > from && s.count > 0 && s.level !== 'low' && s.free.length > 0 && !skip.has(s.ymd))
    .sort((a, b) => sureRank(b) - sureRank(a)
      || (b.surePct ?? b.pct) - (a.surePct ?? a.pct)
      || LEVEL_RANK[b.level] - LEVEL_RANK[a.level]
      || (a.unanswered || 0) - (b.unanswered || 0)
      || b.pct - a.pct
      || (b.ymd >= soon) - (a.ymd >= soon)
      || partyTier(b) - partyTier(a)
      || cmp(weekKey(a.ymd), weekKey(b.ymd))
      || cmp(a.ymd, b.ymd));
  const out = []; const weeks = {};
  let i = 0;
  while (i < ranked.length && out.length < limit) {
    // One colour at a time: the week cap only spreads days out within the same colour,
    // so a day everyone can do is never swapped for a worse one.
    const band = bandOf(ranked[i]);
    const group = [];
    while (i < ranked.length && bandOf(ranked[i]) === band) group.push(ranked[i++]);
    const later = [];
    for (const s of group) {
      const wk = weekKey(s.ymd);
      if ((weeks[wk] || 0) >= perWeek) { later.push(s); continue; }
      weeks[wk] = (weeks[wk] || 0) + 1;
      out.push(s);
    }
    out.push(...later);
  }
  return out.slice(0, limit);
}

/**
 * Months ranked by the share of their days that work, as far as people have said:
 *   - months everyone has added dates for come first, then months at least half the group
 *     have (`known`); months few or none have filled in only look free, so they never top the
 *     list. A month only part of the group has filled in never outranks one everyone has
 *     (beta round 2: a month 2 of 4 had filled in beat one all 4 had);
 *   - then the share of days that work: an everyone-free day counts double a nearly-everyone
 *     day; a "nobody busy so far" day (open) counts the same as a nearly-everyone day, as some
 *     haven't said; all weighted by how many have added dates for the month, so a month 14
 *     people filled in beats one only 9 did;
 *   - then the sooner month, so a 31-day month doesn't win just for being long.
 * A month with under two weeks left is judged as if it had two weeks, so one good day left
 * can't top the list. `answered` is how many people have added dates for any day of the
 * month, `count` the group size. `open` counts the days nobody is busy so far.
 */
export function bestMonths(months, byDay, { limit = 12, from = todayYmd() } = {}) {
  const rows = months.map((month) => {
    let best = 0; let open = 0; let good = 0; let sum = 0; let n = 0; let count = 0;
    const answered = new Set();
    for (const ymd of month.days) {
      const s = byDay[ymd];
      if (!s || !s.pass || ymd <= from) continue; // today and the past can't be picked
      n += 1; sum += s.pct; count = s.count;
      if (s.level === 'best') best += 1; else if (s.level === 'open') open += 1; else if (s.level === 'good') good += 1;
      for (const e of [...s.free, ...s.maybe, ...s.busy]) if (!e.noDates) answered.add(e.uid);
    }
    const known = count > 0 && answered.size * 2 >= count;
    const full = count > 0 && answered.size >= count;
    return { key: month.key, name: month.name, y: month.y, m: month.m, best, open, good, days: n, avg: n ? Math.round(sum / n) : 0, answered: answered.size, count, known, full };
  }).filter((r) => r.days > 0 && r.best + r.open + r.good > 0);
  // Compared as fractions without dividing, so equal shares tie exactly.
  const worth = (r) => (r.best * 2 + r.open + r.good) * r.answered;
  const share = (a, b) => worth(b) * Math.max(a.days, 14) - worth(a) * Math.max(b.days, 14);
  rows.sort((a, b) => (b.full - a.full) || (b.known - a.known) || share(a, b) || b.avg - a.avg || cmp(a.key, b.key));
  return rows.slice(0, limit);
}

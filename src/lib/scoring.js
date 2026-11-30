// How availability becomes a score. Pure functions, covered by unit tests.
import { dowOf, isWeekend, addDays, todayYmd, daysBetween, isValidYmd } from './dates.js';

/**
 * b = busy, m = maybe, e = evening only free, f = free (only stored to override a day that would otherwise be marked).
 *
 * An availability record has three layers. The first that has an answer wins:
 *   days    what I marked myself, date by date
 *   auto    days I'm at a confirmed party in any of my calendars (kept in step by the app)
 *   repeat  my weekly pattern, either every week (repeat) or in a cycle (cycle):
 *           cycle[dow] = { s, on, off, from } means "s for `on` weeks, then blank for
 *           `off` weeks, starting on the date `from` (a date on that weekday), and repeat".
 * and then a default for days with no answer at all:
 *   mode    absent: I mark the days I'm busy, so a blank day is free.
 *           'free': I mark the days I'm free, so a blank day is busy
 *           (only once I've marked something, so choosing it never blanks out the group).
 */
export const STATUSES = ['b', 'm', 'e', 'a'];
// e = free in the afternoon and evening only (busy in the morning), a = free in the morning only.
export const STATUS_LABEL = { b: 'Busy', m: 'Maybe', e: 'PM free', a: 'AM free', f: 'Free' };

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
  for (const [k, v] of Object.entries(src.repeat || {})) {
    if (/^[0-6]$/.test(k) && (STATUSES.includes(v) || (free && v === 'f'))) repeat[k] = v;
  }
  const cycle = {};
  for (const [k, c] of Object.entries(src.cycle || {})) {
    if (!/^[0-6]$/.test(k) || !c || typeof c !== 'object') continue;
    const okStatus = STATUSES.includes(c.s) || (free && c.s === 'f');
    const n = (v) => Number.isInteger(v) && v >= 1 && v <= 12;
    if (okStatus && n(c.on) && n(c.off) && isValidYmd(c.from) && dowOf(c.from) === Number(k)) {
      cycle[k] = { s: c.s, on: c.on, off: c.off, from: c.from };
      delete repeat[k]; // a weekday is either every week or in a cycle
    }
  }
  // A "free" mark is only kept where the day would otherwise be something else.
  for (const [k, v] of Object.entries(days)) {
    if (v === 'f' && (auto[k] || weeklyOn({ repeat, cycle }, k) || (free ? 'b' : 'f')) === 'f') delete days[k];
  }
  const out = { days, repeat, auto };
  if (Object.keys(cycle).length) out.cycle = cycle;
  if (free) out.mode = 'free';
  return out;
}

export function hasAnyDates(av) {
  if (!av) return false;
  return Object.keys(av.days || {}).length > 0 || Object.keys(av.repeat || {}).length > 0 || Object.keys(av.cycle || {}).length > 0;
}

/** Is a cycle "on" for this date? Weeks are counted from its start date; before it, it's off. */
export function cycleOnFor(c, ymd) {
  if (!c || ymd < c.from) return false;
  const week = Math.floor(daysBetween(c.from, ymd) / 7);
  return week % (c.on + c.off) < c.on;
}

/** My weekly pattern for a date: a cycle if that weekday has one, otherwise every week. */
export function weeklyOn(av, ymd) {
  const dow = String(dowOf(ymd));
  const c = av.cycle && av.cycle[dow];
  if (c) return cycleOnFor(c, ymd) ? c.s : null;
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
  const explicit = av.days && av.days[ymd];
  if (explicit) return explicit;
  // Marking free days: blank days are busy only in the months I've actually filled in.
  // In a month I haven't touched, nothing has been said yet, so for others it counts as
  // free (shown as "hasn't added dates"), instead of quietly making the year busy.
  const blank = freeMode(av) && (own || coveredOn(av, ymd)) ? 'b' : 'f';
  return baseOn(av, ymd) || blank;
}

const covers = new WeakMap();
/**
 * In "mark free days", the months I've filled in: a Set of 'YYYY-MM', or 'all' when a
 * weekly pattern of free (or part free) days covers every month. Busy marks don't count:
 * blank already means busy, and they are often left over from marking busy days.
 */
export function freeCoverage(av) {
  if (!av) return new Set();
  if (covers.has(av)) return covers.get(av);
  let out;
  const pattern = Object.values(av.repeat || {}).some((v) => v !== 'b') || Object.values(av.cycle || {}).some((c) => c && c.s !== 'b');
  if (pattern) out = 'all';
  else {
    out = new Set();
    for (const [k, v] of Object.entries(av.days || {})) if (v !== 'b') out.add(k.slice(0, 7));
  }
  covers.set(av, out);
  return out;
}
const coveredOn = (av, ymd) => { const c = freeCoverage(av); return c === 'all' || c.has(ymd.slice(0, 7)); };

/**
 * Has this person actually answered for this day? False when they've added no dates at
 * all, or they mark free days and haven't filled in this month. Unanswered days still
 * count as free, but the group is told.
 */
export function answeredOn(av, ymd) {
  if (!av) return false;
  if ((av.days && av.days[ymd]) || (av.auto && av.auto[ymd]) || weeklyOn(av, ymd)) return true;
  if (freeMode(av)) return coveredOn(av, ymd);
  return hasAnyDates(av);
}

/** Which way I mark my dates: 'busy' (the default) or 'free'. */
export const markingMode = (av) => (freeMode(av) ? 'free' : 'busy');

/**
 * Switches between marking busy days and marking free days. Marks I've made stay,
 * and any that no longer change anything are tidied away.
 */
export function setMarkingMode(av, mode) {
  const next = { days: { ...(av.days || {}) }, repeat: { ...(av.repeat || {}) }, auto: av.auto || {}, cycle: { ...(av.cycle || {}) } };
  if (mode === 'free') next.mode = 'free';
  else {
    for (const [k, v] of Object.entries(next.repeat)) if (v === 'f') delete next.repeat[k];
    for (const [k, c] of Object.entries(next.cycle)) if (c.s === 'f') delete next.cycle[k];
  }
  return cleanAvailability(next, '1970-01-02');
}

/**
 * In a party's own group, the people going to it are free that day (it's the party),
 * not busy because of it. Their "busy at a party" mark only matters to their other groups.
 * Uses the party layer, so it never changes which months someone has filled in.
 */
export function withOwnParties(availability, parties) {
  const confirmed = (parties || []).filter((p) => p.status === 'confirmed' && p.votes);
  if (!confirmed.length) return availability;
  const out = { ...availability };
  for (const p of confirmed) {
    for (const [uid, v] of Object.entries(p.votes)) {
      if (v !== 'going' && v !== 'maybe') continue;
      const av = out[uid] || { days: {} };
      out[uid] = { ...av, auto: { ...(av.auto || {}), [p.date]: v === 'going' ? 'f' : 'm' } };
    }
  }
  return out;
}

/** Where my status on a day comes from: 'hand' (I marked it), 'party', 'pattern' (weekly or cycle) or 'blank'. */
export function markSource(av, ymd) {
  if (!av) return 'blank';
  if (av.days && av.days[ymd]) return 'hand';
  if (av.auto && av.auto[ymd]) return 'party';
  if (weeklyOn(av, ymd)) return 'pattern';
  return 'blank';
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
 * hasn't marked by hand. (When marking free days, blank days already count as busy.)
 */
export function importableDay(av, ymd) {
  if (av && av.days && av.days[ymd]) return false;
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
  if (toggle && target !== blank && current === target) target = blank;
  if (target === base) delete days[ymd]; else days[ymd] = target;
  const out = { days, repeat, auto };
  if (av.cycle) out.cycle = av.cycle;
  if (freeMode(av)) out.mode = 'free';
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
 * Sets a cycle on a weekday: { s, on, off, from }, for example Evening only for 3 weeks,
 * then blank for 1 week, starting Tuesday 1 December. null removes it.
 */
export function setCycle(av, dow, c) {
  const repeat = { ...(av.repeat || {}) };
  const cycle = { ...(av.cycle || {}) };
  delete repeat[String(dow)];
  const blank = modeDefault(av);
  if (c && c.s && c.s !== blank) cycle[String(dow)] = { s: c.s, on: c.on, off: c.off, from: c.from };
  else delete cycle[String(dow)];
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

/**
 * free 1, maybe 0.5, busy 0. Half days count 0.5, except with the Evening filter on
 * (planning an evening do): PM free counts as free and AM free as busy.
 */
export function valueOf(status, evening = false) {
  if (status === 'b') return 0;
  if (status === 'm') return 0.5;
  if (status === 'e') return evening ? 1 : 0.5;
  if (status === 'a') return evening ? 0 : 0.5;
  return 1;
}

/**
 * People first. best = everyone free. good = only one person can't fully make it
 * (in a group of 3 or more), or 80%+ overall. ok = 60 to 79%. low = under 60%.
 * `short` is how many people are not fully free; `count` is the group size.
 */
export function levelOf(pct, everyoneFree, short = Infinity, count = 0) {
  if (everyoneFree) return 'best';
  if (count >= 3 && short <= 1) return 'good';
  if (pct >= 80) return 'good';
  if (pct >= 60) return 'ok';
  return 'low';
}
export const LEVEL_LABEL = { best: 'Everyone free', good: 'Nearly everyone free', ok: 'Some can\'t make it', low: 'Many can\'t make it' };

/** The words for one day, from the actual people (the colour comes from levelOf). */
export function dayLabel(s) {
  if (!s || !s.count) return '';
  if (s.count === 1) return s.everyoneFree ? 'Free' : s.busy.length ? 'Busy' : 'Maybe';
  if (s.everyoneFree) return 'Everyone free';
  if (s.level === 'good') return 'Nearly everyone free';
  if (!s.busy.length) return 'Nobody busy, some maybes';
  if (s.busy.length * 2 > s.count) return 'Most can\'t make it';
  if (s.free.length * 2 === s.count) return 'Half can make it';
  return 'Some can\'t make it';
}

/**
 * Scores one day.
 * members: [{ uid, ... }], availability: { uid: { days, repeat } }
 */
export function scoreDay(members, availability, ymd, { evening = false } = {}) {
  const free = []; const maybe = []; const busy = [];
  let total = 0;
  for (const m of members) {
    const av = availability ? availability[m.uid] : null;
    const status = statusOn(av, ymd);
    const value = valueOf(status, evening);
    total += value;
    // noDates: hasn't answered for this day; partial: has added some dates, just not for this month.
    const entry = { uid: m.uid, status, noDates: !answeredOn(av, ymd), partial: hasAnyDates(av) };
    if (value === 1) free.push(entry); else if (value === 0) busy.push(entry); else maybe.push(entry);
  }
  const count = members.length;
  const pct = count ? Math.round((total / count) * 100) : 0;
  const everyoneFree = count > 0 && free.length === count;
  const unanswered = free.filter((e) => e.noDates).length;
  return { ymd, total, count, pct, everyoneFree, unanswered, level: levelOf(pct, everyoneFree, count - free.length, count), free, maybe, busy };
}

/** People first: "All 4 can make it" or "3 of 5 free, 1 PM free, 1 busy", plus who hasn't answered. */
export function peopleLine(s) {
  if (!s || !s.count) return '';
  const waiting = s.unanswered || 0;
  const note = waiting ? ` (${waiting} ${waiting === 1 ? 'hasn\'t' : 'haven\'t'} added dates)` : '';
  if (s.everyoneFree) return (s.count === 1 ? 'Free' : `All ${s.count} can make it`) + note;
  const bits = [`${s.free.length} of ${s.count} free`];
  const part = { m: 0, e: 0, a: 0 };
  for (const e of s.maybe) part[e.status in part ? e.status : 'm'] += 1;
  if (part.e) bits.push(`${part.e} PM free`);
  if (part.a) bits.push(`${part.a} AM free`);
  if (part.m) bits.push(`${part.m} maybe`);
  if (s.busy.length) bits.push(`${s.busy.length} busy`);
  return bits.join(', ') + note;
}

/** Short label for a chip: "free" (just me), "all 4", or "3/4". */
export const shortLine = (s) => (s.count === 1 ? (s.everyoneFree ? 'free' : 'busy') : s.everyoneFree ? `all ${s.count}` : `${s.free.length}/${s.count}`);

export const DEFAULT_FILTERS = { weekends: false, from: '', to: '', evening: false, mustHave: [] };
export function activeFilterCount(f) {
  return (f.weekends ? 1 : 0) + (f.from || f.to ? 1 : 0) + (f.evening ? 1 : 0) + (f.mustHave && f.mustHave.length ? 1 : 0);
}

/** Does this day survive the filters? `score` is the day's scoreDay result. */
export function passesFilters(ymd, score, filters) {
  const f = filters || DEFAULT_FILTERS;
  if (f.weekends && !isWeekend(ymd)) return false;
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
 * Returns { byDay: { ymd: score & { pass } }, counted, total }.
 */
export function scoreRange(members, availability, days, filters = DEFAULT_FILTERS, today = todayYmd()) {
  const byDay = {};
  for (const ymd of days) {
    const s = scoreDay(members, availability, ymd, { evening: !!filters.evening });
    s.past = ymd < today;
    s.pass = !s.past && passesFilters(ymd, s, filters);
    byDay[ymd] = s;
  }
  const counted = members.filter((m) => hasAnyDates(availability ? availability[m.uid] : null)).length;
  return { byDay, counted, total: members.length };
}

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const weekKey = (ymd) => addDays(ymd, -((dowOf(ymd) + 6) % 7));
const LEVEL_RANK = { best: 3, good: 2, ok: 1, low: 0 };
/** Friday and Saturday are party nights, Sunday next. Christmas Day and New Year's Day come last: people rarely mark them, but hardly anyone is really free. */
const partyTier = (ymd) => { const md = ymd.slice(5); if (md === '12-25' || md === '01-01') return -1; const w = dowOf(ymd); return w === 5 || w === 6 ? 2 : w === 0 ? 1 : 0; };

/**
 * The best dates, the way a person would pick them:
 *   1. the colour (everyone free, then nearly everyone, then some), never a day most can't do;
 *   2. days where everyone has actually answered before days that are free only by default;
 *   3. the higher score;
 *   4. at least `notice` days away (a party needs a bit of warning) before sooner days;
 *   5. Friday and Saturday, then Sunday, then weeknights (Christmas Day and New Year's Day last);
 *   6. the soonest week, then the earliest date.
 * No more than `perWeek` from one week, unless that would mean showing a worse day instead.
 * `exclude` is a list of dates to leave out (days that already have a party).
 */
export function topDates(byDay, { limit = 5, perWeek = 2, from = todayYmd(), notice = 7, exclude = [] } = {}) {
  const soon = notice > 0 ? addDays(from, notice) : from;
  const skip = new Set(exclude);
  const ranked = Object.values(byDay)
    .filter((s) => s.pass && s.ymd > from && s.count > 0 && s.level !== 'low' && s.free.length > 0 && !skip.has(s.ymd))
    .sort((a, b) => LEVEL_RANK[b.level] - LEVEL_RANK[a.level]
      || (a.unanswered || 0) - (b.unanswered || 0)
      || b.pct - a.pct
      || (b.ymd >= soon) - (a.ymd >= soon)
      || partyTier(b.ymd) - partyTier(a.ymd)
      || cmp(weekKey(a.ymd), weekKey(b.ymd))
      || cmp(a.ymd, b.ymd));
  const out = []; const weeks = {};
  let i = 0;
  while (i < ranked.length && out.length < limit) {
    // One colour at a time: the week cap only spreads days out within the same colour,
    // so a day everyone can do is never swapped for a worse one.
    const level = ranked[i].level;
    const group = [];
    while (i < ranked.length && ranked[i].level === level) group.push(ranked[i++]);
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

/** Months ranked by how many great days they have. */
export function bestMonths(months, byDay, { limit = 12, from = todayYmd() } = {}) {
  const rows = months.map((month) => {
    let best = 0; let good = 0; let sum = 0; let n = 0;
    for (const ymd of month.days) {
      const s = byDay[ymd];
      if (!s || !s.pass || ymd <= from) continue; // today and the past can't be picked
      n += 1; sum += s.pct;
      if (s.level === 'best') best += 1; else if (s.level === 'good') good += 1;
    }
    return { key: month.key, name: month.name, y: month.y, m: month.m, best, good, days: n, avg: n ? Math.round(sum / n) : 0 };
  }).filter((r) => r.days > 0 && r.best + r.good > 0);
  // By how many good days are left to choose from: an everyone-free day counts double a
  // nearly-everyone day, and the sooner month wins a tie. (A month with one day left
  // can't top the list just because that one day is good.)
  const worth = (r) => r.best * 2 + r.good;
  rows.sort((a, b) => worth(b) - worth(a) || b.avg - a.avg || cmp(a.key, b.key));
  return rows.slice(0, limit);
}

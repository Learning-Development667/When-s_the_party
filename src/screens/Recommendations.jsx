// "Best months", "Top 5 best dates" and the filter sheet.
import { Icon } from '../ui/icons.jsx';
import { Avatar, Sheet } from '../ui/kit.jsx';
import { fmtDay, relativeDay } from '../lib/dates.js';
import { activeFilterCount, bestMonths, countParts, daysFilterName, onlyDaysText, peopleLine, shortLine, someoneSure, topDates, unansweredIds, DEFAULT_FILTERS } from '../lib/scoring.js';
import { haptic, plural } from '../lib/util.js';
import { RemindLink } from '../ui/remind.jsx';
import { remindMonth } from '../lib/remindText.js';
import { basedOnLine, hasHave, topTitle } from '../lib/countWords.js';
import { mustHaveLabel, mustHaveSpoken } from '../lib/a11yText.js';

/**
 * A best month in words, the same words as the colour key: "3 days everyone's free · 5 nearly
 * everyone". Days that only look free because some haven't added dates say so: "nobody busy so far".
 */
function monthLine(r, join = ', ') {
  const bits = [];
  const add = (n, words) => { if (n) bits.push(bits.length ? `${n} ${words}` : `${plural(n, 'day')} ${words}`); };
  add(r.best, 'everyone\'s free');
  add(r.open || 0, 'nobody\'s busy so far');
  add(r.good, 'nearly everyone');
  if (r.count > 1 && r.answered < r.count) bits.push(`${r.answered} of ${r.count} ${hasHave(r.answered)} added dates`);
  return bits.join(join);
}

/** "2/3" with "+1?" under it when 1 hasn't added dates: the same count as the calendar and the day panel. */
export function CountMark({ s, class: cls = '' }) {
  const { sure, count, waiting } = countParts(s);
  return (
    <span class={`${cls} count-mark${waiting ? ' has-waiting' : ''}`} aria-hidden="true">
      <span>{sure}/{count}</span>{waiting > 0 && <small class="waiting">+{waiting}?</small>}
    </span>
  );
}

export function Recommendations({ months, scored, today, onPickDate, onPickMonth, filters, marksFor, exclude = [], notice = 7, remind }) {
  const dates = topDates(scored.byDay, { limit: 5, from: today, exclude, notice });
  const all = bestMonths(months, scored.byDay, { limit: 12, from: today });
  // A month only counts as a recommendation once at least half the group has added dates for it:
  // months nobody has marked are all "free", and would otherwise fill the list.
  const known = all.filter((r) => r.known);
  const ranked = known.slice(0, 5);
  const wideOpen = all.length - known.length;
  const filtered = activeFilterCount(filters) > 0;

  if (!dates.length) {
    return (
      <div class="card" style={{ marginTop: '16px' }}>
        <h2 class="rec-title"><Icon name="filter" size={18} /> No days match</h2>
        <p class="muted">{filtered ? 'Your filters rule out every day in the next 12 months. Try loosening them.' : 'No day works for most of the group yet. As more people add their dates, the best ones show here.'}</p>
      </div>
    );
  }
  return (
    <div class="recs">
      <section class="card" aria-labelledby="top-dates">
        <h2 class="rec-title" id="top-dates" tabIndex={-1}><Icon name="star" size={18} /> {topTitle(dates.length)}</h2>
        <p class="small muted">{basedOnLine(dates, scored.total)}{filtered ? ' · filters on' : ''}
          {remind && <> <RemindLink {...remind} ids={unansweredIds(dates)} month={remindMonth(dates)} /></>}</p>
        <div>
          {dates.map((s, i) => (
            <button key={s.ymd} class="top-date" onClick={() => onPickDate(s.ymd)}>
              <span class="rank" aria-hidden="true">{i + 1}</span>
              <CountMark s={s} class={`dot lv-${s.level}`} />
              <span class="grow">
                <span class="when">{fmtDay(s.ymd, { weekday: 'long', month: 'long' })}</span>
                <span class="sub">{peopleLine(s)} · {relativeDay(s.ymd, today)}{dayNames(marksFor, s.ymd)}</span>
              </span>
              <Icon name="chevR" class="chev" size={18} />
            </button>
          ))}
        </div>
      </section>
      <section class="card" aria-labelledby="best-months">
        <h2 class="rec-title" id="best-months"><Icon name="calendar" size={18} /> Best months</h2>
        <p class="small muted">The share of each month's days that work{filtered ? ' · filters on' : ''}</p>
        {ranked.length === 0 && (
          <p class="muted" style={{ marginTop: '8px' }}>Most months look wide open: few people have marked dates that far ahead. As more people add their dates, the best months show here.</p>
        )}
        <div>
          {ranked.map((r, i) => (
            <button key={r.key} class="month-row" onClick={() => onPickMonth(r.key)} aria-label={`Number ${i + 1}, ${r.name} ${r.y}: ${monthLine(r)}. Show the month`}>
              <span class="rank" aria-hidden="true">{i + 1}</span>
              <span class="grow">
                <span class="name">{r.name} {r.y}</span>
                <span class="sub">{monthLine(r, ' · ')}</span>
                <span class="month-bar" aria-hidden="true">
                  <i class="b" style={{ width: `${(r.best / r.days) * 100}%` }} />
                  {r.open > 0 && <i class="o" style={{ width: `${(r.open / r.days) * 100}%` }} />}
                  <i class="g" style={{ width: `${(r.good / r.days) * 100}%` }} />
                </span>
              </span>
              <Icon name="chevR" class="chev" size={18} />
            </button>
          ))}
        </div>
        {ranked.length > 0 && wideOpen > 0 && (
          <p class="small muted" style={{ marginTop: '6px' }}>{plural(wideOpen, 'more month')} {wideOpen === 1 ? 'looks' : 'look'} wide open, but fewer than half the group have added dates for {wideOpen === 1 ? 'it' : 'them'} yet.</p>
        )}
      </section>
    </div>
  );
}

const WHEN_NAME = { day: 'Daytime', evening: 'Evening' };

export function FilterChips({ filters, setFilters, members }) {
  if (!activeFilterCount(filters)) return null;
  const names = (filters.mustHave || []).map((id) => (members.find((m) => m.uid === id) || {}).displayName).filter(Boolean);
  // A long label wraps onto a second line rather than pushing the page sideways (beta round 3).
  const chip = (label, clear, spoken = label) => (
    <button class="chip chip-wrap" onClick={() => { haptic(6); clear(); }} aria-label={`Remove filter: ${spoken}`}><span class="chip-label">{label}</span> <Icon name="x" size={14} /></button>
  );
  return (
    <div class="chips" style={{ marginBottom: '10px' }} aria-label="Filters in use">
      {filters.days && filters.days.length > 0 && chip(daysFilterName(filters.days), () => setFilters({ ...filters, days: [] }))}
      {WHEN_NAME[filters.when] && chip(WHEN_NAME[filters.when], () => setFilters({ ...filters, when: 'any' }))}
      {(filters.from || filters.to) && chip(
        `${filters.from ? fmtDay(filters.from, { weekday: '' }) : 'Now'} to ${filters.to ? fmtDay(filters.to, { weekday: '' }) : 'the end'}`,
        () => setFilters({ ...filters, from: '', to: '' }),
      )}
      {names.length > 0 && chip(mustHaveLabel(names), () => setFilters({ ...filters, mustHave: [] }), mustHaveSpoken(names))}
    </div>
  );
}

const WEEK = [[1, 'M', 'Monday'], [2, 'T', 'Tuesday'], [3, 'W', 'Wednesday'], [4, 'T', 'Thursday'], [5, 'F', 'Friday'], [6, 'S', 'Saturday'], [0, 'S', 'Sunday']];
const SHORTCUTS = [['Fri and Sat', [5, 6]], ['Weekends', [6, 0]]];
const sameDays = (a, b) => a.length === b.length && b.every((d) => a.includes(d));
const WHEN_HINT = {
  any: 'People who are AM free or PM free count as half.',
  day: 'A brunch or daytime do: AM free counts as free, PM free as half.',
  evening: 'An evening do: PM free counts as free, AM free as busy.',
};

export function FilterSheet({ filters, setFilters, members, photos, minDate, maxDate, onClose }) {
  const days = filters.days || [];
  const when = filters.when || 'any';
  const toggleDay = (d) => {
    haptic(6);
    setFilters({ ...filters, days: days.includes(d) ? days.filter((x) => x !== d) : [...days, d] });
  };
  const toggleMust = (id) => {
    const has = filters.mustHave.includes(id);
    haptic(6);
    setFilters({ ...filters, mustHave: has ? filters.mustHave.filter((x) => x !== id) : [...filters.mustHave, id] });
  };
  const setDate = (key, value) => {
    const next = { ...filters, [key]: value };
    if (next.from && next.to && next.from > next.to) { if (key === 'from') next.to = value; else next.from = value; }
    setFilters(next);
  };
  return (
    <Sheet title="Filters" onClose={onClose}
      footer={(close) => (<>
        <button class="btn" onClick={() => setFilters({ ...DEFAULT_FILTERS })} disabled={!activeFilterCount(filters)}>Clear all</button>
        <button class="btn primary" onClick={close}>Show results</button>
      </>)}>
      <div class="stack lg">
        <div class="field">
          <span class="label" id="f-days">Days of the week</span>
          <span class="hint">{days.length ? onlyDaysText(days) : 'Every day. Tap the days to keep, to compare Saturdays, say.'}</span>
          <div class="chips weekday-chips" role="group" aria-labelledby="f-days">
            {WEEK.map(([d, letter, name]) => (
              <button key={d} type="button" class="chip day-chip" role="checkbox" aria-checked={days.includes(d)} aria-label={name} onClick={() => toggleDay(d)}>{letter}</button>
            ))}
          </div>
          <div class="chips" style={{ marginTop: '8px' }}>
            {SHORTCUTS.map(([label, set]) => (
              <button key={label} type="button" class="chip" aria-pressed={sameDays(days, set)} onClick={() => { haptic(6); setFilters({ ...filters, days: sameDays(days, set) ? [] : set }); }}>{label}</button>
            ))}
          </div>
        </div>
        <div class="field">
          <span class="label" id="f-when">Time of day</span>
          <div class="seg" role="group" aria-labelledby="f-when">
            {[['any', 'Any time'], ['day', 'Daytime'], ['evening', 'Evening']].map(([v, l]) => (
              <button key={v} type="button" aria-pressed={when === v} onClick={() => { haptic(6); setFilters({ ...filters, when: v }); }}>{l}</button>
            ))}
          </div>
          <span class="hint" style={{ marginTop: '6px' }}>{WHEN_HINT[when]}</span>
        </div>
        <fieldset class="field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend class="label" style={{ fontSize: '14px', fontWeight: 700, marginBottom: '6px', padding: 0 }}>Date range</legend>
          <div class="date-pair">
            <label class="field"><span class="hint">From</span>
              <input class="input" type="date" min={minDate} max={maxDate} value={filters.from} onInput={(e) => setDate('from', e.currentTarget.value)} />
            </label>
            <label class="field"><span class="hint">To</span>
              <input class="input" type="date" min={minDate} max={maxDate} value={filters.to} onInput={(e) => setDate('to', e.currentTarget.value)} />
            </label>
          </div>
        </fieldset>
        <div class="field">
          <span class="label" id="must-label">Must-have people</span>
          <span class="hint">Only show days when these people are free.</span>
          <div class="chips" role="group" aria-labelledby="must-label">
            {members.map((m) => (
              <button key={m.uid} class="chip" role="checkbox" aria-checked={filters.mustHave.includes(m.uid)} onClick={() => toggleMust(m.uid)} style={{ paddingLeft: '5px' }}>
                <Avatar name={m.displayName} uid={m.uid} photo={photos[m.uid]} size={30} /> <span class="chip-label">{m.displayName}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </Sheet>
  );
}

/** " · Boxing Day" for a day that has a name (bank holiday, special day, F1, birthday). */
function dayNames(marksFor, ymd) {
  const m = marksFor ? marksFor(ymd) || [] : [];
  const names = [...new Set(m.map((x) => x.bar || x.label))];
  return names.length ? ` · ${names.slice(0, 2).join(', ')}` : '';
}

/** The top 3 dates as a strip at the top of the group view, so the answer comes first. */
export function BestStrip({ scored, today, onPickDate, marksFor, onSuggest, exclude = [], notice = 7, remind }) {
  const dates = topDates(scored.byDay, { limit: 3, from: today, exclude, notice });
  if (!dates.length || !scored.counted) return null;
  // Only call it "Best date" when it really is good: everyone, or all but one.
  // "Nobody busy so far" counts when at least some of the group have said they're free.
  const strong = dates[0].level === 'best' || dates[0].level === 'good' || (dates[0].level === 'open' && countParts(dates[0]).sure > 0);
  const [top, ...more] = strong ? dates : dates.slice(0, 1);
  // "Also good" never offers a day nobody has said they're free on (beta round 3 leftover).
  const rest = more.filter(someoneSure);
  const who = (s) => (s.count === 1 && s.level === 'best' ? 'You\'re free' : peopleLine(s, { forDay: true }));
  const name = (ymd) => { const n = dayNames(marksFor, ymd); return n ? n.slice(3) : ''; };
  return (
    <section class="best-hero" aria-labelledby="best-hero-title">
      <span class="kicker" id="best-hero-title"><Icon name="star" size={14} /> {!strong ? 'Closest so far' : top.level === 'open' ? 'Best date so far' : 'Best date'}</span>
      <button class="best-top" onClick={() => onPickDate(top.ymd)}>
        <strong>{fmtDay(top.ymd, { weekday: 'long', month: 'long' })}</strong>
        <span>{who(top)}{name(top.ymd) ? ` · ${name(top.ymd)}` : ''}</span>
      </button>
      {onSuggest && <button class="wn-btn" onClick={() => onSuggest(top.ymd)}><Icon name="party" size={18} /> Suggest this date</button>}
      {remind && top.unanswered > 0 && <RemindLink {...remind} ids={unansweredIds(top)} month={remindMonth(top)} class="best-remind" long />}
      {rest.length > 0 && (
        <div class="best-next">
          <span class="small">Also good:</span>
          {rest.map((s) => (
            <button key={s.ymd} class="best-mini" onClick={() => onPickDate(s.ymd)}>
              <strong>{fmtDay(s.ymd, { weekday: 'short', month: 'short' })}</strong> <span>{shortLine(s)}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

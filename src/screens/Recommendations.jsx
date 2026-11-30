// "Best months", "Top 5 best dates" and the filter sheet.
import { Icon } from '../ui/icons.jsx';
import { Avatar, Sheet, Switch } from '../ui/kit.jsx';
import { fmtDay, relativeDay } from '../lib/dates.js';
import { activeFilterCount, bestMonths, peopleLine, shortLine, topDates, DEFAULT_FILTERS } from '../lib/scoring.js';
import { haptic, plural } from '../lib/util.js';

export function Recommendations({ months, scored, today, onPickDate, onPickMonth, filters, marksFor, exclude = [], notice = 7 }) {
  const dates = topDates(scored.byDay, { limit: 5, from: today, exclude, notice });
  const ranked = bestMonths(months, scored.byDay, { limit: 5, from: today });
  const basedOn = `Based on ${scored.counted} of ${scored.total} ${scored.total === 1 ? 'member' : 'members'}`;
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
        <h2 class="rec-title" id="top-dates"><Icon name="star" size={18} /> Top 5 best dates</h2>
        <p class="small muted">{basedOn}{filtered ? ' · filters on' : ''}</p>
        <div>
          {dates.map((s, i) => (
            <button key={s.ymd} class="top-date" onClick={() => onPickDate(s.ymd)}>
              <span class="rank" aria-hidden="true">{i + 1}</span>
              <span class={`dot lv-${s.level}`} aria-hidden="true">{s.free.length}/{s.count}</span>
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
        <p class="small muted">{basedOn}{filtered ? ' · filters on' : ''}</p>
        <div>
          {ranked.map((r, i) => (
            <button key={r.key} class="month-row" onClick={() => onPickMonth(r.key)} aria-label={`${i + 1}. ${r.name} ${r.y}: ${plural(r.best, 'day')} with everyone free, ${plural(r.good, 'day')} with nearly everyone. Zoom in`}>
              <span class="rank" aria-hidden="true">{i + 1}</span>
              <span class="grow">
                <span class="name">{r.name} {r.y}</span>
                <span class="sub">{plural(r.best, 'perfect day')}{r.good ? ` · ${plural(r.good, 'good day')}` : ''}</span>
                <span class="month-bar" aria-hidden="true">
                  <i class="b" style={{ width: `${(r.best / r.days) * 100}%` }} />
                  <i class="g" style={{ width: `${(r.good / r.days) * 100}%` }} />
                </span>
              </span>
              <Icon name="chevR" class="chev" size={18} />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

export function FilterChips({ filters, setFilters, members }) {
  if (!activeFilterCount(filters)) return null;
  const names = (filters.mustHave || []).map((id) => (members.find((m) => m.uid === id) || {}).displayName).filter(Boolean);
  const chip = (label, clear) => (
    <button class="chip" onClick={() => { haptic(6); clear(); }} aria-label={`Remove filter: ${label}`}>{label} <Icon name="x" size={14} /></button>
  );
  return (
    <div class="chips" style={{ marginBottom: '10px' }} aria-label="Filters in use">
      {filters.weekends && chip('Weekends only', () => setFilters({ ...filters, weekends: false }))}
      {filters.evening && chip('Evening', () => setFilters({ ...filters, evening: false }))}
      {(filters.from || filters.to) && chip(
        `${filters.from ? fmtDay(filters.from, { weekday: '' }) : 'Now'} to ${filters.to ? fmtDay(filters.to, { weekday: '' }) : 'the end'}`,
        () => setFilters({ ...filters, from: '', to: '' }),
      )}
      {names.length > 0 && chip(`Must have: ${names.join(', ')}`, () => setFilters({ ...filters, mustHave: [] }))}
    </div>
  );
}

export function FilterSheet({ filters, setFilters, members, photos, minDate, maxDate, onClose }) {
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
        <button class="btn primary" onClick={close} data-autofocus>Show results</button>
      </>)}>
      <div class="stack lg">
        <div class="list">
          <label class="list-item">
            <span class="grow"><span class="label">Weekends only</span><span class="sub" style={{ display: 'block' }}>Just Saturdays and Sundays</span></span>
            <Switch checked={filters.weekends} onChange={(v) => setFilters({ ...filters, weekends: v })} label="Weekends only" />
          </label>
          <label class="list-item">
            <span class="grow"><span class="label">Evening</span><span class="sub" style={{ display: 'block' }}>Planning an evening do? Count people who are free in the afternoon and evening (PM free) as free</span></span>
            <Switch checked={filters.evening} onChange={(v) => setFilters({ ...filters, evening: v })} label="Evening" />
          </label>
        </div>
        <fieldset class="field" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend class="label" style={{ fontSize: '14px', fontWeight: 700, marginBottom: '6px', padding: 0 }}>Date range</legend>
          <div class="row">
            <label class="grow field"><span class="hint">From</span>
              <input class="input" type="date" min={minDate} max={maxDate} value={filters.from} onInput={(e) => setDate('from', e.currentTarget.value)} />
            </label>
            <label class="grow field"><span class="hint">To</span>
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
                <Avatar name={m.displayName} uid={m.uid} photo={photos[m.uid]} size={30} /> {m.displayName}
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
export function BestStrip({ scored, today, onPickDate, marksFor, onSuggest, exclude = [], notice = 7 }) {
  const dates = topDates(scored.byDay, { limit: 3, from: today, exclude, notice });
  if (!dates.length || !scored.counted) return null;
  // Only call it "Best date" when it really is good: everyone, or all but one.
  const strong = dates[0].level === 'best' || dates[0].level === 'good';
  const [top, ...rest] = strong ? dates : dates.slice(0, 1);
  const who = (s) => (s.count === 1 && s.everyoneFree ? 'You\'re free' : peopleLine(s));
  const name = (ymd) => { const n = dayNames(marksFor, ymd); return n ? n.slice(3) : ''; };
  return (
    <section class="best-hero" aria-labelledby="best-hero-title">
      <span class="kicker" id="best-hero-title"><Icon name="star" size={14} /> {strong ? 'Best date' : 'Closest so far'}</span>
      <button class="best-top" onClick={() => onPickDate(top.ymd)}>
        <strong>{fmtDay(top.ymd, { weekday: 'long', month: 'long' })}</strong>
        <span>{who(top)}{name(top.ymd) ? ` · ${name(top.ymd)}` : ''}</span>
      </button>
      {onSuggest && <button class="wn-btn" onClick={() => onSuggest(top.ymd)}><Icon name="party" size={18} /> Suggest this date</button>}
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

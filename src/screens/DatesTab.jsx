import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Icon } from '../ui/icons.jsx';
import { Avatar, Sheet, Switch, toast, useAction } from '../ui/kit.jsx';
import { YearGrid } from '../ui/yearGrid.jsx';
import { user, profile } from '../store/session.js';
import { f1Races, bankRows } from '../store/overlays.js';
import { withKnownF1 } from '../lib/f1Known.js';
import { DEFAULT_OVERLAYS, updateSettings } from '../store/profile.js';
import { buildMarks, OVERLAY_TYPES } from '../lib/overlays.js';
import { saveAvailability } from '../store/calendarOps.js';
import { DAYS, WEEK_ORDER, addDays, dowOf, fmtDay, fmtLong, isValidYmd, rangeOf, rollingMonths, todayYmd } from '../lib/dates.js';
import {
  activeFilterCount, applyBrush, cleanAvailability, cycleOnFor, hasAnyDates, markingMode, scoreRange, setCycle, setMarkingMode, setRepeat, statusOn, DEFAULT_FILTERS, LEVEL_LABEL, STATUS_LABEL,
} from '../lib/scoring.js';
import { haptic, reducedMotion } from '../lib/util.js';
import { statusesFromImport } from '../lib/icsImport.js';
import { isNative, readPhoneCalendar } from '../native.js';
import { navigate } from '../router.js';
import { Recommendations, FilterChips, FilterSheet } from './Recommendations.jsx';

const BRUSHES = [['b', 'Busy', 'Busy'], ['m', 'Maybe', 'Maybe'], ['a', 'AM free', 'Free in the morning only'], ['e', 'PM free', 'Free in the afternoon and evening only'], ['clear', 'Free', 'Free']];
// When someone marks the days they're free, Free comes first.
const FREE_BRUSHES = [['clear', 'Free', 'Free'], ['a', 'AM free', 'Free in the morning only'], ['e', 'PM free', 'Free in the afternoon and evening only'], ['m', 'Maybe', 'Maybe'], ['b', 'Busy', 'Busy']];
const brushesFor = (way) => (way === 'free' ? FREE_BRUSHES : BRUSHES);

/** My dates: edits are kept locally and saved a moment after the last change. */
function useMyDates(remoteMine) {
  const [draft, setDraftState] = useState(() => cleanAvailability(remoteMine));
  const [state, setState] = useState('idle');
  const dirty = useRef(false);
  const timer = useRef(null);
  const latest = useRef(draft);

  useEffect(() => {
    if (dirty.current) return;
    const clean = cleanAvailability(remoteMine);
    latest.current = clean;
    setDraftState(clean);
  }, [remoteMine]);

  const flush = async () => {
    clearTimeout(timer.current);
    if (!dirty.current) return;
    dirty.current = false;
    try {
      const result = await saveAvailability(latest.current);
      setState(result === 'queued' ? 'queued' : 'saved');
    } catch (err) {
      console.error(err);
      dirty.current = true;
      setState('error');
    }
  };
  const setDraft = (next) => {
    latest.current = next;
    dirty.current = true;
    setDraftState(next);
    setState('saving');
    clearTimeout(timer.current);
    // Saved a few seconds after the last change (and at once on Done or when the app is hidden),
    // so a burst of taps is one save, not thirty.
    timer.current = setTimeout(flush, 4000);
  };
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flush);
    return () => { document.removeEventListener('visibilitychange', onHide); window.removeEventListener('pagehide', flush); flush(); };
  }, []);
  return { draft, setDraft, state, flush };
}

function loadFilters(calId) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(`gt.filters.${calId}`) || 'null');
    if (saved) return { ...DEFAULT_FILTERS, ...saved, mustHave: Array.isArray(saved.mustHave) ? saved.mustHave : [] };
  } catch { /* ignore */ }
  return { ...DEFAULT_FILTERS };
}

const SAVE_TEXT = {
  idle: '', saving: 'Saving…', saved: 'Saved', queued: 'Saved offline', error: 'Not saved yet',
};

export function DatesTab({ calId, cal, detail, onNominate }) {
  const me = user.value.uid;
  const members = detail.members.value;
  const remote = detail.availability.value;
  const photos = detail.photos.value;
  const today = todayYmd();
  const months = useMemo(() => rollingMonths(today, 12), [today]);
  const allDays = useMemo(() => months.flatMap((m) => m.days), [months]);

  // A link can open a particular view: ?mode=mine, ?zoom=2026-12, ?day=2026-12-19
  const [linked] = useState(() => {
    const q = new URLSearchParams(location.search);
    const zoomKey = /^\d{4}-\d{2}$/.test(q.get('zoom') || '') ? q.get('zoom') : null;
    const day = /^\d{4}-\d{2}-\d{2}$/.test(q.get('day') || '') ? q.get('day') : null;
    return { mine: q.get('mode') === 'mine', zoomKey, day };
  });
  const [mode, setMode] = useState(linked.mine ? 'mine' : 'group');
  const [zoom, setZoom] = useState(linked.zoomKey ? 'month' : 'year');
  const [brush, setBrush] = useState('b');
  const [sheet, setSheet] = useState(null);
  const [picked, setPicked] = useState(linked.day);
  const [filters, setFilterState] = useState(() => loadFilters(calId));
  const setFilters = (next) => { setFilterState(next); try { sessionStorage.setItem(`gt.filters.${calId}`, JSON.stringify(next)); } catch { /* ignore */ } };
  const { draft, setDraft, state, flush } = useMyDates(remote ? remote[me] : null);

  const availability = useMemo(() => ({ ...(remote || {}), [me]: draft }), [remote, draft]);
  const scored = useMemo(
    () => scoreRange(members || [], availability, allDays, filters, today),
    [members, availability, allDays, filters, today],
  );

  // Layers: each person chooses which markers they see.
  const toggles = { ...DEFAULT_OVERLAYS, ...((profile.value && profile.value.overlays) || {}) };
  const f1 = useMemo(() => withKnownF1(f1Races.value), [f1Races.value]);
  const bank = bankRows.value;
  const marks = useMemo(
    () => buildMarks({ from: today, to: allDays[allDays.length - 1], f1, bank, members: members || [], toggles }),
    [today, allDays, f1, bank, members, toggles.f1, toggles.bankHolidays, toggles.special, toggles.birthdays],
  );
  const marksFor = (ymd) => marks[ymd];
  // Parties show on the calendar too: confirmed ones get a pink ring.
  const partyList = detail.parties.value;
  const partyByDay = useMemo(() => {
    const out = {};
    for (const p of partyList || []) {
      if (p.date < today) continue;
      if (!out[p.date] || p.status === 'confirmed') out[p.date] = p;
    }
    return out;
  }, [partyList, today]);
  const partyFor = (ymd) => partyByDay[ymd];
  const shownTypes = OVERLAY_TYPES.filter((o) => toggles[o.key] !== false);

  // Once the calendar has drawn, bring a linked month into view.
  const scrolledToLink = useRef(false);
  useEffect(() => {
    if (scrolledToLink.current || !linked.zoomKey || !members || !remote) return;
    scrolledToLink.current = true;
    requestAnimationFrame(() => {
      const el = document.querySelector(`[data-month="${linked.zoomKey}"]`);
      if (el) el.scrollIntoView({ block: 'start' });
    });
  }, [members, remote]);

  const changeZoom = (dir, key) => {
    const next = dir === 'in' ? 'month' : 'year';
    if (next === zoom && !key) return;
    const apply = () => {
      setZoom(next);
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const el = key && document.querySelector(`[data-month="${key}"]`);
        if (el) el.scrollIntoView({ block: 'start' });
      }));
    };
    haptic(8);
    if (document.startViewTransition && !reducedMotion() && next !== zoom) document.startViewTransition(apply);
    else apply();
  };
  // The month nearest the top of the screen, so zooming keeps your place.
  const currentMonthKey = () => {
    let bestKey = null; let bestDist = Infinity;
    document.querySelectorAll('[data-month]').forEach((el) => {
      const d = Math.abs(el.getBoundingClientRect().top - 160);
      if (d < bestDist) { bestDist = d; bestKey = el.getAttribute('data-month'); }
    });
    return bestKey;
  };

  const way = markingMode(draft);
  useEffect(() => { if (mode === 'mine') setBrush(way === 'free' ? 'clear' : 'b'); }, [mode]);
  const chooseWay = (next) => {
    if (next === way) return;
    haptic(8);
    setDraft(setMarkingMode(draft, next));
    setBrush(next === 'free' ? 'clear' : 'b');
    toast(next === 'free'
      ? 'Now tap the days you can do. Days you leave blank count as busy.'
      : 'Now tap the days you can\'t do. Days you leave blank count as free.', { duration: 4000 });
  };
  const switchMode = (next) => {
    if (next === mode) return;
    if (mode === 'mine') flush();
    setMode(next);
    haptic(8);
  };
  const onDay = (ymd) => {
    if (mode === 'mine') { haptic(10); setDraft(applyBrush(draft, ymd, brush, { toggle: true })); }
    else { haptic(6); setPicked(ymd); }
  };
  const onRange = (days) => {
    if (!days.length) return;
    let next = draft;
    for (const d of days) next = applyBrush(next, d, brush);
    setDraft(next);
    haptic([10, 30, 10]);
    if (days.length > 1) toast(`${days.length} days set to ${brush === 'clear' ? 'Free' : STATUS_LABEL[brush]}`, { duration: 1800 });
  };

  if (!members || !remote) {
    return (
      <div class="yg mini" aria-busy="true" aria-label="Loading the calendar">
        {Array.from({ length: 6 }, (_, i) => <div key={i} class="skel" style={{ height: '168px', borderRadius: '16px' }} />)}
      </div>
    );
  }

  const noDatesYet = scored.counted === 0;
  return (
    <div>
      <div class="dates-bar">
        <div class="seg" role="group" aria-label="What to show">
          <button aria-pressed={mode === 'mine'} onClick={() => switchMode('mine')}><Icon name="edit" size={16} /> My dates</button>
          <button aria-pressed={mode === 'group'} onClick={() => switchMode('group')}><Icon name="users" size={16} /> Everyone</button>
        </div>
        <div class="tools">
          <button class="tool-btn" onClick={() => setSheet('layers')} aria-label="Layers: choose which markers to show">
            <Icon name="layers" size={18} /> <span class="tool-label">Layers</span>
          </button>
          {mode === 'group' && (
            <button class="tool-btn" aria-pressed={activeFilterCount(filters) > 0} onClick={() => setSheet('filters')} aria-label={`Filters${activeFilterCount(filters) ? `, ${activeFilterCount(filters)} on` : ''}`}>
              <Icon name="filter" size={18} /> <span class="tool-label">Filters</span>
              {activeFilterCount(filters) > 0 && <span class="badge">{activeFilterCount(filters)}</span>}
            </button>
          )}
          <button class="tool-btn" onClick={() => changeZoom(zoom === 'year' ? 'in' : 'out', currentMonthKey())}
            aria-label={zoom === 'year' ? 'Zoom in to months' : 'Zoom out to the year'}>
            <Icon name={zoom === 'year' ? 'zoomIn' : 'grid'} size={18} /> <span class="tool-label">{zoom === 'year' ? 'Zoom' : 'Year'}</span>
          </button>
        </div>
      </div>

      {mode === 'group' ? (
        <>
          <p class="based-on">
            <span>Based on {scored.counted} of {scored.total} {scored.total === 1 ? 'member' : 'members'}</span>
          </p>
          {noDatesYet && (
            <p class="notice" style={{ marginBottom: '12px' }}>
              Nobody has added dates yet, so every day looks free. Tap <strong>My dates</strong> to mark when you're busy.
            </p>
          )}
          <FilterChips filters={filters} setFilters={setFilters} members={members} />
          <div class="legend" aria-label="What the colours mean">
            <span><i class="sw lv-best" /> Everyone free</span>
            <span><i class="sw lv-good" /> 80% or more</span>
            <span><i class="sw lv-ok" /> 60 to 79%</span>
            <span><i class="sw lv-low" /> Under 60%</span>
          </div>
        </>
      ) : (
        <div class="mark-way">
          <div class="seg" role="group" aria-label="How I mark my dates">
            <button aria-pressed={way === 'busy'} onClick={() => chooseWay('busy')}>Mark busy days</button>
            <button aria-pressed={way === 'free'} onClick={() => chooseWay('free')}>Mark free days</button>
          </div>
          <p class="based-on">
            <span>
              {way === 'free' ? 'Tap the days you can do. Days you leave blank count as busy.' : 'Tap the days you can\'t do. Days you leave blank count as free.'}
              {' '}{zoom === 'year' ? 'Tap a month to zoom in, or press and drag across days.' : 'Press and drag to fill a range.'}
            </span>
          </p>
        </div>
      )}

      <YearGrid months={months} zoom={zoom} mode={mode} byDay={scored.byDay} mine={draft} today={today} marksFor={marksFor} partyFor={partyFor}
        onDay={onDay} onZoom={changeZoom} onRange={onRange} canSelect={mode === 'mine'} />

      {shownTypes.length > 0 && (
        <div class="legend" style={{ marginTop: '12px', marginBottom: 0 }} aria-label="What the markers mean">
          {shownTypes.map((o) => <span key={o.key}><i class={`mk mk-${o.type} lg`} /> {o.name}</span>)}
        </div>
      )}
      {mode === 'group' && zoom === 'year' && (
        <p class="small muted center" style={{ marginTop: '12px' }}>Tap a month to zoom in. Pinch to zoom back out.</p>
      )}
      {mode === 'group' && (
        <Recommendations months={months} scored={scored} today={today} filters={filters}
          onPickDate={(ymd) => { haptic(6); setPicked(ymd); }} onPickMonth={(key) => changeZoom('in', key)} />
      )}

      {mode === 'mine' && (
        <>
          <div class="dock-spacer" aria-hidden="true" />
          <div class={`dock${way === 'free' ? ' free-way' : ''}`} role="region" aria-label="Mark your dates">
            <div class="dock-inner">
              <div class="brushes" role="group" aria-label="Choose what to mark">
                {brushesFor(way).map(([id, label, full]) => (
                  <button key={id} class="brush" aria-pressed={brush === id} aria-label={full} onClick={() => { setBrush(id); haptic(6); }}>
                    <i class={`sw my-${id === 'clear' ? 'f' : id}`} aria-hidden="true" />{label}
                  </button>
                ))}
              </div>
              <div class="dock-row">
                <span class="dock-tools">
                  <button class="btn sm" onClick={() => setSheet('repeat')} aria-label="Repeat weekly"><Icon name="repeat" size={16} /> Repeat</button>
                  <button class="btn sm" onClick={() => setSheet('range')} aria-label="Add a date range"><Icon name="calendar" size={16} /> Range</button>
                  <button class="btn sm" onClick={() => setSheet('import')} aria-label={isNative ? 'Import busy days from my calendar' : 'Import busy days from my calendar. Coming soon'}><Icon name="download" size={16} /> Import {!isNative && <span class="tag sun soon">Soon</span>}</button>
                </span>
                <button class="btn sm primary" onClick={() => switchMode('group')}><Icon name="check" size={16} /> Done</button>
              </div>
              <span class="save-state" role="status">{SAVE_TEXT[state]}</span>
            </div>
          </div>
        </>
      )}

      {picked && (
        <DaySheet ymd={picked} score={scored.byDay[picked]} members={members} photos={photos} evening={filters.evening} marks={marks[picked]}
          party={partyByDay[picked]} onParty={(p) => navigate(`/c/${calId}/party/${p.id}`)}
          onClose={() => setPicked(null)}
          onNominate={onNominate ? () => { setPicked(null); onNominate(picked); } : null}
          onEdit={() => { setPicked(null); switchMode('mine'); }} />
      )}
      {sheet === 'filters' && (
        <FilterSheet filters={filters} setFilters={setFilters} members={members} photos={photos}
          minDate={today} maxDate={allDays[allDays.length - 1]} onClose={() => setSheet(null)} />
      )}
      {sheet === 'import' && (
        <ImportSheet today={today} last={allDays[allDays.length - 1]} draft={draft}
          onApply={(statuses) => {
            const before = draft;
            let next = draft; let added = 0;
            // Only fills days that are free: anything I've marked myself is left alone.
            for (const [day, status] of Object.entries(statuses)) {
              if (statusOn(next, day, { own: true }) !== 'f') continue;
              next = applyBrush(next, day, status); added += 1;
            }
            if (!added) { toast('Nothing new to add: those days were already marked.'); return; }
            setDraft(next);
            haptic([10, 30, 10]);
            toast(`${added} ${added === 1 ? 'day' : 'days'} marked from your calendar.`, { duration: 7000, action: { label: 'Undo', run: () => setDraft(before) } });
          }}
          onClose={() => setSheet(null)} />
      )}
      {sheet === 'range' && (
        <RangeSheet today={today} last={allDays[allDays.length - 1]} brush={brush} way={way}
          onApply={(days, status) => {
            let next = draft;
            for (const d of days) next = applyBrush(next, d, status);
            setDraft(next);
            toast(`${days.length} ${days.length === 1 ? 'day' : 'days'} set to ${status === 'clear' ? 'Free' : STATUS_LABEL[status]}`, { duration: 2200 });
          }}
          onClose={() => setSheet(null)} />
      )}
      {sheet === 'layers' && <LayersSheet toggles={toggles} onClose={() => setSheet(null)} />}
      {sheet === 'repeat' && <RepeatSheet draft={draft} setDraft={setDraft} way={way} onClose={() => setSheet(null)} />}
    </div>
  );
}

export function LayerSwitches({ toggles }) {
  const set = (key, value) => updateSettings({ overlays: { ...toggles, [key]: value } }).catch(() => toast('Couldn\'t save that. Try again.', { bad: true }));
  return (
    <div class="list">
      {OVERLAY_TYPES.map((o) => (
        <label key={o.key} class="list-item">
          <span class="marks" style={{ position: 'static', width: '18px' }} aria-hidden="true"><i class={`mk mk-${o.type} lg`} /></span>
          <span class="grow"><span class="label">{o.name}</span><span class="sub" style={{ display: 'block' }}>{o.hint}</span></span>
          <Switch checked={toggles[o.key] !== false} onChange={(v) => set(o.key, v)} label={o.name} />
        </label>
      ))}
    </div>
  );
}

function LayersSheet({ toggles, onClose }) {
  return (
    <Sheet title="Layers" onClose={onClose} footer={(close) => <button class="btn primary" onClick={close} data-autofocus>Done</button>}>
      <div class="stack">
        <p class="muted">Small markers on the calendar for things worth planning around. This is just for you: everyone chooses their own.</p>
        <LayerSwitches toggles={toggles} />
      </div>
    </Sheet>
  );
}

/**
 * Importing busy days from the phone's own calendar.
 *
 * In the store apps this asks the phone (after the person taps Allow) for busy
 * times only. A website isn't allowed to read a phone's calendar at all, so in
 * a browser this is shown as coming soon.
 */
function ImportSheet({ today, last, draft, onApply, onClose }) {
  const [found, setFound] = useState(null);
  const [error, setError] = useState('');
  const [use, setUse] = useState({ allDay: true, evening: true, daytime: true });
  const [busy, run] = useAction();

  if (!isNative) {
    return (
      <Sheet title="Import from your calendar" onClose={onClose} footer={(close) => <button class="btn primary" onClick={close} data-autofocus>Got it</button>}>
        <div class="empty" style={{ padding: '8px 0 0' }}>
          <div class="art" aria-hidden="true"><Icon name="calendar" size={44} /></div>
          <span class="tag sun">Coming soon</span>
          <h3>Your busy days, in one tap</h3>
          <p>When The Get Together arrives on the App Store and Google Play, you'll be able to bring in your busy days straight from your phone's calendar.</p>
        </div>
        <p class="notice" style={{ marginTop: '14px' }}>
          <strong>Only "busy" will ever come across.</strong> Never what you're doing, where, or who with. It will be your choice, and it will happen on your own phone.
        </p>
        <p class="small muted" style={{ marginTop: '12px' }}>For now, tap days, drag across a range or use Repeat and Range to mark when you're busy.</p>
      </Sheet>
    );
  }

  const read = () => run(async () => {
    setError(''); setFound(null);
    // Only lists of dates come back. The app never asks the phone what the events are.
    setFound(await readPhoneCalendar(today, last));
  }, (err) => setError((err && err.userMessage) || 'We couldn\'t read your calendar. Please try again.'));
  const statuses = found ? statusesFromImport(found, use) : {};
  const fresh = Object.keys(statuses).filter((d) => statusOn(draft, d, { own: true }) === 'f').length;
  const total = found ? found.allDay.length + found.evening.length + found.daytime.length : 0;
  const row = (key, label, hint, n) => (
    <label class="list-item">
      <span class="grow"><span class="label">{label} <span class="muted">({n})</span></span><span class="sub" style={{ display: 'block' }}>{hint}</span></span>
      <Switch checked={use[key]} disabled={!n} onChange={(v) => setUse({ ...use, [key]: v })} label={label} />
    </label>
  );
  return (
    <Sheet title="Import from your calendar" onClose={onClose}
      footer={found && total > 0 ? (close) => (
        <button class="btn primary" disabled={!fresh} onClick={() => { onApply(statuses); close(); }}>
          {fresh ? `Mark ${fresh} ${fresh === 1 ? 'day' : 'days'}` : 'Nothing new to add'}
        </button>
      ) : null}>
      <div class="stack lg">
        <p class="notice">
          <strong>Only "busy" comes across.</strong> The app asks your phone when you're busy over the next 12 months, and nothing else. It never sees what your events are: no titles, places, people or notes. Nothing is uploaded from your calendar.
        </p>
        {!found && (
          <button class="btn primary block" disabled={busy} onClick={read}><Icon name="calendar" size={18} /> {busy ? 'Reading…' : 'Read my calendar'}</button>
        )}
        {!found && <p class="small muted">Your phone will ask you to allow this the first time. It covers every calendar on this phone, such as iCloud, Google or Outlook.</p>}
        {error && <p class="error-text" role="alert">{error}</p>}
        {found && total === 0 && <p class="notice warn" role="status">Your calendar has nothing in the next 12 months.</p>}
        {found && total > 0 && (
          <div class="stack" role="status">
            <p><strong>{total} {total === 1 ? 'day has' : 'days have'} something on</strong> in the next 12 months. Choose what to bring in:</p>
            <div class="list">
              {row('allDay', 'All-day events', 'Marked as Busy', found.allDay.length)}
              {row('evening', 'Evening events', 'Anything running past 6pm. Marked as Busy', found.evening.length)}
              {row('daytime', 'Daytime events', 'Finished by 6pm. Marked as PM free', found.daytime.length)}
            </div>
            <p class="small muted">Days you've already marked yourself are left as they are. You can import again whenever your calendar changes.</p>
          </div>
        )}
      </div>
    </Sheet>
  );
}

/** Fills a range by typing two dates: the keyboard and screen reader friendly way to do what dragging does. */
function RangeSheet({ today, last, brush, way, onApply, onClose }) {
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [status, setStatus] = useState(brush);
  const ok = isValidYmd(from) && isValidYmd(to) && from >= today && to <= last && from <= to;
  const days = ok ? rangeOf(from, to) : [];
  return (
    <Sheet title="Add a date range" onClose={onClose}
      footer={(close) => <button class="btn primary" disabled={!ok} onClick={() => { haptic([10, 30, 10]); onApply(days, status); close(); }}>
        {ok ? `Set ${days.length} ${days.length === 1 ? 'day' : 'days'}` : 'Choose dates'}
      </button>}>
      <div class="stack lg">
        <p class="muted">Away for a fortnight? Pick the first and last day.</p>
        <div class="row" style={{ alignItems: 'flex-start' }}>
          <label class="field grow"><span class="label">From</span>
            <input class="input" type="date" min={today} max={last} value={from} data-autofocus
              onInput={(e) => { const v = e.currentTarget.value; setFrom(v); if (v > to) setTo(v); }} />
          </label>
          <label class="field grow"><span class="label">To</span>
            <input class="input" type="date" min={from || today} max={last} value={to} onInput={(e) => setTo(e.currentTarget.value)} />
          </label>
        </div>
        <div class="field">
          <span class="label" id="range-status">Mark these days as</span>
          <div class="chips" role="group" aria-labelledby="range-status">
            {brushesFor(way).map(([id, , full]) => (
              <button key={id} type="button" class="chip" aria-pressed={status === id} onClick={() => { haptic(6); setStatus(id); }}>{full}</button>
            ))}
          </div>
        </div>
        {ok && <p class="small muted" role="status">{fmtDay(from, { weekday: 'long', month: 'long' })} to {fmtDay(to, { weekday: 'long', month: 'long' })}</p>}
        {!ok && <p class="error-text" role="alert">Choose dates within the next 12 months, with "From" on or before "To".</p>}
      </div>
    </Sheet>
  );
}

function RepeatSheet({ draft, setDraft, way, onClose }) {
  const free = way === 'free';
  return (
    <Sheet title="Repeat weekly" onClose={onClose} footer={(close) => <button class="btn primary" onClick={close} data-autofocus>Done</button>}>
      <div class="stack">
        <p class="muted">{free
          ? 'Free every Friday, or every other Friday? Set it once here. You can still change a single day by tapping it.'
          : 'Busy every Tuesday, or 3 Tuesdays out of 4? Set it once here. You can still free up a single day by tapping it.'}</p>
        <div class="list">
          {WEEK_ORDER.map((dow) => <RepeatRow key={dow} dow={dow} draft={draft} setDraft={setDraft} free={free} />)}
        </div>
      </div>
    </Sheet>
  );
}

const STATUS_NAME = { b: 'Busy', m: 'Maybe', e: 'PM free', a: 'AM free', f: 'Free' };

/** The dates of a weekday from 4 weeks ago to 12 weeks ahead, to start a cycle on. */
function weekdayDates(dow) {
  const today = todayYmd();
  let d = today;
  while (dowOf(d) !== dow) d = addDays(d, 1);
  return Array.from({ length: 17 }, (_, i) => addDays(d, (i - 4) * 7));
}

function RepeatRow({ dow, draft, setDraft, free }) {
  const c = draft.cycle && draft.cycle[String(dow)];
  const every = draft.repeat && draft.repeat[String(dow)];
  const status = c ? c.s : (every || '');
  const blankName = free ? 'busy' : 'free';
  const options = free ? [['', 'Busy'], ['f', 'Free'], ['a', 'AM free'], ['e', 'PM free'], ['m', 'Maybe']] : [['', 'Free'], ['b', 'Busy'], ['m', 'Maybe'], ['a', 'AM free'], ['e', 'PM free']];
  const dates = weekdayDates(dow);
  const nextDate = dates[4];
  const changeStatus = (v) => {
    haptic(8);
    if (!v) setDraft(setRepeat(draft, dow, null));
    else if (c) setDraft(setCycle(draft, dow, { ...c, s: v }));
    else setDraft(setRepeat(draft, dow, v));
  };
  const changePattern = (v) => {
    haptic(8);
    if (v === 'some') setDraft(setCycle(draft, dow, { s: status, on: 3, off: 1, from: nextDate }));
    else setDraft(setRepeat(draft, dow, status));
  };
  const changeCycle = (patch) => { haptic(6); setDraft(setCycle(draft, dow, { ...c, ...patch })); };
  const weeks = (n) => `${n} ${n === 1 ? 'week' : 'weeks'}`;
  const nums = Array.from({ length: 12 }, (_, i) => i + 1);
  const sel = { width: 'auto', minHeight: '40px', padding: '0 34px 0 10px' };
  return (
    <div class="list-item repeat-row">
      <div class="row" style={{ gap: '12px' }}>
        <span class="grow label">Every {DAYS[dow]}</span>
        <select class="select" style={{ width: 'auto', minWidth: '150px', minHeight: '44px' }} value={status} aria-label={`Every ${DAYS[dow]}`}
          onChange={(e) => changeStatus(e.currentTarget.value)}>
          {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>
      {status && (
        <div class="repeat-more">
          <select class="select" style={sel} value={c ? 'some' : 'every'} aria-label={`How often on ${DAYS[dow]}s`} onChange={(e) => changePattern(e.currentTarget.value)}>
            <option value="every">Every week</option>
            <option value="some">Some weeks</option>
          </select>
          {c && (
            <>
              <p class="repeat-sentence">
                {STATUS_NAME[c.s]} for{' '}
                <select class="select" style={sel} value={String(c.on)} aria-label="Weeks on" onChange={(e) => changeCycle({ on: Number(e.currentTarget.value) })}>
                  {nums.map((n) => <option key={n} value={String(n)}>{weeks(n)}</option>)}
                </select>
                , then {blankName} for{' '}
                <select class="select" style={sel} value={String(c.off)} aria-label={`Weeks ${blankName}`} onChange={(e) => changeCycle({ off: Number(e.currentTarget.value) })}>
                  {nums.map((n) => <option key={n} value={String(n)}>{weeks(n)}</option>)}
                </select>
                , starting{' '}
                <select class="select" style={sel} value={c.from} aria-label="Starting on" onChange={(e) => changeCycle({ from: e.currentTarget.value })}>
                  {!dates.includes(c.from) && <option value={c.from}>{fmtDay(c.from)}</option>}
                  {dates.map((d) => <option key={d} value={d}>{fmtDay(d)}</option>)}
                </select>
                . Then it repeats.
              </p>
              <ul class="repeat-preview" aria-label="The next few weeks">
                {Array.from({ length: 8 }, (_, i) => {
                  let d = c.from > todayYmd() ? c.from : nextDate;
                  d = addDays(d, i * 7);
                  const on = cycleOnFor(c, d);
                  return <li key={d} class={on ? `on my-${c.s === 'f' ? 'yes' : c.s}` : free ? 'off' : 'off soft-free'}><b>{fmtDay(d, { weekday: '' }).trim()}</b><span>{on ? STATUS_NAME[c.s] : blankName[0].toUpperCase() + blankName.slice(1)}</span></li>;
                })}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function Who({ title, kind, entries, byUid, photos, evening, party }) {
  if (!entries.length) return null;
  return (
    <section>
      <h3><i class={`status-dot ${kind}`} aria-hidden="true" /> {title} <span class="count">{entries.length}</span></h3>
      <ul class="who-list">
        {entries.map((e) => {
          const m = byUid[e.uid];
          if (!m) return null;
          let note = '';
          const vote = party && party.status === 'confirmed' && party.votes ? party.votes[e.uid] : null;
          if (kind !== 'free' && (vote === 'going' || vote === 'maybe')) note = `${vote === 'going' ? 'Going' : 'Might go'} to ${party.title}`;
          else if (e.noDates && kind === 'free') note = 'Hasn\'t added any dates yet';
          else if (e.status === 'e') note = evening ? 'Free in the afternoon and evening (counted as free)' : 'Free in the afternoon and evening only';
          else if (e.status === 'a') note = evening ? 'Free in the morning only (busy in the evening)' : 'Free in the morning only';
          return (
            <li key={e.uid} class="who-row">
              <Avatar name={m.displayName} uid={m.uid} photo={photos[m.uid]} size={36} />
              <span class="grow"><span class="truncate" style={{ display: 'block', fontWeight: 500 }}>{m.displayName}</span>{note && <span class="note">{note}</span>}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function DaySheet({ ymd, score, members, photos, evening, marks, party, onClose, onNominate, onEdit, onParty }) {
  const byUid = useMemo(() => Object.fromEntries(members.map((m) => [m.uid, m])), [members]);
  if (!score) return null;
  return (
    <Sheet title={fmtLong(ymd)} onClose={onClose}
      footer={<>
        <button class="btn" onClick={onEdit}><Icon name="edit" size={16} /> My dates</button>
        {onNominate && <button class="btn party" onClick={onNominate}><Icon name="party" size={16} /> Nominate</button>}
      </>}>
      <div class={`day-score lv-${score.level}`}>
        <span class="big">{score.pct}%</span>
        <span>
          <strong style={{ display: 'block' }}>{LEVEL_LABEL[score.level]}</strong>
          <span class="small">{score.free.length} of {score.count} free{score.maybe.length ? `, ${score.maybe.length} maybe` : ''}</span>
        </span>
      </div>
      {party && (
        <button class="list-item card flat" style={{ marginTop: '10px', borderRadius: 'var(--radius)' }} onClick={() => onParty(party)}>
          <Icon name="party" /><span class="grow"><span class="label">{party.title}</span>
            <span class="sub" style={{ display: 'block' }}>{party.status === 'confirmed' ? 'Confirmed party' : 'Voting is open'}</span></span>
          <Icon name="chevR" class="chev" />
        </button>
      )}
      {marks && marks.length > 0 && (
        <ul class="stack sm" style={{ marginTop: '12px' }}>
          {marks.map((m, i) => (
            <li key={i} class="row small"><span class="marks" style={{ position: 'static', width: '14px' }}><i class={`mk mk-${m.type} lg`} /></span>{m.label}</li>
          ))}
        </ul>
      )}
      <div class="who">
        <Who title="Free" kind="free" entries={score.free} byUid={byUid} photos={photos} evening={evening} />
        <Who title="Maybe" kind="maybe" entries={score.maybe} byUid={byUid} photos={photos} evening={evening} party={party} />
        <Who title="Busy" kind="busy" entries={score.busy} byUid={byUid} photos={photos} evening={evening} party={party} />
      </div>
      <p class="tiny muted" style={{ marginTop: '14px' }}>
        {party && party.status === 'confirmed' ? 'Other calendars only see "Busy" for this day, never which party.' : 'Nobody ever sees why someone is busy.'}
      </p>
    </Sheet>
  );
}

export { hasAnyDates };

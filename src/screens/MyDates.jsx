// My dates: one calendar of my own. I mark when I can and can't here, once, and every
// group I'm in reads from it. (Groups only show everyone's combined view.)
//
// Built around the review's marking findings: every change is kept on the phone at once
// (so closing the app can't lose it) and saved within a second; there's an Undo; switching
// between marking busy and free days asks first; half days are explained on screen; and the
// calendar opens on this month with room to see it.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase.js';
import { Icon } from '../ui/icons.jsx';
import { Busy, Sheet, confirmDialog, toast } from '../ui/kit.jsx';
import { YearGrid } from '../ui/yearGrid.jsx';
import { user, profile } from '../store/session.js';
import { f1Races, bankRows } from '../store/overlays.js';
import { withKnownF1 } from '../lib/f1Known.js';
import { DEFAULT_OVERLAYS } from '../store/profile.js';
import { buildMarks } from '../lib/overlays.js';
import { saveAvailability } from '../store/calendarOps.js';
import { addDays, fmtMonthKey, rollingMonths } from '../lib/dates.js';
import { useToday } from '../lib/useToday.js';
import {
  applyBrush, importableDay, markSource, cleanAvailability, freeCoverage, markingMode, setMarkingMode, statusOn, STATUS_LABEL,
} from '../lib/scoring.js';
import { haptic, reducedMotion } from '../lib/util.js';
import { isNative } from '../native.js';
import { back } from '../router.js';
import { brushesFor, DayCheckSheet, ImportSheet, RangeSheet, RepeatSheet, SAVE_TEXT } from './DatesTab.jsx';

const EMPTY = { days: {}, repeat: {}, auto: {} };
const pendingKey = (uid) => `gt.pendingDates.${uid}`;

/** My master dates, live. undefined while loading. */
function useMasterDates() {
  const [value, setValue] = useState(undefined);
  useEffect(() => onSnapshot(doc(db, 'users', user.value.uid, 'private', 'availability'),
    (snap) => setValue(snap.exists() ? snap.data() : EMPTY),
    () => setValue((v) => (v === undefined ? EMPTY : v))), []);
  return value;
}

/**
 * Edits to my dates. Every change is written to the phone straight away (so a closed or
 * refreshed app can't lose it), then saved to the server within a second, or at once when
 * the app is hidden. Anything left unsaved is sent the next time My dates opens.
 */
function useMyDates(remote) {
  const uid = user.value.uid;
  const readPending = () => { try { return JSON.parse(localStorage.getItem(pendingKey(uid)) || 'null'); } catch { return null; } };
  const [draft, setDraftState] = useState(() => cleanAvailability(readPending() || remote || EMPTY));
  const [state, setState] = useState('idle');
  const [history, setHistory] = useState([]);
  const dirty = useRef(!!readPending());
  const timer = useRef(null);
  const latest = useRef(draft);

  // Someone else's change (another of my phones) arrives: take it unless I'm mid-edit.
  useEffect(() => {
    if (dirty.current || !remote) return;
    const clean = cleanAvailability(remote);
    latest.current = clean;
    setDraftState(clean);
  }, [remote]);

  const flush = async () => {
    clearTimeout(timer.current);
    if (!dirty.current) return;
    dirty.current = false;
    const sending = latest.current;
    try {
      const result = await saveAvailability(sending);
      if (latest.current === sending) { try { localStorage.removeItem(pendingKey(uid)); } catch { /* ignore */ } }
      setState(result === 'queued' ? 'queued' : 'saved');
    } catch (err) {
      console.error(err);
      dirty.current = true;
      setState('error');
    }
  };
  // Something left over from last time (the app closed before it reached the server): send it now.
  useEffect(() => { if (dirty.current) flush(); }, []);

  const setDraft = (next, { undoable = true } = {}) => {
    if (undoable) setHistory((h) => [...h.slice(-39), latest.current]);
    latest.current = next;
    dirty.current = true;
    try { localStorage.setItem(pendingKey(uid), JSON.stringify(next)); } catch { /* ignore */ }
    setDraftState(next);
    setState('saving');
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 700);
  };
  const historyRef = useRef(history);
  historyRef.current = history;
  // Reads the newest history, so an Undo kept in a toast never works on an old copy.
  const undo = () => {
    const h = historyRef.current;
    if (!h.length) return;
    const prev = h[h.length - 1];
    setHistory((x) => x.slice(0, -1));
    setDraft(prev, { undoable: false });
    haptic(8);
  };
  /** Undo one exact change: puts back the dates as they were just before it. */
  const undoTo = (before) => {
    setHistory((x) => { const i = x.lastIndexOf(before); return i >= 0 ? x.slice(0, i) : x; });
    setDraft(before, { undoable: false });
    haptic(8);
  };
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flush);
    return () => { document.removeEventListener('visibilitychange', onHide); window.removeEventListener('pagehide', flush); flush(); };
  }, []);
  return { draft, setDraft, state, flush, undo, undoTo, canUndo: history.length > 0 };
}

export function MyDatesScreen() {
  const remote = useMasterDates();
  if (remote === undefined) return <div class="screen"><Busy label="Opening your dates" /></div>;
  return <MyDatesEditor remote={remote} />;
}

function MyDatesEditor({ remote }) {
  const today = useToday();
  const months = useMemo(() => rollingMonths(today, 12), [today]);
  const allDays = useMemo(() => months.flatMap((m) => m.days), [months]);
  const { draft, setDraft, state, flush, undo, undoTo, canUndo } = useMyDates(remote);
  const way = markingMode(draft);
  // 'look' (the default) opens a day to see it and change it; the others paint days quickly.
  const [brush, setBrush] = useState('look');
  const [zoom, setZoom] = useState('month');
  const [sheet, setSheet] = useState(null);
  const from = new URLSearchParams(location.search).get('from');

  // Markers: F1, bank holidays, special days and my own birthday.
  const toggles = { ...DEFAULT_OVERLAYS, ...((profile.value && profile.value.overlays) || {}) };
  const f1 = useMemo(() => withKnownF1(f1Races.value), [f1Races.value]);
  const me = profile.value ? [{ uid: user.value.uid, displayName: profile.value.displayName || 'Your', birthday: profile.value.birthday }] : [];
  const marks = useMemo(
    () => buildMarks({ from: today, to: allDays[allDays.length - 1], f1, bank: bankRows.value, members: me, toggles }),
    [today, allDays, f1, bankRows.value, profile.value, toggles.f1, toggles.bankHolidays, toggles.special, toggles.birthdays],
  );

  // A link can open a particular month or day: /me?zoom=2027-01 or ?day=2027-01-08
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const key = (q.get('day') || '').slice(0, 7) || q.get('zoom');
    if (!/^\d{4}-\d{2}$/.test(key || '')) return;
    requestAnimationFrame(() => { const el = document.querySelector(`[data-month="${key}"]`); if (el) el.scrollIntoView({ block: 'start' }); });
  }, []);

  const done = () => { flush(); back(from ? `/c/${from}` : '/'); };
  const changeZoom = (dir, key) => {
    const next = dir === 'in' ? 'month' : 'year';
    const apply = () => {
      setZoom(next);
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const el = key && document.querySelector(`[data-month="${key}"]`);
        if (el) el.scrollIntoView({ block: 'start' });
      }));
    };
    haptic(8);
    if (document.startViewTransition && !reducedMotion() && next !== zoom) document.startViewTransition(apply); else apply();
  };

  const countFree = () => Object.values(draft.days || {}).filter((v) => v === 'f').length
    + Object.values(draft.repeat || {}).filter((v) => v === 'f').length
    + Object.values(draft.cycle || {}).filter((c) => c.s === 'f').length;
  const chooseWay = async (next) => {
    if (next === way) return;
    if (next === 'busy') {
      const n = countFree();
      if (n > 0) {
        const ok = await confirmDialog({
          title: 'Switch to marking busy days?', confirmLabel: 'Switch',
          body: `Your ${n} free ${n === 1 ? 'mark' : 'marks'} will be cleared, and every day you leave blank will count as free. Your busy, maybe and half days stay. You can undo this.`,
        });
        if (!ok) return;
      }
    } else {
      const ok = await confirmDialog({
        title: 'Switch to marking free days?', confirmLabel: 'Switch',
        body: 'You\'ll tap the days you can do. In each month where you mark a free day, the days you leave blank count as busy. Months you haven\'t touched show your groups that you haven\'t added dates yet. Your busy, maybe and half days stay. You can undo this.',
      });
      if (!ok) return;
    }
    haptic(8);
    setDraft(setMarkingMode(draft, next));
    setBrush('look');
  };
  const [checkDay, setCheckDay] = useState(null);
  const [partFor, setPartFor] = useState(null);
  const switchSheet = (name) => { setSheet(null); setTimeout(() => setSheet(name), 320); };
  const markDays = (days, status) => {
    const before = draft;
    let next = draft;
    for (const d of days) next = applyBrush(next, d, status);
    setDraft(next); haptic([10, 30, 10]);
    if (days.length > 1) toast(`${days.length} days set to ${STATUS_LABEL[status]}.`, { duration: 6000, action: { label: 'Undo', run: () => undoTo(before) } });
  }; // days waiting for "morning or afternoon?"
  const onDay = (ymd) => {
    if (brush === 'look') { haptic(6); setCheckDay(ymd); return; }
    if (brush === 'part') { haptic(6); setPartFor([ymd]); return; }
    haptic(10); setDraft(applyBrush(draft, ymd, brush, { toggle: true }));
  };
  const onRange = (days) => {
    if (!days.length) return;
    if (brush === 'look') {
      if (days.length === 1) setCheckDay(days[0]);
      else toast('To mark several days, choose Busy, Free or Part day first.');
      return;
    }
    if (brush === 'part') { haptic(6); setPartFor(days); return; }
    // A slightly slow tap is a "range" of one day: treat it as a tap, so tapping again still clears it.
    if (days.length === 1) { onDay(days[0]); return; }
    const before = draft;
    let next = draft;
    for (const d of days) next = applyBrush(next, d, brush);
    setDraft(next);
    haptic([10, 30, 10]);
    if (days.length > 1) toast(`${days.length} days set to ${brush === 'clear' ? 'Free' : STATUS_LABEL[brush]}.`, { duration: 6000, action: { label: 'Undo', run: () => undoTo(before) } });
  };

  return (
    <div class={`screen mydates${way === 'free' ? ' free-way' : ''}`}>
      <header class="topbar mydates-top">
        <button class="icon-btn" aria-label="Back" onClick={done}><Icon name="back" /></button>
        <h1>My dates</h1>
        <span class="save-state" role="status" aria-live="polite">{SAVE_TEXT[state]}</span>
        <button class="icon-btn" aria-label={zoom === 'year' ? 'Show months' : 'Show the whole year'} onClick={() => changeZoom(zoom === 'year' ? 'in' : 'out', months[0].key)}>
          <Icon name={zoom === 'year' ? 'zoomIn' : 'grid'} />
        </button>
      </header>
      <a class="skip-link" href="#marking" onClick={(e) => { e.preventDefault(); const el = document.querySelector('.dock .brush[aria-checked="true"]'); if (el) el.focus(); }}>Skip to the marking buttons</a>
      <main class="page mydates-page">
        <section class="mydates-intro">
          <p class="small muted">{way === 'free'
            ? 'Mark the days you can do. Blank days count as busy.'
            : 'Mark the days you can\'t do. Blank days count as free.'} Tap a day to see it and change it, or choose Busy, Free or Part day below to mark lots of days quickly.</p>
          {way === 'free' && (() => {
            const c = freeCoverage(draft);
            if (c === 'all') return null;
            const shown = [...new Set(allDays.map((d) => d.slice(0, 7)))];
            const done = shown.filter((k) => c.has(k));
            if (done.length === shown.length) return null;
            return (
              <p class="notice small" role="status">
                {done.length
                  ? <>Your groups see the months you've filled in: <strong>{done.map((k) => fmtMonthKey(k)).join(', ')}</strong>. In other months they see you as "hasn't added dates yet" until you mark a free day there.</>
                  : <>Mark a free day in a month and the rest of that month counts as busy. Until then your groups see you as "hasn't added dates yet".</>}
              </p>
            );
          })()}
          <details class="mydates-how">
            <summary>How it works</summary>
            <p class="small">Mark your dates once here: they show in every group you're in, and nobody ever sees why. Look is chosen to start with: tap a day to see it{isNative ? ', with what\'s in your phone calendar,' : ''} and change it (including Maybe). To mark lots of days quickly, choose Busy, Free or Part day, then tap days or press and drag across them. Part day asks whether you're free in the morning or the afternoon. Undo takes back the last change, and Add has repeating patterns, date ranges{isNative ? ' and your phone calendar' : ''}.</p>
            <ul class="mydates-key" aria-label="What the colours mean">
              <li><i class="sw my-b" aria-hidden="true" />Busy</li>
              <li><i class="sw my-m" aria-hidden="true" />Maybe</li>
              <li><i class="sw my-a" aria-hidden="true" />Free in the morning only (top-left half)</li>
              <li><i class="sw my-e" aria-hidden="true" />Free in the afternoon and evening only</li>
              <li><i class="sw my-f" aria-hidden="true" />Free</li>
              <li><i class="sw my-b rep" aria-hidden="true" />A dark outline: it repeats (set with Add, then a repeating pattern)</li>
            </ul>
            <p class="small">Busy days have fine stripes, so they stand out without relying on colour.</p>
            <p class="small" id="way-label" style={{ marginTop: '12px' }}>Prefer to mark the days you <em>can</em> do instead?</p>
            <div class="seg" role="group" aria-labelledby="way-label">
              <button aria-pressed={way === 'busy'} onClick={() => chooseWay('busy')}>I'll mark busy days</button>
              <button aria-pressed={way === 'free'} onClick={() => chooseWay('free')}>I'll mark free days</button>
            </div>
          </details>
        </section>

        <YearGrid months={months} zoom={zoom} mode="mine" byDay={{}} mine={draft} today={today} marksFor={(ymd) => marks[ymd]}
          partyFor={() => null} onDay={onDay} onZoom={changeZoom} onRange={onRange} canSelect />
        <div class="dock-spacer" aria-hidden="true" />
      </main>

      <div id="marking" class={`dock${way === 'free' ? ' free-way' : ''}`} role="region" aria-label="Mark your dates">
        <div class="dock-inner">
          <div class="brushes" role="radiogroup" aria-label="Choose what tapping a day does">
            <button class="brush look" role="radio" aria-checked={brush === 'look'} aria-label="Look: tap a day to see what's on and change it" onClick={() => { setBrush('look'); haptic(6); }}>
              <Icon name="eye" size={17} /><span>Look</span>
            </button>
            {(way === 'free' ? [['clear', 'Free', 'Free'], ['b', 'Busy', 'Busy']] : [['b', 'Busy', 'Busy'], ['clear', 'Free', 'Free']]).map(([id, label, full]) => (
              <button key={id} class="brush" role="radio" aria-checked={brush === id} aria-label={`${label}: ${full}`} onClick={() => { setBrush(id); haptic(6); }}>
                <i class={`sw my-${id === 'clear' ? 'f' : id}`} aria-hidden="true" /><span>{label}</span>
              </button>
            ))}
            <button class="brush" role="radio" aria-checked={brush === 'part'} aria-label="Part day: free in the morning or the afternoon only" onClick={() => { setBrush('part'); haptic(6); }}>
              <i class="sw my-e" aria-hidden="true" /><span>Part day</span>
            </button>
          </div>
          <div class="dock-row">
            <span class="dock-tools">
              <button class="tool" disabled={!canUndo} onClick={undo}><Icon name="undo" size={19} /><span>Undo</span></button>
              <button class="tool" onClick={() => setSheet('add')} aria-label="Add a repeating pattern, a date range or your calendar">
                <Icon name="plus" size={19} /><span>Add</span>
              </button>
            </span>
            <button class="done-btn" onClick={done}><Icon name="check" size={18} /> Done</button>
          </div>
        </div>
      </div>

      {sheet === 'add' && (
        <Sheet title="Add" onClose={() => setSheet(null)}>
          <div class="list">
            <button class="list-item" onClick={() => switchSheet('repeat')}>
              <Icon name="repeat" size={20} /><span class="grow"><span class="label">A repeating pattern</span><span class="sub" style={{ display: 'block' }}>Busy every Tuesday evening, or 3 weeks in 4</span></span><Icon name="chevR" size={18} />
            </button>
            <button class="list-item" onClick={() => switchSheet('range')}>
              <Icon name="calendar" size={20} /><span class="grow"><span class="label">A date range</span><span class="sub" style={{ display: 'block' }}>Away from one date to another</span></span><Icon name="chevR" size={18} />
            </button>
            <button class="list-item" onClick={() => switchSheet('import')}>
              <Icon name="download" size={20} /><span class="grow"><span class="label">From my phone calendar {!isNative && <span class="tag sun soon">Soon</span>}</span><span class="sub" style={{ display: 'block' }}>Brings in the days you're busy</span></span><Icon name="chevR" size={18} />
            </button>
          </div>
        </Sheet>
      )}
      {partFor && (
        <Sheet title={partFor.length === 1 ? 'Part day' : `Part day, ${partFor.length} days`} onClose={() => setPartFor(null)}>
          <div class="stack">
            <p class="muted">When are you free?</p>
            <button class="part-choice" data-autofocus onClick={() => { markDays(partFor, 'a'); setPartFor(null); }}>
              <i class="sw my-a" aria-hidden="true" /><span><strong>In the morning</strong><span class="sub">Busy from the afternoon</span></span>
            </button>
            <button class="part-choice" onClick={() => { markDays(partFor, 'e'); setPartFor(null); }}>
              <i class="sw my-e" aria-hidden="true" /><span><strong>In the afternoon and evening</strong><span class="sub">Busy in the morning</span></span>
            </button>
          </div>
        </Sheet>
      )}
      {checkDay && (
        <DayCheckSheet ymd={checkDay} current={statusOn(draft, checkDay, { own: true })} source={markSource(draft, checkDay)} way={way}
          onMark={(id) => setDraft(applyBrush(draft, checkDay, id))}
          onClose={() => setCheckDay(null)} />
      )}
      {sheet === 'repeat' && <RepeatSheet draft={draft} setDraft={setDraft} way={way} onClose={() => setSheet(null)} />}
      {sheet === 'range' && (
        <RangeSheet today={today} last={allDays[allDays.length - 1]} brush={brush} way={way}
          onApply={(days, status) => {
            const before = draft;
            let next = draft;
            for (const d of days) next = applyBrush(next, d, status);
            setDraft(next);
            toast(`${days.length} ${days.length === 1 ? 'day' : 'days'} set to ${status === 'clear' ? 'Free' : STATUS_LABEL[status]}.`, { duration: 6000, action: { label: 'Undo', run: () => undoTo(before) } });
          }}
          onClose={() => setSheet(null)} />
      )}
      {sheet === 'import' && (
        <ImportSheet today={today} last={allDays[allDays.length - 1]} draft={draft}
          onApply={(statuses) => {
            const before = draft;
            let next = draft; let added = 0;
            for (const [day, status] of Object.entries(statuses)) {
              if (!importableDay(draft, day)) continue;
              next = applyBrush(next, day, status); added += 1;
            }
            if (!added) { toast('Nothing new to add: those days were already marked.'); return; }
            setDraft(next);
            toast(`${added} ${added === 1 ? 'day' : 'days'} marked from your calendar.`, { duration: 7000, action: { label: 'Undo', run: () => undoTo(before) } });
          }}
          onClose={() => setSheet(null)} />
      )}
    </div>
  );
}

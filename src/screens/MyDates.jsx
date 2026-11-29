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
import { Busy, confirmDialog, toast } from '../ui/kit.jsx';
import { YearGrid } from '../ui/yearGrid.jsx';
import { user, profile } from '../store/session.js';
import { f1Races, bankRows } from '../store/overlays.js';
import { withKnownF1 } from '../lib/f1Known.js';
import { DEFAULT_OVERLAYS } from '../store/profile.js';
import { buildMarks } from '../lib/overlays.js';
import { saveAvailability } from '../store/calendarOps.js';
import { rollingMonths, todayYmd } from '../lib/dates.js';
import {
  applyBrush, cleanAvailability, markingMode, setMarkingMode, statusOn, STATUS_LABEL,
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
  const undo = () => {
    if (!history.length) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setDraft(prev, { undoable: false });
    haptic(8);
  };
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flush);
    return () => { document.removeEventListener('visibilitychange', onHide); window.removeEventListener('pagehide', flush); flush(); };
  }, []);
  return { draft, setDraft, state, flush, undo, canUndo: history.length > 0 };
}

export function MyDatesScreen() {
  const remote = useMasterDates();
  if (remote === undefined) return <div class="screen"><Busy label="Opening your dates" /></div>;
  return <MyDatesEditor remote={remote} />;
}

function MyDatesEditor({ remote }) {
  const today = todayYmd();
  const months = useMemo(() => rollingMonths(today, 12), [today]);
  const allDays = useMemo(() => months.flatMap((m) => m.days), [months]);
  const { draft, setDraft, state, flush, undo, canUndo } = useMyDates(remote);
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
        body: 'You\'ll tap the days you can do. Every day you leave blank, for the next 12 months, will count as busy. Your busy, maybe and half days stay. You can undo this.',
      });
      if (!ok) return;
    }
    haptic(8);
    setDraft(setMarkingMode(draft, next));
    setBrush('look');
  };
  const [checkDay, setCheckDay] = useState(null);
  const onDay = (ymd) => {
    if (brush === 'look') { haptic(6); setCheckDay(ymd); return; }
    haptic(10); setDraft(applyBrush(draft, ymd, brush, { toggle: true }));
  };
  const onRange = (days) => {
    if (!days.length) return;
    if (brush === 'look') {
      if (days.length === 1) setCheckDay(days[0]);
      else toast('To mark several days, choose Busy, Free or another button first.');
      return;
    }
    let next = draft;
    for (const d of days) next = applyBrush(next, d, brush);
    setDraft(next);
    haptic([10, 30, 10]);
    if (days.length > 1) toast(`${days.length} days set to ${brush === 'clear' ? 'Free' : STATUS_LABEL[brush]}.`, { duration: 6000, action: { label: 'Undo', run: undo } });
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
      <main class="page mydates-page">
        <section class="mydates-intro">
          <div class="seg" role="group" aria-label="How I mark my dates">
            <button aria-pressed={way === 'busy'} onClick={() => chooseWay('busy')}>I'll mark busy days</button>
            <button aria-pressed={way === 'free'} onClick={() => chooseWay('free')}>I'll mark free days</button>
          </div>
          <p class="small muted">{way === 'free'
            ? 'Mark the days you can do. Blank days count as busy.'
            : 'Mark the days you can\'t do. Blank days count as free.'} Tap a day to see it and change it, or choose Busy, Free and so on below to mark lots of days quickly.</p>
          <details class="mydates-how">
            <summary>How it works</summary>
            <p class="small">Mark your dates once here: they show in every group you're in, and nobody ever sees why. Look is chosen to start with: tap a day to see it{isNative ? ', with what\'s in your phone calendar,' : ''} and change it. To mark lots of days quickly, choose Busy, Free or another button, then tap days or press and drag across them. Undo takes back the last change.</p>
            <ul class="mydates-key" aria-label="What the colours mean">
              <li><i class="sw my-b" aria-hidden="true" />Busy</li>
              <li><i class="sw my-m" aria-hidden="true" />Maybe</li>
              <li><i class="sw my-a" aria-hidden="true" />AM free: free in the morning only</li>
              <li><i class="sw my-e" aria-hidden="true" />PM free: free in the afternoon and evening only</li>
              <li><i class="sw my-f" aria-hidden="true" />Free</li>
            </ul>
            <p class="small">Busy in the evening? Choose AM free. Busy every week, or 3 weeks in 4? Use Repeat.</p>
          </details>
        </section>

        <YearGrid months={months} zoom={zoom} mode="mine" byDay={{}} mine={draft} today={today} marksFor={(ymd) => marks[ymd]}
          partyFor={() => null} onDay={onDay} onZoom={changeZoom} onRange={onRange} canSelect />
        <div class="dock-spacer" aria-hidden="true" />
      </main>

      <div class={`dock${way === 'free' ? ' free-way' : ''}`} role="region" aria-label="Mark your dates">
        <div class="dock-inner">
          <div class="brushes" role="radiogroup" aria-label="Choose what tapping a day does">
            <button class="brush look" role="radio" aria-checked={brush === 'look'} aria-label="Look: tap a day to see what's on and change it" onClick={() => { setBrush('look'); haptic(6); }}>
              <Icon name="eye" size={17} /><span>Look</span>
            </button>
            {brushesFor(way).map(([id, label, full]) => (
              <button key={id} class="brush" role="radio" aria-checked={brush === id} aria-label={`${label}: ${full}`} onClick={() => { setBrush(id); haptic(6); }}>
                <i class={`sw my-${id === 'clear' ? 'f' : id}`} aria-hidden="true" /><span>{label}</span>
              </button>
            ))}
          </div>
          <div class="dock-row">
            <span class="dock-tools">
              <button class="tool" disabled={!canUndo} onClick={undo}><Icon name="undo" size={19} /><span>Undo</span></button>
              <button class="tool" onClick={() => setSheet('repeat')}><Icon name="repeat" size={19} /><span>Repeat</span></button>
              <button class="tool" onClick={() => setSheet('range')}><Icon name="calendar" size={19} /><span>Range</span></button>
              <button class="tool" onClick={() => setSheet('import')} aria-label={isNative ? 'Import busy days from my calendar' : 'Import busy days from my calendar. Coming soon'}>
                <Icon name="download" size={19} /><span>Import</span>{!isNative && <i class="soon-dot" aria-hidden="true" />}
              </button>
            </span>
            <button class="done-btn" onClick={done}><Icon name="check" size={18} /> Done</button>
          </div>
        </div>
      </div>

      {checkDay && (
        <DayCheckSheet ymd={checkDay} current={statusOn(draft, checkDay, { own: true })} way={way}
          onMark={(id) => setDraft(applyBrush(draft, checkDay, id))}
          onClose={() => setCheckDay(null)} />
      )}
      {sheet === 'repeat' && <RepeatSheet draft={draft} setDraft={setDraft} way={way} onClose={() => setSheet(null)} />}
      {sheet === 'range' && (
        <RangeSheet today={today} last={allDays[allDays.length - 1]} brush={brush} way={way}
          onApply={(days, status) => {
            let next = draft;
            for (const d of days) next = applyBrush(next, d, status);
            setDraft(next);
            toast(`${days.length} ${days.length === 1 ? 'day' : 'days'} set to ${status === 'clear' ? 'Free' : STATUS_LABEL[status]}.`, { duration: 6000, action: { label: 'Undo', run: undo } });
          }}
          onClose={() => setSheet(null)} />
      )}
      {sheet === 'import' && (
        <ImportSheet today={today} last={allDays[allDays.length - 1]} draft={draft}
          onApply={(statuses) => {
            let next = draft; let added = 0;
            for (const [day, status] of Object.entries(statuses)) {
              if (statusOn(next, day, { own: true }) !== 'f') continue;
              next = applyBrush(next, day, status); added += 1;
            }
            if (!added) { toast('Nothing new to add: those days were already marked.'); return; }
            setDraft(next);
            toast(`${added} ${added === 1 ? 'day' : 'days'} marked from your calendar.`, { duration: 7000, action: { label: 'Undo', run: undo } });
          }}
          onClose={() => setSheet(null)} />
      )}
    </div>
  );
}

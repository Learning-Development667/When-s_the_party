// My dates: one calendar of my own. I mark when I can and can't here, once, and every
// group I'm in reads from it. (Groups only show everyone's combined view.)
//
// Built around the review's marking findings: every change is kept on the phone at once
// (so closing the app can't lose it) and saved within a second; there's an Undo; switching
// between marking busy and free days asks first; half days are explained on screen; and the
// calendar opens on this month with room to see it.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { doc, onSnapshot, waitForPendingWrites } from 'firebase/firestore';
import { db } from '../firebase.js';
import { Icon } from '../ui/icons.jsx';
import { Busy, Sheet, confirmDialog, toast } from '../ui/kit.jsx';
import { YearGrid } from '../ui/yearGrid.jsx';
import { user, profile } from '../store/session.js';
import { f1Races, bankRows } from '../store/overlays.js';
import { withKnownF1 } from '../lib/f1Known.js';
import { DEFAULT_OVERLAYS } from '../store/profile.js';
import { buildMarks } from '../lib/overlays.js';
import { saveAvailabilityChanges } from '../store/calendarOps.js';
import { applyDiff, availDiff, mergeDiffs, pendingFrom, restorePaths, staleChanges } from '../lib/availDiff.js';
import { switchedWay, undoChanges } from '../lib/twoDevices.js';
import { pendingDatesKey } from '../lib/unsent.js';
import { addDays, fmtMonthKey, rollingMonths } from '../lib/dates.js';
import { useToday } from '../lib/useToday.js';
import { useStickyArea } from '../lib/useSticky.js';
import {
  applyBrush, markSource, cleanAvailability, freeCoverage, markingMode, rotaLines, setMarkingMode, statusOn, STATUS_ABOUT, STATUS_LABEL,
} from '../lib/scoring.js';
import { clearDays, nextRecord } from '../lib/reimport.js';
import { saveImported } from '../store/importMemory.js';
import { haptic, reducedMotion } from '../lib/util.js';
import { isNative } from '../native.js';
import { back } from '../router.js';
import { brushesFor, DayCheckSheet, ImportSheet, RangeSheet, RepeatSheet, SAVE_TEXT } from './DatesTab.jsx';

const EMPTY = { days: {}, repeat: {}, auto: {} };
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const pendingKey = pendingDatesKey;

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
 *
 * Only the changes are kept and sent, never the whole calendar, and what's on screen is
 * always the latest from the server with my unsent changes on top. So my other phone's
 * marks show up straight away, even mid-edit, and neither phone can undo the other's.
 */
function useMyDates(remote) {
  const uid = user.value.uid;
  const today = useToday();
  const base = useMemo(() => cleanAvailability(remote || EMPTY, today), [remote, today]);
  // Changes not yet handed to the server, and the ones on their way there.
  const pending = useRef(null);
  const sending = useRef({});
  if (pending.current === null) {
    let stored = null;
    try { stored = JSON.parse(localStorage.getItem(pendingKey(uid)) || 'null'); } catch { /* ignore */ }
    // Old entries still on the server are tidied away (one by one, so it's safe from any phone).
    pending.current = mergeDiffs(staleChanges(remote, today), pendingFrom(stored, base, (x) => cleanAvailability(x, today)));
  }
  const baseRef = useRef(base);
  baseRef.current = base;
  // What's on screen: the server's copy with my changes on top. The same object comes back
  // until something changes, so a toast's Undo can find the change it belongs to.
  const cache = useRef({});
  const current = () => {
    const c = cache.current;
    if (c.base !== baseRef.current || c.s !== sending.current || c.p !== pending.current) {
      cache.current = {
        base: baseRef.current, s: sending.current, p: pending.current,
        value: cleanAvailability(applyDiff(baseRef.current, mergeDiffs(sending.current, pending.current)), today),
      };
    }
    return cache.current.value;
  };
  const [, setTick] = useState(0);
  const draft = current();
  const [state, setState] = useState('idle');
  const [history, setHistory] = useState([]);
  const timer = useRef(null);

  const store = () => {
    const all = mergeDiffs(sending.current, pending.current);
    try {
      if (Object.keys(all).length) localStorage.setItem(pendingKey(uid), JSON.stringify({ v: 2, diff: all }));
      else localStorage.removeItem(pendingKey(uid));
    } catch { /* ignore */ }
  };
  const flush = async () => {
    clearTimeout(timer.current);
    const diff = pending.current;
    if (!Object.keys(diff).length) return;
    sending.current = mergeDiffs(sending.current, diff);
    pending.current = {};
    try {
      const result = await saveAvailabilityChanges(diff);
      // These changes are now in the app's own copy of the server, so they show from there.
      const left = { ...sending.current };
      for (const k of Object.keys(diff)) if (left[k] === diff[k]) delete left[k];
      sending.current = left;
      store();
      setTick((n) => n + 1);
      if (!Object.keys(pending.current).length) setState(result === 'queued' ? 'queued' : 'saved');
    } catch (err) {
      console.error(err);
      // Put them back in the queue (anything changed since stays newer).
      pending.current = mergeDiffs(diff, pending.current);
      const left = { ...sending.current };
      for (const k of Object.keys(diff)) delete left[k];
      sending.current = left;
      store();
      setTick((n) => n + 1);
      setState('error');
    }
  };
  // Something left over from last time (the app closed before it reached the server): send it now.
  useEffect(() => { if (Object.keys(pending.current).length) flush(); }, []);
  // "Saved offline" only until the server has it: then it says "Saved", without another tap.
  useEffect(() => {
    if (state !== 'queued') return undefined;
    let live = true;
    waitForPendingWrites(db)
      .then(() => { if (live) setState((now) => (now === 'queued' ? 'saved' : now)); })
      .catch(() => { /* signed out meanwhile: nothing to say */ });
    return () => { live = false; };
  }, [state]);

  /** Applies a change. `diff` is given directly by Undo; otherwise it is worked out from `next`. */
  const change = (diff) => {
    if (!Object.keys(diff).length) return;
    pending.current = mergeDiffs(pending.current, diff);
    store();
    setTick((n) => n + 1);
    setState('saving');
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 700);
  };
  const setDraft = (next, { undoable = true } = {}) => {
    const before = current();
    const diff = availDiff(before, cleanAvailability(next, today));
    if (!Object.keys(diff).length) return;
    // Undo remembers which days and patterns this change touched, and how they were.
    // It also remembers what it wrote, so Undo can tell if my other device has changed it since.
    if (undoable) setHistory((h) => [...h.slice(-39), { before, paths: Object.keys(diff), wrote: diff }]);
    change(diff);
  };
  const historyRef = useRef(history);
  historyRef.current = history;
  // Undo only puts back what that change touched, and only where it still holds what this
  // phone wrote, so it never takes back my other phone's marks, even ones made since (beta round 2).
  const putBack = (before, wrote) => {
    const { diff, skipped } = undoChanges(before, wrote, current());
    if (!Object.keys(diff).length) {
      toast(skipped.length ? 'Changed on another device, so there\'s nothing to undo.' : 'Nothing to undo.');
      return;
    }
    change(diff);
    if (skipped.length) toast(`Undone, except ${skipped.length === 1 ? 'one change' : `${skipped.length} changes`} made since on another device.`);
    haptic(8);
  };
  const undo = () => {
    const h = historyRef.current;
    if (!h.length) return;
    const last = h[h.length - 1];
    setHistory((x) => x.slice(0, -1));
    putBack(last.before, last.wrote || restorePaths(current(), last.paths));
  };
  /** Undo one exact change (from its toast): puts things back as they were just before it. */
  const undoTo = (before) => {
    const h = historyRef.current;
    const i = h.findIndex((e) => e.before === before);
    // What this phone last wrote to each path from that change on (later changes win).
    const wrote = i >= 0 ? mergeDiffs(...h.slice(i).map((e) => e.wrote || restorePaths(current(), e.paths))) : availDiff(before, current());
    if (i >= 0) setHistory((x) => x.slice(0, i));
    putBack(before, wrote);
  };
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', flush);
    return () => { document.removeEventListener('visibilitychange', onHide); window.removeEventListener('pagehide', flush); flush(); };
  }, []);
  // latest() is what's on screen right now, for anything that acts after a question has been open (beta round 3).
  return { draft, latest: current, setDraft, state, flush, undo, undoTo, canUndo: history.length > 0 };
}

export function MyDatesScreen() {
  const remote = useMasterDates();
  if (remote === undefined) return <div class="screen"><Busy label="Opening your dates" /></div>;
  return <MyDatesEditor remote={remote} />;
}

function MyDatesEditor({ remote }) {
  const today = useToday();
  useStickyArea();
  const months = useMemo(() => rollingMonths(today, 12), [today]);
  const allDays = useMemo(() => months.flatMap((m) => m.days), [months]);
  const { draft, latest, setDraft, state, flush, undo, undoTo, canUndo } = useMyDates(remote);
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
    // Again once the screen has slid into place (it moves 10px as it opens).
    const go = () => { const el = document.querySelector(`[data-month="${key}"]`); if (el) el.scrollIntoView({ block: 'start' }); };
    requestAnimationFrame(go);
    const t = setTimeout(go, 360);
    return () => clearTimeout(t);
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

  // Switching asks first, every time, and says plainly what happens: what a blank day means
  // changes, everything marked stays (patterns named in words), and switching back puts it all back.
  const chooseWay = async (next) => {
    if (next === way) return;
    // Only for the question's words: what's saved is worked out again once it's answered.
    const after = setMarkingMode(draft, next);
    const rotas = rotaLines(after);
    const rotaText = rotas.length ? ` Your repeating patterns keep the same days: ${rotas.join('; ')}.` : '';
    const listMonths = (keys) => {
      const names = keys.map((k) => fmtMonthKey(k));
      return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
    };
    if (next === 'busy') {
      const ok = await confirmDialog({
        title: 'Switch to marking busy days?', confirmLabel: 'Switch',
        body: `You'll tap the days you can't do, and every day you leave blank will count as free.${rotaText} Your marks all stay, Free ones too, so switching back puts everything as it was. You can undo this.`,
      });
      if (!ok) return;
    } else {
      const filled = freeCoverage(after);
      const shown = new Set(allDays.map((d) => d.slice(0, 7)));
      const already = filled === 'all' ? null : [...filled].filter((k) => shown.has(k)).sort();
      const filledText = filled === 'all'
        ? ' Your weekly Free pattern already fills in every month, so blank days will count as busy straight away.'
        : already.length ? ` ${listMonths(already)} ${already.length === 1 ? 'is' : 'are'} already filled in, as you've marked a day Free there, so blank days there will count as busy straight away.` : '';
      const ok = await confirmDialog({
        title: 'Switch to marking free days?', confirmLabel: 'Switch',
        body: `You'll tap the days you can do. Only a day marked Free fills in its month: then the days you leave blank in that month count as busy. Until then your groups see that you haven't added dates for that month, even on days that counted as free before.${filledText}${rotaText} Your busy, maybe and part days stay as they are. Switching back puts everything as it was, and you can undo this.`,
      });
      if (!ok) return;
    }
    // Built again from my dates as they are now, not as they were when the question opened:
    // a day marked on my other device meanwhile stays marked (beta round 3).
    const now = switchedWay(latest(), next);
    if (now) { haptic(8); setDraft(now); }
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

  // [id, visible name, spoken name, swatch]
  const brushList = [
    ['look', 'Look', 'Look: tap a day to see what\'s on and change it', null],
    ...(way === 'free' ? [['clear', 'Free', 'Free', 'f'], ['b', 'Busy', 'Busy', 'b']] : [['b', 'Busy', 'Busy', 'b'], ['clear', 'Free', 'Free', 'f']]),
    ['part', 'Part day', 'Part day: AM free or PM free', 'e'],
  ];
  /** Radio group keys: the arrows choose the next or previous brush, Home and End the first and last. */
  const brushKeys = (e) => {
    const ids = brushList.map(([id]) => id); const i = ids.indexOf(brush);
    const n = ids.length;
    const to = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (i + 1) % n : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? (i + n - 1) % n
      : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (to < 0) return;
    e.preventDefault(); setBrush(ids[to]); haptic(6);
    requestAnimationFrame(() => { const el = document.querySelector(`.dock .brush[data-brush="${ids[to]}"]`); if (el) el.focus(); });
  };

  return (
    <div class={`screen mydates${way === 'free' ? ' free-way' : ''}`}>
      <header class="topbar mydates-top" data-sticky>
        <button class="icon-btn" aria-label="Back" onClick={done}><Icon name="back" /></button>
        <h1>My dates</h1>
        <span class="save-state" role="status" aria-live="polite">{SAVE_TEXT[state]}</span>
        <button class="icon-btn" aria-label={zoom === 'year' ? 'Show months' : 'Show the whole year'} onClick={() => changeZoom(zoom === 'year' ? 'in' : 'out', months[0].key)}>
          <Icon name={zoom === 'year' ? 'zoomIn' : 'grid'} />
        </button>
      </header>
      <a class="skip-link" href="#my-calendar" onClick={(e) => {
        e.preventDefault();
        const el = document.querySelector('#my-calendar button[tabindex="0"], #my-calendar .yg-title.as-btn');
        if (el) { el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'center' }); }
      }}>Skip to the calendar</a>
      {/* The marking buttons come first for the keyboard (they sit at the bottom of the screen, so nothing moves). */}
      <div id="marking" class={`dock${way === 'free' ? ' free-way' : ''}`} role="region" aria-label="Mark your dates">
        <div class="dock-inner">
          <div class="brushes" role="radiogroup" aria-label="Choose what tapping a day does" onKeyDown={brushKeys}>
            {brushList.map(([id, label, aria, swatch]) => (
              <button key={id} type="button" class={`brush${id === 'look' ? ' look' : ''}`} role="radio" data-brush={id} aria-checked={brush === id} tabIndex={brush === id ? 0 : -1}
                aria-label={aria} onClick={() => { setBrush(id); haptic(6); }}>
                {swatch ? <i class={`sw my-${swatch}`} aria-hidden="true" /> : <Icon name="eye" size={17} />}<span>{label}</span>
              </button>
            ))}
          </div>
          <div class="dock-row">
            <span class="dock-tools">
              <button class="tool" disabled={!canUndo} onClick={undo} aria-label="Undo"><Icon name="undo" size={19} /><span>Undo</span></button>
              <button class="tool" onClick={() => setSheet('add')} aria-label="Add a repeating pattern, a date range or your phone calendar">
                <Icon name="plus" size={19} /><span>Add</span>
              </button>
            </span>
            <button class="done-btn" onClick={done} aria-label="Done"><Icon name="check" size={18} /><span>Done</span></button>
          </div>
        </div>
      </div>

      <main id="main" class="page mydates-page">
        <section class="mydates-intro">
          <p class="small muted">{way === 'free'
            // Only a month with a day marked Free counts its blank days as busy: before that, the
            // month says "Not marked yet" (beta round 3: the intro used to say busy outright).
            ? 'Mark the days you can do. In a month where you\'ve marked a day Free, blank days count as busy.'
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
                  ? <>Your groups see the months you've filled in: <strong>{done.map((k) => fmtMonthKey(k)).join(', ')}</strong>. In other months they see you as "hasn't added dates yet" until you mark a day Free there (Busy, Maybe and part days don't fill in a month).</>
                  : <>Mark a day Free in a month and the rest of that month counts as busy. Until then your groups see you as "hasn't added dates yet" (Busy, Maybe and part days don't fill in a month: they only change their own day).</>}
              </p>
            );
          })()}
          <details class="mydates-how">
            <summary>How it works</summary>
            <p class="small">Mark your dates once here: they show in every group you're in, and nobody ever sees why. Look is chosen to start with: tap a day to see it{isNative ? ', with what\'s in your phone calendar,' : ''} and change it (including Maybe). To mark lots of days quickly, choose Busy, Free or Part day, then tap days or press and drag across them. Part day asks whether you're AM free (free in the morning) or PM free (free in the afternoon and evening). Undo takes back the last change, and Add has repeating patterns{isNative ? ', date ranges and your phone calendar' : ' and date ranges'}.</p>
            <ul class="mydates-key" aria-label="What the colours mean">
              <li><i class="sw my-b" aria-hidden="true" />Busy</li>
              <li><i class="sw my-m" aria-hidden="true" />Maybe</li>
              <li><i class="sw my-a" aria-hidden="true" />AM free: {STATUS_ABOUT.a} (green top-left half)</li>
              <li><i class="sw my-e" aria-hidden="true" />PM free: {STATUS_ABOUT.e} (green bottom-right half)</li>
              <li><i class="sw my-f" aria-hidden="true" />Free</li>
              <li><i class="sw my-b rep" aria-hidden="true" />A dark outline: it repeats (set with Add, then a repeating pattern)</li>
              {way === 'free' && <li><i class="sw my-unset" aria-hidden="true" />A dashed outline: not marked yet (your groups see that you haven't added dates for that month)</li>}
            </ul>
            <p class="small">Busy days have fine stripes, so they stand out without relying on colour.</p>
            <p class="small" id="way-label" style={{ marginTop: '12px' }}>{way === 'free'
              ? <>Prefer to mark the days you <em>can't</em> do instead?</>
              : <>Prefer to mark the days you <em>can</em> do instead?</>}</p>
            <div class="seg" role="group" aria-labelledby="way-label">
              <button aria-pressed={way === 'busy'} onClick={() => chooseWay('busy')}>I'll mark busy days</button>
              <button aria-pressed={way === 'free'} onClick={() => chooseWay('free')}>I'll mark free days</button>
            </div>
          </details>
        </section>

        <div id="my-calendar">
          <YearGrid months={months} zoom={zoom} mode="mine" byDay={{}} mine={draft} today={today} marksFor={(ymd) => marks[ymd]}
            partyFor={() => null} onDay={onDay} onZoom={changeZoom} onRange={onRange} canSelect />
        </div>
        <div class="dock-spacer" aria-hidden="true" />
      </main>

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
              <i class="sw my-a" aria-hidden="true" /><span><strong>{STATUS_LABEL.a}</strong><span class="sub">{cap(STATUS_ABOUT.a)}</span></span>
            </button>
            <button class="part-choice" onClick={() => { markDays(partFor, 'e'); setPartFor(null); }}>
              <i class="sw my-e" aria-hidden="true" /><span><strong>{STATUS_LABEL.e}</strong><span class="sub">{cap(STATUS_ABOUT.e)}</span></span>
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
          onApply={({ add, clear, record }) => {
            // add: days to mark (new, or imported before and changed); clear: imported days with
            // nothing on now. The record of imported days is kept in step, so the next import can tidy up too.
            const before = draft;
            let next = clearDays(draft, clear);
            for (const [day, status] of Object.entries(add)) next = applyBrush(next, day, status);
            const n = Object.keys(add).length;
            if (!n && !clear.length) { toast('Nothing new to add: those days were already marked.'); return; }
            setDraft(next);
            const kept = nextRecord(before, record, next, { added: add, cleared: clear, today });
            saveImported(kept);
            const said = [n && `${n} ${n === 1 ? 'day' : 'days'} marked`, clear.length && `${clear.length} ${clear.length === 1 ? 'day' : 'days'} cleared`].filter(Boolean).join(' and ');
            toast(`${said} from your calendar.`, {
              duration: 7000,
              action: { label: 'Undo', run: () => { undoTo(before); saveImported(record.days || {}); } },
            });
          }}
          onClose={() => setSheet(null)} />
      )}
    </div>
  );
}

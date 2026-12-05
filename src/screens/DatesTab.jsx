import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Icon } from '../ui/icons.jsx';
import { Avatar, Sheet, Switch, toast, useAction } from '../ui/kit.jsx';
import { YearGrid } from '../ui/yearGrid.jsx';
import { user, profile } from '../store/session.js';
import { f1Races, bankRows } from '../store/overlays.js';
import { withKnownF1 } from '../lib/f1Known.js';
import { DEFAULT_OVERLAYS, updateSettings } from '../store/profile.js';
import { buildMarks, OVERLAY_TYPES } from '../lib/overlays.js';
import { DAYS, WEEK_ORDER, addDays, daysBetween, dowOf, fmtDay, fmtLong, fmtMonthKey, isValidYmd, rangeOf, rollingMonths, todayYmd, ukTodayYmd } from '../lib/dates.js';
import {
  activeFilterCount, countParts, topDates, applyBrush, withOwnParties, dayLabel, peopleLine, cleanAvailability, cycleOnFor, familyDayNote, filtersOnText, hasAnyDates, markingMode, normalizeFilters, quietFamilyDay, scoreRange, setCycle, setMarkingMode, setRepeat, statusOn, unansweredIds, withoutDates, STATUS_ABOUT, STATUS_FULL, STATUS_LABEL,
} from '../lib/scoring.js';
import { RemindLink } from '../ui/remind.jsx';
import { haptic, reducedMotion } from '../lib/util.js';
import { startingChoice, importPicture, eventsByDay, countByCalendar, IMPORT_KINDS, CHOICE_VERSION } from '../lib/phoneCalendar.js';
import { isNative, readPhoneCalendar, readPhoneDay } from '../native.js';
import { loadImported } from '../store/importMemory.js';
import { navigate } from '../router.js';
import { BestStrip, Recommendations, FilterChips, FilterSheet } from './Recommendations.jsx';
import { useUkToday } from '../lib/useToday.js';
import { addedDatesLine, waitingTitle } from '../lib/countWords.js';
import { remindMonth } from '../lib/remindText.js';
import { useStickyArea } from '../lib/useSticky.js';
import { openForVotes } from '../lib/parties.js';
import { dayMarkLine } from '../lib/dayMark.js';
import { ThruSheet, monthWords } from '../ui/thruSheet.jsx';
import { saveAvailabilityChanges } from '../store/calendarOps.js';

const brushOf = (id) => [id, STATUS_LABEL[id === 'clear' ? 'f' : id], STATUS_FULL[id === 'clear' ? 'f' : id]];
const BRUSHES = ['b', 'm', 'a', 'e', 'clear'].map(brushOf);
// When someone marks the days they're free, Free comes first.
const FREE_BRUSHES = ['clear', 'a', 'e', 'm', 'b'].map(brushOf);
export const brushesFor = (way) => (way === 'free' ? FREE_BRUSHES : BRUSHES);

/** This group's filters for this visit (the old Weekends only and Evening switches still read). */
export function loadFilters(calId) {
  try { return normalizeFilters(JSON.parse(sessionStorage.getItem(`gt.filters.${calId}`) || 'null')); } catch { return normalizeFilters(null); }
}
export function saveFilters(calId, next) {
  try { sessionStorage.setItem(`gt.filters.${calId}`, JSON.stringify(next)); } catch { /* ignore */ }
}

export const SAVE_TEXT = {
  idle: '', saving: 'Saving…', saved: 'Saved', queued: 'Saved offline', error: 'Not saved yet',
};

export function DatesTab({ calId, cal, detail, onNominate, onInvite }) {
  const me = user.value.uid;
  const members = detail.members.value;
  const remote = detail.availability.value;
  const photos = detail.photos.value;
  // The group view goes by the UK date, like everything about parties (and the Suggest a party
  // form): a friend in Sydney sees the same past days and the same Best date as friends in the
  // UK (beta round 3). My dates keeps the phone's own date.
  const today = useUkToday();
  const months = useMemo(() => rollingMonths(today, 12), [today]);
  const allDays = useMemo(() => months.flatMap((m) => m.days), [months]);

  // A link can open a particular view: ?mode=mine, ?zoom=2026-12, ?day=2026-12-19
  const [linked] = useState(() => {
    const q = new URLSearchParams(location.search);
    const zoomKey = /^\d{4}-\d{2}$/.test(q.get('zoom') || '') ? q.get('zoom') : null;
    const day = /^\d{4}-\d{2}-\d{2}$/.test(q.get('day') || '') ? q.get('day') : null;
    return { mine: q.get('mode') === 'mine', zoomKey, day };
  });
  // Marking my dates happens on My dates now; an old ?mode=mine link goes there.
  useEffect(() => { if (linked.mine) navigate(`/me?from=${calId}${linked.zoomKey ? `&zoom=${linked.zoomKey}` : ''}`, { replace: true }); }, []);
  const mode = 'group';
  // Months to start with: easier to read and tap than the whole year.
  const [zoom, setZoom] = useState('month');
  const [sheet, setSheet] = useState(null);
  const [picked, setPicked] = useState(linked.day);
  const [filters, setFilterState] = useState(() => loadFilters(calId));
  const setFilters = (next) => { setFilterState(next); saveFilters(calId, next); };
  // People going to this group's own confirmed party are free that day here, not busy because of it.
  const groupParties = detail.parties.value;
  const availability = useMemo(() => withOwnParties(remote || {}, groupParties), [remote, groupParties]);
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
      if (p.date < today || p.status === 'cancelled') continue; // a called-off party gets no ring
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
    // Again once the screen has slid into place (it moves 10px as it opens).
    const go = () => { const el = document.querySelector(`[data-month="${linked.zoomKey}"]`); if (el) el.scrollIntoView({ block: 'start' }); };
    requestAnimationFrame(go);
    setTimeout(go, 360);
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

  // Going from one panel to another: let the first one close (and its Back step unwind) first.
  const switchSheet = (name) => { setSheet(null); setTimeout(() => setSheet(name), 320); };
  const onDay = (ymd) => { haptic(6); setPicked(ymd); };
  const editMine = (ymd) => navigate(`/me?from=${calId}${ymd ? `&day=${ymd}` : ''}`);

  useStickyArea(!!(members && remote));
  if (!members || !remote) {
    return (
      <div class="yg mini" aria-busy="true" aria-label="Loading the calendar">
        {Array.from({ length: 6 }, (_, i) => <div key={i} class="skel" style={{ height: '168px', borderRadius: '16px' }} />)}
      </div>
    );
  }

  const noDatesYet = scored.counted === 0;
  // Until I've added my own dates, a lasting welcome (not just a toast) says what to do first.
  const mineEmpty = !hasAnyDates(remote[me]);
  // Free most days? Marking busy days, they can say so straight away (beta rounds 4 and 5).
  const canThru = mineEmpty && markingMode(remote[me]) === 'busy';
  const saveThru = (month) => saveAvailabilityChanges({ thru: month })
    .then(() => toast(`Your groups now see you're free on the other days up to the end of ${monthWords(month, today.slice(0, 7))}.`, { duration: 5000 }))
    .catch(() => toast('Couldn\'t save that. Try again.', { bad: true }));
  // Days that already have a party (not cancelled) aren't offered as new suggestions.
  const partyDays = (partyList || []).filter((p) => p.status !== 'cancelled' && p.date > today).map((p) => p.date);
  const notice = filters.from ? 0 : 7; // a date range chosen on purpose can start right away
  const remind = { members, me, calId, group: cal.name };
  // The Best date card's dates get a sun ring on the calendar, so the two are easy to match up.
  const picks = (() => {
    if (!scored.counted) return [];
    const top = topDates(scored.byDay, { limit: 3, from: today, exclude: partyDays, notice });
    const strong = top[0] && (top[0].level === 'best' || top[0].level === 'good' || (top[0].level === 'open' && countParts(top[0]).sure > 0));
    return (strong ? top : top.slice(0, 1)).map((s) => s.ymd);
  })();
  const lastDay = allDays[allDays.length - 1];
  const stepDay = (n) => setPicked((d) => { if (!d) return d; const next = addDays(d, n); return next < today || next > lastDay ? d : next; });
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const skipToBest = (e) => {
    e.preventDefault();
    const el = document.getElementById('top-dates');
    if (el) { el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'start' }); }
  };
  return (
    <div>
      {mineEmpty && (
        <section class="notice welcome-dates" aria-labelledby="wd-title">
          <h2 id="wd-title">{cal.ownerId === me ? 'Start with your own dates' : `Welcome to ${cal.name}!`}</h2>
          {/* Not "you count as free every day": the group sees that they haven't added dates (beta round 5). */}
          <p>Add your dates so everyone can see when you're free. {noDatesYet ? 'Nobody has added any yet, so every day looks free for now.' : 'Until you do, the group sees that you haven\'t added dates (the +1? on each day).'}</p>
          <div class="row wrap" style={{ gap: '8px' }}>
            <button class="btn primary sm" onClick={() => editMine()}><Icon name="edit" size={16} /> Add my dates</button>
            {canThru && <button class="btn outline sm" onClick={() => setSheet('thru')}>Free most days?</button>}
          </div>
        </section>
      )}
      {scored.counted > 0 && (
        <BestStrip scored={scored} today={today} marksFor={marksFor} exclude={partyDays} notice={notice} onPickDate={(ymd) => { haptic(6); setPicked(ymd); }}
          onSuggest={onNominate ? (ymd) => onNominate(ymd) : null} remind={remind} />
      )}
      <div class="dates-bar" data-sticky>
        {/* The welcome card above already offers "Add my dates": one button, not two. */}
        {!mineEmpty && <button class="btn sm edit-mine" onClick={() => editMine()}><Icon name="edit" size={16} /> Edit my dates</button>}
        <button class="tool-btn opts" aria-pressed={activeFilterCount(filters) > 0} onClick={() => setSheet('options')}
          aria-label={`Options: filters, what to show and the view${activeFilterCount(filters) ? `. ${filtersOnText(activeFilterCount(filters))}` : ''}`}>
          <Icon name="filter" size={18} /> <span class="tool-label">Options</span>
          {activeFilterCount(filters) > 0 && <span class="badge">{activeFilterCount(filters)}</span>}
        </button>
      </div>
      <p class="based-on"><span>{addedDatesLine(scored.total, scored.total - withoutDates(members, remote, today).length)}</span>
        {/* Abroad, the calendar's today follows the UK date: say so where it isn't the phone's. */}
        {todayYmd() !== today && <span>It's {fmtDay(today, { weekday: 'long', month: 'long' })} in the UK</span>}</p>
      {noDatesYet && !mineEmpty && (
        <p class="notice" style={{ marginBottom: '12px' }}>
          Nobody has added dates yet, so every day looks free. <button class="link-btn" onClick={() => editMine()}>Mark your dates</button>
        </p>
      )}
      {members.length === 1 && onInvite && (
        <p class="notice" style={{ marginBottom: '12px' }}>
          Just you so far. <button class="link-btn" onClick={onInvite}>Invite your people</button>
        </p>
      )}
      <FilterChips filters={filters} setFilters={setFilters} members={members} />
      {/* One key for the colours and the markers, right above the calendar it explains. */}
      <div class="legend" role="list" aria-label="Key">
        <span role="listitem"><i class="sw lv-best" /> Everyone free</span>
        {Object.values(scored.byDay).some((s) => s.pass && s.level === 'open') && <span role="listitem"><i class="sw lv-open" /> Nobody busy so far</span>}
        <span role="listitem"><i class="sw lv-good" /> Nearly everyone</span>
        <span role="listitem"><i class="sw lv-ok" /> Some can't</span>
        <span role="listitem"><i class="sw lv-low" /> Many can't</span>
        {/* The rings: a party on the day, and the Best date card's picks (shown on the days, so month view only). */}
        {Object.keys(partyByDay).length > 0 && <span role="listitem"><i class="sw sw-ring sw-party" /> Party</span>}
        {zoom === 'month' && picks.length > 0 && <span role="listitem"><i class="sw sw-ring sw-pick" /> Best dates</span>}
        {shownTypes.map((o) => <span key={o.key} role="listitem" class="legend-mk"><span class="mk-col sm" aria-hidden="true"><i class={`mk mk-${o.type} lg`} /></span> {o.name}</span>)}
      </div>
      {(zoom === 'year' || coarse) && (
        <p class="small muted cal-hint">{zoom === 'year' ? 'Tap a month to see each day.' : 'Pinch to see the whole year.'}</p>
      )}
      <a class="skip-inline" href="#top-dates" onClick={skipToBest}>Skip to the best dates</a>

      <YearGrid months={months} zoom={zoom} mode={mode} byDay={scored.byDay} mine={null} today={today} marksFor={marksFor} partyFor={partyFor}
        onDay={onDay} onZoom={changeZoom} canSelect={false} picks={picks} />

      {mode === 'group' && (
        <Recommendations months={months} scored={scored} today={today} filters={filters} marksFor={marksFor} exclude={partyDays} notice={notice} remind={remind}
          onPickDate={(ymd) => { haptic(6); setPicked(ymd); }} onPickMonth={(key) => changeZoom('in', key)} />
      )}

      {picked && (
        <DaySheet ymd={picked} score={scored.byDay[picked]} members={members} photos={photos} when={filters.when} marks={marks[picked]}
          party={partyByDay[picked]} onParty={(p) => navigate(`/c/${calId}/party/${p.id}`)} remind={remind}
          onClose={() => setPicked(null)} onStep={stepDay} canPrev={picked > today} canNext={picked < lastDay}
          onNominate={onNominate && !partyByDay[picked] && picked >= today ? () => { setPicked(null); onNominate(picked); } : null}
          onEdit={() => { setPicked(null); editMine(picked); }} />
      )}
      {sheet === 'filters' && (
        <FilterSheet filters={filters} setFilters={setFilters} members={members} photos={photos}
          minDate={today} maxDate={lastDay} onClose={() => setSheet(null)} />
      )}
      {sheet === 'layers' && <LayersSheet toggles={toggles} onClose={() => setSheet(null)} />}
      {sheet === 'thru' && (
        <ThruSheet today={today} answered={null} suggest={null} onSave={saveThru} onClose={() => setSheet(null)} />
      )}
      {sheet === 'options' && (
        <Sheet title="Options" onClose={() => setSheet(null)} footer={(close) => <button class="btn primary" onClick={close}>Done</button>}>
          <div class="stack lg">
            <div class="field">
              <span class="label" id="opt-view">View</span>
              <div class="seg" role="group" aria-labelledby="opt-view">
                <button aria-pressed={zoom === 'month'} onClick={() => changeZoom('in', currentMonthKey())}>Months</button>
                <button aria-pressed={zoom === 'year'} onClick={() => changeZoom('out')}>Whole year</button>
              </div>
            </div>
            <div class="list">
              <button class="list-item" onClick={() => switchSheet('filters')}>
                <span class="grow"><span class="label">Filters</span><span class="sub" style={{ display: 'block' }}>Days of the week, dates, time of day, who must come{activeFilterCount(filters) ? ` · ${activeFilterCount(filters)} on` : ''}</span></span>
                <Icon name="chevR" size={18} />
              </button>
              <button class="list-item" onClick={() => switchSheet('layers')}>
                <span class="grow"><span class="label">Show on calendar</span><span class="sub" style={{ display: 'block' }}>Bank holidays, special days, birthdays, F1</span></span>
                <Icon name="chevR" size={18} />
              </button>
            </div>
          </div>
        </Sheet>
      )}
    </div>
  );
}

export function LayerSwitches({ toggles }) {
  // Only the switch that changed, so it can't put back one changed on my other device (beta round 3).
  const set = (key, value) => updateSettings({ [`overlays.${key}`]: value }).catch(() => toast('Couldn\'t save that. Try again.', { bad: true }));
  return (
    <div class="list">
      {OVERLAY_TYPES.map((o) => (
        <label key={o.key} class="list-item">
          <span class="mk-col" aria-hidden="true"><i class={`mk mk-${o.type} lg`} /></span>
          <span class="grow"><span class="label">{o.name}</span><span class="sub" style={{ display: 'block' }}>{o.hint}</span></span>
          <Switch checked={toggles[o.key] !== false} onChange={(v) => set(o.key, v)} label={o.name} />
        </label>
      ))}
    </div>
  );
}

function LayersSheet({ toggles, onClose }) {
  return (
    <Sheet title="Show on calendar" onClose={onClose} footer={(close) => <button class="btn primary" onClick={close}>Done</button>}>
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
const choiceKey = () => `gt.importChoice.${(user.value && user.value.uid) || ''}`;
/** The switches chosen at the last import on this phone (calendar ids belong to this phone). */
function savedChoice() {
  try { return JSON.parse(localStorage.getItem(choiceKey()) || 'null'); } catch { return null; }
}
function saveChoice(on, use) {
  try { localStorage.setItem(choiceKey(), JSON.stringify({ v: CHOICE_VERSION, on, use })); } catch { /* not kept: the defaults come back */ }
}

export function ImportSheet({ today, last, draft, onApply, onClose }) {
  const [found, setFound] = useState(null);
  const [error, setError] = useState('');
  const [use, setUse] = useState({ ...IMPORT_KINDS });
  const [on, setOn] = useState({});
  const [skip, setSkip] = useState({});
  // Days brought in by an earlier import with nothing on them now: ticked to clear unless unticked.
  const [keep, setKeep] = useState({});
  const [record, setRecord] = useState({ days: {} });
  const [busy, run] = useAction();

  if (!isNative) {
    return (
      <Sheet title="Import from your calendar" onClose={onClose} footer={(close) => <button class="btn primary" onClick={close}>Got it</button>}>
        <div class="empty" style={{ padding: '8px 0 0' }}>
          <div class="art" aria-hidden="true"><Icon name="calendar" size={44} /></div>
          <span class="tag sun">Coming soon</span>
          <h3>Your busy days, in one tap</h3>
          <p>When The Get Together arrives on the App Store and Google Play, you'll be able to bring in your busy days straight from your phone's calendar.</p>
        </div>
        <p class="notice" style={{ marginTop: '14px' }}>
          <strong>Only whether you're free will ever come across.</strong> Never what you're doing, where, or who with. It will be your choice, and it will happen on your own phone.
        </p>
        <p class="small muted" style={{ marginTop: '12px' }}>For now, tap days, drag across a range, or use Add for a repeating pattern or a date range.</p>
      </Sheet>
    );
  }

  const read = () => run(async () => {
    setError(''); setFound(null);
    const [got, rec] = await Promise.all([readPhoneCalendar(today, last), loadImported()]);
    // As chosen last time (beta round 4), so a calendar or kind switched on before stays on.
    const start = startingChoice(got.calendars, savedChoice());
    setOn(start.on);
    setUse(start.use);
    setRecord(rec);
    setFound(got);
  }, (err) => setError((err && err.userMessage) || 'We couldn\'t read your calendar. Please try again.'));

  // Everything below is worked out on this phone from the events in memory: what's new, what
  // changed since the last import, and what's no longer on (importPicture, reimportPlan).
  const pic = found ? importPicture({ spans: found.spans, on, use, av: draft, record, from: today, to: last }) : null;
  const days = pic && pic.days;
  const whatsOn = pic ? pic.whatsOn : {};
  const plan = pic ? pic.plan : { add: {}, changed: {}, clear: [] };
  const freshDays = Object.keys(plan.add).sort();
  const statuses = Object.fromEntries(freshDays.filter((d) => !skip[d]).map((d) => [d, plan.add[d]]));
  const fresh = Object.keys(statuses).length;
  // New days unticked: remembered as a no, so they aren't offered again (beta round 4).
  const skipped = Object.fromEntries(freshDays.filter((d) => skip[d] && !plan.changed[d]).map((d) => [d, plan.add[d]]));
  const clearing = plan.clear.filter((d) => !keep[d]);
  const total = pic ? pic.total : 0;
  const shownFree = days && use.allDayFree ? freshDays.filter((d) => days.allDayFree.includes(d)).length : 0;
  const nameOf = (st) => (st === 'e' ? 'PM free' : st === 'a' ? 'AM free' : st === 'm' ? 'Maybe' : 'Busy');
  const applyLabel = fresh && clearing.length ? `Mark ${fresh}, clear ${clearing.length}`
    : fresh ? `Mark ${fresh} ${fresh === 1 ? 'day' : 'days'}`
      : clearing.length ? `Clear ${clearing.length} ${clearing.length === 1 ? 'day' : 'days'}`
        : Object.keys(skipped).length ? `Leave ${Object.keys(skipped).length === 1 ? 'that day' : 'those days'} out` : 'Nothing new to add';
  const counts = found ? countByCalendar(found.spans) : {};
  const calName = Object.fromEntries(((found && found.calendars) || []).map((c) => [c.id, c.name]));
  const row = (key, label, hint, n) => (
    <label class="list-item">
      <span class="grow"><span class="label">{label} <span class="muted">({n})</span></span><span class="sub" style={{ display: 'block' }}>{hint}</span></span>
      <Switch checked={use[key]} disabled={!n} onChange={(v) => setUse({ ...use, [key]: v })} label={label} />
    </label>
  );
  const KIND = { birthdays: 'Birthdays', holidays: 'Holidays', subscribed: 'Subscribed calendar', own: '' };
  return (
    <Sheet title="Import from your calendar" onClose={onClose}
      footer={found && (total > 0 || plan.clear.length > 0) ? (close) => (
        <button class="btn primary" disabled={!fresh && !clearing.length && !Object.keys(skipped).length} onClick={() => { saveChoice(on, use); onApply({ add: statuses, clear: clearing, skipped, everything: pic.everything, record }); close(); }}>
          {applyLabel}
        </button>
      ) : null}>
      <div class="stack lg">
        <p class="notice">
          <strong>Only whether you're free is saved.</strong> The app reads your phone's calendar over the next 12 months so you can check what each day is, right here on your phone. What your events are (titles and times) is never saved or uploaded, and nobody else ever sees it.
        </p>
        {!found && (
          <button class="btn primary block" disabled={busy} onClick={read}><Icon name="calendar" size={18} /> {busy ? 'Reading…' : 'Read my calendar'}</button>
        )}
        {!found && <p class="small muted">Your phone will ask you to allow this the first time. You choose which calendars count on the next step.</p>}
        {error && <p class="error-text" role="alert">{error}</p>}
        {found && found.calendars.length > 0 && (
          <div class="stack">
            <p class="label">Which calendars count?</p>
            <div class="list">
              {found.calendars.filter((c) => counts[c.id]).map((c) => (
                <label class="list-item" key={c.id}>
                  <span class="grow"><span class="label">{c.name || 'Calendar'} <span class="muted">({counts[c.id]})</span></span>
                    <span class="sub" style={{ display: 'block' }}>{[KIND[c.kind], c.source].filter(Boolean).join(' · ')}</span></span>
                  <Switch checked={on[c.id] !== false} onChange={(v) => setOn({ ...on, [c.id]: v })} label={c.name || 'Calendar'} />
                </label>
              ))}
            </div>
            <p class="small muted">Birthdays, holidays and subscribed calendars start switched off, as they're usually not things that stop you going out. Switch off any calendar that's just information, such as fixtures or a shared family calendar, and the days it brought in before are offered for clearing.</p>
          </div>
        )}
        {found && total === 0 && <p class="notice warn" role="status">Nothing to bring in from the calendars you've chosen.</p>}
        {found && plan.clear.length > 0 && (
          <details class="import-review" open>
            <summary>Nothing to bring in now: clear these? ({clearing.length} of {plan.clear.length} ticked)</summary>
            <p class="small muted">You brought these days in from your calendar before. Now there's nothing on them in the phone calendars and kinds of event you've chosen: the plans moved or were cancelled, or you've switched them off. Ticked days have their mark taken off. Anything still on in a calendar you've switched off is shown, so untick a day you're really busy. Days you've changed yourself since aren't listed.</p>
            <ul class="import-days">
              {plan.clear.map((d) => (
                <li key={d}>
                  <label class="row" style={{ gap: '10px', alignItems: 'flex-start' }}>
                    <input type="checkbox" checked={!keep[d]} onChange={(e) => setKeep({ ...keep, [d]: !e.currentTarget.checked })} style={{ marginTop: '3px', width: '20px', height: '20px' }} />
                    <span class="grow"><strong>{fmtDay(d)}</strong> <span class="muted small">{nameOf(draft.days && draft.days[d])} now</span>
                      {(pic.stillOn[d] || []).map((ev, i) => (
                        <span class="sub" key={i} style={{ display: 'block' }}>{ev.time}: {ev.title}{calName[ev.calId] ? ` (${calName[ev.calId]})` : ''}</span>
                      ))}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </details>
        )}
        {found && total > 0 && (
          <div class="stack" role="status">
            <p><strong>{total} {total === 1 ? 'day has' : 'days have'} something on.</strong> Choose what to bring in:</p>
            <div class="list">
              {row('allDay', 'All-day events', 'Marked as Busy', days.allDay.length)}
              {days.allDayFree.length > 0 && row('allDayFree', 'All-day, shown as free', 'Usually information, such as bank holidays, birthdays or match days, so off to start with. Switch on if your trips show as free. Marked as Busy', days.allDayFree.length)}
              {row('evening', 'Long days', 'Starting before 1pm and running past 6pm. Marked as Busy', days.evening.length)}
              {row('late', 'Evening events', 'Starting from 1pm and running past 6pm, such as a night out or a late shift. Marked as AM free, as the morning is left', days.late.length)}
              {row('afternoon', 'Afternoon events', 'Finished by 6pm. Marked as Maybe, as only the evening is left', days.afternoon.length)}
              {row('daytime', 'Morning events', 'Finished by 1pm. Marked as PM free', days.daytime.length)}
            </div>
            {freshDays.length > 0 && (
              <details class="import-review">
                <summary>Check the days ({fresh} of {freshDays.length} ticked{shownFree ? `, ${shownFree} shown as free` : ''})</summary>
                <p class="small muted">Untick anything that isn't really busy, such as a reminder. Days you untick aren't offered again unless what's on them changes.</p>
                <ul class="import-days">
                  {freshDays.map((d) => (
                    <li key={d}>
                      <label class="row" style={{ gap: '10px', alignItems: 'flex-start' }}>
                        <input type="checkbox" checked={!skip[d]} onChange={(e) => setSkip({ ...skip, [d]: !e.currentTarget.checked })} style={{ marginTop: '3px', width: '20px', height: '20px' }} />
                        <span class="grow"><strong>{fmtDay(d)}</strong> <span class="muted small">{nameOf(plan.add[d])}{plan.changed[d] ? ` (was ${nameOf(plan.changed[d])})` : ''}</span>
                          {(whatsOn[d] || []).map((ev, i) => (
                            <span class="sub" key={i} style={{ display: 'block' }}>{ev.time}: {ev.title}{calName[ev.calId] ? ` (${calName[ev.calId]})` : ''}</span>
                          ))}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {markingMode(draft) === 'free' && <p class="notice">You mark the days you're free, so in months where you've marked a day Free, blank days already count as busy. In other months, the days with something on are brought in as marks of their own (they don't fill in the month: only a Free mark does). Days you've marked Free yourself are left as they are: tap What's on in My dates to check them against your calendar.</p>}
            <p class="small muted">Days you've marked yourself are left as they are, including imported days you've set back to Free. Import again whenever your calendar changes: days brought in before are updated, and any with nothing to bring in now are offered for clearing. Tap What's on in My dates to see any day's events.</p>
          </div>
        )}
      </div>
    </Sheet>
  );
}

/**
 * "What's on": what the phone calendar has on one day, shown only on this phone,
 * with buttons to mark the day. Used in My dates in the store apps.
 */
export function DayCheckSheet({ ymd, current, source = 'hand', way, onMark, onClose, onThru }) {
  const [state, setState] = useState(isNative ? { loading: true } : { web: true });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!isNative) return undefined;
    let gone = false;
    setState({ loading: true });
    readPhoneDay(ymd).then(({ spans, calendars }) => {
      if (gone) return;
      const names = Object.fromEntries(calendars.map((c) => [c.id, c.name]));
      const list = (eventsByDay(spans, { from: ymd, to: ymd })[ymd] || []).map((e) => ({ ...e, cal: names[e.calId] || '' }));
      setState({ list });
    }).catch((err) => { if (!gone) setState({ error: (err && err.userMessage) || 'We couldn\'t read your calendar.' }); });
    return () => { gone = true; };
  }, [ymd, attempt]);
  return (
    <Sheet title={fmtDay(ymd, { weekday: 'long', month: 'long' })} onClose={onClose}>
      <div class="stack lg">
        {source === 'unset' && way === 'free' && <p class="notice">You haven't marked any free days in {fmtMonthKey(ymd.slice(0, 7)).split(' ')[0]} yet, so your groups see that you haven't added dates. Mark this day Free and the rest of the month counts as busy. Busy, Maybe or a part day changes only this day.</p>}
        {/* Marking busy days, past how far ahead I've answered (beta round 5). */}
        {source === 'unset' && way !== 'free' && (
          <div class="notice">
            <p style={{ margin: 0 }}>You haven't filled in {fmtMonthKey(ymd.slice(0, 7)).split(' ')[0]} yet, so your groups see that you haven't added dates for it. Mark this day if you can't do it{onThru ? ', or tell them you\'re free on the other days.' : '.'}</p>
            {onThru && <button type="button" class="btn outline sm" style={{ marginTop: '8px' }} onClick={() => { haptic(10); onThru(ymd.slice(0, 7)); onClose(); }}>I'm free on the other days up to {fmtMonthKey(ymd.slice(0, 7)).split(' ')[0]}</button>}
          </div>
        )}
        {source !== 'unset' && (() => { const [pre, word, post] = dayMarkLine(current, source); return <p>{pre}<strong>{word}</strong>{post}</p>; })()}
        <div class="stack">
          <p class="label">Mark this day as</p>
          <div class="chips" role="group" aria-label="Mark this day as">
            {brushesFor(way).map(([id, label]) => (
              <button key={id} type="button" class="chip" aria-pressed={source !== 'unset' && (id === 'clear' ? 'f' : id) === current} onClick={() => { haptic(10); onMark(id); onClose(); }}>{label}</button>
            ))}
          </div>
        </div>
        {/* The store apps only. On the website there's no phone calendar to show, so the choices stand on their own. */}
        {!state.web && (
          <div class="stack">
            <p class="label">In your phone calendar</p>
            {state.loading && <p class="muted">Looking…</p>}
            {state.error && (
              <div class="row" style={{ gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                <p class="error-text" role="alert" style={{ margin: 0 }}>{state.error}</p>
                <button type="button" class="btn sm" onClick={() => setAttempt(attempt + 1)}><Icon name="refresh" size={16} /> Try again</button>
              </div>
            )}
            {state.list && state.list.length === 0 && (
              <p class="muted">{current === 'f' ? 'Nothing on this day.'
                : source === 'party' ? 'Nothing in your phone calendar on this day. It shows as busy because you\'re going to a party.'
                  : source === 'pattern' ? 'Nothing in your phone calendar on this day. It comes from your weekly pattern.'
                    : source === 'blank' ? 'Nothing in your phone calendar on this day. You mark the days you\'re free, so a blank day counts as busy.'
                      : source === 'unset' ? 'Nothing in your phone calendar on this day.'
                        : 'Nothing in your phone calendar on this day, so you marked it yourself (or the event has since moved).'}</p>
            )}
            {state.list && state.list.length > 0 && (
              <ul class="list">
                {state.list.map((e, i) => (
                  <li class="list-item" key={i}><span class="grow"><span class="label">{e.title}</span>
                    <span class="sub" style={{ display: 'block' }}>{[e.time, e.cal].filter(Boolean).join(' · ')}</span></span></li>
                ))}
              </ul>
            )}
            <p class="small muted">Only you can see this, on this phone. It's never saved or shared.</p>
          </div>
        )}
      </div>
    </Sheet>
  );
}

/** Fills a range by typing two dates: the keyboard and screen reader friendly way to do what dragging does. */
export function RangeSheet({ today, last, brush, way, onApply, onClose }) {
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  // Start on the brush in hand if it is a real mark ("Look" and "Part day" aren't): else Busy (or Free when marking free days).
  const [status, setStatus] = useState(() => (brushesFor(way).some(([id]) => id === brush) ? brush : (way === 'free' ? 'clear' : 'b')));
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

export function RepeatSheet({ draft, setDraft, way, onClose }) {
  const free = way === 'free';
  return (
    <Sheet title="Repeat weekly" onClose={onClose} footer={(close) => <button class="btn primary" onClick={close}>Done</button>}>
      <div class="stack">
        <p class="muted">{free
          ? 'Free every Friday, or every other Friday? Set it once here, with an end date if it stops. You can still change a single day by tapping it.'
          : 'Busy every Tuesday, or 3 Tuesdays out of 4? Set it once here, with an end date if it stops. You can still free up a single day by tapping it.'}{' '}
          Changes save as you go, and Undo takes them back.</p>
        <div class="list">
          {WEEK_ORDER.map((dow) => <RepeatRow key={dow} dow={dow} draft={draft} setDraft={setDraft} free={free} />)}
        </div>
      </div>
    </Sheet>
  );
}

const STATUS_NAME = STATUS_LABEL;

/** The dates of a weekday from 4 weeks ago to 12 weeks ahead, to start a cycle on. */
function weekdayDates(dow) {
  const today = todayYmd();
  let d = today;
  while (dowOf(d) !== dow) d = addDays(d, 1);
  return Array.from({ length: 17 }, (_, i) => addDays(d, (i - 4) * 7));
}

/**
 * Where a new "some weeks" rota starts on a weekday. If another weekday already has one, the
 * same rota (weeks on and off) in step with it, so setting it on every day lines up; otherwise
 * this weekday in the current Monday to Sunday week, even if that day has passed, so Monday
 * isn't a week behind the rest.
 */
function rotaStart(dow, cycles) {
  const monday = (ymd) => addDays(ymd, -((dowOf(ymd) + 6) % 7));
  const thisWeek = monday(todayYmd());
  const other = Object.entries(cycles || {}).find(([k, c]) => Number(k) !== dow && c && c.off > 0 && isValidYmd(c.from));
  let week = thisWeek;
  let on = 3; let off = 1;
  if (other) {
    const c = other[1];
    ({ on, off } = c);
    week = monday(c.from);
    // Move it on by whole rotas to the latest start that isn't after this week.
    const period = (on + off) * 7;
    const gap = daysBetween(week, thisWeek);
    if (gap > 0) week = addDays(week, Math.floor(gap / period) * period);
  }
  return { on, off, from: addDays(week, (dow + 6) % 7) };
}

function RepeatRow({ dow, draft, setDraft, free }) {
  const c = draft.cycle && draft.cycle[String(dow)];
  const every = draft.repeat && draft.repeat[String(dow)];
  // A cycle with no weeks off is "every week" with an end date.
  const someWeeks = !!c && c.off > 0;
  // When marking free days, Busy is the blank default, so an old "busy" pattern shows as Busy.
  const status = c ? c.s : (every || '');
  const shown = free && status === 'b' ? '' : status;
  const blankName = free ? 'busy' : 'free';
  // A pattern that only says what a blank day already says, left from the other way of marking
  // (busy while marking free days, or free while marking busy days). One carried over a switch with
  // its off weeks written down (o) still means something, so it gets the usual controls.
  const leftover = status === (free ? 'b' : 'f') && !(c && c.o);
  const options = free ? [['', 'Busy'], ['f', 'Free'], ['a', STATUS_FULL.a], ['e', STATUS_FULL.e], ['m', 'Maybe']] : [['', 'Free'], ['b', 'Busy'], ['m', 'Maybe'], ['a', STATUS_FULL.a], ['e', STATUS_FULL.e]];
  if (!free && status === 'f') options.push(['f', 'Free, set when you marked free days']);
  // What the off weeks are: blank, or what the pattern says (kept from before a switch).
  const offName = c && c.o ? (c.o === 'a' || c.o === 'e' ? STATUS_NAME[c.o] : STATUS_NAME[c.o].toLowerCase()) : blankName;
  // Start dates on or before the end date only, so picking one never quietly drops the end date.
  const dates = weekdayDates(dow).filter((d) => !(c && c.until) || d <= c.until);
  const nextDate = dates[4];
  const today = todayYmd();
  const changeStatus = (v) => {
    haptic(8);
    if (!v) setDraft(setRepeat(draft, dow, null));
    else if (c) setDraft(setCycle(draft, dow, { ...c, s: v }));
    else setDraft(setRepeat(draft, dow, v));
  };
  const changePattern = (v) => {
    haptic(8);
    const until = c && c.until;
    if (v === 'some') setDraft(setCycle(draft, dow, { s: status, ...rotaStart(dow, draft.cycle), until }));
    else if (until) setDraft(setCycle(draft, dow, { s: status, on: 1, off: 0, from: nextDate, until }));
    else setDraft(setRepeat(draft, dow, status));
  };
  const changeCycle = (patch) => { haptic(6); setDraft(setCycle(draft, dow, { ...c, ...patch })); };
  /** Sets or clears the last date. Every week with an end date is kept as a cycle with no weeks off. */
  const setUntil = (until) => {
    haptic(6);
    if (until) {
      if (c) setDraft(setCycle(draft, dow, { ...c, until }));
      else setDraft(setCycle(draft, dow, { s: status, on: 1, off: 0, from: nextDate, until }));
    } else if (c && !c.off) setDraft(setRepeat(draft, dow, status));
    else if (c) setDraft(setCycle(draft, dow, { ...c, until: null }));
  };
  const firstEnd = c && c.from > today ? c.from : today;
  const weeks = (n) => `${n} ${n === 1 ? 'week' : 'weeks'}`;
  const nums = Array.from({ length: 12 }, (_, i) => i + 1);
  const sel = { width: 'auto', minHeight: '44px', padding: '0 34px 0 10px' };
  return (
    <div class="list-item repeat-row">
      <div class="row" style={{ gap: '12px' }}>
        <span class="grow label">Every {DAYS[dow]}</span>
        <select class="select" style={{ width: 'auto', minWidth: '150px', minHeight: '44px' }} value={shown} aria-label={`Every ${DAYS[dow]}`}
          onChange={(e) => changeStatus(e.currentTarget.value)}>
          {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>
      {leftover ? (
        // Left over from the other way of marking: "Busy for 3 weeks, then busy for 1 week" makes no
        // sense, and choosing it above changes nothing, so say what it is and offer the way out.
        <div class="repeat-more">
          <p class="small muted" style={{ margin: 0 }}>{free
            ? (someWeeks ? `Busy ${weeks(c.on)} in every ${c.on + c.off}, set when you marked busy days.` : 'Busy every week, set when you marked busy days.')
            : `Free ${someWeeks ? `${weeks(c.on)} in every ${c.on + c.off}` : 'every week'}, set when you marked free days. While blank days count as free it changes nothing, and it's kept in case you switch back.`}</p>
          <div class="row wrap" style={{ gap: '8px', marginTop: '6px' }}>
            {free && someWeeks && (
              // Keeps the busy weeks and makes the weeks off free (they'd be blank, so busy, otherwise).
              <button type="button" class="btn sm" onClick={() => { haptic(8); setDraft(setCycle(draft, dow, { ...c, o: 'f' })); }}>Free on the weeks off</button>
            )}
            <button type="button" class="btn sm" onClick={() => changeStatus('')}>Remove this pattern</button>
          </div>
        </div>
      ) : status && (
        <div class="repeat-more">
          <div class="repeat-controls">
            <select class="select" style={sel} value={someWeeks ? 'some' : 'every'} aria-label={`How often on ${DAYS[dow]}s`} onChange={(e) => changePattern(e.currentTarget.value)}>
              <option value="every">Every week</option>
              <option value="some">Some weeks</option>
            </select>
            <select class="select" style={sel} value={c && c.until ? 'date' : 'never'} aria-label={`When it ends on ${DAYS[dow]}s`}
              onChange={(e) => setUntil(e.currentTarget.value === 'date' ? addDays(firstEnd > nextDate ? firstEnd : nextDate, 7 * 11) : null)}>
              <option value="never">No end date</option>
              <option value="date">Until a date</option>
            </select>
          </div>
          {c && c.until && (
            <label class="repeat-until">
              <span class="repeat-until-label">Until</span>
              <input class="input" type="date" min={firstEnd} max={addDays(today, 400)} value={c.until} aria-label={`${DAYS[dow]}s until`}
                onChange={(e) => { const v = e.currentTarget.value; if (!v) setUntil(null); else if (isValidYmd(v) && v >= firstEnd) setUntil(v); }} />
              <span class="small muted">After that, {blankName} on {DAYS[dow]}s.</span>
            </label>
          )}
          {someWeeks && (
            <>
              <p class="repeat-sentence">
                {STATUS_NAME[c.s]} for{' '}
                <select class="select" style={sel} value={String(c.on)} aria-label="Weeks on" onChange={(e) => changeCycle({ on: Number(e.currentTarget.value) })}>
                  {nums.map((n) => <option key={n} value={String(n)}>{weeks(n)}</option>)}
                </select>
                , then {offName} for{' '}
                <select class="select" style={sel} value={String(c.off)} aria-label={`Weeks ${offName}`} onChange={(e) => changeCycle({ off: Number(e.currentTarget.value) })}>
                  {nums.map((n) => <option key={n} value={String(n)}>{weeks(n)}</option>)}
                </select>
                , starting{' '}
                <select class="select" style={sel} value={c.from} aria-label="Starting on" onChange={(e) => changeCycle({ from: e.currentTarget.value })}>
                  {!dates.includes(c.from) && <option value={c.from}>{fmtDay(c.from)}</option>}
                  {dates.map((d) => <option key={d} value={d}>{fmtDay(d)}</option>)}
                </select>
                . Then it repeats{c.until ? ' until the last date' : ''}.
              </p>
              <ul class="repeat-preview" aria-label="The next few weeks">
                {Array.from({ length: 8 }, (_, i) => {
                  let d = c.from > today ? c.from : nextDate;
                  d = addDays(d, i * 7);
                  const on = cycleOnFor(c, d);
                  // An off week the pattern itself fills in (o), inside its dates, unless that's just what blank says.
                  const st = on ? c.s : c.o && c.o !== (free ? 'b' : 'f') && d >= c.from && !(c.until && d > c.until) ? c.o : null;
                  return <li key={d} class={st ? `on my-${st === 'f' ? 'yes' : st}` : free ? 'off' : 'off soft-free'}><b>{fmtDay(d, { weekday: '' }).trim()}</b><span>{st ? STATUS_NAME[st] : blankName[0].toUpperCase() + blankName.slice(1)}</span></li>;
                })}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** What a half day means for this day's sums, in the same words everywhere. */
function halfDayNote(status, when) {
  if (status === 'e') {
    if (when === 'evening') return 'PM free: counted as free for an evening';
    if (when === 'day') return 'PM free: counted as half for a daytime do';
    return `PM free: ${STATUS_ABOUT.e}`;
  }
  if (status === 'a') {
    if (when === 'evening') return 'AM free: counted as busy for an evening';
    if (when === 'day') return 'AM free: counted as free for a daytime do';
    return `AM free: ${STATUS_ABOUT.a}`;
  }
  return '';
}

function Who({ title, kind, entries, byUid, photos, when, party, ymd }) {
  if (!entries.length) return null;
  return (
    <section>
      <h3><i class={`status-dot ${kind}`} aria-hidden="true" /> {title} <span class="count">{entries.length}</span></h3>
      <ul class="who-list">
        {entries.map((e) => {
          const m = byUid[e.uid];
          if (!m) return null;
          let note = '';
          const reply = party && party.votes ? party.votes[e.uid] : null;
          // This group's party: the reply is what counts here (see withOwnParties), Can't included,
          // while it's still being voted on too (beta round 5).
          const vote = party && (party.status === 'confirmed' || party.status === 'proposed') ? reply : null;
          if (vote === 'going' || vote === 'maybe' || vote === 'cant') note = `${vote === 'going' ? 'Going to' : vote === 'maybe' ? 'Might go to' : 'Can\'t make'} ${party.title}`;
          else if (kind === 'waiting') note = e.partial ? `Hasn't added dates for ${fmtMonthKey(ymd.slice(0, 7))} yet` : 'Hasn\'t added any dates yet';
          else note = halfDayNote(e.status, when);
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

const FAMILY_NAMES = { '12-24': 'Christmas Eve', '12-25': 'Christmas Day', '12-26': 'Boxing Day', '01-01': 'New Year\'s Day' };

export function DaySheet({ ymd, score, members, photos, when = 'any', marks, party, onClose, onNominate, onEdit, onParty, onStep, canPrev, canNext, remind }) {
  const byUid = useMemo(() => Object.fromEntries(members.map((m) => [m.uid, m])), [members]);
  // Left and Right step between days while the panel is open (not while typing).
  const step = useRef(null);
  step.current = (n) => { if (onStep && (n < 0 ? canPrev : canNext)) { haptic(6); onStep(n); } };
  useEffect(() => {
    const onKey = (e) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (!(e.target && e.target.closest && e.target.closest('.sheet'))) return;
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); step.current(-1); }
      if (e.key === 'ArrowRight') { e.preventDefault(); step.current(1); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  if (!score) return null;
  const family = quietFamilyDay(score) && score.level !== 'low' ? FAMILY_NAMES[ymd.slice(5)] : null;
  return (
    <Sheet title={fmtLong(ymd)} onClose={onClose}
      footer={<>
        <button class="btn" onClick={onEdit}><Icon name="edit" size={16} /> My dates</button>
        {onNominate && <button class="btn party" onClick={onNominate}><Icon name="party" size={16} /> Suggest</button>}
      </>}>
      <div class={`day-score lv-${score.level}`}>
        {/* The same count as the calendar: free of everyone, then "+1?" for who hasn't added dates. */}
        <span class="big" aria-hidden="true">{countParts(score).sure}<small>/{score.count}</small>{score.unanswered > 0 && <small class="waiting">+{score.unanswered}?</small>}</span>
        <span class="grow" aria-live="polite">
          <strong style={{ display: 'block' }}>{dayLabel(score)}</strong>
          <span class="small">{peopleLine(score, { forDay: true })}</span>
        </span>
      </div>
      {remind && score.unanswered > 0 && (
        <p class="small day-remind"><RemindLink {...remind} ids={unansweredIds(score)} month={remindMonth(score)} long /></p>
      )}
      {onStep && (
        // The day before and after, to compare (the Left and Right keys do the same).
        <div class="day-step">
          <button type="button" class="btn sm" disabled={!canPrev} aria-label={`Previous day: ${fmtDay(addDays(ymd, -1))}`} onClick={() => step.current(-1)}>
            <Icon name="chevL" size={18} /> {fmtDay(addDays(ymd, -1))}
          </button>
          <button type="button" class="btn sm" disabled={!canNext} aria-label={`Next day: ${fmtDay(addDays(ymd, 1))}`} onClick={() => step.current(1)}>
            {fmtDay(addDays(ymd, 1))} <Icon name="chevR" size={18} />
          </button>
        </div>
      )}
      {family && (
        <p class="notice small" style={{ marginTop: '10px' }}>{familyDayNote(score, family)}</p>
      )}
      {party && (
        <button class="list-item card flat" style={{ marginTop: '10px', borderRadius: 'var(--radius)' }} onClick={() => onParty(party)}>
          <Icon name="party" /><span class="grow"><span class="label">{party.title}</span>
            <span class="sub" style={{ display: 'block' }}>{party.status === 'confirmed' ? 'Confirmed party' : openForVotes(party, ukTodayYmd()) ? 'Voting is open' : 'Voting closed'}</span></span>
          <Icon name="chevR" class="chev" />
        </button>
      )}
      {marks && marks.length > 0 && (
        <ul class="stack sm day-marks" style={{ marginTop: '12px' }}>
          {marks.map((m, i) => (
            <li key={i} class="row small"><span class="mk-col sm" aria-hidden="true"><i class={`mk mk-${m.type} lg`} /></span>{m.label}</li>
          ))}
        </ul>
      )}
      <div class="who">
        <Who title="Free" kind="free" entries={score.free.filter((e) => !e.noDates)} byUid={byUid} photos={photos} when={when} party={party} ymd={ymd} />
        <Who title="Maybe" kind="maybe" entries={score.maybe} byUid={byUid} photos={photos} when={when} party={party} />
        <Who title="Busy" kind="busy" entries={score.busy} byUid={byUid} photos={photos} when={when} party={party} />
        <Who title={waitingTitle(score.unanswered)} kind="waiting" entries={score.free.filter((e) => e.noDates)} byUid={byUid} photos={photos} when={when} ymd={ymd} />
      </div>
      <p class="tiny muted" style={{ marginTop: '14px' }}>
        {party && party.status === 'confirmed' ? 'Your other groups only see "Busy" for this day, never which party.' : 'Nobody ever sees why someone is busy.'}
      </p>
    </Sheet>
  );
}

export { hasAnyDates };

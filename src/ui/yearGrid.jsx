// The year view: a rolling 12 months of mini-months that zoom into big months.
// Handles taps, press-and-drag range selection and pinch to zoom.
import { useEffect, useRef, useState } from 'preact/hooks';
import { DAYS, addDays, fmtDay, rangeOf, WEEK_ORDER } from '../lib/dates.js';
import { countParts, dayLabel, peopleLine, STATUS_LABEL, statusOn, isAutoDay, weeklyOn, freeCoverage, answeredUpTo } from '../lib/scoring.js';
import { dowOf } from '../lib/dates.js';
import { haptic } from '../lib/util.js';
import { todayLabel } from '../lib/a11yText.js';

const WEEK_LETTERS = WEEK_ORDER.map((d) => DAYS[d][0]);
const HOLD_MS = 280;

function cellAt(x, y) {
  const el = document.elementFromPoint(x, y);
  const cell = el && el.closest ? el.closest('[data-ymd]') : null;
  return cell && !cell.hasAttribute('data-past') ? cell.getAttribute('data-ymd') : null;
}

/**
 * Press-and-drag range selection.
 * Touch: hold briefly, then drag (so normal scrolling still works).
 * Mouse: just drag.
 */
function useRangeSelect(ref, enabled, onRange) {
  const [sel, setSel] = useState(null);
  const state = useRef({});
  const cb = useRef(onRange);
  cb.current = onRange;

  useEffect(() => {
    const node = ref.current;
    if (!node || !enabled) { setSel(null); return undefined; }
    const s = state.current;
    const finish = (apply) => {
      clearTimeout(s.timer); clearInterval(s.scroller);
      if (s.selecting && apply && s.a && s.b) { s.suppressClick = Date.now(); cb.current(s.a, s.b); }
      s.selecting = false; s.a = null; s.b = null; s.down = false;
      node.classList.remove('selecting');
      setSel(null);
    };
    const begin = (ymd) => {
      s.selecting = true; s.a = ymd; s.b = ymd;
      node.classList.add('selecting');
      haptic(15);
      setSel({ a: ymd, b: ymd });
    };
    const move = (x, y) => {
      const ymd = cellAt(x, y);
      if (ymd && ymd !== s.b) { s.b = ymd; haptic(4); setSel({ a: s.a, b: ymd }); }
    };

    /* Touch */
    const touchStart = (e) => {
      if (e.touches.length !== 1) { finish(false); return; }
      const t = e.touches[0];
      const ymd = cellAt(t.clientX, t.clientY);
      if (!ymd) return;
      s.x = t.clientX; s.y = t.clientY;
      clearTimeout(s.timer);
      s.timer = setTimeout(() => begin(ymd), HOLD_MS);
    };
    const touchMove = (e) => {
      const t = e.touches[0];
      if (!t) return;
      if (!s.selecting) {
        if (Math.abs(t.clientX - s.x) > 8 || Math.abs(t.clientY - s.y) > 8) clearTimeout(s.timer);
        return;
      }
      e.preventDefault(); // keep the page still while a range is being drawn
      move(t.clientX, t.clientY);
      // Drift the page when the finger nears the top or bottom edge.
      clearInterval(s.scroller);
      const edge = 90;
      const dir = t.clientY < edge + 60 ? -1 : t.clientY > window.innerHeight - edge ? 1 : 0;
      if (dir) s.scroller = setInterval(() => { window.scrollBy(0, dir * 10); move(t.clientX, t.clientY); }, 16);
    };
    const touchEnd = () => finish(true);
    const touchCancel = () => finish(false);

    /* Mouse */
    const mouseDown = (e) => {
      if (e.button !== 0) return;
      const ymd = cellAt(e.clientX, e.clientY);
      if (!ymd) return;
      s.down = true; s.a = ymd; s.b = ymd;
    };
    const mouseMove = (e) => {
      if (!s.down) return;
      if (!s.selecting) {
        const ymd = cellAt(e.clientX, e.clientY);
        if (ymd && ymd !== s.a) { const a = s.a; begin(a); move(e.clientX, e.clientY); }
        return;
      }
      move(e.clientX, e.clientY);
    };
    const mouseUp = () => { if (s.selecting) finish(true); else { s.down = false; } };
    const click = (e) => {
      if (s.suppressClick && Date.now() - s.suppressClick < 450) { e.stopPropagation(); e.preventDefault(); }
    };
    const noMenu = (e) => { if (s.selecting) e.preventDefault(); };

    node.addEventListener('touchstart', touchStart, { passive: true });
    node.addEventListener('touchmove', touchMove, { passive: false });
    node.addEventListener('touchend', touchEnd);
    node.addEventListener('touchcancel', touchCancel);
    node.addEventListener('mousedown', mouseDown);
    window.addEventListener('mousemove', mouseMove);
    window.addEventListener('mouseup', mouseUp);
    node.addEventListener('click', click, true);
    node.addEventListener('contextmenu', noMenu);
    return () => {
      finish(false);
      node.removeEventListener('touchstart', touchStart);
      node.removeEventListener('touchmove', touchMove);
      node.removeEventListener('touchend', touchEnd);
      node.removeEventListener('touchcancel', touchCancel);
      node.removeEventListener('mousedown', mouseDown);
      window.removeEventListener('mousemove', mouseMove);
      window.removeEventListener('mouseup', mouseUp);
      node.removeEventListener('click', click, true);
      node.removeEventListener('contextmenu', noMenu);
    };
  }, [enabled]);

  return sel;
}

/**
 * Two-finger pinch in a month: pinching inwards at normal size goes back to the year.
 * It never blocks the phone's own pinch to magnify (WCAG 1.4.4): in the year view a pinch
 * is left to the phone, and months open with a tap on the month or its name.
 */
function usePinch(ref, zoomed, onPinch) {
  const cb = useRef(onPinch);
  cb.current = onPinch;
  const isZoomed = useRef(zoomed);
  isZoomed.current = zoomed;
  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    let start = 0; let fired = false; let midY = 0; let midX = 0;
    const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const onStart = (e) => {
      if (e.touches.length === 2) {
        start = dist(e.touches); fired = false;
        midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
        midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
      }
    };
    const pageScale = () => (window.visualViewport ? window.visualViewport.scale : 1);
    const onMove = (e) => {
      if (e.touches.length !== 2 || !start || fired || !isZoomed.current) return;
      // Only a pinch inwards while the page isn't magnified; anything else is the phone's own zoom.
      if (pageScale() > 1.02 || dist(e.touches) / start > 0.8) return;
      fired = true;
      const el = document.elementFromPoint(midX, midY);
      const month = el && el.closest ? el.closest('[data-month]') : null;
      cb.current('out', month ? month.getAttribute('data-month') : null); // the year view opens on that month
    };
    const onEnd = () => { start = 0; };
    node.addEventListener('touchstart', onStart, { passive: true });
    node.addEventListener('touchmove', onMove, { passive: true });
    node.addEventListener('touchend', onEnd);
    return () => {
      node.removeEventListener('touchstart', onStart);
      node.removeEventListener('touchmove', onMove);
      node.removeEventListener('touchend', onEnd);
    };
  }, []);
}

/**
 * Arrow keys in a month: Left and Right a day, Up and Down a week, Home and End the start
 * and end of the week, Page Up and Page Down the same date a month earlier or later.
 * Past days are skipped; the focus can move on into the next month.
 */
function moveFocus(e, today) {
  const from = e.target && e.target.getAttribute && e.target.getAttribute('data-ymd');
  if (!from) return;
  const col = WEEK_ORDER.indexOf(dowOf(from));
  let to = null;
  if (e.key === 'ArrowLeft') to = addDays(from, -1);
  else if (e.key === 'ArrowRight') to = addDays(from, 1);
  else if (e.key === 'ArrowUp') to = addDays(from, -7);
  else if (e.key === 'ArrowDown') to = addDays(from, 7);
  else if (e.key === 'Home') to = addDays(from, -col);
  else if (e.key === 'End') to = addDays(from, 6 - col);
  else if (e.key === 'PageUp' || e.key === 'PageDown') {
    let y = Number(from.slice(0, 4)); let m = Number(from.slice(5, 7)) + (e.key === 'PageUp' ? -1 : 1);
    if (m < 1) { m = 12; y -= 1; } else if (m > 12) { m = 1; y += 1; }
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    to = `${y}-${String(m).padStart(2, '0')}-${String(Math.min(Number(from.slice(8)), last)).padStart(2, '0')}`;
  } else return;
  e.preventDefault();
  if (to < today) to = today; // past days can't be changed, so they aren't stops
  const grid = e.currentTarget.closest('.yg');
  const btn = grid && grid.querySelector(`button[data-ymd="${to}"]`);
  if (!btn || to === from) return;
  btn.focus({ preventScroll: true });
  // Keep it clear of the sticky header and the marking buttons at the bottom.
  const r = btn.getBoundingClientRect();
  if (r.top < 130 || r.bottom > window.innerHeight - 170) btn.scrollIntoView({ block: 'center' });
}

function describe(ymd, mode, score, status, marks, party) {
  const bits = [fmtDay(ymd, { weekday: 'long', month: 'long' })];
  if (mode === 'mine') bits.push(status === 'f' ? 'Free' : STATUS_LABEL[status]);
  else if (score) {
    if (!score.pass && !score.past) bits.push('Hidden by filters');
    // The same words as the day panel: "Nobody busy so far: 2 of 3 free, 1 hasn't added dates".
    bits.push(`${dayLabel(score)}: ${peopleLine(score)}`);
  }
  if (party) bits.push(`Party: ${party.title}`);
  for (const m of marks || []) bits.push(m.label);
  return bits.join('. ');
}

function Month({ month, zoomed, mode, byDay, mine, sel, today, marksFor, partyFor, onDay, onZoom, active, onActive, picks, onThru }) {
  const selMin = sel ? (sel.a < sel.b ? sel.a : sel.b) : null;
  const selMax = sel ? (sel.a < sel.b ? sel.b : sel.a) : null;
  let best = 0; let open = 0; let good = 0;
  if (!zoomed) for (const d of month.days) { const s = byDay[d]; if (s && s.pass) { if (s.level === 'best') best += 1; else if (s.level === 'open') open += 1; else if (s.level === 'good') good += 1; } }

  const freeWay = mode === 'mine' && mine && mine.mode === 'free';
  const blank = freeWay ? 'b' : 'f';
  // Marking free days, in a month with no free day marked: nothing said yet, so groups
  // see "hasn't added dates" (not busy). Those days get a dashed outline, not the busy look.
  const cover = freeWay ? freeCoverage(mine) : 'all';
  // Marking busy days, a month past how far ahead I've answered: my groups see that I haven't
  // added dates for it, so its blank days get the same dashed look, not plain Free (beta round 5).
  const horizon = mode === 'mine' && mine && !freeWay ? answeredUpTo(mine) : 'all';
  const busyUnset = horizon !== 'all' && !(horizon && month.key <= horizon);
  const monthUnset = (cover !== 'all' && !cover.has(month.key)) || busyUnset;
  // Keyboard: one Tab stop per month (the last day used, else today, else the first day
  // to come); the arrow keys move between days.
  const tabDay = active && active.slice(0, 7) === month.key && active >= today ? active
    : today.slice(0, 7) === month.key ? today : month.days.find((d) => d >= today);
  const cells = month.cells.map((ymd, i) => {
    if (!ymd) return <span key={`b${i}`} class="yg-cell blank" aria-hidden="true" />;
    const score = byDay[ymd];
    const past = ymd < today;
    const status = mode === 'mine' ? statusOn(mine, ymd, { own: true }) : null;
    const marks = marksFor ? marksFor(ymd) : null;
    const party = partyFor ? partyFor(ymd) : null;
    let cls = 'yg-cell';
    let unset = false;
    if (past) cls += ' past';
    else if (mode === 'mine') {
      // Marking free days: free days stand out, blank (busy) days step back.
      const blankBusy = freeWay && status === 'b' && !(mine.days && mine.days[ymd]) && !isAutoDay(mine, ymd) && !weeklyOn(mine, ymd);
      const blankFree = busyUnset && status === 'f' && !(mine.days && mine.days[ymd]) && !isAutoDay(mine, ymd) && !weeklyOn(mine, ymd);
      unset = (blankBusy && monthUnset) || blankFree;
      cls += unset ? ' my-unset' : blankBusy ? ' my-off' : freeWay && status === 'f' ? ' my-yes' : ` my-${status}`;
      if (!(mine.days && mine.days[ymd]) && status !== blank && !blankBusy) cls += ' rep';
    } else if (score) cls += score.pass ? ` lv-${score.level}` : ' filtered';
    const partyDay = mode === 'mine' && !past && isAutoDay(mine, ymd);
    const label = mode === 'mine' && status !== blank ? (partyDay ? 'Party' : STATUS_LABEL[status]) : null;
    const pick = zoomed && picks && picks.includes(ymd);
    if (pick) cls += ' top-pick';
    if (ymd === today) cls += ' today';
    if (party) cls += party.status === 'confirmed' ? ' has-party' : ' has-vote';
    if (selMin && ymd >= selMin && ymd <= selMax) cls += ' sel';
    const day = Number(ymd.slice(8));
    const inner = (
      <>
        <span class="n">{day}</span>
        {zoomed && !past && mode === 'group' && score && score.pass && (() => {
          const { sure, count, waiting } = countParts(score);
          return <span class="pct">{sure}/{count}{waiting > 0 && <span class="pct-wait">+{waiting}?</span>}</span>;
        })()}
        {zoomed && !past && label && <span class="pct">{label}</span>}
        {!zoomed && marks && marks.length > 0 && (
          <span class="marks" aria-hidden="true">{marks.slice(0, 3).map((m, k) => (zoomed && m.type === 'birthday'
            ? <span key={k} class="mk-cake">🎂</span> // a birthday is easy to spot as a little cake
            : <i key={k} class={`mk mk-${m.type}`} />))}</span>
        )}
      </>
    );
    if (!zoomed || past) {
      return <span key={ymd} class={cls} data-ymd={ymd} data-past={past ? '' : undefined} aria-hidden="true">{inner}</span>;
    }
    return (
      <button key={ymd} type="button" class={cls} data-ymd={ymd} onClick={() => onDay(ymd)}
        tabIndex={ymd === tabDay ? 0 : -1} onFocus={() => onActive(ymd)}
        aria-current={ymd === today ? 'date' : undefined}
        aria-label={todayLabel(unset ? `${fmtDay(ymd, { weekday: 'long', month: 'long' })}. Not marked yet: your groups see that you haven't added dates for this month`
          : describe(ymd, mode, score, status, marks, party) + (pick ? '. One of the best dates' : '') + (cls.includes(' rep') && !partyDay ? '. Repeats' : '') + (partyDay ? '. Marked because you are going to a party' : ''), ymd === today)} aria-pressed={mode === 'mine' ? status !== blank : undefined}>
        {inner}
      </button>
    );
  });

  const head = `${month.name} ${month.y}`;
  return (
    <section class="yg-month" data-month={month.key} aria-label={head}>
      {zoomed ? (
        <>
          <h2 class="yg-title">{month.name} <span>{month.y}</span></h2>
          {monthUnset && month.days.some((d) => d >= today) && (freeWay ? (
            <p class="yg-unset-note small">Not marked yet. Your groups see that you haven't added dates for {month.name}. Mark a day Free here and the rest of {month.name} counts as busy (Busy, Maybe and part days don't fill in a month).</p>
          ) : (
            <div class="yg-unset-note small">
              <p>Not filled in yet. Your groups see that you haven't added dates for {month.name}. Mark the days you can't do{onThru ? ', or if you\'re free on all the others:' : '.'}</p>
              {onThru && <button type="button" class="btn sm" onClick={() => onThru(month.key)}>I'm free on the other days up to {month.name}</button>}
            </div>
          ))}
        </>
      ) : (
        <button type="button" class="yg-title as-btn" onClick={() => onZoom(month.key)}
          aria-label={`${head}. ${mode === 'group' ? `${best} ${best === 1 ? 'day' : 'days'} when everyone is free, ${open ? `${open} when nobody is busy so far, ` : ''}${good} more when nearly everyone is. ` : ''}Zoom in to see each day`}>
          {month.name} <span>{month.y}</span>
        </button>
      )}
      <div class="yg-week" aria-hidden="true">{WEEK_LETTERS.map((l, i) => <span key={i}>{l}</span>)}</div>
      {zoomed ? (
        // Week by week, with named bars under the dates (F1 weekends, holidays, birthdays), like a diary.
        <div class="yg-weeks" onKeyDown={(e) => moveFocus(e, today)}>
          {Array.from({ length: Math.ceil(cells.length / 7) }, (_, w) => {
            const bars = weekBars(month.cells.slice(w * 7, w * 7 + 7), marksFor);
            return (
              <div key={w} class="yg-wk">
                <div class="yg-days">{cells.slice(w * 7, w * 7 + 7)}</div>
                {bars.length > 0 && (
                  <div class="yg-lanes" aria-hidden="true">
                    {bars.map((b, i) => (
                      // One pill per event: it always covers the event's own days, and grows to fit
                      // its name into any free days after it (or, at the end of the week, before it),
                      // so the name never spills off the pill. The smallest phones get a short name.
                      <span key={i} class={`ev ev-${b.type}${b.from ? ' cont' : ''}${b.to ? ' more' : ''}${b.left ? ' grow-left' : ''}`}
                        style={{ gridColumn: `${b.col + 1 - b.left} / span ${b.span + b.room + b.left}`, gridRow: b.lane + 1, '--own': `${(b.span / (b.span + b.room + b.left)) * 100}%` }}>
                        <span class="ev-name">{b.short ? <><span class="ev-full">{b.name}</span><span class="ev-short">{b.short}</span></> : b.name}</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div class="yg-days" onClick={() => onZoom(month.key)}>{cells}</div>
      )}
    </section>
  );
}

/**
 * The named bars for one week row: a run of days with the same name becomes one bar
 * (an F1 weekend spans Friday to Sunday). Bars are stacked into lanes, at most 3.
 * Marks a bar that carries on from last week or into next week, so it can show that.
 */
function weekBars(ymds, marksFor) {
  if (!marksFor) return [];
  const runs = [];
  ymds.forEach((ymd, col) => {
    if (!ymd) return;
    const seen = new Set();
    for (const m of marksFor(ymd) || []) {
      const name = m.bar || m.label;
      if (seen.has(name)) continue; // Christmas Day as a bank holiday and a special day: one bar
      seen.add(name);
      const prev = runs.find((r) => r.name === name && r.col + r.span === col);
      if (prev) prev.span += 1;
      else runs.push({ type: m.type, name, short: m.short || null, col, span: 1, first: ymd });
    }
  });
  const order = { f1: 0, bank: 1, special: 2, birthday: 3 };
  runs.sort((a, b) => a.col - b.col || b.span - a.span || (order[a.type] ?? 9) - (order[b.type] ?? 9));
  const used = []; // used[lane][col]
  const out = [];
  for (const r of runs) {
    // First choice: a row where the day before is empty too, so the bar before keeps room for its name.
    const free = (l) => !used[l] || !used[l].slice(r.col, r.col + r.span).some(Boolean);
    const roomy = (l) => free(l) && (r.col === 0 || !used[l] || !used[l][r.col - 1]);
    let lane = [0, 1, 2].find(roomy);
    if (lane === undefined) { lane = 0; while (!free(lane)) lane += 1; }
    if (lane > 2) continue; // the day's details list everything
    used[lane] = used[lane] || Array(7).fill(false);
    for (let c = r.col; c < r.col + r.span; c++) used[lane][c] = true;
    const lastYmd = ymds[r.col + r.span - 1];
    const has = (ymd) => (marksFor(ymd) || []).some((m) => (m.bar || m.label) === r.name);
    out.push({ ...r, lane, from: r.col === 0 && has(addDays(r.first, -1)), to: r.col + r.span === 7 && has(addDays(lastYmd, 1)) });
  }
  // A short bar's name may run on into empty space beside it, so it can be read. A bar with
  // no room after it (the end of the week) may grow back into empty days before it instead.
  const taken = used.map((lane) => lane.slice());
  for (const b of out) {
    let room = 0;
    for (let c = b.col + b.span; c < 7 && !used[b.lane][c] && room < 3; c++) { room += 1; taken[b.lane][c] = true; }
    b.room = room;
    b.left = 0;
  }
  for (const b of out) {
    if (b.room || b.span > 1 || b.from) continue;
    let left = 0;
    for (let c = b.col - 1; c >= 0 && !taken[b.lane][c] && left < 2; c--) { left += 1; taken[b.lane][c] = true; }
    b.left = left;
  }
  return out;
}

/**
 * props:
 *  months, zoom ('year' | 'month'), mode ('group' | 'mine'), byDay, mine (my availability),
 *  today, marksFor(ymd), partyFor(ymd), onDay(ymd), onZoom(dir, monthKey), onRange(a, b), canSelect
 */
export function YearGrid(props) {
  const { months, zoom, mode, byDay, mine, today, marksFor, partyFor, onDay, onZoom, onRange, canSelect, picks, onThru } = props;
  const ref = useRef(null);
  const sel = useRangeSelect(ref, !!canSelect, (a, b) => onRange(rangeOf(a, b).filter((d) => d >= today)));
  const zoomed = zoom === 'month';
  usePinch(ref, zoomed, (dir, key) => onZoom(dir, key));
  const [active, setActive] = useState(null); // the day the keyboard was last on
  return (
    <div ref={ref} class={`yg ${zoomed ? 'zoomed' : 'mini'} mode-${mode}`}>
      {months.map((m) => (
        <Month key={m.key} month={m} zoomed={zoomed} mode={mode} byDay={byDay} mine={mine} sel={sel} today={today}
          marksFor={marksFor} partyFor={partyFor} onDay={onDay} onZoom={(key) => onZoom('in', key)} active={active} onActive={setActive} picks={picks} onThru={onThru} />
      ))}
    </div>
  );
}

export const weekdayOf = (ymd) => dowOf(ymd);

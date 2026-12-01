// "I'm free on the other days up to March": how far ahead someone marking busy days has
// checked (beta rounds 4 and 5). Blank days only count as an answer up to the end of that month
// (or the last month they've marked anything in, if later); after it their groups see that they
// haven't added dates yet. Used in My dates (its notice, each month not filled in, and Done) and
// on a group's welcome card.
import { useState } from 'preact/hooks';
import { Sheet } from './kit.jsx';
import { haptic } from '../lib/util.js';
import { MONTHS, MONTHS_SHORT, fmtMonthKey } from '../lib/dates.js';
import { monthPlus } from '../lib/scoring.js';

/** "March" this year, "March 2027" otherwise. */
export function monthWords(key, thisMonth) {
  const name = MONTHS[Number(key.slice(5, 7)) - 1];
  return key.slice(0, 4) === String(thisMonth || '').slice(0, 4) ? name : fmtMonthKey(key);
}

/**
 * today: 'YYYY-MM-DD'. answered: how far ahead they've answered now ('YYYY-MM', 'all' or null).
 * suggest: the month picked to start with. onSave(month). finishing: opened by Done, so the
 * second button is "Not now" (onSkip) rather than just closing.
 */
export function ThruSheet({ today, answered, suggest, onSave, onClose, finishing = false, onSkip }) {
  const thisMonth = today.slice(0, 7);
  const months = Array.from({ length: 12 }, (_, i) => monthPlus(thisMonth, i));
  const [picked, setPicked] = useState(months.includes(suggest) ? suggest : monthPlus(thisMonth, 2));
  const until = monthWords(picked, thisMonth);
  return (
    <Sheet title={finishing ? 'Before you go' : 'How far ahead have you checked?'} onClose={onClose}
      footer={(close) => (<>
        <button class="btn" onClick={() => { if (finishing && onSkip) onSkip(); close(); }}>{finishing ? 'Not now' : 'Cancel'}</button>
        <button class="btn primary" onClick={() => { haptic(10); onSave(picked); close(); }}>I'm free up to {until}</button>
      </>)}>
      <div class="stack">
        <p>{finishing ? 'Are you free on the days you left blank? ' : ''}Pick how far ahead you've checked. Blank days up to the end of that month count as free, and your groups see you've added dates for them.</p>
        <p class="small muted">{answered && answered !== 'all'
          ? `At the moment they see you've added dates up to the end of ${monthWords(answered, thisMonth)}. Later months show as not filled in.`
          : 'At the moment they see that you haven\'t added dates yet.'}</p>
        <div class="chips thru-months" role="group" aria-label="Free on the other days up to the end of">
          {months.map((k) => (
            <button key={k} type="button" class="chip" aria-pressed={picked === k} aria-label={fmtMonthKey(k)}
              onClick={() => { haptic(6); setPicked(k); }}>
              {MONTHS_SHORT[Number(k.slice(5, 7)) - 1]}{k.slice(0, 4) !== thisMonth.slice(0, 4) ? ` ${k.slice(0, 4)}` : ''}
            </button>
          ))}
        </div>
        <p class="small muted">Busy, Maybe and part days you've marked stay as they are. You can change this any time in My dates.</p>
      </div>
    </Sheet>
  );
}

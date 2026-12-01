import { useMemo, useState } from 'preact/hooks';
import { Icon } from '../ui/icons.jsx';
import { confirmDialog, Empty, Sheet, toast, useAction } from '../ui/kit.jsx';
import { user } from '../store/session.js';
import { nominateParty, updateParty } from '../store/partyOps.js';
import { addDays, fmtDay, fmtTime, isValidYmd, londonYmd, MONTHS_SHORT, relativeDay, rollingMonths } from '../lib/dates.js';
import { activeFilterCount, dayLabel, peopleLine, quietFamilyDay, scoreRange, shortLine, topDates, withOwnParties } from '../lib/scoring.js';
import { loadFilters } from './DatesTab.jsx';
import { haptic } from '../lib/util.js';
import { partyProblems, votingOpen } from '../lib/parties.js';
import { PARTY_FIELDS } from '../lib/forms.js';
import { useToday } from '../lib/useToday.js';
import { navigate } from '../router.js';
import { QUEUED, savedText } from '../lib/settle.js';

export function voteCounts(party, members) {
  const ids = new Set(members.map((m) => m.uid));
  const out = { going: [], maybe: [], cant: [], none: [] };
  const votes = party.votes || {};
  for (const m of members) {
    const v = votes[m.uid];
    if (v && out[v]) out[v].push(m); else out.none.push(m);
  }
  // Votes from people who have since left are ignored.
  void ids;
  return out;
}

export { votingOpen };

function PartyCard({ calId, party, members, today }) {
  const counts = voteCounts(party, members);
  const mine = (party.votes || {})[user.value.uid];
  const past = party.date < today;
  const confirmed = party.status === 'confirmed';
  return (
    <a class={`party-card${confirmed ? ' confirmed' : ''}${past ? ' past' : ''}`} href={`/c/${calId}/party/${party.id}`}>
      <span class="date-block" aria-hidden="true"><b>{Number(party.date.slice(8))}</b><span>{MONTHS_SHORT[Number(party.date.slice(5, 7)) - 1]}</span></span>
      <span class="grow">
        <span class="row" style={{ gap: '6px', flexWrap: 'wrap' }}>
          {past ? <span class="tag">{confirmed ? 'Happened' : 'Not confirmed'}</span> : confirmed ? <span class="tag pink">It's on</span> : votingOpen(party) ? <span class="tag purple">Voting open</span> : <span class="tag sun">Voting closed</span>}
          {!past && <span class="tiny muted">{relativeDay(party.date, today)}</span>}
        </span>
        <span class="title">{party.title}</span>
        <span class="sub">{fmtDay(party.date, { weekday: 'long' })}{party.time ? ` at ${fmtTime(party.time)}` : ''}{party.place ? ` · ${party.place}` : ''}</span>
        <span class="sub">Going {counts.going.length} · Maybe {counts.maybe.length} · Can't {counts.cant.length}
          {!past && !mine && votingOpen(party) ? <strong class="needs-vote"> · Your vote needed</strong> : null}</span>
      </span>
      <Icon name="chevR" class="chev" />
    </a>
  );
}

export function PartiesTab({ calId, detail, onNominate }) {
  const parties = detail.parties.value;
  const members = detail.members.value || [];
  const today = useToday();
  const [showPast, setShowPast] = useState(false);
  if (parties === null) {
    return <div class="stack">{[0, 1].map((i) => <div key={i} class="skel" style={{ height: '108px', borderRadius: '20px' }} aria-hidden="true" />)}</div>;
  }
  const upcoming = parties.filter((p) => p.date >= today);
  const confirmed = upcoming.filter((p) => p.status === 'confirmed');
  const voting = upcoming.filter((p) => p.status !== 'confirmed');
  const past = parties.filter((p) => p.date < today).reverse();
  return (
    <div class="stack">
      <button class="btn party block" onClick={() => onNominate(null)}><Icon name="party" size={18} /> Suggest a party</button>
      {upcoming.length === 0 && (
        <div class="card">
          <Empty icon="party" title="No parties yet">Somebody has to go first. Pick a mint day (or the Best date at the top of Dates) and suggest one.</Empty>
        </div>
      )}
      {confirmed.length > 0 && <h2 class="section-title" style={{ margin: '12px 4px 0' }}>Confirmed</h2>}
      {confirmed.map((p) => <PartyCard key={p.id} calId={calId} party={p} members={members} today={today} />)}
      {voting.length > 0 && <h2 class="section-title" style={{ margin: '12px 4px 0' }}>Up for a vote</h2>}
      {voting.map((p) => <PartyCard key={p.id} calId={calId} party={p} members={members} today={today} />)}
      {past.length > 0 && (
        <>
          <button class="link-btn" style={{ alignSelf: 'flex-start' }} aria-expanded={showPast} onClick={() => setShowPast(!showPast)}>
            {showPast ? 'Hide' : 'Show'} past parties ({past.length})
          </button>
          {showPast && past.map((p) => <PartyCard key={p.id} calId={calId} party={p} members={members} today={today} />)}
        </>
      )}
    </div>
  );
}

/** Nominate a new party, or edit one (pass `party`). */
export function NominateSheet({ calId, detail, initialDate, party, onClose }) {
  const today = useToday();
  const members = detail.members.value || [];
  const remote = detail.availability.value;
  const parties = detail.parties.value;
  // The same sums as the Dates tab: this visit's filters, and people at this group's own party free that day.
  const filters = useMemo(() => loadFilters(calId), [calId]);
  const { byDay, suggestions } = useMemo(() => {
    const days = rollingMonths(today, 12).flatMap((m) => m.days);
    const taken = (parties || []).filter((p) => p.status !== 'cancelled' && (!party || p.id !== party.id)).map((p) => p.date);
    const scored = scoreRange(members, withOwnParties(remote || {}, parties), days, filters, today);
    return { byDay: scored.byDay, suggestions: topDates(scored.byDay, { limit: 5, from: today, exclude: taken, notice: filters.from ? 0 : 7 }) };
  }, [members, remote, today, parties, filters]);

  const startDeadline = (date) => {
    const week = addDays(today, 7);
    const before = addDays(date, -1);
    const d = before < week ? before : week;
    return d < today ? today : d;
  };
  // Deadlines are UK days, so a friend abroad sees (and saves) the same day.
  const existingDeadline = party && party.voteDeadline && party.voteDeadline.toDate ? londonYmd(party.voteDeadline.toDate()) : '';
  const firstDate = (party && party.date) || initialDate || (suggestions[0] && suggestions[0].ymd) || addDays(today, 14);
  const [title, setTitle] = useState((party && party.title) || '');
  const [date, setDate] = useState(firstDate);
  const [time, setTime] = useState((party && party.time) || '19:00');
  const [place, setPlace] = useState((party && party.place) || '');
  const [details, setDetails] = useState((party && party.details) || '');
  const [deadline, setDeadline] = useState(existingDeadline || startDeadline(firstDate));
  // Moving a party picks a fresh closing day too, unless it's been changed by hand.
  const [touchedDeadline, setTouchedDeadline] = useState(false);
  const [busy, run] = useAction();

  const pickDate = (d) => {
    setDate(d);
    if (!touchedDeadline && isValidYmd(d)) setDeadline(startDeadline(d));
  };
  const chosen = isValidYmd(date) && date >= today && byDay[date] && byDay[date].count ? byDay[date] : null;
  const others = suggestions.filter((s) => s.ymd !== date);
  const { problems, moved, askDeadline } = partyProblems({ title, date, deadline, today, party, existingDeadline, parties: detail.parties.value || [] });
  // The reason shows once they've typed a name or tried to save, never as a telling-off on a fresh form.
  const [tried, setTried] = useState(false);
  const problem = (tried || title) && problems[0] ? problems[0] : null;
  const bad = (field) => (problem && problem.field === field ? { 'aria-invalid': 'true', 'aria-describedby': 'np-error' } : {});
  // The message sits right under the box it is about, so it is on screen when that box gets the cursor.
  const errorFor = (field) => problem && problem.field === field && <p class="error-text" id="np-error" role="alert">{problem.text}</p>;

  const submit = (e, close) => {
    e.preventDefault();
    if (problems.length) {
      setTried(true);
      const el = document.getElementById(PARTY_FIELDS[problems[0].field]);
      if (el) el.focus();
      return;
    }
    run(async () => {
      const fields = { title, date, time, place, details, deadline, deadlineTouched: deadline !== existingDeadline };
      if (party) {
        const others = Object.keys(party.votes || {}).filter((u) => u !== user.value.uid).length;
        if (moved && others) {
          const ok = await confirmDialog({
            title: 'Move the party?', confirmLabel: 'Move it',
            body: `Moving it to ${fmtDay(date, { weekday: 'long', month: 'long' })} clears everyone's replies, as they answered for the old date. Voting opens again${party.status === 'confirmed' ? ' and it goes back to being a suggestion' : ''}.`,
          });
          if (!ok) return;
        }
        const saved = await updateParty(calId, party, fields);
        toast(savedText(saved, moved ? 'Party moved. Everyone can vote on the new date.' : 'Party updated', QUEUED.party), { duration: saved === 'queued' ? 6000 : 3800 });
        close(); return;
      }
      const { id, saved } = await nominateParty(calId, fields);
      haptic([10, 40, 20]);
      // Offline it's only on this phone, so don't promise the group can vote yet.
      toast(savedText(saved, 'Suggested! Everyone can vote now.', QUEUED.party), { duration: saved === 'queued' ? 6000 : 3800 });
      close();
      navigate(`/c/${calId}/party/${id}`);
    });
  };

  return (
    <Sheet title={party ? 'Edit party' : 'Suggest a party'} onClose={onClose}
      dirty={() => title.trim() !== ((party && party.title) || '').trim() || place.trim() !== ((party && party.place) || '').trim() || details.trim() !== ((party && party.details) || '').trim()}>
      {(close) => (
        <form class="stack lg" onSubmit={(e) => submit(e, close)} noValidate>
          <div class="field">
            <label for="np-title">What's the occasion?</label>
            <input id="np-title" class="input" {...bad('title')} value={title} maxLength={80} placeholder="Summer barbecue" data-autofocus onInput={(e) => setTitle(e.currentTarget.value)} />
            {errorFor('title')}
          </div>
          <div class="field">
            <span class="label" id="np-date-label">Date</span>
            {chosen && (
              <div class={`np-chosen lv-${chosen.level}`} role="status">
                <strong>{fmtDay(date, { weekday: 'long', month: 'long' })}</strong>
                <span>{members.length > 1 && chosen.level !== 'best' ? `${dayLabel(chosen)} · ${peopleLine(chosen)}` : peopleLine(chosen)}</span>
                {quietFamilyDay(chosen) && <span>Nobody has marked it busy, but most people have family plans that day. Check first.</span>}
              </div>
            )}
            {others.length > 0 && (
              <>
                <span class="hint">{chosen ? 'Other good dates' : 'Best dates for this group'}{activeFilterCount(filters) ? ' (with your filters)' : ''}:</span>
                <div class="chips" role="group" aria-labelledby="np-date-label">
                  {others.map((s) => (
                    <button key={s.ymd} type="button" class="chip" aria-pressed={date === s.ymd} onClick={() => { haptic(6); pickDate(s.ymd); }}>
                      {fmtDay(s.ymd)} <span class="tiny" style={{ opacity: 0.85 }}>{shortLine(s)}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
            <label class="hint" for="np-date">Or pick any date</label>
            <input id="np-date" class="input" type="date" {...bad('date')} min={party && party.date < today ? undefined : today} value={date} onInput={(e) => pickDate(e.currentTarget.value)} />
            {errorFor('date')}
          </div>
          <div class="row" style={{ alignItems: 'flex-start' }}>
            <div class="field grow">
              <label for="np-time">Time <span class="muted" style={{ fontWeight: 400 }}>(optional)</span></label>
              <input id="np-time" class="input" type="time" value={time} onInput={(e) => setTime(e.currentTarget.value)} />
            </div>
            {askDeadline && (
              <div class="field grow">
                <label for="np-deadline">Voting closes</label>
                <input id="np-deadline" class="input" type="date" {...bad('deadline')} min={today} max={isValidYmd(date) ? date : undefined} value={deadline}
                  onInput={(e) => { setDeadline(e.currentTarget.value); setTouchedDeadline(true); }} />
              </div>
            )}
          </div>
          {errorFor('deadline')}
          <div class="field">
            <label for="np-place">Place <span class="muted" style={{ fontWeight: 400 }}>(optional)</span></label>
            <input id="np-place" class="input" value={place} maxLength={120} placeholder="Our garden, The Crown, the beach…" onInput={(e) => setPlace(e.currentTarget.value)} />
          </div>
          <div class="field">
            <label for="np-details">Details <span class="muted" style={{ fontWeight: 400 }}>(optional)</span></label>
            <textarea id="np-details" class="textarea" value={details} maxLength={2000} placeholder="What to bring, dress code, who's driving…" onInput={(e) => setDetails(e.currentTarget.value)} />
          </div>
          <button class="btn party block" type="submit" disabled={busy}>
            {party ? 'Save changes' : 'Suggest it and open voting'}
          </button>
        </form>
      )}
    </Sheet>
  );
}

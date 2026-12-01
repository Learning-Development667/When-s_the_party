import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Icon } from '../ui/icons.jsx';
import { confirmDialog, Empty, Sheet, toast, useAction } from '../ui/kit.jsx';
import { user } from '../store/session.js';
import { nominateParty, updateParty } from '../store/partyOps.js';
import { focusWhenReady } from '../lib/focusLater.js';
import { placeShort } from '../lib/a11yText.js';
import { addDays, fmtDay, fmtTime, isValidYmd, londonMoment, londonYmd, MONTHS_SHORT, phoneOffUkTime, rollingMonths, ukRelativeDay, yourTime } from '../lib/dates.js';
import { activeFilterCount, dayLabel, defaultPartyTime, familyDayNote, peopleLine, quietFamilyDay, scoreDay, scoreRange, shortLine, someoneSure, topDates, whenOfTime, withOwnParties } from '../lib/scoring.js';
import { loadFilters } from './DatesTab.jsx';
import { haptic } from '../lib/util.js';
import { myReplyPrompt, partyEdits, partyFormChanged, partyProblems, votingOpen } from '../lib/parties.js';
import { hiddenParty, hiddenUids, partyTitle } from '../lib/hiddenList.js';
import { clearDraft, loadDraft, saveDraft } from '../lib/partyDraft.js';
import { PARTY_FIELDS } from '../lib/forms.js';
import { useUkToday } from '../lib/useToday.js';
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
  // The same parties the Parties badge and Vote now count; a confirmed one just asks.
  const prompt = myReplyPrompt(party, user.value.uid, today);
  const past = party.date < today;
  const confirmed = party.status === 'confirmed';
  return (
    <a class={`party-card${confirmed ? ' confirmed' : ''}${past ? ' past' : ''}`} href={`/c/${calId}/party/${party.id}`}>
      <span class="date-block" aria-hidden="true"><b>{Number(party.date.slice(8))}</b><span>{MONTHS_SHORT[Number(party.date.slice(5, 7)) - 1]}</span></span>
      <span class="grow">
        <span class="row" style={{ gap: '6px', flexWrap: 'wrap' }}>
          {past ? <span class="tag">{confirmed ? 'Happened' : 'Not confirmed'}</span> : confirmed ? <span class="tag pink">It's on</span> : votingOpen(party) ? <span class="tag purple">Voting open</span> : <span class="tag sun">Voting closed</span>}
          {!past && <span class="tiny muted">{ukRelativeDay(party.date, today)}</span>}
        </span>
        {/* Suggested by someone I've hidden: its words are folded away (beta round 5). */}
        <span class="title">{partyTitle(party, hiddenUids.value)}</span>
        <span class="sub">{fmtDay(party.date, { weekday: 'long' })}{party.time ? ` at ${fmtTime(party.time)}${phoneOffUkTime(londonMoment(party.date, party.time).getTime()) ? ' UK time' : ''}` : ''}{party.place && !hiddenParty(party, hiddenUids.value) ? ` · ${placeShort(party.place)}` : ''}</span>
        <span class="sub">Going {counts.going.length} · Maybe {counts.maybe.length} · Can't {counts.cant.length}
          {prompt === 'needed' ? <strong class="needs-vote"> · Your vote needed</strong> : prompt === 'going?' ? <strong class="needs-vote"> · Are you going?</strong> : null}</span>
      </span>
      <Icon name="chevR" class="chev" />
    </a>
  );
}

export function PartiesTab({ calId, detail, onNominate }) {
  const parties = detail.parties.value;
  const members = detail.members.value || [];
  // Parties are UK events: past and upcoming go by the UK date, wherever the phone is.
  const today = useUkToday();
  const [showPast, setShowPast] = useState(false);
  if (parties === null) {
    return <div class="stack">{[0, 1].map((i) => <div key={i} class="skel" style={{ height: '108px', borderRadius: '20px' }} aria-hidden="true" />)}</div>;
  }
  const upcoming = parties.filter((p) => p.date >= today);
  const confirmed = upcoming.filter((p) => p.status === 'confirmed');
  // Voting closed but not confirmed yet gets its own heading, never "Up for a vote" (beta round 4).
  const voting = upcoming.filter((p) => p.status !== 'confirmed' && votingOpen(p));
  const closed = upcoming.filter((p) => p.status !== 'confirmed' && !votingOpen(p));
  const past = parties.filter((p) => p.date < today).reverse();
  return (
    <div class="stack">
      <button class="btn party block" onClick={() => onNominate(null)}><Icon name="party" size={18} /> Suggest a party</button>
      {upcoming.length === 0 && (
        <div class="card">
          {past.length > 0
            ? <Empty icon="party" title="Nothing coming up">Time for the next one. Pick a mint day (or the Best date at the top of Dates) and suggest it.</Empty>
            : <Empty icon="party" title="No parties yet">Somebody has to go first. Pick a mint day (or the Best date at the top of Dates) and suggest one.</Empty>}
        </div>
      )}
      {confirmed.length > 0 && <h2 class="section-title" style={{ margin: '12px 4px 0' }}>Confirmed</h2>}
      {confirmed.map((p) => <PartyCard key={p.id} calId={calId} party={p} members={members} today={today} />)}
      {voting.length > 0 && <h2 class="section-title" style={{ margin: '12px 4px 0' }}>Up for a vote</h2>}
      {voting.map((p) => <PartyCard key={p.id} calId={calId} party={p} members={members} today={today} />)}
      {closed.length > 0 && <h2 class="section-title" style={{ margin: '12px 4px 0' }}>Voting closed, waiting to be confirmed</h2>}
      {closed.map((p) => <PartyCard key={p.id} calId={calId} party={p} members={members} today={today} />)}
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
export function NominateSheet({ calId, detail, initialDate, party: live, onClose }) {
  // UK date: the earliest date, the default voting deadline and "already passed" match what
  // UK friends see, so a party suggested on a New York evening isn't closed the moment it's saved.
  const today = useUkToday();
  // The party as the form opened (moved on for boxes not touched if it changes on another
  // phone meanwhile). Saving sends only what was changed against it.
  const [party, setBase] = useState(live || null);
  const members = detail.members.value || [];
  const remote = detail.availability.value;
  const parties = detail.parties.value;
  // The same sums as the Dates tab: this visit's filters, and people at this group's own party free that day.
  const filters = useMemo(() => loadFilters(calId), [calId]);
  // A Can't on this group's own party counts as busy that day here too (beta round 5).
  const availability = useMemo(() => withOwnParties(remote || {}, parties), [remote, parties]);
  const { byDay, suggestions } = useMemo(() => {
    const days = rollingMonths(today, 12).flatMap((m) => m.days);
    const taken = (parties || []).filter((p) => p.status !== 'cancelled' && (!party || p.id !== party.id)).map((p) => p.date);
    const scored = scoreRange(members, availability, days, filters, today);
    return { byDay: scored.byDay, suggestions: topDates(scored.byDay, { limit: 5, from: today, exclude: taken, notice: filters.from ? 0 : 7 }) };
  }, [members, availability, today, filters]);

  const startDeadline = (date) => {
    const week = addDays(today, 7);
    const before = addDays(date, -1);
    const d = before < week ? before : week;
    return d < today ? today : d;
  };
  // Deadlines are UK days, so a friend abroad sees (and saves) the same day.
  const existingDeadline = party && party.voteDeadline && party.voteDeadline.toDate ? londonYmd(party.voteDeadline.toDate()) : '';
  const firstDate = (party && party.date) || initialDate || (suggestions[0] && suggestions[0].ymd) || addDays(today, 14);
  // A new suggestion as the form first opened: what "changed" is measured against (beta round 4).
  // Lunchtime when the Daytime filter found the date, otherwise 7pm (beta round 4).
  const [fresh] = useState(() => ({ title: '', date: firstDate, time: defaultPartyTime(filters.when), place: '', details: '', deadline: startDeadline(firstDate) }));
  // A half-written suggestion survives a reload (beta round 5): one per person per group. An
  // initial date from a tapped day wins over the draft's.
  const me = user.value.uid;
  const [draft] = useState(() => (party ? null : loadDraft(me, calId, { today })));
  const from = (k) => (party ? party[k] || '' : draft && draft[k] != null && !(k === 'date' && initialDate) ? draft[k] : fresh[k]);
  const [title, setTitle] = useState(from('title'));
  const [date, setDate] = useState(party ? firstDate : from('date'));
  const [time, setTime] = useState(party ? (party.time || defaultPartyTime(filters.when)) : from('time'));
  const [place, setPlace] = useState(from('place'));
  const [details, setDetails] = useState(from('details'));
  const [deadline, setDeadline] = useState(existingDeadline || (draft && draft.deadline && !initialDate ? draft.deadline : startDeadline(party ? firstDate : from('date'))));
  // Moving a party picks a fresh closing day too, unless it's been changed by hand.
  const [touchedDeadline, setTouchedDeadline] = useState(!!(draft && draft.touchedDeadline && !initialDate));
  const [restored, setRestored] = useState(!!draft);
  // Kept on the phone as it's typed (new suggestions only); forgotten once suggested or discarded.
  useEffect(() => {
    if (!party) saveDraft(me, calId, { title, date, time, place, details, deadline, touchedDeadline });
  }, [title, date, time, place, details, deadline, touchedDeadline]);
  const startAgain = () => {
    clearDraft(me, calId);
    setTitle(''); setDate(fresh.date); setTime(fresh.time); setPlace(''); setDetails('');
    setDeadline(fresh.deadline); setTouchedDeadline(false); setRestored(false);
  };
  const finish = () => { if (!party) clearDraft(me, calId); onClose(); };
  const [busy, run] = useAction();

  // The party changed on another device while this was open: bring in what changed there
  // for every box not edited here, and say so. Boxes edited here keep their new value.
  const [changedElsewhere, setChangedElsewhere] = useState(false);
  const liveKey = live ? [live.title, live.date, live.time, live.place, live.details, live.status, live.voteDeadline && live.voteDeadline.toMillis ? live.voteDeadline.toMillis() : 0].join('\u0001') : '';
  const baseKey = useRef(liveKey);
  useEffect(() => {
    if (!live || !party || liveKey === baseKey.current) return;
    baseKey.current = liveKey;
    const follow = (now, was, next, set) => { if (now === was && next !== was) set(next); };
    follow(title, party.title || '', live.title || '', setTitle);
    follow(time, party.time || '', live.time || '', setTime);
    follow(place, party.place || '', live.place || '', setPlace);
    follow(details, party.details || '', live.details || '', setDetails);
    const liveDeadline = live.voteDeadline && live.voteDeadline.toDate ? londonYmd(live.voteDeadline.toDate()) : '';
    if (date === party.date && live.date !== party.date) {
      setDate(live.date);
      if (!touchedDeadline) setDeadline(liveDeadline || startDeadline(live.date));
    } else if (deadline === existingDeadline && !touchedDeadline) setDeadline(liveDeadline);
    setBase(live);
    setChangedElsewhere(true);
  }, [liveKey]);

  const pickDate = (d) => {
    setDate(d);
    if (!touchedDeadline && isValidYmd(d)) setDeadline(startDeadline(d));
  };
  // Party times are UK times: abroad, the box says so and what that is on this phone (beta round 3).
  const timeDay = isValidYmd(date) ? date : today;
  const abroad = phoneOffUkTime(londonMoment(timeDay, /^\d{2}:\d{2}$/.test(time) ? time : '12:00').getTime());
  const abroadHint = abroad && /^\d{2}:\d{2}$/.test(time) ? yourTime(timeDay, time) : '';
  // The count for the chosen date goes by the party's time once there is one: a 7pm curry counts
  // PM free as free and AM free as busy, a 12.30 lunch the other way round (beta round 4).
  const when = time ? whenOfTime(time) : filters.when;
  const chosen = useMemo(() => {
    if (!(isValidYmd(date) && date >= today && byDay[date] && byDay[date].count)) return null;
    return scoreDay(members, availability, date, { when });
  }, [date, today, byDay, members, availability, when]);
  // Never a day nobody has said they're free on (beta round 3 leftover).
  const others = suggestions.filter((s) => s.ymd !== date && someoneSure(s));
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
      const fields = { title, date, time, place, details, deadline };
      if (party) {
        // Only what was changed here, so an edit made on another phone meanwhile stays.
        const edits = partyEdits(party, fields, existingDeadline);
        if (!Object.keys(edits).length) { close(); return; }
        const now = live || party;
        const moving = 'date' in edits && edits.date !== now.date;
        const others = Object.keys(now.votes || {}).filter((u) => u !== me && u !== now.createdBy).length;
        if (moving && others) {
          const organiser = now.createdBy && now.createdBy !== me ? members.find((m) => m.uid === now.createdBy) : null;
          const keeps = now.createdBy === me ? ' You stay down as Going.' : organiser ? ` ${String(organiser.displayName || 'The organiser').split(' ')[0]} stays down as Going, as it's their party.` : '';
          const ok = await confirmDialog({
            title: 'Move the party?', confirmLabel: 'Move it',
            body: `Moving it to ${fmtDay(date, { weekday: 'long', month: 'long' })} clears everyone's replies, as they answered for the old date.${keeps} Voting opens again${now.status === 'confirmed' ? ' and it goes back to being a suggestion' : ''}, and everyone will be told.`,
          });
          if (!ok) return;
        }
        const saved = await updateParty(calId, now, edits);
        toast(savedText(saved, moving ? 'Party moved. Everyone can vote on the new date.' : 'Party updated', QUEUED.party), { duration: saved === 'queued' ? 6000 : 3800 });
        close(); return;
      }
      const { id, saved } = await nominateParty(calId, fields);
      haptic([10, 40, 20]);
      // Offline it's only on this phone, so don't promise the group can vote yet.
      toast(savedText(saved, 'Suggested! Everyone can vote now.', QUEUED.party), { duration: saved === 'queued' ? 6000 : 3800 });
      close();
      navigate(`/c/${calId}/party/${id}`);
      // Keyboard and screen reader users land on the new party's heading, not the top of the page.
      focusWhenReady('#party-title');
    });
  };

  return (
    <Sheet title={party ? 'Edit party' : 'Suggest a party'} onClose={finish}
      dirty={() => partyFormChanged(party ? { title: party.title, date: party.date, time: party.time || defaultPartyTime(filters.when), place: party.place, details: party.details, deadline: existingDeadline } : fresh,
        { title, date, time, place, details, deadline }, { touchedDeadline })}>
      {(close) => (
        <form class="stack lg" onSubmit={(e) => submit(e, close)} noValidate>
          {changedElsewhere && <p class="notice warn small" role="status">This party was just changed on another device. Its new details are filled in here; anything you've edited is kept.</p>}
          {restored && (
            <div class="notice small row" style={{ justifyContent: 'space-between', alignItems: 'center', gap: '8px', paddingTop: '4px', paddingBottom: '4px' }}>
              <span role="status">Here's the party idea you started.</span>
              <button type="button" class="link-btn" style={{ whiteSpace: 'nowrap' }} onClick={startAgain}>Start again</button>
            </div>
          )}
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
                <span>{members.length > 1 && chosen.level !== 'best' ? `${dayLabel(chosen)} · ${peopleLine(chosen, { forDay: true })}` : peopleLine(chosen, { forDay: true })}</span>
                {quietFamilyDay(chosen) && <span>{familyDayNote(chosen)}</span>}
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
              <label for="np-time">{abroad ? 'UK time' : 'Time'} <span class="muted" style={{ fontWeight: 400 }}>(optional)</span></label>
              <input id="np-time" class="input" type="time" value={time} aria-describedby={abroadHint ? 'np-time-hint' : undefined} onInput={(e) => setTime(e.currentTarget.value)} />
              {abroadHint && <span class="hint" id="np-time-hint">That's {abroadHint} where you are</span>}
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

import { useEffect, useMemo, useState } from 'preact/hooks';
import { Icon, WhatsAppLogo } from '../ui/icons.jsx';
import { Avatar, Busy, Empty, TopBar, toast, confirmDialog, useAction } from '../ui/kit.jsx';
import { profile, user } from '../store/session.js';
import { calendars, myCalendarIds, useCalendarDetail } from '../store/calendars.js';
import { castVote, confirmParty, deleteParty, reopenParty } from '../store/partyOps.js';
import { NominateSheet, voteCounts } from './PartiesTab.jsx';
import { NotInGroup } from './Calendar.jsx';
import { canVoteNow, votingOpen } from '../lib/parties.js';
import { useUkToday } from '../lib/useToday.js';
import { fmtDay, fmtLong, fmtTime, londonMoment, londonYmd, phoneOffUkTime, relativeDay, ukTodayYmd } from '../lib/dates.js';
import { scoreDay, dayLabel, countParts, peopleLine, withOwnParties } from '../lib/scoring.js';
import { buildIcs, icsFileName } from '../lib/ics.js';
import { celebrate } from '../lib/confetti.js';
import { haptic, platform } from '../lib/util.js';
import { navigate } from '../router.js';
import { addPhoneEvent, isNative, publicOrigin } from '../native.js';
import { googleCalendarUrl, partyShareText, partyUrl, phoneEvent } from '../lib/partyLinks.js';
import { QUEUED, savedText } from '../lib/settle.js';

const VOTES = [['going', 'Going', 'check'], ['maybe', 'Maybe', 'help'], ['cant', 'Can\'t', 'x']];
const celebratedKey = (id) => `gt.celebrated.${id}`;

async function addToCalendar(party, calName, url) {
  // Store apps: the phone's own New Event screen, filled in (iPhone and Android).
  if (isNative) {
    try {
      const r = await addPhoneEvent(phoneEvent(party, calName, url));
      if (r.added) { haptic(10); toast('Added to your calendar.'); }
      return;
    } catch (err) {
      if (!err || err.code !== 'gt/not-available') { toast((err && err.userMessage) || 'Your calendar couldn\'t be opened. Try Google Calendar instead.', { bad: true }); return; }
      // An older app build without it: Google Calendar works everywhere.
      window.open(googleCalendarUrl(party, calName, url), '_blank', 'noopener');
      return;
    }
  }
  const ics = buildIcs({ id: party.id, title: party.title, date: party.date, time: party.time, place: party.place, details: party.details, url, calendarName: calName });
  const name = icsFileName(party.title);
  const file = new File([ics], name, { type: 'text/calendar' });
  if (platform().iOS) {
    // iPhone can't "download" from a home screen app. Hand the file to the
    // share sheet where it can, otherwise open it so Calendar offers to add it.
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: party.title }); return; } catch (err) { if (err && err.name === 'AbortError') return; }
    }
    location.href = `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`;
    return;
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 4000);
  toast('Calendar file downloaded. Open it to add the party.');
}

export function PartyScreen({ calId, partyId }) {
  const entry = calendars.value[calId];
  // Hooks stay above the early returns below. Parties are UK events, so "today" is the UK
  // date: a friend abroad sees the same past, voting and deadline as everyone else.
  const today = useUkToday();
  const detail = useCalendarDetail(calId);
  const [editing, setEditing] = useState(false);
  const [busy, run] = useAction();
  const parties = detail.parties.value;
  const members = detail.members.value || [];
  const photos = detail.photos.value;
  const availability = detail.availability.value;
  const party = parties ? parties.find((p) => p.id === partyId) : undefined;
  const me = user.value.uid;
  const confirmed = !!party && party.status === 'confirmed';

  // Everyone gets the confetti the first time they see a party confirmed.
  useEffect(() => {
    // No confetti for a party that has already happened.
    if (!confirmed || (party && party.date < ukTodayYmd())) return;
    try {
      if (localStorage.getItem(celebratedKey(partyId))) return;
      localStorage.setItem(celebratedKey(partyId), '1');
    } catch { /* ignore */ }
    celebrate();
  }, [confirmed, partyId]);

  const score = useMemo(
    // The replies to this party are what count on its own day here (see withOwnParties), so
    // someone Going is never also counted busy because of it.
    () => (party && availability && members.length ? scoreDay(members, withOwnParties(availability, [party]), party.date) : null),
    [party, availability, members],
  );

  if (!myCalendarIds().includes(calId) || (entry && entry.status === 'gone')) return <NotInGroup calId={calId} party />;
  if (parties === null || !entry || !entry.data) return <div class="screen"><TopBar title="Party" backTo={`/c/${calId}`} /><Busy /></div>;
  if (!party) {
    return (
      <div class="screen"><TopBar title="Party" backTo={`/c/${calId}`} /><main id="main" class="page">
        <Empty icon="party" title="This party has been called off" action={<button class="btn primary" onClick={() => navigate(`/c/${calId}`, { replace: true })}>Back to the group</button>}>
          It was deleted by the organiser or an admin.
        </Empty>
      </main></div>
    );
  }

  const cal = entry.data;
  const meMember = members.find((m) => m.uid === me);
  const isAdmin = !!meMember && meMember.role === 'admin';
  const canManage = isAdmin || party.createdBy === me;
  const organiser = members.find((m) => m.uid === party.createdBy);
  const counts = voteCounts(party, members);
  const myVote = (party.votes || {})[me] || null;
  const open = votingOpen(party);
  // Deadlines are UK days, so everyone sees the same one wherever their phone is.
  const deadline = party.voteDeadline && party.voteDeadline.toDate ? londonYmd(party.voteDeadline.toDate()) : null;
  const past = party.date < today;
  const canVote = canVoteNow(party, today);
  const url = partyUrl(publicOrigin(), calId, partyId, { title: party.title, group: cal.name });
  // The shared link carries the group's invite code (every member can share the invite), so
  // someone not in the group yet joins on the way to the party: one link, no dead end.
  // Calendar entries use the plain link above.
  const shareUrl = partyUrl(publicOrigin(), calId, partyId, { title: party.title, group: cal.name, by: profile.value && profile.value.displayName, join: cal.inviteToken });
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(partyShareText(party, shareUrl, { group: cal.name, joins: !!cal.inviteToken }))}`;

  const vote = (value) => run(async () => {
    haptic(12);
    await castVote(calId, partyId, myVote === value ? null : value);
  });
  const confirm = async () => {
    const ok = await confirmDialog({
      title: 'Confirm this party?', confirmLabel: 'Yes, it\'s on',
      body: `Everyone in ${cal.name} will be told that "${party.title}" is happening on ${fmtDay(party.date, { weekday: 'long', month: 'long' })}.`,
    });
    if (!ok) return;
    run(async () => {
      try { localStorage.setItem(celebratedKey(partyId), '1'); } catch { /* ignore */ }
      const saved = await confirmParty(calId, partyId);
      celebrate();
      toast(savedText(saved, 'It\'s on! Now spread the word.', QUEUED.confirm), { duration: saved === 'queued' ? 6000 : 3800 });
    });
  };
  const remove = async () => {
    const ok = await confirmDialog({ title: 'Call off this party?', danger: true, confirmLabel: 'Delete party', body: `The party and everyone's votes will be deleted${confirmed ? ', and everyone in ' + cal.name + ' will be told it\'s off' : ''}. This can't be undone.` });
    if (ok) run(async () => { await deleteParty(calId, party); toast('Party deleted.'); navigate(`/c/${calId}`, { replace: true }); });
  };
  const reopen = async () => {
    // Everyone was told it's on, so one stray tap shouldn't quietly un-confirm it.
    const ok = await confirmDialog({
      title: 'Back to voting?', confirmLabel: 'Back to voting',
      body: `"${party.title}" won't be confirmed any more, and everyone in ${cal.name} will be told it's back to a vote. Replies are kept.`,
    });
    if (ok) run(async () => { const saved = await reopenParty(calId, party); toast(savedText(saved, 'Back to voting. Everyone will be told.', QUEUED.party), { duration: saved === 'queued' ? 6000 : 3800 }); });
  };

  return (
    <div class="screen">
      <TopBar title={cal.name} backTo={`/c/${calId}`} />
      <main id="main" class="page">
        <div class="stack lg">
          <section class={`party-hero${confirmed ? ' confirmed' : ''}`}>
            <span class="kicker">{past ? (confirmed ? 'It happened' : 'This one has passed') : confirmed ? 'It\'s on!' : open ? 'Up for a vote' : 'Voting closed'}</span>
            <h1>{party.title}</h1>
            <ul class="party-facts">
              <li><Icon name="calendar" size={18} /> <span>{fmtLong(party.date)}{!past ? ` (${relativeDay(party.date, today)})` : ''}</span></li>
              {party.time && <li><Icon name="clock" size={18} /> <span>{fmtTime(party.time)}{phoneOffUkTime(londonMoment(party.date, party.time).getTime()) ? ' UK time' : ''}</span></li>}
              {party.place && <li><Icon name="pin" size={18} /> <span>{party.place}</span></li>}
            </ul>
          </section>

          {confirmed && !past && (
            <div class="party-actions">
              <button class="btn primary" onClick={() => addToCalendar(party, cal.name, url)}><Icon name="download" size={18} /> Add to my calendar</button>
              <a class="btn outline" href={googleCalendarUrl(party, cal.name, url)} target="_blank" rel="noopener noreferrer"><Icon name="calendar" size={18} /> Google Calendar</a>
              <a class="btn whatsapp" style={{ gridColumn: '1 / -1' }} href={whatsapp} target="_blank" rel="noopener noreferrer"><WhatsAppLogo /> Share to WhatsApp</a>
            </div>
          )}

          {party.details && (
            <section class="card" aria-labelledby="pd-details">
              <h2 class="rec-title" id="pd-details">The details</h2>
              <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{party.details}</p>
            </section>
          )}

          <section class="card" aria-labelledby="pd-vote">
            <h2 class="rec-title" id="pd-vote">Are you in?</h2>
            <p class="small muted" style={{ marginBottom: '10px' }}>
              {!deadline || confirmed || past ? '' : open
                ? `Voting closes ${fmtDay(deadline, { weekday: 'long', month: 'long' })} (${relativeDay(deadline, today)}).`
                : `Voting closed on ${fmtDay(deadline, { weekday: 'long', month: 'long' })}.`}
            </p>
            <div class="vote-row" role="group" aria-label="Your vote">
              {VOTES.map(([id, label, icon]) => (
                <button key={id} class={`vote-btn v-${id}`} aria-pressed={myVote === id} disabled={busy || (!canVote && myVote !== id)} onClick={() => vote(id)}>
                  <Icon name={icon} size={20} /><span>{label}</span><b aria-label={`${counts[id].length} so far`}>{counts[id].length}</b>
                </button>
              ))}
            </div>
            {!canVote && !past && <p class="tiny muted" style={{ marginTop: '8px' }}>Voting has closed. You can still withdraw your vote by tapping it.</p>}
            <div class="who">
              {VOTES.map(([id, label]) => counts[id].length > 0 && (
                <section key={id}>
                  <h3><i class={`status-dot ${id === 'going' ? 'free' : id === 'maybe' ? 'maybe' : 'busy'}`} aria-hidden="true" /> {label} <span class="count">{counts[id].length}</span></h3>
                  <ul class="who-chips">
                    {counts[id].map((m) => <li key={m.uid}><Avatar name={m.displayName} uid={m.uid} photo={photos[m.uid]} size={28} /> {m.displayName}</li>)}
                  </ul>
                </section>
              ))}
              {counts.none.length > 0 && (
                <section>
                  <h3>No reply yet <span class="count">{counts.none.length}</span></h3>
                  <ul class="who-chips quiet">
                    {counts.none.map((m) => <li key={m.uid}><Avatar name={m.displayName} uid={m.uid} photo={photos[m.uid]} size={28} /> {m.displayName}</li>)}
                  </ul>
                </section>
              )}
            </div>
          </section>

          {score && !past && !confirmed && (
            <p class={`day-score lv-${score.level}`} style={{ margin: 0 }}>
              {/* The same count as the calendar: "2/3 +1?" when 1 hasn't added dates for this day. */}
              <span class="big" aria-hidden="true">{countParts(score).sure}<small>/{score.count}</small>{score.unanswered > 0 && <small class="waiting">+{score.unanswered}?</small>}</span>
              <span><strong style={{ display: 'block' }}>{dayLabel(score)} on this date</strong>
                <span class="small">From everyone's dates: {peopleLine(score)}</span></span>
            </p>
          )}

          <p class="small muted">Suggested by {organiser ? organiser.displayName : 'someone who has left'}.</p>

          {canManage && (
            <section class="stack" aria-label="Organiser tools">
              {!confirmed && !past && <button class="btn party block" disabled={busy} onClick={confirm}><Icon name="party" size={18} /> Confirm this party</button>}
              <div class="row wrap">
                <button class="btn sm" onClick={() => setEditing(true)}><Icon name="edit" size={16} /> Edit</button>
                {confirmed && !past && <button class="btn sm" disabled={busy} onClick={reopen}><Icon name="refresh" size={16} /> Back to voting</button>}
                <button class="btn sm danger" disabled={busy} onClick={remove}><Icon name="trash" size={16} /> Delete</button>
              </div>
            </section>
          )}
        </div>
      </main>
      {editing && <NominateSheet calId={calId} detail={detail} party={party} onClose={() => setEditing(false)} />}
    </div>
  );
}

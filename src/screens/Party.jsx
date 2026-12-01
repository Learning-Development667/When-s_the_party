import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Icon, WhatsAppLogo } from '../ui/icons.jsx';
import { Avatar, Busy, Empty, TopBar, toast, closeDialog, confirmDialog, useAction } from '../ui/kit.jsx';
import { profile, user } from '../store/session.js';
import { calendars, myCalendarIds, useCalendarDetail } from '../store/calendars.js';
import { castVote, confirmParty, deleteParty, reopenParty } from '../store/partyOps.js';
import { focusEl, focusWhenReady } from '../lib/focusLater.js';
import { placeLink } from '../lib/a11yText.js';
import { NominateSheet, voteCounts } from './PartiesTab.jsx';
import { NotInGroup } from './Calendar.jsx';
import { canVoteNow, isTidyUp, missingParty, votingOpen } from '../lib/parties.js';
import { useUkToday } from '../lib/useToday.js';
import { deadlineWords, fmtDay, fmtLong, fmtTime, londonMoment, londonYmd, phoneOffUkTime, ukRelativeDay, ukTodayYmd } from '../lib/dates.js';
import { scoreDay, dayLabel, countParts, halfDayRule, peopleLine, whenOfTime, withOwnParties } from '../lib/scoring.js';
import { buildIcs, icsFileName } from '../lib/ics.js';
import { celebrate } from '../lib/confetti.js';
import { haptic, platform } from '../lib/util.js';
import { navigate } from '../router.js';
import { addPhoneEvent, isNative, publicOrigin } from '../native.js';
import { googleCalendarUrl, partyRemindText, partyShareText, partyUrl, phoneEvent } from '../lib/partyLinks.js';
import { RemindLink } from '../ui/remind.jsx';
import { FeedbackSheet } from '../ui/feedback.jsx';
import { HIDDEN_PARTY_TITLE, hiddenParty, hiddenUids } from '../lib/hiddenList.js';
import { QUEUED, savedText } from '../lib/settle.js';
import { partyChange, partyChangeText } from '../lib/twoDevices.js';
import { voteSavedText } from '../lib/srLabels.js';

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
  // Report this party, and showing a party from someone I've hidden anyway (beta round 5).
  const [reporting, setReporting] = useState(false);
  const [unfolded, setUnfolded] = useState(false);
  // Said to a screen reader once a vote has gone in (beta round 5).
  const [voteNote, setVoteNote] = useState('');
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

  // A question about this party (confirm, back to voting, call off) is about the party as it
  // was when it opened. If another phone moves it, confirms it, sends it back or calls it off
  // meanwhile, the question closes and says why, and nothing is done (beta round 3).
  const asking = useRef(null);
  useEffect(() => {
    const a = asking.current;
    if (!a) return;
    const why = partyChange(a.shown, party || null);
    if (!why) return;
    asking.current = null;
    closeDialog();
    toast(partyChangeText(why, a.kind, party || null), { duration: 6000 });
  }, [party ? party.date : null, party ? party.status : null, !!party]);
  /** Asks, then hands back the party as it is now (null if the answer was no, or it changed meanwhile). */
  const askAbout = async (kind, question) => {
    const shown = { date: party.date, status: party.status };
    asking.current = { kind, shown };
    const ok = await confirmDialog(question);
    const stillAsking = asking.current;
    asking.current = null;
    if (!ok || !stillAsking) return null;
    const live = (detail.parties.value || []).find((p) => p.id === partyId) || null;
    const why = partyChange(shown, live);
    if (why) { toast(partyChangeText(why, kind, live), { duration: 6000 }); return null; }
    return live;
  };

  const score = useMemo(
    // The replies to this party are what count on its own day here (see withOwnParties), so
    // someone Going is never also counted busy because of it, and someone who said Can't is
    // never counted free right under their reply (beta round 3). Half days go by the party's
    // time: at a 7pm party someone PM free is free, not half there (beta round 4).
    () => (party && availability && members.length
      ? scoreDay(members, withOwnParties(availability, [party], { cantIsBusy: true }), party.date, { when: whenOfTime(party.time) }) : null),
    [party, availability, members],
  );
  // Said under the summary only when someone's half day counted differently because of the time.
  const halfNote = score && [...score.free, ...score.maybe, ...score.busy].some((e) => e.status === 'a' || e.status === 'e')
    ? halfDayRule(whenOfTime(party && party.time)) : '';

  // A party missing from a list that only came from the phone's own copy may just be too new
  // for it (a link to a brand-new party on poor signal): never "called off" until the server
  // says so (beta round 5). After 8 seconds, or with no signal, it says why it can't open yet.
  const missing = parties !== null && !party;
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
  const [waitedLong, setWaitedLong] = useState(false);
  useEffect(() => {
    if (!missing) return undefined;
    const on = () => setOnline(navigator.onLine !== false);
    window.addEventListener('online', on);
    window.addEventListener('offline', on);
    const t = setTimeout(() => setWaitedLong(true), 8000);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', on); clearTimeout(t); };
  }, [missing]);

  if (!myCalendarIds().includes(calId) || (entry && entry.status === 'gone')) return <NotInGroup calId={calId} party />;
  if (parties === null || !entry || !entry.data) return <div class="screen"><TopBar title="Party" backTo={`/c/${calId}`} /><Busy /></div>;
  const why = party ? '' : missingParty({ synced: detail.partiesSynced.value, seen: detail.seenParties.has(partyId), online, waitedLong });
  if (why === 'loading') return <div class="screen"><TopBar title="Party" backTo={`/c/${calId}`} /><Busy /></div>;
  if (why === 'not-here') {
    return (
      <div class="screen"><TopBar title="Party" backTo={`/c/${calId}`} /><main id="main" class="page">
        <Empty icon="party" title="This party isn't on your phone yet" action={<button class="btn primary" onClick={() => navigate(`/c/${calId}`, { replace: true })}>Back to the group</button>}>
          {online ? 'It\'s taking a while to load. It will open by itself once your signal picks up.' : 'It will open by itself when you\'re back online.'}
        </Empty>
      </main></div>
    );
  }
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
  // Up for a vote, the message says so and when voting closes (beta round 3): the organiser
  // can send the vote round before it's confirmed.
  const voteBy = open && !confirmed ? deadline : '';
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(partyShareText(party, shareUrl, { group: cal.name, joins: !!cal.inviteToken, deadline: voteBy }))}`;
  // Sharing while it can still be answered: a vote still open, or a confirmed party ahead.
  const canShare = !past && (confirmed || open);

  const vote = (value) => run(async () => {
    haptic(12);
    setVoteNote('');
    const next = myVote === value ? null : value;
    // For the date on screen: if the party has moved meanwhile, the vote is refused and the
    // person is told, rather than it landing on the new date (beta round 5).
    const saved = await castVote(calId, partyId, next, party.date, {
      // Kept on the phone with no signal, and refused once the signal was back.
      onLateRefusal: (why) => toast(why, { bad: true, duration: 9000 }),
    });
    setVoteNote(voteSavedText(next, saved));
    // Withdrawn after voting closed: every button is now off, so focus goes to the card's heading
    // rather than falling to the top of the page.
    if (!canVote && !next) focusEl(document.getElementById('pd-vote'), { preventScroll: true });
  });
  const confirm = async () => {
    const live = await askAbout('confirm', {
      title: 'Confirm this party?', confirmLabel: 'Yes, it\'s on',
      body: `Everyone in ${cal.name} will be told that "${party.title}" is happening on ${fmtDay(party.date, { weekday: 'long', month: 'long' })}.`,
    });
    if (!live) return;
    // The Confirm button goes once it's on, so keyboard focus moves to the party's heading (beta round 3).
    focusWhenReady('#party-title');
    run(async () => {
      try { localStorage.setItem(celebratedKey(partyId), '1'); } catch { /* ignore */ }
      // On the date the question named: if it has moved on the server meanwhile, this is refused.
      const saved = await confirmParty(calId, partyId, live.date, {
        // Confirmed with no signal, but it had moved on another phone: the server said no once the signal was back.
        onLateRefusal: (why) => toast(`It wasn't confirmed after all. ${why}`, { bad: true, duration: 9000 }),
      });
      celebrate();
      toast(savedText(saved, 'It\'s on! Now spread the word.', QUEUED.confirm), { duration: saved === 'queued' ? 6000 : 3800 });
    });
  };
  const remove = async () => {
    // A party whose day has gone is tidied away, not called off: different words, and nobody
    // is told (beta rounds 4 and 5).
    const tidy = isTidyUp(party, today);
    const live = await askAbout('remove', tidy
      ? { title: 'Remove this party?', danger: true, confirmLabel: 'Remove', body: 'It will be taken off everyone\'s Parties list. Nobody will be notified. This can\'t be undone.' }
      : { title: 'Call off this party?', danger: true, confirmLabel: 'Delete party', body: `The party and everyone's votes will be deleted${confirmed ? ', and everyone in ' + cal.name + ' will be told it\'s off' : ''}. This can't be undone.` });
    if (live) run(async () => { await deleteParty(calId, live); toast(tidy ? 'Party removed.' : 'Party deleted.'); navigate(`/c/${calId}`, { replace: true }); });
  };
  const reopen = async () => {
    // Everyone was told it's on, so one stray tap shouldn't quietly un-confirm it.
    const live = await askAbout('reopen', {
      title: 'Back to voting?', confirmLabel: 'Back to voting',
      body: `"${party.title}" won't be confirmed any more, and everyone in ${cal.name} will be told it's back to a vote. Replies are kept.`,
    });
    if (live) focusWhenReady('#party-title');
    if (live) run(async () => { const saved = await reopenParty(calId, live); toast(savedText(saved, 'Back to voting. Everyone will be told.', QUEUED.party), { duration: saved === 'queued' ? 6000 : 3800 }); });
  };

  // A pasted map link shows as "Open map" rather than a web address too long for a phone (beta round 3).
  const placeUrl = placeLink(party.place);
  // Suggested by someone I've hidden: its title, place and details are folded away until I ask.
  const folded = hiddenParty(party, hiddenUids.value) && !unfolded;

  return (
    <div class="screen">
      <TopBar title={cal.name} backTo={`/c/${calId}`} />
      <main id="main" class="page">
        <div class="stack lg">
          <section class={`party-hero${confirmed ? ' confirmed' : ''}`}>
            <span class="kicker">{past ? (confirmed ? 'It happened' : 'This one has passed') : confirmed ? 'It\'s on!' : open ? 'Up for a vote' : 'Voting closed'}</span>
            <h1 id="party-title" tabIndex={-1}>{folded ? HIDDEN_PARTY_TITLE : party.title}</h1>
            <ul class="party-facts">
              <li><Icon name="calendar" size={18} /> <span>{fmtLong(party.date)}{!past ? ` (${ukRelativeDay(party.date, today)})` : ''}</span></li>
              {party.time && <li><Icon name="clock" size={18} /> <span>{fmtTime(party.time)}{phoneOffUkTime(londonMoment(party.date, party.time).getTime()) ? ' UK time' : ''}</span></li>}
              {party.place && !folded && <li><Icon name="pin" size={18} /> {placeUrl
                ? <span><a class="place-link" href={placeUrl.href} target="_blank" rel="noopener noreferrer">{placeUrl.label}</a> <span class="place-host">({placeUrl.host})</span></span>
                : <span>{party.place}</span>}</li>}
            </ul>
          </section>

          {confirmed && !past && (
            <div class="party-actions">
              <button class="btn primary" onClick={() => addToCalendar(party, cal.name, url)}><Icon name="download" size={18} /> Add to my calendar</button>
              <a class="btn outline" href={googleCalendarUrl(party, cal.name, url)} target="_blank" rel="noopener noreferrer"><Icon name="calendar" size={18} /> Google Calendar</a>
              <a class="btn whatsapp" style={{ gridColumn: '1 / -1' }} href={whatsapp} target="_blank" rel="noopener noreferrer"><WhatsAppLogo /> Share to WhatsApp</a>
            </div>
          )}

          {folded && (
            <p class="notice" role="note">You've hidden the person who suggested this party, so its title and details are folded away.{' '}
              <button class="link-btn" onClick={() => setUnfolded(true)}>Show them</button></p>
          )}
          {party.details && !folded && (
            <section class="card" aria-labelledby="pd-details">
              <h2 class="rec-title" id="pd-details">The details</h2>
              <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{party.details}</p>
            </section>
          )}

          <section class="card" aria-labelledby="pd-vote">
            {/* A party that has happened only shows who replied: nothing to answer any more (beta round 5). */}
            <h2 class="rec-title" id="pd-vote">{past ? (confirmed ? 'Who was going' : 'Replies') : 'Are you in?'}</h2>
            {!past && (
            <p class="small muted" style={{ marginBottom: '10px' }}>
              {!deadline || confirmed ? '' : open
                // Abroad, the UK closing time and the phone's own come too (beta round 3).
                ? `Voting closes ${deadlineWords(deadline, { ukToday: today })}.`
                : `Voting closed on ${deadlineWords(deadline, { ukToday: today, withDay: false })}.`}
            </p>
            )}
            {!past && (
            <div class="vote-row" role="group" aria-label="Your vote">
              {VOTES.map(([id, label, icon]) => (
                // While a vote saves, the buttons say so with aria-disabled rather than disabled, so
                // keyboard and switch focus stays on the button just pressed (beta round 5).
                <button key={id} class={`vote-btn v-${id}`} aria-pressed={myVote === id} disabled={!canVote && myVote !== id}
                  aria-disabled={busy ? 'true' : undefined} onClick={() => { if (!busy) vote(id); }}>
                  <Icon name={icon} size={20} /><span>{label}</span><b aria-label={`${counts[id].length} so far`}>{counts[id].length}</b>
                </button>
              ))}
            </div>
            )}
            {!past && <p class="sr-only" role="status">{voteNote}</p>}
            {/* Only when there's a vote to withdraw (beta round 5). */}
            {!canVote && !past && myVote && <p class="tiny muted" style={{ marginTop: '8px' }}>Voting has closed. You can still withdraw your vote by tapping it.</p>}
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
                  <h3>{past ? 'Didn\'t reply' : 'No reply yet'} <span class="count">{counts.none.length}</span></h3>
                  <ul class="who-chips quiet">
                    {counts.none.map((m) => <li key={m.uid}><Avatar name={m.displayName} uid={m.uid} photo={photos[m.uid]} size={28} /> {m.displayName}</li>)}
                  </ul>
                  {canShare && (
                    <p class="small" style={{ marginTop: '6px' }}>
                      <RemindLink ids={counts.none.map((m) => m.uid)} members={members} me={me} calId={calId}
                        what="haven't replied" message={(names) => partyRemindText(party, url, { names, deadline: voteBy })} />
                    </p>
                  )}
                </section>
              )}
            </div>
          </section>

          {score && !past && !confirmed && (
            <p class={`day-score lv-${score.level}`} style={{ margin: 0 }}>
              {/* The same count as the calendar: "2/3 +1?" when 1 hasn't added dates for this day. */}
              <span class="big" aria-hidden="true">{countParts(score).sure}<small>/{score.count}</small>{score.unanswered > 0 && <small class="waiting">+{score.unanswered}?</small>}</span>
              <span><strong style={{ display: 'block' }}>{dayLabel(score)} on this date</strong>
                <span class="small">From everyone's dates and replies: {peopleLine(score)}</span>
                {halfNote && <span class="small" style={{ display: 'block' }}>{halfNote}</span>}</span>
            </p>
          )}

          {/* Up for a vote: send it round before it's confirmed (beta round 3). */}
          {canShare && !confirmed && (
            <div class="party-actions">
              <a class="btn whatsapp" style={{ gridColumn: '1 / -1' }} href={whatsapp} target="_blank" rel="noopener noreferrer"><WhatsAppLogo /> Share to WhatsApp</a>
            </div>
          )}
          <p class="small muted">Suggested by {organiser ? organiser.displayName : 'someone who has left'}.
            {/* Report it privately (Apple's rule for apps where people share things, beta round 5). */}
            {party.createdBy !== me && <>{' '}<button class="link-btn small" onClick={() => setReporting(true)}><Icon name="flag" size={14} /> Report this party</button></>}</p>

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
      {reporting && <FeedbackSheet about={{ calId, partyId, uid: party.createdBy }} onClose={() => setReporting(false)} />}
    </div>
  );
}

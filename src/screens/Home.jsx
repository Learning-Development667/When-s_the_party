import { useEffect, useState } from 'preact/hooks';
import { Icon } from '../ui/icons.jsx';
import { Avatar, Empty, Sheet, toast, useAction } from '../ui/kit.jsx';
import { user, profile, myPhoto } from '../store/session.js';
import { calendars, myCalendarIds } from '../store/calendars.js';
import { createCalendar, ownedSlots, MAX_OWNED } from '../store/calendarOps.js';
import { joinPathFromInput } from '../lib/links.js';
import { backgroundCss, loadBuiltins } from '../lib/backgrounds.js';
import { navigate } from '../router.js';
import { countdownParts, fmtDay, fmtTime, phoneOffUkTime, todayYmd, ukRelativeDay, ukTodayYmd } from '../lib/dates.js';
import { haptic, plural } from '../lib/util.js';
import { FeedbackButton, FeedbackSheet } from '../ui/feedback.jsx';
import { AppFooter } from '../ui/footer.jsx';
import { myInvites, acceptInvite, declineInvite } from '../store/directInvites.js';
import { collection, doc, getCountFromServer, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase.js';
import { hasAnyDates } from '../lib/scoring.js';
import { nextPartyFor, openForVotes, votesWaiting } from '../lib/parties.js';
import { useUkToday } from '../lib/useToday.js';
import { isMine, orderGroups, startSteps } from '../lib/homeGroups.js';
import { QUEUED, savedText } from '../lib/settle.js';
import { inviteSender } from '../lib/inviteCheck.js';
import { hiddenParty, hiddenUids, partyTitle } from '../lib/hiddenList.js';
import { nextPartyLabel } from '../lib/srLabels.js';

function Countdown({ next }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30000); return () => clearInterval(t); }, []);
  // With no party booked, "What's next" says what to do instead.
  if (!next) return null;
  const { party, cal, start } = next;
  const c = countdownParts(start);
  const title = partyTitle(party, hiddenUids.value);
  const day = fmtDay(party.date, { weekday: 'long', month: 'long' });
  const time = party.time ? `${fmtTime(party.time)}${phoneOffUkTime(start) ? ' UK time' : ''}` : '';
  // Its name carries the group, date and time too, not just the title (beta round 5).
  const label = nextPartyLabel({ group: cal.data.name, title, day, time, when: ukRelativeDay(party.date, ukTodayYmd()), now: c.done });
  return (
    <a class="countdown" href={`/c/${cal.id}/party/${party.id}`} aria-label={label}>
      <span class="kicker">Next party · {cal.data.name}</span>
      {/* From someone I've hidden: folded away (beta round 5). */}
      <h2>{title}</h2>
      <span>{day}{time ? ` at ${time}` : ''}</span>
      {c.done ? <strong>It's party time!</strong> : (
        <div class="count-units" aria-hidden="true">
          <div class="count-unit"><b>{c.days}</b><span>{c.days === 1 ? 'day' : 'days'}</span></div>
          <div class="count-unit"><b>{c.hours}</b><span>{c.hours === 1 ? 'hr' : 'hrs'}</span></div>
          <div class="count-unit"><b>{c.minutes}</b><span>{c.minutes === 1 ? 'min' : 'mins'}</span></div>
        </div>
      )}
    </a>
  );
}

function CalCard({ cal, today }) {
  if (cal.status === 'loading' || !cal.data) return <div class="skel" style={{ height: '132px', borderRadius: '22px' }} aria-hidden="true" />;
  const upcoming = (cal.parties || []).filter((p) => p.status === 'confirmed' && p.date >= today)[0];
  const voting = (cal.parties || []).filter((p) => openForVotes(p, today)).length;
  const mine = cal.data.ownerId === user.value.uid;
  return (
    <a class="cal-card" href={`/c/${cal.id}`}>
      <span class="bg" style={{ background: backgroundCss(cal.data.background, cal.bg) }} aria-hidden="true" />
      <span class="shade" aria-hidden="true" />
      <span class="body">
        <h3>{cal.data.name}</h3>
        <span class="meta">
          {upcoming ? <span class="tag pink">Party {upcoming.date === today && today === todayYmd() ? 'today' : fmtDay(upcoming.date, { weekday: 'short', month: 'short' })}</span> : null}
          {voting ? <span class="tag sun">{plural(voting, 'vote')} open</span> : null}
          {mine ? <span class="tag">Yours</span> : null}
          {!upcoming && !voting && !mine ? <span>Tap to open</span> : null}
        </span>
      </span>
    </a>
  );
}

function AddCalendar({ onClose }) {
  const [name, setName] = useState('');
  const [busy, run] = useAction();
  // Calendars I created that still exist (even ones I've since handed on) count towards the safety cap.
  const [owned, setOwned] = useState(() => Object.values(calendars.value).filter((c) => c.data && c.data.ownerId === user.value.uid).length);
  useEffect(() => { ownedSlots().then((used) => setOwned(Object.keys(used).length)).catch(() => {}); }, []);
  const full = owned >= MAX_OWNED;
  const [nameError, setNameError] = useState('');
  const submit = (e) => {
    e.preventDefault();
    if (full) return;
    if (!name.trim()) {
      setNameError('Give your group a name.');
      const el = document.getElementById('cal-name');
      if (el) el.focus();
      return;
    }
    run(async () => {
      const { id, saved } = await createCalendar(name);
      haptic([10, 40, 20]);
      // On a weak signal it's made on this phone and finishes by itself once the signal is back.
      toast(savedText(saved, 'Group created. Now invite your people.', QUEUED.create), { duration: saved === 'queued' ? 6000 : 3800 });
      navigate(`/c/${id}`);
    });
  };
  return (
    <Sheet title="Start a group" onClose={onClose}>
      <form class="stack lg" onSubmit={submit} noValidate>
        <p class="muted">Most people only need their own Get Together. Add another if you run a second group: family, the football lot, the old school gang.</p>
        <div class="field">
          <label for="cal-name">Group name</label>
          <input id="cal-name" class="input" value={name} maxLength={60} placeholder="When's the Party" data-autofocus
            aria-invalid={nameError ? 'true' : undefined} aria-describedby={nameError ? 'cal-name-error' : undefined}
            onInput={(e) => { setName(e.currentTarget.value); if (nameError && e.currentTarget.value.trim()) setNameError(''); }} disabled={full} />
          {nameError && <span class="error-text" id="cal-name-error" role="alert">{nameError}</span>}
        </div>
        {full && <p class="notice warn">You've created {MAX_OWNED} groups that are still going, which is the most one person can run. Delete one to make room.</p>}
        <button class="btn party block" type="submit" disabled={busy || full}><Icon name="plus" size={18} /> Create group</button>
      </form>
    </Sheet>
  );
}

function JoinCalendar({ onClose }) {
  const [text, setText] = useState('');
  const [tried, setTried] = useState(false);
  // Keeps the link's own hints (who sent it, which group) so the join page can say so.
  const path = joinPathFromInput(text);
  // Says what's wrong as soon as something that isn't a link is pasted, or when Continue is tapped with nothing in the box.
  const linkError = path ? '' : text ? 'That doesn\'t look like an invite link.' : tried ? 'Paste the invite link first.' : '';
  const submit = (e) => {
    e.preventDefault();
    if (!path) {
      setTried(true);
      const el = document.getElementById('join-link');
      if (el) el.focus();
      return;
    }
    onClose();
    navigate(path);
  };
  return (
    <Sheet title="Join a group" onClose={onClose}>
      <form class="stack lg" onSubmit={submit} noValidate>
        <p class="muted">Paste the invite link a friend sent you. Got a QR code instead? Point your phone's camera at it and tap the link that appears.</p>
        <div class="field">
          <label for="join-link">Invite link</label>
          <input id="join-link" class="input" value={text} placeholder="Paste the link here" autoCapitalize="none" autoCorrect="off" spellcheck={false} data-autofocus
            aria-invalid={linkError ? 'true' : undefined} aria-describedby={linkError ? 'join-link-error' : undefined}
            onInput={(e) => setText(e.currentTarget.value)} />
          {linkError && <span class="error-text" id="join-link-error" role="alert">{linkError}</span>}
        </div>
        <button class="btn primary block" type="submit">Continue</button>
      </form>
    </Sheet>
  );
}

/** A little calendar page with marked days, in the brand colours. */
function MyDatesArt() {
  const M = '#22E1A5'; const P = '#FF3D8B'; const S = '#FFC531'; const L = '#EDE6FA';
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Each day: its colour, the colour it changes to, and when (seconds), so they change one at a time.
  const days = [[L, M, 0.4], [M, P, 3.1], [M, S, 6.2], [P, M, 1.6], [M, P, 8.4], [P, M, 4.5], [M, M, 0], [M, P, 9.9], [S, M, 2.4], [M, L, 7.3], [P, M, 5.4], [M, S, 10.8]];
  return (
    <svg class="md-icon" viewBox="0 0 56 56" aria-hidden="true">
      <defs>
        <linearGradient id="mdHead" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7B2FF7" /><stop offset="1" stop-color="#4361EE" /></linearGradient>
        <linearGradient id="mdSplit" x1="0" y1="0" x2="1" y2="1"><stop offset=".5" stop-color={M} /><stop offset=".5" stop-color={P} /></linearGradient>
      </defs>
      <rect x="2" y="4" width="52" height="50" rx="14" fill="#fff" />
      <path d="M2 18V18a14 14 0 0 1 14-14h24a14 14 0 0 1 14 14v0H2z" fill="url(#mdHead)" />
      <rect x="15" y="1" width="4" height="9" rx="2" fill="#FFC531" />
      <rect x="37" y="1" width="4" height="9" rx="2" fill="#FFC531" />
      {days.map(([c0, c1, d], i) => {
        const x = 8 + (i % 4) * 10.5; const y = 22 + Math.floor(i / 4) * 10.5;
        if (i === 6) return <rect key={i} x={x} y={y} width="8" height="8" rx="2.5" fill="url(#mdSplit)" />;
        return (
          <rect key={i} x={x} y={y} width="8" height="8" rx="2.5" fill={c0}>
            {/* Each day changes colour and back in turn, as if being marked, for about a minute, then rests. */}
            {!still && <animate attributeName="fill" values={`${c0};${c0};${c1};${c1};${c0}`} keyTimes="0;0.38;0.46;0.86;1" dur="13s" begin={`${d}s`} repeatCount="4" />}
          </rect>
        );
      })}
    </svg>
  );
}

/**
 * "What's next": the one thing to do now, and three steps that tick themselves off
 * (add your dates, invite your group, pick a date). Disappears when there's nothing to do.
 */
const COUNTS_KEY = 'gt.memberCounts';
/**
 * How many people are in each of my groups: { ready, counts }. Remembered on this
 * device, so Home opens in the right order straight away and then checks.
 */
function useMemberCounts(list, { me, homeCalId }) {
  const ids = list.map((c) => c.id).join(',');
  const [state, setState] = useState(() => {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(COUNTS_KEY) || '{}') || {}; } catch { saved = {}; }
    return { ready: list.length > 0 && list.every((c) => typeof saved[c.id] === 'number'), counts: saved };
  });
  const keep = (counts) => { try { localStorage.setItem(COUNTS_KEY, JSON.stringify(counts)); } catch { /* ignore */ } };
  // Counted again whenever the app comes back to the front, so a friend who joined while the
  // phone was in a pocket shows straight away (beta round 5).
  const [round, setRound] = useState(0);
  useEffect(() => {
    const back = () => { if (document.visibilityState === 'visible') setRound((n) => n + 1); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, []);
  useEffect(() => {
    let gone = false;
    Promise.all(list.map((c) => getCountFromServer(collection(db, 'calendars', c.id, 'members'))
      .then((r) => [c.id, r.data().count]).catch(() => [c.id, state.counts[c.id] || 0])))
      .then((rows) => {
        if (gone) return;
        const counts = Object.fromEntries(rows);
        keep(counts);
        setState({ ready: true, counts });
      });
    return () => { gone = true; };
  }, [ids, round]);
  // My own groups that are still just me are watched live while Home is open (a group of one is
  // a tiny read), so "Invite your group" ticks itself off the moment a friend joins, without
  // leaving Home (beta round 5). A group stops being watched once someone else is in it.
  const solo = list.filter((c) => isMine(c, { me, homeCalId }) && state.ready && (state.counts[c.id] || 0) <= 1).map((c) => c.id).join(',');
  useEffect(() => {
    if (!solo) return undefined;
    const stops = solo.split(',').map((id) => onSnapshot(collection(db, 'calendars', id, 'members'), (snap) => {
      if (snap.metadata.fromCache) return;
      setState((was) => {
        if (was.counts[id] === snap.size) return was;
        const counts = { ...was.counts, [id]: snap.size };
        keep(counts);
        return { ...was, counts };
      });
    }, () => { /* left the group, or no signal: the count above stands */ }));
    return () => stops.forEach((stop) => stop());
  }, [solo]);
  return state;
}

function WhatsNext({ homeCal, list, today, counts, countsReady }) {
  const me = user.value.uid;
  const homeCalId = (profile.value || {}).homeCalId;
  const [dates, setDates] = useState(undefined); // undefined = loading
  useEffect(() => onSnapshot(doc(db, 'users', me, 'private', 'availability'),
    (snap) => setDates(hasAnyDates(snap.exists() ? snap.data() : null)), () => setDates(false)), [me]);
  // Wait for the counts too, so "Invite your group" doesn't flash up for someone who joined.
  if (dates === undefined || !countsReady) return null;

  // The group that matters most: the one with the most people in it (my own if it's a tie).
  const busiest = list.reduce((best, c) => ((counts[c.id] || 0) > (counts[best && best.id] || 0) ? c : best), homeCal || list[0]);
  const parties = list.flatMap((c) => (c.parties || []).map((party) => ({ party, cal: c })));
  // The vote that closes soonest, not whichever group comes first (beta round 4).
  const waiting = votesWaiting(parties, me, today);
  const toVote = waiting[0];
  const steps = startSteps(list, { me, homeCalId, counts, hasDates: dates, hasParty: parties.some(({ party }) => party.date >= today) });
  const next = steps.find((s) => !s.done);
  if (!toVote && !next) return null;

  let title; let text; let action; let go;
  if (toVote) {
    title = hiddenParty(toVote.party, hiddenUids.value) ? 'Vote on a party' : `Vote on ${toVote.party.title}`; text = `${fmtDay(toVote.party.date, { weekday: 'long', month: 'long' })}, in ${toVote.cal.data ? toVote.cal.data.name : 'your group'}. Can you make it?${waiting.length > 1 ? ` (${waiting.length - 1} more vote${waiting.length > 2 ? 's' : ''} waiting after this.)` : ''}`;
    action = 'Vote now'; go = () => navigate(`/c/${toVote.cal.id}/party/${toVote.party.id}`);
  } else if (next.key === 'dates') {
    title = 'Add your dates'; text = 'Mark the days you can\'t do. It takes a minute, and every group you\'re in uses it.';
    action = 'Add my dates'; go = () => navigate('/me');
  } else if (next.key === 'invite') {
    title = 'Invite your group'; text = 'Send a link on WhatsApp or by text. They tap it and join.';
    action = 'Invite people'; go = () => busiest && navigate(`/c/${busiest.id}?invite=1`);
  } else {
    title = 'Pick a date'; text = 'See the best days for everyone, then suggest a party.';
    action = 'See best dates'; go = () => busiest && navigate(`/c/${busiest.id}`);
  }
  return (
    <section class="whats-next" aria-labelledby="wn-title">
      <span class="kicker">What's next</span>
      <h2 id="wn-title">{title}</h2>
      <p>{text}</p>
      <button class="wn-btn" onClick={() => { haptic(8); go(); }}>{action} <Icon name="chevR" size={18} /></button>
      <ol class="wn-steps" aria-label="Getting started">
        {steps.map((st, i) => (
          <li key={st.key} class={st.done ? 'done' : ''}>
            <span class="dot" aria-hidden="true">{st.done ? <Icon name="check" size={14} /> : i + 1}</span>
            {st.label}{st.done ? <span class="sr-only"> (done)</span> : ''}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function Home() {
  const p = profile.value || {};
  const me = user.value.uid;
  // Everything Home shows about parties goes by the UK date (parties are UK events).
  const today = useUkToday();
  // ?join=1 (from a party link for a group you're not in yet) opens "Join a group" straight away.
  const [sheet, setSheet] = useState(() => (new URLSearchParams(location.search).get('join') ? 'join' : null));
  useEffect(() => {
    loadBuiltins(); window.scrollTo(0, 0);
    // Tidy the address so a reload doesn't open the sheet again.
    if (new URLSearchParams(location.search).has('join')) history.replaceState(history.state, '', '/');
  }, []);
  const ids = myCalendarIds();
  const all = calendars.value;
  const list = ids.map((id) => all[id]).filter((c) => c && c.status !== 'gone');
  const { ready: countsReady, counts } = useMemberCounts(list, { me, homeCalId: p.homeCalId });
  const mine = list.filter((c) => isMine(c, { me, homeCalId: p.homeCalId }));
  // Mine first (my own Get Together at the top), then the ones I've been invited to,
  // then any of mine that are still just me (so a friend who joined sees that group first).
  const groups = orderGroups(list, { me, homeCalId: p.homeCalId, counts });
  const makingMine = !p.homeCalId && mine.length === 0;
  // No groups at all: the empty card offers Start a group, so the row under it only offers Join.
  const noGroups = !makingMine && groups.length === 0;
  const first = (p.displayName || '').split(' ')[0];

  return (
    <div class="screen">
      <header class="home-head">
        <img class="wm wm-light" src="/brand/logo/wordmark-on-light.svg" alt="The Get Together" width="98" height="46" />
        <img class="wm wm-dark" src="/brand/logo/wordmark-on-dark.svg" alt="The Get Together" width="98" height="46" />
        <span class="grow" />
        {/* Your photo opens Settings: the small gear says so for people who don't guess it. */}
        <button class="avatar-btn" aria-label="Settings" onClick={() => navigate('/settings')}>
          <Avatar name={p.displayName} uid={me} photo={myPhoto.value} size={44} />
          <span class="avatar-gear" aria-hidden="true"><Icon name="settings" size={12} /></span>
        </button>
      </header>
      <main id="main" class="page">
        <h1 class="sr-only">Home</h1>
        <p class="muted" style={{ margin: '4px 4px 12px' }}>Hello{first ? `, ${first}` : ''}. Ready to get everyone together?</p>
        <Invitations />
        <WhatsNext homeCal={mine.find((c) => c.id === p.homeCalId) || mine[0]} list={list} today={today} counts={counts} countsReady={countsReady} />
        <a class="mydates-card" href="/me" onClick={(e) => { e.preventDefault(); navigate('/me'); }}>
          <MyDatesArt />
          <span class="md-text"><strong>My dates</strong><span>Mark when you can and can't. Every group you're in uses it.</span></span>
          <Icon name="chevR" size={20} />
        </a>
        {/* The next confirmed party I haven't said I can't make (src/lib/parties.js). */}
        <Countdown next={nextPartyFor(Object.values(all), me)} />

        <h2 class="section-title">My groups {list.length > 1 && <span class="count">{list.length}</span>}</h2>
        {makingMine && <div class="skel" style={{ height: '132px', borderRadius: '22px' }} role="status" aria-label="Setting up your group" />}
        {groups.length > 0 && <div class="cal-list">{groups.map((cal) => <CalCard key={cal.id} cal={cal} today={today} />)}</div>}
        {noGroups && (
          <div class="card">
            <Empty icon="calendar" title="No groups yet"
              action={<button class="btn primary" onClick={() => setSheet('add')}><Icon name="plus" size={18} /> Start a group</button>}>
              Start a group and invite your people, or tap an invite link a friend sent you.
            </Empty>
          </div>
        )}
        <div class="row" style={{ gap: '10px', marginTop: '12px' }}>
          {!noGroups && <button class="btn outline grow" onClick={() => setSheet('add')}><Icon name="plus" size={18} /> Start a group</button>}
          <button class="btn outline grow" onClick={() => setSheet('join')}><Icon name="link" size={18} /> Join a group</button>
        </div>
        <FeedbackButton onClick={() => setSheet('feedback')} />
        <AppFooter />
      </main>
      {sheet === 'feedback' && <FeedbackSheet onClose={() => setSheet(null)} />}
      {sheet === 'add' && <AddCalendar onClose={() => setSheet(null)} />}
      {sheet === 'join' && <JoinCalendar onClose={() => setSheet(null)} />}
    </div>
  );
}

/** Invites from people in the app, waiting for me: join with one tap. */
function Invitations() {
  const list = myInvites.value;
  const [busy, run] = useAction();
  if (!list.length) return null;
  const join = (inv) => run(async () => {
    const { calId, saved } = await acceptInvite(inv);
    haptic([10, 30, 10]);
    toast(savedText(saved, `You've joined ${inv.calName}.`, QUEUED.join), { duration: saved === 'queued' ? 6000 : 3800 });
    navigate(`/c/${calId}`);
  }, (err) => toast((err && err.userMessage) || 'That didn\'t work. Please try again.', { bad: true }));
  const no = (inv) => run(async () => { await declineInvite(inv); toast('Invite declined.'); });
  return (
    <section class="invitations" aria-label="Invitations">
      {list.map((inv) => {
        // Who sent it, as they appear in a group I'm already in with them, never just the name
        // they put on the invite (beta round 4).
        const from = inviteSender(inv, inv.known);
        return (
        <div key={inv.id} class="invitation" role="group" aria-label={`Invite to ${inv.calName}`}>
          {/* The group's real name and who started it, from its own invite (what Join joins). */}
          <p>{from.who} invited you to join<strong>{inv.calName}</strong>
            {inv.ownerName && <span class="invitation-owner">Started by {inv.ownerName}</span>}
            {from.note && <span class="invitation-owner">{from.note}</span>}</p>
          <div class="row">
            <button class="btn join grow" disabled={busy} onClick={() => join(inv)}><Icon name="party" size={18} /> Join</button>
            <button class="btn no" disabled={busy} onClick={() => no(inv)}>No thanks</button>
          </div>
        </div>
        );
      })}
    </section>
  );
}

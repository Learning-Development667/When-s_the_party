import { useEffect, useState } from 'preact/hooks';
import { Icon } from '../ui/icons.jsx';
import { Avatar, Empty, Sheet, toast, useAction } from '../ui/kit.jsx';
import { user, profile, myPhoto } from '../store/session.js';
import { calendars, myCalendarIds } from '../store/calendars.js';
import { createCalendar, ownedSlots, tokenFromInput, MAX_OWNED } from '../store/calendarOps.js';
import { backgroundCss, loadBuiltins } from '../lib/backgrounds.js';
import { navigate } from '../router.js';
import { countdownParts, fmtDay, fmtTime, partyMoment, relativeDay } from '../lib/dates.js';
import { haptic, plural } from '../lib/util.js';

/** The next confirmed party across all my calendars. */
function nextParty(all) {
  const now = Date.now();
  let best = null;
  for (const cal of Object.values(all)) {
    if (cal.status !== 'ok') continue;
    for (const p of cal.parties || []) {
      if (p.status !== 'confirmed') continue;
      // A party with no time counts until the end of its day.
      const when = p.time ? partyMoment(p.date, p.time).getTime() : partyMoment(p.date, '23:59').getTime();
      if (when < now) continue;
      if (!best || when < best.when) best = { when, party: p, cal, start: partyMoment(p.date, p.time || '00:00').getTime() };
    }
  }
  return best;
}

function Countdown({ next }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  if (!next) {
    return (
      <div class="countdown quiet">
        <span class="kicker">Next party</span>
        <h2>Nothing in the diary yet</h2>
        <p class="muted">Open a calendar, find a date that glows and nominate a party.</p>
      </div>
    );
  }
  const { party, cal, start } = next;
  const c = countdownParts(start);
  return (
    <a class="countdown" href={`/c/${cal.id}/party/${party.id}`} aria-label={`Next party: ${party.title}, ${relativeDay(party.date)}`}>
      <span class="kicker">Next party · {cal.data.name}</span>
      <h2>{party.title}</h2>
      <span>{fmtDay(party.date, { weekday: 'long', month: 'long' })}{party.time ? ` at ${fmtTime(party.time)}` : ''}</span>
      {c.done ? <strong>It's party time!</strong> : (
        <div class="count-units" aria-hidden="true">
          <div class="count-unit"><b>{c.days}</b><span>{c.days === 1 ? 'day' : 'days'}</span></div>
          <div class="count-unit"><b>{c.hours}</b><span>hrs</span></div>
          <div class="count-unit"><b>{c.minutes}</b><span>min</span></div>
          <div class="count-unit"><b>{c.seconds}</b><span>sec</span></div>
        </div>
      )}
    </a>
  );
}

function CalCard({ cal }) {
  if (cal.status === 'loading' || !cal.data) return <div class="skel" style={{ height: '132px', borderRadius: '22px' }} aria-hidden="true" />;
  const upcoming = (cal.parties || []).filter((p) => p.status === 'confirmed')[0];
  const voting = (cal.parties || []).filter((p) => p.status === 'proposed').length;
  const mine = cal.data.ownerId === user.value.uid;
  return (
    <a class="cal-card" href={`/c/${cal.id}`}>
      <span class="bg" style={{ background: backgroundCss(cal.data.background, cal.bg) }} aria-hidden="true" />
      <span class="shade" aria-hidden="true" />
      <span class="body">
        <h3>{cal.data.name}</h3>
        <span class="meta">
          {upcoming ? <span class="tag pink">Party {relativeDay(upcoming.date)}</span> : null}
          {voting ? <span class="tag sun">{plural(voting, 'vote')} open</span> : null}
          {mine ? <span>You're the owner</span> : null}
          {!upcoming && !voting && !mine ? <span>Tap to open</span> : null}
        </span>
      </span>
    </a>
  );
}

function AddCalendar({ onClose }) {
  const [name, setName] = useState('');
  const [busy, run] = useAction();
  // Calendars I created that still exist (even ones I've since handed on) count towards my three.
  const [owned, setOwned] = useState(() => Object.values(calendars.value).filter((c) => c.data && c.data.ownerId === user.value.uid).length);
  useEffect(() => { ownedSlots().then((used) => setOwned(Object.keys(used).length)).catch(() => {}); }, []);
  const full = owned >= MAX_OWNED;
  const submit = (e) => {
    e.preventDefault();
    run(async () => {
      const id = await createCalendar(name);
      haptic([10, 40, 20]);
      toast('Calendar created. Now invite your people.');
      navigate(`/c/${id}`);
    });
  };
  return (
    <Sheet title="Add a calendar" onClose={onClose}>
      <form class="stack lg" onSubmit={submit}>
        <p class="muted">A calendar is a group of people finding dates together: family, the football lot, the old school gang.</p>
        <div class="field">
          <label for="cal-name">Calendar name</label>
          <input id="cal-name" class="input" value={name} maxLength={60} placeholder="When's the Party" data-autofocus
            onInput={(e) => setName(e.currentTarget.value)} disabled={full} />
          <span class="hint">You've created {owned} of your {MAX_OWNED} calendars. You can join as many as you like.</span>
        </div>
        {full && <p class="notice warn">You've created {MAX_OWNED} calendars that are still going. Delete one to make room.</p>}
        <button class="btn party block" type="submit" disabled={busy || full || !name.trim()}><Icon name="plus" size={18} /> Create calendar</button>
      </form>
    </Sheet>
  );
}

function JoinCalendar({ onClose }) {
  const [text, setText] = useState('');
  const token = tokenFromInput(text);
  const submit = (e) => {
    e.preventDefault();
    if (!token) return;
    onClose();
    navigate(`/join/${token}`);
  };
  return (
    <Sheet title="Join a calendar" onClose={onClose}>
      <form class="stack lg" onSubmit={submit}>
        <p class="muted">Paste the invite link a friend sent you. Got a QR code instead? Point your phone's camera at it and tap the link that appears.</p>
        <div class="field">
          <label for="join-link">Invite link</label>
          <input id="join-link" class="input" value={text} placeholder="Paste the link here" autoCapitalize="none" autoCorrect="off" spellcheck={false} data-autofocus
            onInput={(e) => setText(e.currentTarget.value)} />
          {text && !token && <span class="error-text">That doesn't look like an invite link.</span>}
        </div>
        <button class="btn primary block" type="submit" disabled={!token}>Continue</button>
      </form>
    </Sheet>
  );
}

export function Home() {
  const p = profile.value || {};
  const [sheet, setSheet] = useState(null);
  useEffect(() => { loadBuiltins(); }, []);
  const ids = myCalendarIds();
  const all = calendars.value;
  const list = ids.map((id) => all[id]).filter((c) => c && c.status !== 'gone')
    .sort((a, b) => ((a.data && a.data.name) || '').localeCompare((b.data && b.data.name) || ''));
  const first = (p.displayName || '').split(' ')[0];

  return (
    <div class="screen">
      <header class="home-head">
        <img class="wm wm-light" src="/brand/logo/wordmark-on-light.svg" alt="The Get Together" width="98" height="46" />
        <img class="wm wm-dark" src="/brand/logo/wordmark-on-dark.svg" alt="The Get Together" width="98" height="46" />
        <span class="grow" />
        <button class="avatar-btn" aria-label="Settings" onClick={() => navigate('/settings')}>
          <Avatar name={p.displayName} uid={user.value.uid} photo={myPhoto.value} size={44} />
        </button>
      </header>
      <main class="page">
        <h1 class="sr-only">Home</h1>
        <p class="muted" style={{ margin: '4px 4px 12px' }}>Hello{first ? `, ${first}` : ''}. Ready to get everyone together?</p>
        <Countdown next={nextParty(all)} />
        <div class="home-actions">
          <button class="btn primary" onClick={() => setSheet('add')}><Icon name="plus" size={18} /> Add calendar</button>
          <button class="btn outline" onClick={() => setSheet('join')}><Icon name="link" size={18} /> Join calendar</button>
        </div>
        <h2 class="section-title">My calendars {list.length > 0 && <span class="count">{list.length}</span>}</h2>
        {list.length === 0 ? (
          <div class="card">
            <Empty icon="party" title="No calendars yet">Every great party starts with a date. Add a calendar, or join one with an invite link.</Empty>
          </div>
        ) : (
          <div class="cal-list">{list.map((cal) => <CalCard key={cal.id} cal={cal} />)}</div>
        )}
      </main>
      {sheet === 'add' && <AddCalendar onClose={() => setSheet(null)} />}
      {sheet === 'join' && <JoinCalendar onClose={() => setSheet(null)} />}
    </div>
  );
}

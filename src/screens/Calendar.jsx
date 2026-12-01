import { useEffect, useState } from 'preact/hooks';
import { Icon } from '../ui/icons.jsx';
import { Avatar, Empty, Busy } from '../ui/kit.jsx';
import { InviteSheet } from '../ui/invite.jsx';
import { user } from '../store/session.js';
import { calendars, goneName, goneWhy, myCalendarIds, useCalendarDetail } from '../store/calendars.js';
import { backgroundCss, loadBuiltins } from '../lib/backgrounds.js';
import { navigate, back, route } from '../router.js';
import { afterJoin, pendingPath } from '../lib/pending.js';
import { joinPathFromParty } from '../lib/links.js';
import { PeopleTab } from './PeopleTab.jsx';
import { DatesTab } from './DatesTab.jsx';
import { PartiesTab, NominateSheet } from './PartiesTab.jsx';
import { CalendarSettings } from './CalendarSettings.jsx';
import { needsMyVote } from '../lib/parties.js';
import { useUkToday } from '../lib/useToday.js';
import { useStickyArea } from '../lib/useSticky.js';

const TABS = [['dates', 'Dates', 'calendar'], ['parties', 'Parties', 'party'], ['people', 'People', 'users']];
const tabKey = (calId) => `gt.tab.${calId}`;

export function CalendarScreen({ calId }) {
  const entry = calendars.value[calId];
  const detail = useCalendarDetail(calId);
  const [tab, setTabState] = useState(() => {
    // A link can open a tab directly: /c/ID?tab=parties
    const asked = new URLSearchParams(location.search).get('tab');
    if (['dates', 'parties', 'people'].includes(asked)) return asked;
    try { return sessionStorage.getItem(tabKey(calId)) || 'dates'; } catch { return 'dates'; }
  });
  // ?invite=1 (from "What's next") opens the invite panel straight away, and ?settings=1 (from
  // "handed to you, rename it") the group's settings.
  // Parties waiting for my vote, shown as a badge on the Parties tab (UK date: parties are UK events).
  const today = useUkToday();
  const toVote = ((entry && entry.parties) || []).filter((p) => needsMyVote(p, user.value.uid, today)).length;
  const [sheet, setSheet] = useState(() => {
    const asked = new URLSearchParams(location.search);
    return asked.get('invite') ? 'invite' : asked.get('settings') ? 'settings' : null;
  });
  const [nominate, setNominate] = useState(undefined); // undefined = closed, null = no date chosen, or a date
  useEffect(() => { loadBuiltins(); }, []);
  useStickyArea(`${tab}|${!!(entry && entry.data)}`);
  const setTab = (t) => { setTabState(t); try { sessionStorage.setItem(tabKey(calId), t); } catch { /* ignore */ } };

  if (!myCalendarIds().includes(calId) || (entry && entry.status === 'gone')) {
    return <NotInGroup calId={calId} />;
  }
  if (!entry || !entry.data) return <div class="screen"><Busy label="Opening group" /></div>;

  const cal = entry.data;
  const members = detail.members.value || [];
  const me = members.find((m) => m.uid === user.value.uid);
  const isAdmin = !!me && me.role === 'admin';
  const photos = detail.photos.value;

  // The same words are shown and spoken (WCAG 2.5.3, label in name).
  const peopleText = members.length === 1 ? 'Just you so far' : `${members.length} people`;
  return (
    <div class="screen">
      <header class="cal-hero" style={{ background: backgroundCss(cal.background, entry.bg) }}>
        <div class="cal-hero-shade" aria-hidden="true" />
        <div class="cal-hero-bar">
          <button class="icon-btn on-image" aria-label="Back to home" onClick={() => back('/')}><Icon name="back" /></button>
          <span class="grow" />
          <button class="pill-btn on-image" onClick={() => setSheet('invite')}><Icon name="plus" size={18} /> Invite</button>
          <button class="icon-btn on-image" aria-label="Group settings" onClick={() => setSheet('settings')}><Icon name="settings" /></button>
        </div>
        <div class="cal-hero-body">
          <h1>{cal.name}</h1>
          <button class="cal-hero-people" onClick={() => setTab('people')} aria-label={`${peopleText}. Show people`}>
            <span class="avatar-stack">
              {members.slice(0, 6).map((m) => <Avatar key={m.uid} name={m.displayName} uid={m.uid} photo={photos[m.uid]} size={30} />)}
            </span>
            <span>{peopleText}</span>
          </button>
        </div>
      </header>
      <nav class="cal-tabs" data-sticky="tabs" aria-label="Group sections">
        <div class="seg" role="tablist" aria-label="Group" onKeyDown={(e) => {
          // Standard tab keys: Left and Right move between tabs, Home and End jump to the ends.
          const ids = TABS.map(([id]) => id); const i = ids.indexOf(tab);
          const to = e.key === 'ArrowRight' ? (i + 1) % ids.length : e.key === 'ArrowLeft' ? (i + ids.length - 1) % ids.length : e.key === 'Home' ? 0 : e.key === 'End' ? ids.length - 1 : -1;
          if (to < 0) return;
          e.preventDefault(); setTab(ids[to]);
          requestAnimationFrame(() => { const el = document.getElementById(`tab-${ids[to]}`); if (el) el.focus(); });
        }}>
          {TABS.map(([id, label, icon]) => (
            <button key={id} role="tab" id={`tab-${id}`} aria-selected={tab === id} tabIndex={tab === id ? 0 : -1} aria-controls="cal-panel" onClick={() => setTab(id)}>
              <Icon name={icon} size={16} /> {label}
              {id === 'parties' && toVote > 0 && <span class="tab-badge" aria-label={`${toVote} waiting for your vote`}>{toVote}</span>}
            </button>
          ))}
        </div>
      </nav>
      {/* The page's main landmark, with the tab panel inside it (a role on <main> would hide the landmark). */}
      <main class="page wide" id="main">
        <div id="cal-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
          {tab === 'dates' && <DatesTab calId={calId} cal={cal} detail={detail} onNominate={(ymd) => setNominate(ymd)} onInvite={() => setSheet('invite')} />}
          {tab === 'parties' && <PartiesTab calId={calId} detail={detail} onNominate={(ymd) => setNominate(ymd)} />}
          {tab === 'people' && <PeopleTab calId={calId} cal={cal} detail={detail} isAdmin={isAdmin} onInvite={() => setSheet('invite')} />}
        </div>
      </main>
      {nominate !== undefined && <NominateSheet calId={calId} detail={detail} initialDate={nominate} onClose={() => setNominate(undefined)} />}
      {sheet === 'invite' && <InviteSheet calId={calId} cal={cal} isAdmin={isAdmin} onClose={() => setSheet(null)} />}
      {sheet === 'settings' && (
        <CalendarSettings calId={calId} cal={cal} customBg={entry.bg} detail={detail} isAdmin={isAdmin}
          onClose={() => setSheet(null)} onInvite={() => setSheet('invite')} />
      )}
    </div>
  );
}

/**
 * A group I can't open: one I was taken out of (by name, when this phone remembers it),
 * or a link to a group I've never been in. Also used by the party page.
 */
export function NotInGroup({ calId, party = false }) {
  const name = goneName(calId);
  // A shared party link carries the group's invite (?j=): go through Join, then on to the party.
  const joinPath = party && !name ? joinPathFromParty(location.search) : null;
  // Join from here and the party opens straight after.
  useEffect(() => {
    if (!party || name) return;
    afterJoin.set(route.value.path);
    if (!joinPath) return;
    // We're on the party link now: it no longer needs reopening after sign in.
    pendingPath.clear();
    navigate(joinPath, { replace: true });
  }, [party, name, joinPath]);
  const home = () => navigate('/', { replace: true });
  if (joinPath) return <div class="screen"><Busy label="Checking your invite" /></div>;
  if (name) {
    const deleted = goneWhy(calId) === 'deleted';
    return (
      <div class="screen"><main class="page" id="main">
        <Empty icon="lock" title={deleted ? `${name} was deleted` : `You're no longer in ${name}`}
          action={<button class="btn primary" onClick={home}>Back to home</button>}>
          {deleted
            ? 'Its owner deleted the group, so it has gone for everyone, along with its dates and parties.'
            : 'An admin removed you, or the group was deleted. If that\'s a mistake, ask them for a new invite link.'}
        </Empty>
      </main></div>
    );
  }
  return (
    <div class="screen"><main class="page" id="main">
      <Empty icon="lock" title={party ? 'This party is in a group you\'re not in yet' : 'You\'re not in this group'}
        action={(
          <div class="stack" style={{ alignItems: 'center' }}>
            <button class="btn primary" onClick={() => navigate('/?join=1', { replace: true })}><Icon name="link" size={18} /> Join a group</button>
            <button class="link-btn" onClick={home}>Back to home</button>
          </div>
        )}>
        {party
          ? 'If the message has a "Join here first" link, go back and tap that. Otherwise ask whoever sent it for the group\'s invite link. You\'ll see the party straight after you join.'
          : 'It may have been deleted, or you need an invite link. Ask a friend in the group to send it, then tap it to join.'}
      </Empty>
    </main></div>
  );
}

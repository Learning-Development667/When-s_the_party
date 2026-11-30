import { useEffect, useState } from 'preact/hooks';
import { Icon } from '../ui/icons.jsx';
import { Avatar, Empty, Busy } from '../ui/kit.jsx';
import { InviteSheet } from '../ui/invite.jsx';
import { user } from '../store/session.js';
import { calendars, myCalendarIds, useCalendarDetail } from '../store/calendars.js';
import { backgroundCss, loadBuiltins } from '../lib/backgrounds.js';
import { navigate, back } from '../router.js';
import { PeopleTab } from './PeopleTab.jsx';
import { DatesTab } from './DatesTab.jsx';
import { PartiesTab, NominateSheet } from './PartiesTab.jsx';
import { CalendarSettings } from './CalendarSettings.jsx';
import { needsMyVote } from '../lib/parties.js';
import { useToday } from '../lib/useToday.js';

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
  // ?invite=1 (from "What's next") opens the invite panel straight away.
  // Parties waiting for my vote, shown as a badge on the Parties tab.
  const today = useToday();
  const toVote = ((entry && entry.parties) || []).filter((p) => needsMyVote(p, user.value.uid, today)).length;
  const [sheet, setSheet] = useState(() => (new URLSearchParams(location.search).get('invite') ? 'invite' : null));
  const [nominate, setNominate] = useState(undefined); // undefined = closed, null = no date chosen, or a date
  useEffect(() => { loadBuiltins(); }, []);
  const setTab = (t) => { setTabState(t); try { sessionStorage.setItem(tabKey(calId), t); } catch { /* ignore */ } };

  if (!myCalendarIds().includes(calId) || (entry && entry.status === 'gone')) {
    return (
      <div class="screen"><main class="page">
        <Empty icon="lock" title="You're not in this calendar"
          action={<button class="btn primary" onClick={() => navigate('/', { replace: true })}>Back to home</button>}>
          It may have been deleted, or you might need a fresh invite link.
        </Empty>
      </main></div>
    );
  }
  if (!entry || !entry.data) return <div class="screen"><Busy label="Opening calendar" /></div>;

  const cal = entry.data;
  const members = detail.members.value || [];
  const me = members.find((m) => m.uid === user.value.uid);
  const isAdmin = !!me && me.role === 'admin';
  const photos = detail.photos.value;

  return (
    <div class="screen">
      <header class="cal-hero" style={{ background: backgroundCss(cal.background, entry.bg) }}>
        <div class="cal-hero-shade" aria-hidden="true" />
        <div class="cal-hero-bar">
          <button class="icon-btn on-image" aria-label="Back to home" onClick={() => back('/')}><Icon name="back" /></button>
          <span class="grow" />
          <button class="pill-btn on-image" onClick={() => setSheet('invite')}><Icon name="plus" size={18} /> Invite</button>
          <button class="icon-btn on-image" aria-label="Calendar settings" onClick={() => setSheet('settings')}><Icon name="settings" /></button>
        </div>
        <div class="cal-hero-body">
          <h1>{cal.name}</h1>
          <button class="cal-hero-people" onClick={() => setTab('people')} aria-label={`${members.length} ${members.length === 1 ? 'member' : 'members'}. Show people`}>
            <span class="avatar-stack">
              {members.slice(0, 6).map((m) => <Avatar key={m.uid} name={m.displayName} uid={m.uid} photo={photos[m.uid]} size={30} />)}
            </span>
            <span>{members.length > 6 ? `+${members.length - 6} more` : members.length === 1 ? 'Just you so far' : `${members.length} people`}</span>
          </button>
        </div>
      </header>
      <nav class="cal-tabs" aria-label="Calendar sections">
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
      <main class="page wide" id="cal-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === 'dates' && <DatesTab calId={calId} cal={cal} detail={detail} onNominate={(ymd) => setNominate(ymd)} onInvite={() => setSheet('invite')} />}
        {tab === 'parties' && <PartiesTab calId={calId} detail={detail} onNominate={(ymd) => setNominate(ymd)} />}
        {tab === 'people' && <PeopleTab calId={calId} cal={cal} detail={detail} isAdmin={isAdmin} onInvite={() => setSheet('invite')} />}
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

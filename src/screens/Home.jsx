import { Icon } from '../ui/icons.jsx';
import { Avatar, Empty } from '../ui/kit.jsx';
import { user, profile, myPhoto } from '../store/session.js';
import { navigate } from '../router.js';

export function Home() {
  const p = profile.value || {};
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
        <h1>Hello{first ? `, ${first}` : ''}</h1>
        <Empty icon="calendar" title="Calendars are on their way">Shared calendars arrive in the next update.</Empty>
      </main>
    </div>
  );
}

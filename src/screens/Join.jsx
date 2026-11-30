import { useEffect, useState } from 'preact/hooks';
import { Icon } from '../ui/icons.jsx';
import { Busy, Empty, toast, useAction } from '../ui/kit.jsx';
import { previewInvite, joinCalendar } from '../store/calendarOps.js';
import { myCalendarIds } from '../store/calendars.js';
import { navigate } from '../router.js';
import { inviteHints } from '../ui/invite.jsx';
import { IPHONE_APP, onAppleWeb } from '../lib/appLinks.js';
import { haptic } from '../lib/util.js';

export function Join({ token, onDone }) {
  const [invite, setInvite] = useState(undefined);
  const [busy, run] = useAction();

  useEffect(() => {
    let alive = true;
    setInvite(undefined);
    previewInvite(token)
      .then((data) => {
        if (!alive) return;
        if (data && myCalendarIds().includes(data.calId)) { onDone(); navigate(`/c/${data.calId}`, { replace: true }); return; }
        setInvite(data);
      })
      .catch(() => { if (alive) setInvite('error'); });
    return () => { alive = false; };
  }, [token]);

  const join = () => run(async () => {
    const calId = await joinCalendar(token);
    onDone();
    haptic([10, 40, 20]);
    toast('You\'re in! Add your busy dates so the group can plan.');
    navigate(`/c/${calId}`, { replace: true });
  });
  const home = () => { onDone(); navigate('/', { replace: true }); };

  return (
    <div class="screen">
      <main class="page" style={{ maxWidth: '520px', paddingTop: 'calc(40px + var(--safe-t))' }}>
        {invite === undefined && <Busy label="Checking your invite" />}
        {invite === 'error' && (
          <Empty icon="link" title="We couldn't check that invite" action={<button class="btn primary" onClick={home}>Back to home</button>}>
            {typeof navigator !== 'undefined' && navigator.onLine === false
              ? 'You seem to be offline. Try the link again when you\'re connected.'
              : 'That link doesn\'t look quite right. Ask your friend to send it again, or copy the whole link.'}
          </Empty>
        )}
        {invite === null && (
          <Empty icon="link" title="This invite has expired" action={<button class="btn primary" onClick={home}>Back to home</button>}>
            The link was reset or the calendar has gone. Ask your friend to send a new one.
          </Empty>
        )}
        {invite && invite !== 'error' && (
          <div class="card stack lg center" style={{ padding: '28px 20px' }}>
            <div class="empty" style={{ padding: 0 }}>
              <div class="art" aria-hidden="true"><Icon name="party" size={44} /></div>
              <span class="tag purple">You're invited</span>
              <h1>{invite.calName}</h1>
              <p>{inviteHints().by ? `${inviteHints().by} invited you. ` : ''}Join to share when you're free and help pick the date.</p>
            </div>
            <p class="notice small" style={{ textAlign: 'left' }}>
              Members will see your name, photo, birthday (day and month) and which days you're busy. They never see why.
            </p>
            <button class="btn party block" onClick={join} disabled={busy}>Join the group</button>
            {onAppleWeb() && <a class="btn outline block" href={IPHONE_APP} target="_blank" rel="noopener"><Icon name="download" size={18} /> Get the iPhone app</a>}
            <button class="link-btn" onClick={home}>Not now</button>
          </div>
        )}
      </main>
    </div>
  );
}

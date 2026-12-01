import { useEffect, useState } from 'preact/hooks';
import { Icon } from '../ui/icons.jsx';
import { Avatar, Busy, Empty, confirmDialog, toast, useAction } from '../ui/kit.jsx';
import { myPhoto, okToSignOut, profile, signOut, unsentChanges, user } from '../store/session.js';
import { previewInvite, joinCalendar } from '../store/calendarOps.js';
import { myCalendarIds } from '../store/calendars.js';
import { navigate } from '../router.js';
import { inviteHints } from '../ui/invite.jsx';
import { IPHONE_APP, onAppleWeb } from '../lib/appLinks.js';
import { haptic } from '../lib/util.js';
import { firstName, looksLikeInviteToken, switchAccountPath } from '../lib/links.js';
import { afterJoin } from '../lib/pending.js';
import { QUEUED } from '../lib/settle.js';

export function Join({ token, onDone }) {
  const [invite, setInvite] = useState(undefined);
  const [busy, run] = useAction();

  useEffect(() => {
    let alive = true;
    setInvite(undefined);
    // A cut-short or mistyped link "doesn't look right", rather than "has expired".
    if (!looksLikeInviteToken(token)) { setInvite('bad'); return undefined; }
    previewInvite(token)
      .then((data) => {
        if (!alive) return;
        if (data && myCalendarIds().includes(data.calId)) {
          // Already in it. On a shared iPad the link could be someone else's tap, so say whose
          // account this is, with a way to switch (beta round 4). A toast, not a whole page,
          // as it's usually someone opening their own link again.
          const partyPath = afterJoin.peek(data.calId);
          onDone();
          navigate(afterJoin.take(data.calId) || `/c/${data.calId}`, { replace: true });
          signedInAs({ token, invite: data, hints: inviteHints(token), partyPath });
          return;
        }
        setInvite(data);
      })
      .catch(() => { if (alive) setInvite('error'); });
    return () => { alive = false; };
  }, [token]);

  const join = () => run(async () => {
    const { calId, saved } = await joinCalendar(token);
    onDone();
    haptic([10, 40, 20]);
    // Came from a party link? Open that party; otherwise the group.
    const party = afterJoin.take(calId);
    if (saved === 'queued') toast(QUEUED.join, { duration: 6000 });
    else toast(party ? 'You\'re in! Here\'s the party.' : 'You\'re in! Add your busy dates so the group can plan.');
    navigate(party || `/c/${calId}`, { replace: true });
  });
  const home = () => { onDone(); navigate('/', { replace: true }); };
  const hints = inviteHints(token);
  const p = profile.value || {};
  // A shared phone or iPad: say whose account this is, and offer to switch before joining.
  const switchAccount = () => {
    const partyPath = invite && invite.calId ? afterJoin.peek(invite.calId) : '';
    return askToSwitch({ token, invite, hints, partyPath }, (to) => run(() => signOut({ to })));
  };

  return (
    <div class="screen">
      <main id="main" class="page" style={{ maxWidth: '520px', paddingTop: 'calc(40px + var(--safe-t))' }}>
        {invite === undefined && <Busy label="Checking your invite" />}
        {(invite === 'error' || invite === 'bad') && (
          <Empty icon="link" title={invite === 'bad' ? 'That link isn\'t quite right' : 'We couldn\'t check that invite'} action={<button class="btn primary" onClick={home}>Back to home</button>}>
            {invite === 'error' && typeof navigator !== 'undefined' && navigator.onLine === false
              ? 'You seem to be offline. Try the link again when you\'re connected.'
              : 'That link doesn\'t look quite right. Ask your friend to send it again, or copy the whole link.'}
          </Empty>
        )}
        {invite === null && (
          <Empty icon="link" title="This invite has expired" action={<button class="btn primary" onClick={home}>Back to home</button>}>
            The link was reset or the group has gone. Ask your friend to send a new one.
          </Empty>
        )}
        {invite && invite !== 'error' && invite !== 'bad' && (
          <div class="card stack lg center" style={{ padding: '28px 20px' }}>
            <div class="empty" style={{ padding: 0 }}>
              <div class="art" aria-hidden="true"><Icon name="party" size={44} /></div>
              <span class="tag purple">You're invited</span>
              <h1>{invite.calName}</h1>
              {/* Who started the group is checked (it's from the group's own invite). Anything else a
                  link carries is only what whoever shared it typed, so it's never shown as a fact,
                  and a party's name waits until the party itself can be read (beta round 4). */}
              <p>{invite.ownerName ? `${invite.ownerName} started this group. ` : ''}{hints.party
                ? 'Join to see the party and say if you\'re going.'
                : 'Join to share when you\'re free and help pick the date.'}</p>
              {hints.by && <p class="small muted">The link says {hints.by} sent it.</p>}
            </div>
            <p class="notice small" style={{ textAlign: 'left' }}>
              Members will see your name, photo, birthday (day and month) and which days you're busy. They never see why.
            </p>
            <div class="join-as">
              <Avatar name={p.displayName} uid={user.value && user.value.uid} photo={myPhoto.value} size={36} />
              <span>You'll join as <strong>{p.displayName}</strong></span>
            </div>
            <button class="btn party block" onClick={join} disabled={busy}>Join the group</button>
            <button class="link-btn small" onClick={switchAccount} disabled={busy}>Not you? Use a different account</button>
            {onAppleWeb() && <a class="btn outline block" href={IPHONE_APP} target="_blank" rel="noopener"><Icon name="download" size={18} /> Get the iPhone app</a>}
            <button class="link-btn" onClick={home}>Not now</button>
          </div>
        )}
      </main>
    </div>
  );
}

/**
 * "Use a different account?": signs this account out (after checking nothing is still to send)
 * and opens the invite again on the sign in page. leave(to) does the signing out.
 */
async function askToSwitch({ token, invite, hints, partyPath }, leave = (to) => signOut({ to })) {
  const p = profile.value || {};
  const who = firstName(p.displayName) || 'this account';
  const unsent = unsentChanges(); // checked while the question is open (beta round 3)
  const ok = await confirmDialog({
    title: 'Use a different account?', confirmLabel: 'Sign out and switch',
    body: `This signs ${who} out on this device. Then sign in or create your own free account, and this invite opens again.`,
  });
  if (!ok || !(await okToSignOut(unsent))) return;
  const group = (invite && invite.calName) || hints.group;
  const to = switchAccountPath(token, { group, by: hints.by, party: hints.party, partyPath: partyPath || '' });
  await leave(to);
}

/** An invite opened by someone already in the group: whose account this is, and "Not you?". */
function signedInAs(ctx) {
  const name = firstName((profile.value || {}).displayName);
  if (!name) return;
  toast(`You're signed in as ${name}.`, { duration: 8000, action: { label: 'Not you?', run: () => { askToSwitch(ctx).catch(() => {}); } } });
}

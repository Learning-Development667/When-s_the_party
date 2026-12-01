import { useState } from 'preact/hooks';
import { Icon } from '../ui/icons.jsx';
import { Avatar, Sheet, toast, confirmDialog, useAction } from '../ui/kit.jsx';
import { user } from '../store/session.js';
import { setRole, removeMember } from '../store/calendarOps.js';
import { MONTHS } from '../lib/dates.js';
import { hasAnyDates } from '../lib/scoring.js';

export function PeopleTab({ calId, cal, detail, isAdmin, onInvite }) {
  const members = detail.members.value || [];
  const photos = detail.photos.value;
  const availability = detail.availability.value || {};
  const [picked, setPicked] = useState(null);
  const me = user.value.uid;
  const waiting = members.filter((m) => !hasAnyDates(availability[m.uid])).length;

  return (
    <div class="stack">
      <div class="row" style={{ marginTop: '4px' }}>
        <p class="grow muted small">
          {members.length} {members.length === 1 ? 'person' : 'people'}
          {waiting > 0 && detail.availability.value ? ` · ${waiting} still to add dates` : ''}
        </p>
        <button class="btn primary sm" onClick={onInvite}><Icon name="plus" size={16} /> Invite</button>
      </div>
      {detail.members.value === null ? (
        <div class="stack">{[0, 1, 2].map((i) => <div key={i} class="skel" style={{ height: '64px' }} aria-hidden="true" />)}</div>
      ) : (
        <ul class="list">
          {members.map((m) => {
            const noDates = detail.availability.value && !hasAnyDates(availability[m.uid]);
            const canManage = isAdmin && m.uid !== me && m.uid !== cal.ownerId;
            const Row = canManage ? 'button' : 'div';
            return (
              <li key={m.uid}>
                <Row class="list-item" onClick={canManage ? () => setPicked(m) : undefined}
                  aria-haspopup={canManage ? 'dialog' : undefined}>
                  <Avatar name={m.displayName} uid={m.uid} photo={photos[m.uid]} size={44} />
                  <span class="grow">
                    <span class="label truncate" style={{ display: 'block' }}>{m.displayName}{m.uid === me ? ' (you)' : ''}</span>
                    <span class="sub">
                      {noDates ? 'Hasn\'t added any dates yet' : 'Dates added'}
                      {m.birthday ? ` · Birthday ${m.birthday.d} ${MONTHS[m.birthday.m - 1]}` : ''}
                    </span>
                  </span>
                  {m.uid === cal.ownerId ? <span class="tag purple">Owner</span> : m.role === 'admin' ? <span class="tag">Admin</span> : null}
                  {canManage && <><Icon name="more" class="chev" /><span class="sr-only">Manage</span></>}
                </Row>
              </li>
            );
          })}
        </ul>
      )}
      {members.length === 1 && (
        <p class="notice">It's just you so far. Invite your people and the calendar comes alive.</p>
      )}
      {picked && <MemberSheet calId={calId} member={picked} photo={photos[picked.uid]} onInvite={onInvite} onClose={() => setPicked(null)} />}
    </div>
  );
}

function MemberSheet({ calId, member, photo, onInvite, onClose }) {
  const [busy, run] = useAction();
  const admin = member.role === 'admin';
  const toggleAdmin = (close) => run(async () => {
    await setRole(calId, member.uid, admin ? 'member' : 'admin');
    toast(admin ? `${member.displayName} is no longer an admin.` : `${member.displayName} is now an admin.`);
    close();
  });
  const remove = async (close) => {
    const ok = await confirmDialog({
      title: `Remove ${member.displayName}?`, danger: true, confirmLabel: 'Remove',
      body: 'They\'ll lose access to this group and their dates will be taken out. This also makes a new invite link so they can\'t rejoin, so anyone you\'ve invited who hasn\'t joined yet will need the new link (Invite, then share it again).',
    });
    if (!ok) return;
    run(async () => {
      await removeMember(calId, member.uid);
      close();
      // One tap to send the new link to anyone still to join (the old one stopped working).
      toast(`${member.displayName} has been removed. The invite link is new: share it again with anyone still to join.`, {
        duration: 9000, action: onInvite ? { label: 'Share link', run: onInvite } : null,
      });
    });
  };
  return (
    <Sheet title={member.displayName} onClose={onClose}>
      {(close) => (
        <div class="stack">
          <div class="row">
            <Avatar name={member.displayName} uid={member.uid} photo={photo} size={56} />
            <span class="muted">{admin ? 'Admin' : 'Member'}</span>
          </div>
          <div class="list">
            <button class="list-item" disabled={busy} onClick={() => toggleAdmin(close)}>
              <Icon name="shield" /><span class="grow"><span class="label">{admin ? 'Remove as admin' : 'Make admin'}</span>
                <span class="sub" style={{ display: 'block' }}>Admins can remove people, reset the invite link and change the group's name and background.</span></span>
            </button>
            <button class="list-item" disabled={busy} onClick={() => remove(close)} style={{ color: 'var(--danger)' }}>
              <Icon name="trash" /><span class="grow label">Remove from group</span>
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

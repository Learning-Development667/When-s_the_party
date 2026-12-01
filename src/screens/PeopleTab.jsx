import { useState } from 'preact/hooks';
import { Icon } from '../ui/icons.jsx';
import { Avatar, Sheet, toast, confirmDialog, useAction, afterSheetClosed } from '../ui/kit.jsx';
import { FeedbackSheet } from '../ui/feedback.jsx';
import { hidePerson, showPerson } from '../store/hidden.js';
import { adminsToAsk, hiddenUids, isHidden, orList } from '../lib/hiddenList.js';
import { user } from '../store/session.js';
import { setRole, removeMember } from '../store/calendarOps.js';
import { reissueMyInvites } from '../store/directInvites.js';
import { MONTHS } from '../lib/dates.js';
import { withoutDates } from '../lib/scoring.js';
import { useUkToday } from '../lib/useToday.js';
import { RemindLink } from '../ui/remind.jsx';
import { firstName } from '../lib/links.js';
import { QUEUED } from '../lib/settle.js';

export function PeopleTab({ calId, cal, detail, isAdmin, onInvite }) {
  const members = detail.members.value || [];
  const photos = detail.photos.value;
  const availability = detail.availability.value || {};
  const [picked, setPicked] = useState(null);
  const [reporting, setReporting] = useState(null);
  void hiddenUids.value; // re-render when I hide or show someone
  const me = user.value.uid;
  const today = useUkToday();
  // The same count as the Dates tab's "15 of 18 have added dates" (withoutDates), and the
  // people still to add dates come first, with one button to remind them (beta round 3).
  const known = !!detail.availability.value;
  const missing = known ? new Set(withoutDates(members, availability, today).map((m) => m.uid)) : new Set();
  const waiting = missing.size;
  const listed = [...members.filter((m) => missing.has(m.uid)), ...members.filter((m) => !missing.has(m.uid))];
  const others = members.filter((m) => missing.has(m.uid) && m.uid !== me);
  const remindLabel = others.length === 1 ? `Remind ${firstName(others[0].displayName)} to add dates` : `Remind the ${others.length} who haven't added any dates`;

  return (
    <div class="stack">
      <div class="row" style={{ marginTop: '4px' }}>
        <p class="grow muted small">
          {members.length} {members.length === 1 ? 'person' : 'people'}
          {waiting > 0 ? ` · ${waiting} still to add dates` : ''}
        </p>
        <button class="btn primary sm" onClick={onInvite}><Icon name="plus" size={16} /> Invite</button>
      </div>
      {others.length > 0 && (
        <p class="small" style={{ margin: '-4px 2px 0' }}>
          <RemindLink ids={others.map((m) => m.uid)} members={members} me={me} calId={calId} group={cal.name} label={remindLabel} />
        </p>
      )}
      {detail.members.value === null ? (
        <div class="stack">{[0, 1, 2].map((i) => <div key={i} class="skel" style={{ height: '64px' }} aria-hidden="true" />)}</div>
      ) : (
        <ul class="list">
          {listed.map((m) => {
            const noDates = missing.has(m.uid);
            const canManage = isAdmin && m.uid !== me && m.uid !== cal.ownerId;
            // Everyone can open anyone else's sheet, to report or hide them (beta round 5).
            const canOpen = m.uid !== me;
            const Row = canOpen ? 'button' : 'div';
            const hidden = isHidden(m.uid);
            return (
              <li key={m.uid}>
                <Row class="list-item" onClick={canOpen ? () => setPicked(m) : undefined}
                  aria-haspopup={canOpen ? 'dialog' : undefined}>
                  <Avatar name={m.displayName} uid={m.uid} photo={photos[m.uid]} size={44} />
                  <span class="grow">
                    <span class="label truncate" style={{ display: 'block' }}>{m.displayName}{m.uid === me ? ' (you)' : ''}</span>
                    <span class="sub">
                      {noDates ? 'Hasn\'t added any dates yet' : 'Dates added'}
                      {m.birthday ? ` · Birthday ${m.birthday.d} ${MONTHS[m.birthday.m - 1]}` : ''}
                    </span>
                  </span>
                  {hidden && <span class="tag">Hidden</span>}
                  {m.uid === cal.ownerId ? <span class="tag purple">Owner</span> : m.role === 'admin' ? <span class="tag">Admin</span> : null}
                  {canOpen && <><Icon name="more" class="chev" /><span class="sr-only">{canManage ? 'Manage' : 'More'}</span></>}
                </Row>
              </li>
            );
          })}
        </ul>
      )}
      {members.length === 1 && (
        <p class="notice">It's just you so far. Invite your people and the group comes alive.</p>
      )}
      {picked && (
        <MemberSheet calId={calId} member={picked} photo={photos[picked.uid]} onInvite={onInvite} onClose={() => setPicked(null)}
          canManage={isAdmin && picked.uid !== cal.ownerId} askAdmins={adminsToAsk(members, me, picked.uid)}
          onReport={() => afterSheetClosed(() => setReporting(picked))} />
      )}
      {reporting && <FeedbackSheet about={{ calId, uid: reporting.uid, name: reporting.displayName }} onClose={() => setReporting(null)} />}
    </div>
  );
}

function MemberSheet({ calId, member, photo, onInvite, onClose, canManage, askAdmins, onReport }) {
  const [busy, run] = useAction();
  const admin = member.role === 'admin';
  const hidden = isHidden(member.uid);
  const first = firstName(member.displayName) || member.displayName;
  const hide = async (close) => {
    const ok = await confirmDialog({
      title: `Hide ${member.displayName}?`, confirmLabel: 'Hide',
      body: `You won't see ${first}'s photo, and the title and details of parties ${first} suggests are folded away, on all your devices. ${first} can't invite you to groups any more, and isn't told. ${canManage
        ? `${first} stays in this group: to take them out, choose Remove from group.`
        : askAdmins.length ? `${first} stays in this group: to have them taken out, ask ${orList(askAdmins)} (an admin), or report them.` : `${first} stays in this group. You can also report them.`}`,
    });
    if (!ok) return;
    run(async () => {
      const saved = await hidePerson(member.uid);
      close();
      toast(saved === 'queued' ? `${member.displayName} is hidden on this phone, and everywhere once you're back online.` : `${member.displayName} is hidden.`, { duration: 5000 });
    });
  };
  const unhide = (close) => run(async () => {
    await showPerson(member.uid);
    close();
    toast(`${member.displayName} is shown again.`);
  });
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
      const saved = await removeMember(calId, member.uid);
      close();
      // My app invites to people's accounts go again with the new link, in the background (beta round 4).
      if (saved !== 'queued') reissueMyInvites(calId, undefined, { removed: member.uid }).catch(() => {});
      // One tap to send the new link to anyone still to join (the old one stopped working).
      toast(saved === 'queued' ? QUEUED.done : `${member.displayName} has been removed. The invite link is new: share it again with anyone still to join.`, {
        duration: 9000, action: onInvite && saved !== 'queued' ? { label: 'Share link', run: onInvite } : null,
      });
    });
  };
  return (
    <Sheet title={member.displayName} onClose={onClose}>
      {(close) => (
        <div class="stack">
          <div class="row">
            <Avatar name={member.displayName} uid={member.uid} photo={photo} size={56} />
            <span class="muted">{admin ? 'Admin' : 'Member'}{hidden ? ' · Hidden by you' : ''}</span>
          </div>
          {canManage && (
            <div class="list">
              <button class="list-item" disabled={busy} onClick={() => toggleAdmin(close)}>
                <Icon name="shield" /><span class="grow"><span class="label">{admin ? 'Remove as admin' : 'Make admin'}</span>
                  <span class="sub" style={{ display: 'block' }}>Admins can remove people, reset the invite link and change the group's name and background.</span></span>
              </button>
              <button class="list-item" disabled={busy} onClick={() => remove(close)} style={{ color: 'var(--danger)' }}>
                <Icon name="trash" /><span class="grow label">Remove from group</span>
              </button>
            </div>
          )}
          {/* For everyone: report or hide someone (Apple's rule for apps where people share things, beta round 5). */}
          <div class="list" aria-label="Safety">
            <button class="list-item" disabled={busy} onClick={() => { close(); onReport(); }}>
              <Icon name="flag" /><span class="grow"><span class="label">Report {first}</span>
                <span class="sub" style={{ display: 'block' }}>Tell us privately about something offensive, abusive or unsafe.</span></span>
            </button>
            {hidden ? (
              <button class="list-item" disabled={busy} onClick={() => unhide(close)}>
                <Icon name="eye" /><span class="grow"><span class="label">Show {first} again</span>
                  <span class="sub" style={{ display: 'block' }}>Their photo and parties show again, and they can invite you.</span></span>
              </button>
            ) : (
              <button class="list-item" disabled={busy} onClick={() => hide(close)}>
                <Icon name="eyeOff" /><span class="grow"><span class="label">Hide {first}</span>
                  <span class="sub" style={{ display: 'block' }}>Stop seeing their photo and parties, and stop their invites. They aren't told.</span></span>
              </button>
            )}
          </div>
        </div>
      )}
    </Sheet>
  );
}

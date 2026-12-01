import { useEffect, useState } from 'preact/hooks';
import { Icon } from '../ui/icons.jsx';
import { Avatar, Sheet, toast, confirmDialog, useAction } from '../ui/kit.jsx';
import { user } from '../store/session.js';
import { renameCalendar, setBackground, leaveCalendar, deleteCalendar } from '../store/calendarOps.js';
import { GRADIENTS, builtinImages, backgroundCss, loadBuiltins } from '../lib/backgrounds.js';
import { makeBackground, pickImage } from '../lib/images.js';
import { CameraSheet, canUseCamera } from '../ui/camera.jsx';
import { navigate } from '../router.js';
import { haptic } from '../lib/util.js';
import { fieldEdited, followField } from '../lib/twoDevices.js';
import { QUEUED, savedText } from '../lib/settle.js';

/** One background choice. The chosen one has a tick as well as the outline. */
// busy: a choice is saving. Said with aria-disabled, not disabled, so keyboard and switch focus
// stays on the swatch just pressed (beta round 5).
function Swatch({ name, on, busy, onClick, background }) {
  return (
    <button type="button" class="bg-swatch" aria-pressed={on ? 'true' : 'false'} aria-disabled={busy ? 'true' : undefined}
      onClick={() => { if (!busy) onClick(); }} style={{ background }}>
      {on && <span class="bg-tick" aria-hidden="true"><Icon name="check" size={14} /></span>}
      <span class="bg-name">{name}</span>
    </button>
  );
}

export function CalendarSettings({ calId, cal, customBg, detail, isAdmin, onClose, onInvite }) {
  const me = user.value.uid;
  const isOwner = cal.ownerId === me;
  // The name the box opened with. While it hasn't been typed in, the box follows a rename
  // made on another phone, so Save can't quietly put the old name back (beta round 3).
  const [name, setName] = useState(cal.name);
  const [startName, setStartName] = useState(cal.name);
  useEffect(() => {
    const next = followField(name, startName, cal.name);
    if (next) { setName(next.value); setStartName(next.start); }
  }, [cal.name]);
  const nameEdited = fieldEdited(name, startName, cal.name);
  const [choosingOwner, setChoosingOwner] = useState(false);
  const [busy, run] = useAction();
  useEffect(() => { loadBuiltins(); }, []);
  const members = detail.members.value || [];
  const others = members.filter((m) => m.uid !== me);
  const bg = cal.background || {};

  // false, 'saved' (the server has it) or 'queued' (only on this phone so far, beta round 5).
  const [savedName, setSavedName] = useState(false);
  // The confirmation is on the button itself (or right under the box when it's only on this
  // phone): a message at the bottom of the screen hides behind the phone's keyboard.
  const saveName = () => run(async () => {
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    const saved = await renameCalendar(calId, name);
    setStartName(name); // the box now holds the saved name, so it follows renames again
    haptic(10);
    setSavedName(saved === 'queued' ? 'queued' : 'saved');
    setTimeout(() => setSavedName(false), saved === 'queued' ? 7000 : 2500);
  });
  const choose = (background) => run(async () => {
    if (background.type === bg.type && background.id === bg.id) return; // already the background
    haptic(8);
    const saved = await setBackground(calId, background);
    haptic(12);
    toast(savedText(saved, 'Background updated', QUEUED.party), { duration: saved === 'queued' ? 6000 : 3800 });
  });
  const [camera, setCamera] = useState(false);
  const save = (source) => {
    run(async () => {
      let data;
      try { data = await makeBackground(source); }
      catch { toast('That photo couldn\'t be used. Try a different one.', { bad: true }); return; }
      const saved = await setBackground(calId, { type: 'custom', data });
      toast(savedText(saved, 'Background updated', QUEUED.party), { duration: saved === 'queued' ? 6000 : 3800 });
    });
  };
  // The app's own camera where the phone allows it; otherwise the photo picker. Either way the
  // photo is framed (moved and zoomed) before it's used. camera: false, {} or { file }.
  const upload = async () => {
    if (canUseCamera()) { setCamera({}); return; }
    const file = await pickImage();
    if (file) setCamera({ file });
  };

  const leave = async () => {
    if (isOwner && others.length === 0) { remove(true); return; }
    if (isOwner) { setChoosingOwner(true); return; }
    const ok = await confirmDialog({
      title: `Leave ${cal.name}?`, danger: true, confirmLabel: 'Leave',
      body: 'Your dates and votes will be removed from this group. You can rejoin later with an invite link.',
    });
    if (ok) run(async () => { const saved = await leaveCalendar(calId); toast(savedText(saved, `You've left ${cal.name}.`, QUEUED.done), { duration: saved === 'queued' ? 6000 : 3800 }); navigate('/', { replace: true }); });
  };
  const handOver = async (newOwnerId, close) => {
    const who = (detail && detail.members && (detail.members.value || []).find((m) => m.uid === newOwnerId)) || {};
    const ok = await confirmDialog({
      title: `Hand ${cal.name} to ${who.displayName || 'them'}?`, danger: true, confirmLabel: 'Hand over and leave',
      body: `${who.displayName || 'They'} will own the group and you'll leave it. You can only come back with a new invite.`,
    });
    if (ok) doHandOver(newOwnerId, close);
  };
  const doHandOver = (newOwnerId, close) => run(async () => {
    const saved = await leaveCalendar(calId, { newOwnerId });
    close();
    toast(savedText(saved, `You've left ${cal.name}.`, QUEUED.done), { duration: saved === 'queued' ? 6000 : 3800 });
    navigate('/', { replace: true });
  });
  const remove = async (alone = false) => {
    const ok = await confirmDialog({
      title: `Delete ${cal.name}?`, danger: true, confirmLabel: 'Delete for everyone',
      body: alone
        ? 'You\'re the only one here, so leaving deletes the group and everything in it. This can\'t be undone.'
        : 'This deletes the group for everyone, including all dates and parties. This can\'t be undone.',
    });
    if (ok) run(async () => { const saved = await deleteCalendar(calId); toast(savedText(saved, 'Group deleted.', QUEUED.done), { duration: saved === 'queued' ? 6000 : 3800 }); navigate('/', { replace: true }); });
  };

  return (
    <Sheet title="Group settings" onClose={onClose} dirty={() => isAdmin && nameEdited}>
      {camera && <CameraSheet title="Background photo" shape="wide" facing="environment" file={camera.file} onCapture={save} onClose={() => setCamera(false)} />}
      <div class="stack lg">
        {isAdmin ? (
          <div class="field">
            <label for="cs-name">Name</label>
            <div class="row">
              <input id="cs-name" class="input" value={name} maxLength={60} onInput={(e) => setName(e.currentTarget.value)} enterKeyHint="done"
                onKeyDown={(e) => { if (e.key === 'Enter' && nameEdited) { e.preventDefault(); saveName(); } }} />
              <button class={`btn primary${savedName === 'saved' ? ' saved' : ''}`} disabled={savedName !== 'saved' && (busy || !nameEdited)} onClick={saveName} aria-live="polite">{savedName === 'saved' ? <><Icon name="check" size={16} /> Saved</> : 'Save'}</button>
            </div>
            {/* No signal: never the green tick, as nobody else can see the new name yet. */}
            {savedName === 'queued' && <p class="hint" role="status">{QUEUED.party}</p>}
          </div>
        ) : (
          <p class="notice">Only admins can change the name, background and invite link.</p>
        )}

        {isAdmin && (
          <div class="field">
            <span class="label" id="bg-label">Background</span>
            <div class="bg-grid" role="group" aria-labelledby="bg-label">
              {/* A built-in image is only offered once its file is in the app. A group already set to one
                  that hasn't arrived yet still sees it as its (selected) choice, showing the brand gradient. */}
              {builtinImages().filter((b) => b.available || (bg.type === 'builtin' && bg.id === b.id)).map((b) => (
                <Swatch key={b.id} name={b.name} on={bg.type === 'builtin' && bg.id === b.id} busy={busy}
                  onClick={() => choose({ type: 'builtin', id: b.id })} background={backgroundCss({ type: 'builtin', id: b.id })} />
              ))}
              {GRADIENTS.map((g) => (
                <Swatch key={g.id} name={g.name} on={bg.type === 'gradient' && bg.id === g.id} busy={busy}
                  onClick={() => choose({ type: 'gradient', id: g.id })} background={g.css} />
              ))}
              {bg.type === 'custom' && customBg && (
                <Swatch name="Your photo" on background={backgroundCss(bg, customBg)} onClick={() => {}} />
              )}
            </div>
            <div class="row wrap">
              {/* One button: the phone offers Take Photo or the photo library itself, with front and back cameras. */}
              <button class="btn sm" disabled={busy} onClick={upload}><Icon name="camera" size={16} /> {busy ? 'Preparing your photo...' : 'Take or choose a photo'}</button>
              {bg.type === 'custom' && <button class="btn sm" disabled={busy} onClick={() => choose({ type: 'gradient', id: GRADIENTS[0].id })}><Icon name="trash" size={16} /> Remove photo</button>}
            </div>
          </div>
        )}

        <div class="list">
          <button class="list-item" onClick={() => { onClose(); onInvite(); }}>
            <Icon name="qr" /><span class="grow label">Invite link and QR code</span><Icon name="chevR" class="chev" />
          </button>
          <button class="list-item" disabled={busy} onClick={leave}>
            <Icon name="logout" /><span class="grow label">Leave group</span>
          </button>
          {isOwner && (
            <button class="list-item" disabled={busy} onClick={() => remove(false)} style={{ color: 'var(--danger)' }}>
              <Icon name="trash" /><span class="grow label">Delete group</span>
            </button>
          )}
        </div>
      </div>
      {choosingOwner && (
        <Sheet title="Who takes over?" labelledBy="owner-title" onClose={() => setChoosingOwner(false)}>
          {(close) => (
            <div class="stack">
              <p class="muted">You own this group, so someone needs to take over before you leave. They'll become an admin.</p>
              <ul class="list">
                {[...others].sort((a, b) => (a.role === 'admin' ? -1 : 1) - (b.role === 'admin' ? -1 : 1)).map((m) => (
                  <li key={m.uid}>
                    <button class="list-item" disabled={busy} onClick={() => handOver(m.uid, close)}>
                      <Avatar name={m.displayName} uid={m.uid} photo={detail.photos.value[m.uid]} size={40} />
                      <span class="grow label">{m.displayName}</span>
                      {m.role === 'admin' && <span class="tag">Admin</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Sheet>
      )}
    </Sheet>
  );
}

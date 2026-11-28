import { useState } from 'preact/hooks';
import { Icon } from '../ui/icons.jsx';
import { TopBar, Sheet, Avatar, Switch, toast, confirmDialog, useAction } from '../ui/kit.jsx';
import { ProfileForm } from '../ui/profileForm.jsx';
import { user, profile, myPhoto, signOut } from '../store/session.js';
import { applyTheme, currentTheme, updateSettings, DEFAULT_NOTIFY } from '../store/profile.js';
import { pushState, refreshPushState, enablePush, disablePush } from '../store/push.js';
import { useEffect } from 'preact/hooks';
import { VERSION } from '../version.js';

const NOTIFY_TYPES = [
  ['partyNew', 'New party nominated', 'When someone suggests a party'],
  ['voteClosing', 'Vote closing soon', '24 hours before voting closes, if you haven\'t voted'],
  ['partyConfirmed', 'Party confirmed', 'When a party is definitely on'],
  ['birthdays', 'Birthdays', 'A week before a birthday in one of your calendars'],
  ['nudges', 'Gentle nudges', 'If you haven\'t updated your dates for 30 days'],
];

const PUSH_HELP = {
  blocked: 'Notifications are blocked for this app. Allow them in your phone or browser settings, then come back here.',
  'needs-install': 'On iPhone, notifications only work once the app is on your home screen. Open this page in Safari, tap Share, then "Add to Home Screen".',
  unsupported: 'This browser can\'t receive notifications. Try the app on your phone.',
  'not-configured': 'Notifications haven\'t been set up for this app yet.',
};

function Notifications() {
  const p = profile.value || {};
  const notify = { ...DEFAULT_NOTIFY, ...(p.notify || {}) };
  const [busy, run] = useAction();
  const state = pushState.value;
  useEffect(() => { refreshPushState(); }, [p.fcmTokens]);
  const on = state === 'on';
  const toggleDevice = (value) => run(async () => {
    if (value) { await enablePush(); toast('Notifications are on for this device.'); }
    else { await disablePush(); toast('Notifications are off for this device.'); }
  });
  const setType = (key, value) => updateSettings({ notify: { ...notify, [key]: value } }).catch(() => toast('Couldn\'t save that. Try again.', { bad: true }));
  return (
    <section class="settings-group" aria-labelledby="set-notify">
      <h2 id="set-notify">Notifications</h2>
      <div class="list">
        <label class="list-item">
          <Icon name="bell" />
          <span class="grow"><span class="label">Notifications on this device</span>
            <span class="sub" style={{ display: 'block' }}>{on ? 'On' : 'Off'}</span></span>
          <Switch checked={on} disabled={busy || ['blocked', 'needs-install', 'unsupported', 'not-configured'].includes(state)} onChange={toggleDevice} label="Notifications on this device" />
        </label>
        {PUSH_HELP[state] && <p class="list-item small" style={{ display: 'block' }} role="note">{PUSH_HELP[state]}</p>}
        {NOTIFY_TYPES.map(([key, label, hint]) => (
          <label key={key} class="list-item">
            <span class="grow"><span class="label">{label}</span><span class="sub" style={{ display: 'block' }}>{hint}</span></span>
            <Switch checked={notify[key] !== false} onChange={(v) => setType(key, v)} label={label} />
          </label>
        ))}
      </div>
      <p class="tiny muted" style={{ margin: '8px 4px 0' }}>Your choices apply on all your devices. Reminders are sent in batches, so they can take up to 15 minutes to arrive.</p>
    </section>
  );
}

export function Settings() {
  const p = profile.value || {};
  const u = user.value;
  const [editing, setEditing] = useState(false);
  const [theme, setTheme] = useState(currentTheme());

  const chooseTheme = (t) => {
    setTheme(t);
    applyTheme(t);
    updateSettings({ theme: t }).catch(() => {});
  };
  const leave = async () => {
    if (await confirmDialog({ title: 'Sign out?', body: 'You can sign back in at any time.', confirmLabel: 'Sign out' })) await signOut();
  };

  return (
    <div class="screen">
      <TopBar title="Settings" backTo="/" />
      <main class="page">
        <button class="card row" style={{ width: '100%', textAlign: 'left' }} onClick={() => setEditing(true)}>
          <Avatar name={p.displayName} uid={u.uid} photo={myPhoto.value} size={60} />
          <span class="grow">
            <span class="display" style={{ fontSize: '20px', display: 'block' }}>{p.displayName}</span>
            <span class="small muted truncate" style={{ display: 'block' }}>{u.email || 'Signed in'}</span>
          </span>
          <span class="tag">Edit</span>
        </button>

        <Notifications />

        <section class="settings-group" aria-labelledby="set-look">
          <h2 id="set-look">Appearance</h2>
          <div class="card stack">
            <div class="seg" role="group" aria-label="Appearance">
              {[['system', 'Match phone', 'phone'], ['light', 'Light', 'sun'], ['dark', 'Dark', 'moon']].map(([id, label, icon]) => (
                <button key={id} aria-pressed={theme === id} onClick={() => chooseTheme(id)}><Icon name={icon} size={16} /> {label}</button>
              ))}
            </div>
          </div>
        </section>

        <section class="settings-group" aria-labelledby="set-about">
          <h2 id="set-about">About</h2>
          <div class="list">
            <a class="list-item" href="/privacy"><Icon name="lock" /><span class="grow label">Privacy policy</span><Icon name="chevR" class="chev" /></a>
            <button class="list-item" onClick={leave}><Icon name="logout" /><span class="grow label">Sign out</span></button>
          </div>
        </section>
        <p class="version-line">The Get Together v{VERSION}<br />by Mark 1 Apps Ltd</p>
      </main>
      {editing && (
        <Sheet title="Your profile" onClose={() => setEditing(false)}>
          {(close) => <ProfileForm onSaved={() => { toast('Profile saved'); close(); }} />}
        </Sheet>
      )}
    </div>
  );
}

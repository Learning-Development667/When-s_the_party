import { useState } from 'preact/hooks';
import { Icon } from '../ui/icons.jsx';
import { TopBar, Sheet, Avatar, toast, confirmDialog } from '../ui/kit.jsx';
import { ProfileForm } from '../ui/profileForm.jsx';
import { user, profile, myPhoto, signOut } from '../store/session.js';
import { applyTheme, currentTheme, updateSettings } from '../store/profile.js';
import { VERSION } from '../version.js';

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

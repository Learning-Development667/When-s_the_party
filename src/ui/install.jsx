// "Put it on your home screen" instructions, shown on the login screen and in Settings.
import { signal } from '@preact/signals';
import { useState } from 'preact/hooks';
import { Icon } from './icons.jsx';
import { platform } from '../lib/util.js';

/** Android and desktop Chrome hand us an install prompt we can trigger from a button. */
export const installPrompt = signal(null);
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt.value = e; });
window.addEventListener('appinstalled', () => { installPrompt.value = null; });

export function InstallHelp({ compact = false }) {
  const p = platform();
  const [tab, setTab] = useState(p.iOS ? 'iphone' : p.android ? 'android' : 'computer');
  if (p.standalone) {
    return compact ? null : <p class="notice">You're all set: the app is on your home screen.</p>;
  }
  const install = async () => {
    const ev = installPrompt.value;
    if (!ev) return;
    ev.prompt();
    try { await ev.userChoice; } catch { /* ignore */ }
    installPrompt.value = null;
  };
  return (
    <section class="install" aria-labelledby="install-title">
      <h3 id="install-title"><Icon name="phone" size={18} /> Put it on your home screen</h3>
      <p class="small muted">It opens like a real app, full screen and fast.</p>
      <div class="seg" role="tablist" aria-label="Choose your device">
        {[['iphone', 'iPhone'], ['android', 'Android'], ['computer', 'Computer']].map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      {tab === 'iphone' && (
        <div role="tabpanel">
          <ol class="steps">
            <li>Open this page in <strong>Safari</strong>.</li>
            <li>Tap the <strong>Share</strong> button <Icon name="share" size={16} />.</li>
            <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
            <li>Open <strong>Get Together</strong> from your home screen and sign in.</li>
          </ol>
          <p class="notice warn small"><strong>Good to know:</strong> on iPhone, notifications only work once the app is on your home screen.</p>
        </div>
      )}
      {tab === 'android' && (
        <div role="tabpanel">
          <ol class="steps">
            <li>Open this page in <strong>Chrome</strong>.</li>
            <li>Tap the menu <Icon name="more" size={16} /> at the top right.</li>
            <li>Tap <strong>Install app</strong> (it may say "Add to Home screen").</li>
          </ol>
          {installPrompt.value && <button class="btn primary block" onClick={install}><Icon name="download" size={18} /> Install app</button>}
        </div>
      )}
      {tab === 'computer' && (
        <div role="tabpanel">
          <ol class="steps">
            <li>Open this page in <strong>Chrome</strong> or <strong>Edge</strong>.</li>
            <li>Click the <strong>Install</strong> icon at the right of the address bar.</li>
            <li>Click <strong>Install</strong>.</li>
          </ol>
          <p class="small muted">Using Safari on a Mac? Click <strong>File</strong>, then <strong>Add to Dock</strong>.</p>
          {installPrompt.value && <button class="btn primary block" onClick={install}><Icon name="download" size={18} /> Install app</button>}
        </div>
      )}
    </section>
  );
}

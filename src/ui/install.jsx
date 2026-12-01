// "Put it on your home screen" instructions, shown on the login screen and in Settings.
import { signal } from '@preact/signals';
import { useState } from 'preact/hooks';
import { Icon } from './icons.jsx';
import { platform } from '../lib/util.js';

/** Android and desktop Chrome hand us an install prompt we can trigger from a button. */
export const installPrompt = signal(null);
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt.value = e; });
window.addEventListener('appinstalled', () => { installPrompt.value = null; });

/**
 * compact: the short version on the sign in page, where it is a section of its own (an h2
 * under the page's h1). In Settings it sits in a sheet that has its own title, so h3.
 */
const DEVICES = [['iphone', 'iPhone'], ['android', 'Android'], ['computer', 'Computer']];

export function InstallHelp({ compact = false, headingLevel = compact ? 2 : 3 }) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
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
      <Heading id="install-title" class="install-title"><Icon name="phone" size={18} /> Put it on your home screen</Heading>
      <p class="small muted">It opens like a real app, full screen and fast.</p>
      <div class="seg" role="tablist" aria-label="Choose your device" onKeyDown={(e) => {
        // Standard tab keys, as on the group page: Left and Right move, Home and End jump to the ends.
        const ids = DEVICES.map(([id]) => id); const i = ids.indexOf(tab);
        const to = e.key === 'ArrowRight' ? (i + 1) % ids.length : e.key === 'ArrowLeft' ? (i + ids.length - 1) % ids.length : e.key === 'Home' ? 0 : e.key === 'End' ? ids.length - 1 : -1;
        if (to < 0) return;
        e.preventDefault(); setTab(ids[to]);
        requestAnimationFrame(() => { const el = document.getElementById(`inst-${ids[to]}`); if (el) el.focus(); });
      }}>
        {DEVICES.map(([id, label]) => (
          <button key={id} type="button" role="tab" id={`inst-${id}`} aria-selected={tab === id} tabIndex={tab === id ? 0 : -1}
            aria-controls="inst-panel" onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      <div role="tabpanel" id="inst-panel" aria-labelledby={`inst-${tab}`}>
      {tab === 'iphone' && (
        <div>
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
        <div>
          <ol class="steps">
            <li>Open this page in <strong>Chrome</strong>.</li>
            <li>Tap the menu <Icon name="more" size={16} /> at the top right.</li>
            <li>Tap <strong>Install app</strong> (it may say "Add to Home screen").</li>
          </ol>
          {installPrompt.value && <button class="btn primary block" onClick={install}><Icon name="download" size={18} /> Install app</button>}
        </div>
      )}
      {tab === 'computer' && (
        <div>
          <ol class="steps">
            <li>Open this page in <strong>Chrome</strong> or <strong>Edge</strong>.</li>
            <li>Click the <strong>Install</strong> icon at the right of the address bar.</li>
            <li>Click <strong>Install</strong>.</li>
          </ol>
          <p class="small muted">Using Safari on a Mac? Click <strong>File</strong>, then <strong>Add to Dock</strong>.</p>
          {installPrompt.value && <button class="btn primary block" onClick={install}><Icon name="download" size={18} /> Install app</button>}
        </div>
      )}
      </div>
    </section>
  );
}

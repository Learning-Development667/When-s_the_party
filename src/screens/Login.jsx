import { useEffect, useState } from 'preact/hooks';
import { prepareAppleWeb } from '../lib/appleWeb.js';
import { isNative } from '../native.js';
import { Icon, AppleLogo, GoogleLogo } from '../ui/icons.jsx';
import { Sheet, toast, useAction } from '../ui/kit.jsx';
import { InstallHelp } from '../ui/install.jsx';
import {
  signInWith, signInWithEmail, signUpWithEmail, resetPassword, pendingLink, clearPendingLink, providerName, authError,
} from '../store/session.js';
import { friendlyError } from '../lib/util.js';
import { VERSION, COPYRIGHT } from '../version.js';

export function Login({ joining }) {
  const [mode, setMode] = useState('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [forgot, setForgot] = useState(false);
  const [busy, run] = useAction();
  const link = pendingLink.value;
  // Load Apple's sign in in advance, so tapping the button opens it at once.
  useEffect(() => { if (!isNative) prepareAppleWeb().catch((e) => console.warn('Apple sign in not ready', e)); }, []);

  const fail = (err) => {
    if (err && err.code === 'gt/account-exists') { setError(''); return; }
    setError(friendlyError(err));
  };
  // Apple and Google failures get their own wording, plus Firebase's own reason,
  // so a setup problem is easy to spot (it is never about an email or password).
  const failProvider = (name) => (err) => {
    if (err && err.code === 'gt/account-exists') { setError(''); return; }
    setError(providerError(name, err));
  };
  const provider = (name) => { setError(''); authError.value = null; run(() => signInWith(name), failProvider(name)); };
  const submit = (e) => {
    e.preventDefault();
    setError('');
    if (mode === 'signup' && password.length < 8) { setError('Please choose a password with at least 8 characters.'); return; }
    run(() => (mode === 'signup' ? signUpWithEmail(email, password) : signInWithEmail(email, password)), fail);
  };
  const ae = authError.value;
  const shownError = error || (ae && ae.code !== 'gt/account-exists' ? (ae.gtProvider ? providerError(ae.gtProvider, ae) : friendlyError(ae)) : '');

  return (
    <div class="screen login">
      <div class="login-hero">
        <div class="login-confetti" aria-hidden="true">{Array.from({ length: 14 }, (_, i) => <i key={i} />)}</div>
        <img class="login-icon" src="/brand/icons/icon-master.svg" alt="" width="96" height="96" />
        {/* Centred lettering, as on the loading screen (the logo file itself is left-aligned). */}
        <p class="login-wordmark" role="img" aria-label="The Get Together"><span class="w1">THE</span><span class="w2">GET</span><span class="w3">TOGETHER</span></p>
        <p class="login-tag">Find the date. Throw the party.</p>
        {/* A little taste of the app: a week where Saturday is the one everyone can make. */}
        <div class="login-week" aria-hidden="true">
          {[['M', 'low'], ['T', 'ok'], ['W', 'low'], ['T', 'good'], ['F', 'good'], ['S', 'best'], ['S', 'ok']].map(([d, lv], i) => (
            <span key={i} class={`lw lw-${lv}`}>{d}</span>
          ))}
        </div>
        <p class="login-pill" aria-hidden="true">Saturday: everyone's free</p>
      </div>
      <main class="login-panel">
        <div class="login-inner stack lg">
          <header class="login-welcome">
            <h1>{joining ? 'You\'re invited!' : 'Let\'s get everyone together'}</h1>
            <p>Sign in or create a free account in seconds.</p>
          </header>
          {joining && <p class="notice" role="status"><strong>You've been invited to a calendar.</strong> Sign in or create an account to join.</p>}
          {link && (
            <div class="notice warn" role="alert">
              <strong>You already have an account{link.email ? ` for ${link.email}` : ''}.</strong>{' '}
              Sign in the way you did before and we'll link {providerName(link.provider) || 'this sign in'} to it, so either works from now on.
              <div><button class="link-btn" onClick={clearPendingLink}>Dismiss</button></div>
            </div>
          )}
          <div class="stack">
            <button class="btn apple block" onClick={() => provider('apple')} disabled={busy}><AppleLogo /> Continue with Apple</button>
            <button class="btn google block" onClick={() => provider('google')} disabled={busy}><GoogleLogo /> Continue with Google</button>
          </div>
          <div class="divider"><span>or use your email</span></div>
          <form class="stack" onSubmit={submit} noValidate>
            <div class="field">
              <label for="email">Email</label>
              <input id="email" class="input" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellcheck={false}
                required value={email} onInput={(e) => setEmail(e.currentTarget.value)} placeholder="you@example.com" />
            </div>
            <div class="field">
              <label for="password">Password</label>
              <input id="password" class="input" type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                required minLength={mode === 'signup' ? 8 : undefined} value={password} onInput={(e) => setPassword(e.currentTarget.value)}
                aria-describedby={mode === 'signup' ? 'pw-hint' : undefined} />
              {mode === 'signup' && <span id="pw-hint" class="hint">At least 8 characters.</span>}
            </div>
            {shownError && <p class="error-text" role="alert">{shownError}</p>}
            <button class="btn primary block" type="submit" disabled={busy || !email || !password}>
              {mode === 'signup' ? 'Create account' : 'Sign in'}
            </button>
            <div class="row wrap" style={{ justifyContent: 'space-between', gap: '0 12px' }}>
              <button type="button" class="link-btn" onClick={() => { setMode(mode === 'signup' ? 'signin' : 'signup'); setError(''); }}>
                {mode === 'signup' ? 'I already have an account' : 'New here? Create an account'}
              </button>
              {mode === 'signin' && <button type="button" class="link-btn" onClick={() => setForgot(true)}>Forgot password?</button>}
            </div>
          </form>
          <InstallHelp compact />
          <footer class="login-foot small muted center">
            <a href="/privacy">Privacy policy</a>
            <span>by Mark 1 Apps · v{VERSION}</span>
            <span>{COPYRIGHT}. All rights reserved.</span>
          </footer>
        </div>
      </main>
      {forgot && <ForgotPassword email={email} onClose={() => setForgot(false)} />}
    </div>
  );
}

function ForgotPassword({ email: initial, onClose }) {
  const [email, setEmail] = useState(initial || '');
  const [error, setError] = useState('');
  const [busy, run] = useAction();
  const send = (close) => run(async () => {
    setError('');
    await resetPassword(email);
    toast('If there\'s an account for that email, a reset link is on its way.', { duration: 6000 });
    close();
  }, (err) => {
    // Don't reveal whether an account exists.
    if (err && err.code === 'auth/user-not-found') { toast('If there\'s an account for that email, a reset link is on its way.', { duration: 6000 }); onClose(); }
    else setError(friendlyError(err));
  });
  return (
    <Sheet title="Forgot password" onClose={onClose}
      footer={(close) => <button class="btn primary" disabled={busy || !email} onClick={() => send(close)}><Icon name="mail" size={18} /> Email me a reset link</button>}>
      <div class="stack">
        <p class="muted">Enter your email and we'll send you a link to choose a new password.</p>
        <div class="field">
          <label for="reset-email">Email</label>
          <input id="reset-email" class="input" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" data-autofocus
            value={email} onInput={(e) => setEmail(e.currentTarget.value)} />
        </div>
        {error && <p class="error-text" role="alert">{error}</p>}
      </div>
    </Sheet>
  );
}

/** Apple and Google failures get their own wording, plus Firebase's own reason,
    so a setup problem is easy to spot (it is never about an email or password). */
function providerError(name, err) {
  const label = name === 'apple' ? 'Apple' : 'Google';
  if (err && err.code === 'gt/redirect-lost') {
    return `${label} sign in didn't finish: the page came back without an answer from ${label}. If you opened The Get Together inside another app, open it in Safari or Chrome instead and try again.`;
  }
  const plain = friendlyError(err);
  if (plain === '') return ''; // they closed the window
  const known = err && ['auth/network-request-failed', 'auth/too-many-requests', 'auth/unauthorized-domain', 'auth/operation-not-allowed'].includes(err.code);
  const full = String((err && err.message) || '').replace(/^Firebase:\s*/, '').trim();
  // Apple and Google can send back a very long technical message: keep just its short error code.
  const short = full.match(/error=([a-z_]+)/i);
  const reason = short ? `${short[1]}${err && err.code ? `, ${err.code}` : ''}` : full.slice(0, 160);
  console.error(`${label} sign in failed`, err);
  return known ? plain : `${label} sign in didn't work. Please try again, or use another way to sign in. (${reason || (err && err.code) || 'unknown reason'})`;
}

import { inviteHints } from '../ui/invite.jsx';
import { linkHints, pendingPath } from '../lib/pending.js';
import { looksLikeInviteToken } from '../lib/links.js';
import { previewInvite } from '../store/calendarOps.js';
import { IPHONE_APP, onAppleWeb } from '../lib/appLinks.js';
import { useEffect, useRef, useState } from 'preact/hooks';
import { prepareAppleWeb } from '../lib/appleWeb.js';
import { isNative, nativePlatform } from '../native.js';
import { appleOffered } from '../lib/appleWhere.js';
import { Icon, AppleLogo, GoogleLogo } from '../ui/icons.jsx';
import { Sheet, toast, useAction } from '../ui/kit.jsx';
import { InstallHelp } from '../ui/install.jsx';
import {
  signInWith, signInWithEmail, signUpWithEmail, resetPassword, pendingLink, clearPendingLink, providerName, authError,
} from '../store/session.js';
import { friendlyError, platform } from '../lib/util.js';
import { authErrorField, loginProblem } from '../lib/forms.js';
import { emailAuth } from '../lib/emailAuth.js';
import { takeAccountDeleted } from '../lib/firstRun.js';
import { VERSION, COPYRIGHT } from '../version.js';

// New people (and anyone opening an invite) start on Create account; a device that has
// signed in before starts on Sign in.
const hadAccount = () => { try { return localStorage.getItem('gt.hadAccount') === '1'; } catch { return false; } };

export function Login({ joining, inviteToken = null, party = false }) {
  const [mode, setMode] = useState(() => (joining || !hadAccount() ? 'signup' : 'signin'));
  // Straight after deleting an account on this device: a goodbye, shown once.
  const [goodbye] = useState(() => takeAccountDeleted());
  // Check the invite before anyone signs up, so a reset link says so now rather than after.
  // undefined = checking (or couldn't check), null = expired, 'bad' = not a real link, else the invite.
  const [invite, setInvite] = useState(undefined);
  useEffect(() => {
    setInvite(undefined);
    if (!joining || !inviteToken) return undefined;
    if (!looksLikeInviteToken(inviteToken)) { setInvite('bad'); return undefined; }
    let live = true;
    previewInvite(inviteToken).then((d) => { if (live) setInvite(d || null); }).catch(() => { /* offline: say nothing yet */ });
    return () => { live = false; };
  }, [joining, inviteToken]);
  const deadInvite = joining && (invite === null || invite === 'bad');
  const [providerMsg, setProviderMsg] = useState(null); // { text, code }
  const providerBox = useRef(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  // Which box the error is about ('email' or 'password'), so it is tied to that box and focused.
  const [errorField, setErrorField] = useState(null);
  const [focusNext, setFocusNext] = useState(null);
  const [forgot, setForgot] = useState(false);
  const [busy, run] = useAction();
  const link = pendingLink.value;
  const standalone = platform().standalone;
  // Load Apple's sign in in advance, so tapping the button opens it at once.
  useEffect(() => { if (!isNative) prepareAppleWeb().catch((e) => console.warn('Apple sign in not ready', e)); }, []);
  // Moving decoration stops after 8 seconds (WCAG 2.2.2 Pause, Stop, Hide).
  const [still, setStill] = useState(false);
  useEffect(() => { const t = setTimeout(() => setStill(true), 8000); return () => clearTimeout(t); }, []);

  const showError = (text, field) => { setError(text); setErrorField(field); setFocusNext(field || 'login-submit'); };
  const clearError = () => { setError(''); setErrorField(null); };
  // Put the cursor back where the problem is once the buttons are usable again, so
  // keyboard and screen reader users aren't left at the top of the page.
  useEffect(() => {
    if (busy || !focusNext) return;
    const el = document.getElementById(focusNext);
    if (el) el.focus();
    setFocusNext(null);
  }, [busy, focusNext]);
  const fail = (err) => {
    if (err && err.code === 'gt/account-exists') { clearError(); return; }
    // Already has an account (Create account on an invite page): Sign in, email kept (beta round 4).
    if (err && err.code === 'gt/has-account') { setMode('signin'); setPassword(''); showError(err.userMessage, 'password'); return; }
    const text = (err && err.userMessage) || friendlyError(err);
    if (text) showError(text, authErrorField(err)); else clearError();
  };
  // Apple and Google failures get their own wording, plus Firebase's own reason,
  // so a setup problem is easy to spot (it is never about an email or password).
  // Apple and Google problems show right under their buttons, in plain words, scrolled into view.
  const failProvider = (name) => (err) => {
    if (err && err.code === 'gt/account-exists') { setProviderMsg(null); return; }
    setProviderMsg(providerError(name, err));
  };
  const provider = (name) => { clearError(); setProviderMsg(null); authError.value = null; run(() => signInWith(name), failProvider(name)); };
  const submit = (e) => {
    e.preventDefault();
    clearError();
    authError.value = null;
    const problem = loginProblem(mode, email, password);
    if (problem) { showError(problem.text, problem.field); return; }
    run(() => emailAuth(mode, email, password, { signUp: signUpWithEmail, signIn: signInWithEmail }), fail);
  };
  const ae = authError.value;
  const shownError = error || (ae && ae.code !== 'gt/account-exists' && !ae.gtProvider ? friendlyError(ae) : '');
  const shownProvider = providerMsg || (ae && ae.gtProvider ? providerError(ae.gtProvider, ae) : null);
  useEffect(() => {
    if (shownProvider && shownProvider.text && providerBox.current) providerBox.current.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [shownProvider && shownProvider.text]);
  const signup = mode === 'signup';

  return (
    <div class={`screen login${still ? ' still' : ''}`}>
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
      <main id="main" class="login-panel">
        <div class="login-inner stack lg">
          {goodbye && (
            <p class="notice" role="status"><strong>Your account and everything in it have been deleted.</strong> Thanks for giving The Get Together a go.</p>
          )}
          <header class="login-welcome">
            <h1>{deadInvite ? (invite === 'bad' ? 'That link isn\'t quite right' : 'This invite has expired') : joining ? 'You\'re invited!' : signup ? 'Create your free account' : 'Welcome back'}</h1>
            {!deadInvite && <p>{signup ? 'It takes a few seconds. Then find a date that works for everyone.' : 'Sign in to see your groups and dates.'}</p>}
          </header>
          {deadInvite && (
            <p class="notice warn" role="status">
              <strong>{invite === 'bad' ? 'That invite link looks cut short or mistyped.' : 'This invite link no longer works. It was reset, or the group has gone.'}</strong>{' '}
              Ask your friend to send the link again. You can still create a free account (or sign in) and start your own group.
            </p>
          )}
          {joining && !deadInvite && (() => {
            const h = inviteHints(inviteToken);
            // The group's real name and owner once the invite has been checked; the link's own hint
            // until then. Who sent the link is only what the link says, so it's put that way (beta round 4).
            const group = (invite && invite.calName) || h.group;
            const owner = invite && invite.ownerName;
            return (
              <p class="notice" role="status"><strong>You've been invited{group ? ` to ${group}` : ' to a group'}{owner ? `, started by ${owner}` : ''}.</strong>{h.by ? ` The link says ${h.by} sent it.` : ''} Create a free account (or sign in) to join and help pick the date.
                {onAppleWeb() && <> Prefer the app? <a href={IPHONE_APP} target="_blank" rel="noopener">Get it for iPhone</a>, then tap Join a group in the app and paste this link.</>}</p>
            );
          })()}
          {party && !joining && (() => {
            const h = linkHints();
            // A shared party link carries the group's invite, so new people join on the way in.
            const canJoin = !!pendingPath.joinToken();
            return (
              <p class="notice" role="status"><strong>Sign in to see {h.party ? `"${h.party}"` : 'this party'}{h.group ? ` in ${h.group}` : ''}.</strong>{' '}
                {canJoin
                  ? 'New here? Create a free account first, then join the group and the party opens straight after.'
                  : 'New here? Create a free account first. If you\'re not in the group yet, ask whoever sent it for the group\'s invite link.'}</p>
            );
          })()}
          {link && (
            <div class="notice warn" role="alert">
              <strong>You already have an account{link.email ? ` for ${link.email}` : ''}.</strong>{' '}
              Sign in the way you did before and we'll link {providerName(link.provider) || 'this sign in'} to it, so either works from now on.
              <div><button class="link-btn" onClick={clearPendingLink}>Dismiss</button></div>
            </div>
          )}
          <div class="seg auth-switch" role="group" aria-label="Create an account or sign in">
            <button aria-pressed={signup} onClick={() => { setMode('signup'); clearError(); }}>Create account</button>
            <button aria-pressed={!signup} onClick={() => { setMode('signin'); clearError(); }}>Sign in</button>
          </div>
          <div class="stack" ref={providerBox}>
            {/* Not in the Android app: Apple can't sign in there (beta round 5). */}
            {appleOffered(nativePlatform) && <button class="btn apple block" onClick={() => provider('apple')} disabled={busy}><AppleLogo /> Continue with Apple</button>}
            <button class="btn google block" onClick={() => provider('google')} disabled={busy}><GoogleLogo /> Continue with Google</button>
            {!appleOffered(nativePlatform) && mode === 'signin' && (
              <p class="tiny muted">Signed up with Apple on an iPhone? Sign in there (or on the website) and link Google in Settings, then use Continue with Google here.</p>
            )}
            {shownProvider && shownProvider.text && (
              <div class="provider-error" role="alert">
                <p>{shownProvider.text}</p>
                {shownProvider.code && <p class="small muted">Error code: {shownProvider.code}</p>}
              </div>
            )}
          </div>
          <div class="divider"><span>or use your email</span></div>
          <form class="stack" onSubmit={submit} noValidate>
            <div class="field">
              <label for="email">Email</label>
              <input id="email" class="input" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellcheck={false}
                aria-invalid={error && errorField === 'email' ? 'true' : undefined} aria-describedby={error && errorField === 'email' ? 'login-error' : undefined}
                required value={email} onInput={(e) => setEmail(e.currentTarget.value)} placeholder="you@example.com" />
            </div>
            <div class="field">
              <label for="password">Password</label>
              <div class="pw-wrap">
              <input id="password" class="input" type={showPw ? 'text' : 'password'} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                required minLength={mode === 'signup' ? 8 : undefined} value={password} onInput={(e) => setPassword(e.currentTarget.value)}
                aria-invalid={error && errorField === 'password' ? 'true' : undefined}
                aria-describedby={[error && errorField === 'password' && 'login-error', mode === 'signup' && 'pw-hint'].filter(Boolean).join(' ') || undefined} />
              <button type="button" class="pw-toggle" aria-label={showPw ? 'Hide password' : 'Show password'} onClick={() => setShowPw(!showPw)}>{showPw ? 'Hide' : 'Show'}</button>
              </div>
              {mode === 'signup' && <span id="pw-hint" class="hint">At least 8 characters. We'll email you a link to confirm your address (optional, but it lets friends invite you by email).</span>}
            </div>
            {shownError && <p class="error-text" id="login-error" role="alert">{shownError}</p>}
            <button id="login-submit" class="btn primary block" type="submit" disabled={busy}>
              {busy ? (signup ? 'Creating your account...' : 'Signing in...') : signup ? 'Create account' : 'Sign in'}
            </button>
            <div class="row wrap" style={{ justifyContent: 'space-between', gap: '0 12px' }}>
              {mode === 'signin' && <button type="button" class="link-btn" onClick={() => setForgot(true)}>Forgot password?</button>}
            </div>
          </form>
          {/* Invite pages already offer the store app; offer it here too for iPhone visitors. */}
          {onAppleWeb() && !joining && !party && IPHONE_APP && (
            <p class="small center">On iPhone? <a href={IPHONE_APP} target="_blank" rel="noopener">Get the app</a>, or put this page on your home screen.</p>
          )}
          {/* On an invite or a party link, putting the page on the home screen first loses the invite
              (an iPhone home screen app doesn't share Safari's storage), so it waits until they're in
              (beta round 3). A home screen app opened by someone with no account yet says how to
              bring the invite in. */}
          {joining || party
            ? !standalone && <p class="small muted center">Once you're in, you can add the app to your home screen from Settings.</p>
            : <InstallHelp compact />}
          {standalone && !isNative && !joining && !party && mode === 'signup' && (
            <p class="small muted center">Came from an invite? Create your account, then tap Join a group and paste the link.</p>
          )}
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
  const send = (close) => {
    if (!email.trim()) {
      setError('Enter your email address.');
      const el = document.getElementById('reset-email');
      if (el) el.focus();
      return undefined;
    }
    return run(async () => {
      setError('');
      await resetPassword(email);
      toast('If there\'s an account for that email, a reset link is on its way.', { duration: 6000 });
      close();
    }, (err) => {
      // Don't reveal whether an account exists.
      if (err && err.code === 'auth/user-not-found') { toast('If there\'s an account for that email, a reset link is on its way.', { duration: 6000 }); onClose(); }
      else setError(friendlyError(err));
    });
  };
  return (
    <Sheet title="Forgot password" onClose={onClose}
      footer={(close) => <button class="btn primary" disabled={busy} onClick={() => send(close)}><Icon name="mail" size={18} /> Email me a reset link</button>}>
      <div class="stack">
        <p class="muted">Enter your email and we'll send you a link to choose a new password.</p>
        <div class="field">
          <label for="reset-email">Email</label>
          <input id="reset-email" class="input" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" data-autofocus
            aria-invalid={error ? 'true' : undefined} aria-describedby={error ? 'reset-error' : undefined}
            value={email} onInput={(e) => setEmail(e.currentTarget.value)} />
        </div>
        {error && <p class="error-text" id="reset-error" role="alert">{error}</p>}
      </div>
    </Sheet>
  );
}

/**
 * Apple and Google problems in plain words with a next step. The technical code is shown
 * small underneath (it helps with support) and logged, never as the main message.
 */
function providerError(name, err) {
  const label = name === 'apple' ? 'Apple' : 'Google';
  const code = (err && err.code) || '';
  if (code === 'gt/apple-loading') return { text: 'Apple sign in is just getting ready. Please tap Continue with Apple again in a moment.' };
  if (code === 'gt/apple-blocked') return { text: 'Apple sign in couldn\'t load. Check your connection (or any content blocker) and try again, or use your email instead.' };
  // Coming back from Apple or Google with no answer usually means they pressed Back: treat it as cancelled.
  if (code === 'gt/redirect-lost') return { text: `${label} sign in was cancelled. Try again whenever you're ready, or use your email instead.` };
  const plain = friendlyError(err);
  if (plain === '') return null; // they closed the window
  const known = ['auth/network-request-failed', 'auth/too-many-requests', 'auth/unauthorized-domain', 'auth/operation-not-allowed'].includes(code);
  const full = String((err && err.message) || '').replace(/^Firebase:\s*/, '').trim();
  const short = full.match(/error=([a-z_]+)/i);
  console.error(`${label} sign in failed`, err);
  if (known) return { text: plain };
  return { text: `${label} sign in didn't work. Try again, or use your email instead.`, code: short ? `${short[1]}, ${code}` : code || 'unknown' };
}

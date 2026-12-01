import { useEffect, useRef, useState } from 'preact/hooks';
import { Icon, AppleLogo, GoogleLogo } from '../ui/icons.jsx';
import { TopBar, Sheet, Avatar, Switch, Spinner, toast, confirmDialog, useAction, afterSheetClosed } from '../ui/kit.jsx';
import { ProfileForm } from '../ui/profileForm.jsx';
import { InstallHelp } from '../ui/install.jsx';
import { tourReplay } from '../ui/tour.jsx';
import {
  user, userTick, profile, myPhoto, signOut, linkProvider, resetPassword, providerName, okToSignOut, unsentChanges,
} from '../store/session.js';
import { applyTheme, currentTheme, updateSettings, DEFAULT_NOTIFY, DEFAULT_OVERLAYS } from '../store/profile.js';
import { themeShown } from '../lib/twoDevices.js';
import { pushState, pushOnElsewhere, refreshPushState, enablePush, disablePush } from '../store/push.js';
import {
  deletionPlan, deleteAccount, needsFreshSignIn, needsAppleConfirm, signInMethods, confirmWithPassword, confirmWithProvider,
} from '../store/account.js';
import { prepareAppleWeb } from '../lib/appleWeb.js';
import { isNative, nativePlatform, publicOrigin } from '../native.js';
import { appleOffered, deleteWithoutApple } from '../lib/appleWhere.js';
import { LayerSwitches } from './DatesTab.jsx';
import { FeedbackButton, FeedbackSheet } from '../ui/feedback.jsx';
import { AppFooter } from '../ui/footer.jsx';
import { friendlyError, platform } from '../lib/util.js';
import { passwordConfirmError } from '../lib/accountText.js';
import { navigate } from '../router.js';
import { VERSION, COPYRIGHT } from '../version.js';

const NOTIFY_TYPES = [
  ['partyNew', 'New party suggested', 'When someone suggests a party'],
  ['voteClosing', 'Vote closing soon', '24 hours before voting closes, if you haven\'t voted'],
  ['partyConfirmed', 'Party confirmed', 'When a party is definitely on'],
  ['birthdays', 'Birthday reminders', 'A week before a birthday in one of your groups'],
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
  const elsewhere = pushOnElsewhere();
  const locked = !on && !elsewhere;
  const toggleDevice = (value) => run(async () => {
    if (value) { await enablePush(); toast('Notifications are on for this device.'); }
    else { await disablePush(); toast('Notifications are off for this device.'); }
  });
  // Only the switch that changed, so it can't put back one changed on my other device (beta round 3).
  const setType = (key, value) => updateSettings({ [`notify.${key}`]: value }).catch(() => toast('Couldn\'t save that. Try again.', { bad: true }));
  return (
    <section class="settings-group" aria-labelledby="set-notify">
      <h2 id="set-notify">Notifications</h2>
      <div class="list">
        <label class="list-item">
          <Icon name="bell" />
          <span class="grow"><span class="label">Notifications on this device</span>
            <span class="sub" style={{ display: 'block' }}>{on ? 'On' : 'Off'}</span></span>
          <Switch checked={on} disabled={busy || !!PUSH_HELP[state]} onChange={toggleDevice} label="Notifications on this device" />
        </label>
        {PUSH_HELP[state] && <p class="list-item small" style={{ display: 'block' }} role="note">{PUSH_HELP[state]}</p>}
      </div>
      {/* The kinds of notification only matter once they're on somewhere: with no device on, they're
          dimmed and locked, so the switches never look "on" when nothing can arrive. */}
      <div class={`list notify-types${locked ? ' muted-group' : ''}`} role="group" aria-labelledby="set-notify-types" aria-describedby={on ? undefined : 'set-notify-why'}>
        <p class="list-item small notify-types-head" id="set-notify-types">What to be told about</p>
        {!on && (
          <p class="list-item small" id="set-notify-why" style={{ display: 'block' }}>
            {elsewhere ? 'Off on this device. These choices still apply on your other devices.' : 'Turn on notifications above to get these.'}
          </p>
        )}
        {NOTIFY_TYPES.map(([key, label, hint]) => (
          <label key={key} class="list-item">
            <span class="grow"><span class="label">{label}</span><span class="sub" style={{ display: 'block' }}>{hint}</span></span>
            <Switch checked={notify[key] !== false} disabled={locked} onChange={(v) => setType(key, v)} label={label} />
          </label>
        ))}
      </div>
      <p class="tiny muted" style={{ margin: '8px 4px 0' }}>Your choices apply on all your devices. Reminders are sent in batches, so they can take up to 15 minutes to arrive.</p>
    </section>
  );
}

function SignInMethods() {
  void userTick.value; // re-render when a method is linked
  const u = user.value;
  const linked = u.providerData.map((p) => p.providerId);
  const [busy, run] = useAction();
  // Apple on the website opens straight from the tap, so get it ready first (beta round 3).
  useEffect(() => { if (!isNative && !linked.includes('apple.com')) prepareAppleWeb().catch(() => {}); }, []);
  const link = (name, label) => run(async () => { if (await linkProvider(name)) toast(`${label} is now linked to your account.`); },
    (err) => { const m = (err && err.userMessage) || friendlyError(err); if (m) toast(m, { bad: true }); });
  const changePassword = () => run(async () => { await resetPassword(u.email); toast('We\'ve emailed you a link to choose a new password.', { duration: 6000 }); });
  return (
    <section class="settings-group" aria-labelledby="set-signin">
      <h2 id="set-signin">Sign in</h2>
      <div class="list">
        <div class="list-item">
          <Icon name="lock" />
          <span class="grow"><span class="label">You can sign in with</span>
            <span class="sub" style={{ display: 'block' }}>{linked.map(providerName).join(', ') || 'Your account'}</span></span>
        </div>
        {/* No Apple in the Android app: it can't sign in with Apple there (beta round 5). */}
        {!linked.includes('apple.com') && appleOffered(nativePlatform) && (
          <button class="list-item" disabled={busy} onClick={() => link('apple', 'Apple')}><AppleLogo /><span class="grow label">Link Apple</span><Icon name="plus" class="chev" /></button>
        )}
        {!linked.includes('google.com') && (
          <button class="list-item" disabled={busy} onClick={() => link('google', 'Google')}><GoogleLogo /><span class="grow label">Link Google</span><Icon name="plus" class="chev" /></button>
        )}
        {linked.includes('password') && u.email && (
          <button class="list-item" disabled={busy} onClick={changePassword}><Icon name="mail" /><span class="grow label">Change password</span></button>
        )}
      </div>
      <p class="tiny muted" style={{ margin: '8px 4px 0' }}>One person, one account. Link another way to sign in and it opens this same account.</p>
    </section>
  );
}

function DeleteAccount({ onClose }) {
  const [plan, setPlan] = useState(null);
  const [error, setError] = useState('');
  const [step, setStep] = useState('');
  const [password, setPassword] = useState('');
  const [fresh, setFresh] = useState(!needsFreshSignIn());
  // Apple asks that deleting the account also tells Apple to forget the app, which needs a
  // fresh "confirm with Apple". If Apple won't work, the person can still delete (beta round 3).
  const [appleNeeded, setAppleNeeded] = useState(needsAppleConfirm());
  const [appleTrouble, setAppleTrouble] = useState(false);
  const [skipApple, setSkipApple] = useState(false);
  // A wrong password here is about this sheet, not the sign in page's buttons (beta round 4).
  const [wrongPassword, setWrongPassword] = useState(false);
  const [busy, run] = useAction();
  const methods = signInMethods();
  useEffect(() => { if (!isNative && methods.includes('apple.com')) prepareAppleWeb().catch(() => {}); }, []);

  useEffect(() => {
    let alive = true;
    deletionPlan().then((p) => { if (alive) setPlan(p); }).catch((err) => { if (alive) setError(err.userMessage || friendlyError(err)); });
    return () => { alive = false; };
  }, []);

  const fail = (err) => { setWrongPassword(false); setError((err && err.userMessage) || friendlyError(err) || 'That didn\'t work. Please try again.'); };
  const confirmPassword = () => run(async () => { setError(''); await confirmWithPassword(password); setFresh(true); setWrongPassword(false); }, (err) => {
    const text = passwordConfirmError(err);
    if (text) { setWrongPassword(true); setError(text); return; }
    fail(err);
  });
  const emailReset = () => run(async () => {
    const mail = user.value && user.value.email;
    if (!mail) return;
    await resetPassword(mail);
    setError('');
    toast(`We've emailed a link to ${mail}. Choose a new password, then sign in with it and come back here.`, { duration: 9000 });
  }, fail);
  const confirmProvider = (id) => run(async () => {
    setError('');
    if (await confirmWithProvider(id) === false) return; // closed Apple's window
    setFresh(true);
    if (id === 'apple.com') { setAppleNeeded(needsAppleConfirm()); setAppleTrouble(false); }
  }, (err) => {
    if (!(err && err.userMessage) && friendlyError(err) === '') return; // closed the sheet
    if (id === 'apple.com' && !['gt/apple-loading', 'auth/network-request-failed'].includes(err && err.code)) setAppleTrouble(true);
    fail(err);
  });
  const go = () => run(async () => {
    setError('');
    // Worked out again now, not when the sheet opened: my other device may have deleted or left
    // a group since, or someone may have joined one (beta round 5).
    setStep('Checking your groups');
    const now = await deletionPlan();
    setPlan(now);
    if (now.some((p) => p.action === 'blocked')) { setStep(''); return; }
    await deleteAccount(now, setStep, { skipApple });
  }, (err) => {
    setStep('');
    if (err && err.code === 'gt/almost') { toast(err.userMessage, { duration: 9000 }); return; }
    if (err && err.code === 'gt/reauth') setFresh(false);
    if (err && err.code === 'gt/apple-confirm') setAppleNeeded(true);
    fail(err);
  });

  // Close this sheet, then open the group once the sheet's own Back step is done, or that step
  // lands afterwards and brings the person straight back here (beta round 4).
  const openGroup = (e, calId) => {
    e.preventDefault();
    onClose();
    afterSheetClosed(() => navigate(`/c/${calId}`));
  };
  const blocked = plan ? plan.filter((p) => p.action === 'blocked') : [];
  const solo = plan ? plan.filter((p) => p.action === 'delete') : [];
  const handover = plan ? plan.filter((p) => p.action === 'handover') : [];

  return (
    <Sheet title="Delete my account" onClose={busy ? () => {} : onClose}>
      <div class="stack lg">
        {!plan && !error && <div class="center"><Spinner /></div>}
        {plan && blocked.length > 0 && (
          <>
            <p class="notice bad" role="alert"><strong>One thing first.</strong> You're the only admin of {blocked.length === 1 ? 'this group' : 'these groups'}. Make someone else an admin, or delete {blocked.length === 1 ? 'it' : 'them'}, then come back.</p>
            <ul class="list">
              {blocked.map((b) => (
                <li key={b.calId}><a class="list-item" href={`/c/${b.calId}`} onClick={(e) => openGroup(e, b.calId)}><Icon name="calendar" /><span class="grow label">{b.name}</span><Icon name="chevR" class="chev" /></a></li>
              ))}
            </ul>
            <p class="small muted">To make someone an admin: open the group, tap People, tap their name, then "Make admin".</p>
          </>
        )}
        {plan && blocked.length === 0 && (
          <>
            <p>This permanently deletes your account and <strong>can't be undone</strong>.</p>
            <ul class="prose-list">
              <li>Your profile, photo, birthday and all your dates are deleted.</li>
              <li>You leave every group, and your votes are removed.</li>
              <li>Parties you suggested stay with the group, with your name taken off.</li>
              {solo.length > 0 && <li>{solo.length === 1 ? `"${solo[0].name}" has` : `${solo.length} groups have`} nobody else in, so {solo.length === 1 ? 'it' : 'they'} will be deleted too.</li>}
              {handover.map((h) => <li key={h.calId}>"{h.name}" will be handed over to {h.newOwnerName}.</li>)}
            </ul>
            {!fresh && (
              <div class="card flat stack">
                <strong>First, confirm it's you</strong>
                {methods.includes('password') && (
                  <div class="field">
                    <label for="del-pw">Your password</label>
                    <div class="row">
                      <input id="del-pw" class="input" type="password" autoComplete="current-password" value={password} onInput={(e) => setPassword(e.currentTarget.value)}
                        aria-invalid={wrongPassword ? 'true' : undefined} aria-describedby={wrongPassword ? 'del-pw-error' : undefined} />
                      <button class="btn primary" disabled={busy || !password} onClick={confirmPassword}>Confirm</button>
                    </div>
                    {wrongPassword && error && <p class="error-text" id="del-pw-error" role="alert">{error}</p>}
                    {wrongPassword && user.value && user.value.email && (
                      <button class="link-btn small" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={emailReset}>Forgot it? We'll email you a reset link</button>
                    )}
                  </div>
                )}
                {methods.includes('apple.com') && appleOffered(nativePlatform) && <button class="btn apple block" disabled={busy} onClick={() => confirmProvider('apple.com')}><AppleLogo /> Confirm with Apple</button>}
                {methods.includes('google.com') && <button class="btn google block" disabled={busy} onClick={() => confirmProvider('google.com')}><GoogleLogo /> Confirm with Google</button>}
                {/* Only Apple, in the Android app: there's no way to confirm here, so it says where there is. */}
                {!appleOffered(nativePlatform) && !methods.includes('password') && !methods.includes('google.com') && (
                  <p class="small">Apple can't confirm it's you in the Android app. Please delete your account on the website instead: sign in at <a href={`${publicOrigin()}/settings`} target="_blank" rel="noopener noreferrer">{publicOrigin().replace(/^https:\/\//, '')}</a> with Apple, then go to Settings.</p>
                )}
              </div>
            )}
            {fresh && appleNeeded && !skipApple && (
              <div class="card flat stack">
                <strong>One more step: confirm with Apple</strong>
                <p class="small muted">This tells Apple to forget The Get Together too, so it no longer shows under your Apple ID.</p>
                <button class="btn apple block" disabled={busy} onClick={() => confirmProvider('apple.com')}><AppleLogo /> Confirm with Apple</button>
                {appleTrouble && (
                  <>
                    <p class="small">If Apple won't work, you can still delete your account. Afterwards, remove The Get Together from your Apple ID: on an iPhone, open Settings, tap your name, then Sign-In &amp; Security, then Sign in with Apple. Or go to <a href="https://account.apple.com" target="_blank" rel="noopener noreferrer">account.apple.com</a>.</p>
                    <button class="btn outline block" disabled={busy} onClick={() => { setSkipApple(true); setError(''); }}>Delete without Apple</button>
                  </>
                )}
              </div>
            )}
            {deleteWithoutApple(nativePlatform, methods) && (
              <p class="small muted">Apple is linked to your account. Afterwards, to remove The Get Together from your Apple ID too, go to <a href="https://account.apple.com" target="_blank" rel="noopener noreferrer">account.apple.com</a>, then Sign-In and Security, then Sign in with Apple.</p>
            )}
            {step && <p class="row" role="status"><Spinner /> {step}…</p>}
            <button class="btn danger block" disabled={busy || !fresh || (appleNeeded && !skipApple)} onClick={go}><Icon name="trash" size={18} /> Delete my account for good</button>
          </>
        )}
        {error && !wrongPassword && <p class="error-text" role="alert">{error}</p>}
      </div>
    </Sheet>
  );
}

export function Settings() {
  const p = profile.value || {};
  const u = user.value;
  const [sheet, setSheet] = useState(null);
  const profileDirty = useRef(false); // unsaved changes in the profile sheet
  // The choice saved on the account, so a change on my other device shows here too (beta round 2).
  const theme = themeShown(p.theme, currentTheme());
  const overlays = { ...DEFAULT_OVERLAYS, ...(p.overlays || {}) };
  const pf = platform();

  const chooseTheme = (t) => {
    applyTheme(t);
    updateSettings({ theme: t }).catch(() => {});
  };
  const leave = async () => {
    // Checked while the question is open: signing out clears the phone, so anything still
    // waiting for a signal would be lost (beta round 3).
    const unsent = unsentChanges();
    if (!(await confirmDialog({ title: 'Sign out?', body: 'You can sign back in at any time. Notifications will stop on this device.', confirmLabel: 'Sign out' }))) return;
    if (!(await okToSignOut(unsent))) return;
    await signOut();
  };

  return (
    <div class="screen">
      <TopBar title="Settings" backTo="/" />
      <main class="page" id="main">
        <button class="card row" style={{ width: '100%', textAlign: 'left' }} onClick={() => setSheet('profile')} aria-label="Edit your profile">
          <Avatar name={p.displayName} uid={u.uid} photo={myPhoto.value} size={60} />
          <span class="grow">
            <span class="display" style={{ fontSize: '20px', display: 'block' }}>{p.displayName}</span>
            <span class="small muted truncate" style={{ display: 'block' }}>{u.email || 'Signed in'}</span>
            <span class="small muted" style={{ display: 'block' }}>Name, photo and birthday</span>
          </span>
          <span class="tag">Edit</span>
        </button>

        <Notifications />

        <section class="settings-group" aria-labelledby="set-layers">
          <h2 id="set-layers">Calendar layers</h2>
          <LayerSwitches toggles={overlays} />
          <p class="tiny muted" style={{ margin: '8px 4px 0' }}>Small markers on the calendar, in My dates and in every group. Only you see your choices.</p>
        </section>

        <section class="settings-group" aria-labelledby="set-look">
          <h2 id="set-look">Appearance</h2>
          <div class="card stack">
            <div class="seg theme-seg" role="group" aria-label="Appearance">
              {[['system', 'Match phone', 'phone'], ['light', 'Light', 'sun'], ['dark', 'Dark', 'moon']].map(([id, label, icon]) => (
                <button key={id} aria-pressed={theme === id} onClick={() => chooseTheme(id)}><Icon name={icon} size={16} /> {label}</button>
              ))}
            </div>
          </div>
        </section>

        <SignInMethods />

        <section class="settings-group" aria-labelledby="set-help">
          <h2 id="set-help">Help</h2>
          <div class="list">
            <button class="list-item" onClick={() => { tourReplay.value = true; }}><Icon name="sparkles" /><span class="grow label">Replay the tour</span><Icon name="chevR" class="chev" /></button>
            {!pf.standalone && (
              <button class="list-item" onClick={() => setSheet('install')}><Icon name="phone" /><span class="grow label">Add to your home screen</span><Icon name="chevR" class="chev" /></button>
            )}
            <a class="list-item" href="/privacy"><Icon name="lock" /><span class="grow label">Privacy policy</span><Icon name="chevR" class="chev" /></a>
          </div>
        </section>

        <section class="settings-group" aria-labelledby="set-account">
          <h2 id="set-account">Account</h2>
          <div class="list">
            <button class="list-item" onClick={leave}><Icon name="logout" /><span class="grow label">Sign out</span></button>
            <button class="list-item" onClick={() => setSheet('delete')} style={{ color: 'var(--danger)' }}><Icon name="trash" /><span class="grow label">Delete my account</span></button>
          </div>
        </section>

        <FeedbackButton onClick={() => setSheet('feedback')} />
        <AppFooter />
      </main>
      {sheet === 'feedback' && <FeedbackSheet onClose={() => setSheet(null)} />}
      {sheet === 'profile' && (
        <Sheet title="Your profile" onClose={() => setSheet(null)} dirty={() => profileDirty.current}>
          {(close) => <ProfileForm dirtyRef={profileDirty} onSaved={() => { toast('Profile saved'); close(); }} />}
        </Sheet>
      )}
      {sheet === 'install' && <Sheet title="Add to your home screen" onClose={() => setSheet(null)}><InstallHelp /></Sheet>}
      {sheet === 'delete' && <DeleteAccount onClose={() => setSheet(null)} />}
    </div>
  );
}

export { DeleteAccount };

// Invite by link and QR code.
import { profile } from '../store/session.js';
import qrcode from 'qrcode-generator';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { Icon } from './icons.jsx';
import { Avatar, Sheet, toast, confirmDialog, useAction } from './kit.jsx';
import { inviteEmail, inviteMember, looksLikeEmail, peopleIKnow, pendingFor, reissueMyInvites } from '../store/directInvites.js';
import { resetInvite } from '../store/calendarOps.js';
import { haptic } from '../lib/util.js';
import { publicOrigin } from '../native.js';
import { inviteMessage } from '../lib/appLinks.js';
import { linkHints } from '../lib/pending.js';
import { QUEUED, savedText } from '../lib/settle.js';
import { firstName } from '../lib/links.js';

// The link says who it's from and what it's for, so the sign in page can say so before anyone signs in.
export const inviteUrl = (token, { name, by } = {}) => {
  const q = new URLSearchParams();
  if (name) q.set('g', String(name).slice(0, 60));
  if (by) q.set('by', firstName(by).slice(0, 30));
  const s = q.toString();
  return `${publicOrigin()}/join/${token}${s ? `?${s}` : ''}`;
};
/** What an invite link says about itself: { group, by } (may be empty), kept through sign in. */
export const inviteHints = (token) => linkHints({ token });

export function QR({ text, size = 220 }) {
  const { d, n } = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const count = qr.getModuleCount();
    let path = '';
    for (let r = 0; r < count; r++) for (let c = 0; c < count; c++) if (qr.isDark(r, c)) path += `M${c} ${r}h1v1h-1z`;
    return { d: path, n: count };
  }, [text]);
  return (
    <svg class="qr" viewBox={`-3 -3 ${n + 6} ${n + 6}`} width={size} height={size} role="img" aria-label="QR code for the invite link" shape-rendering="crispEdges">
      <rect x="-3" y="-3" width={n + 6} height={n + 6} fill="#fff" />
      <path d={d} fill="#1E0B3A" />
    </svg>
  );
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
    return ok;
  }
}

export function InviteSheet({ calId, cal, isAdmin, onClose }) {
  const url = inviteUrl(cal.inviteToken, { name: cal.name, by: profile.value && profile.value.displayName });
  const [busy, run] = useAction();
  const copy = async () => {
    if (await copyText(url)) { haptic(10); toast('Invite link copied'); }
    else toast('Couldn\'t copy. Press and hold the link to copy it.', { bad: true });
  };
  const share = async () => {
    try { await navigator.share({ title: 'The Get Together', text: inviteMessage({ group: cal.name, url, from: true }) }); }
    catch { /* cancelled */ }
  };
  const reset = async () => {
    const ok = await confirmDialog({
      title: 'Reset the invite?', danger: true, confirmLabel: 'Reset invite',
      body: 'The current link and QR code will stop working straight away. People already in the group are not affected. Invites you\'ve sent in the app go again with the new link.',
    });
    if (ok) {
      run(async () => {
        const { token, saved } = await resetInvite(calId);
        toast(savedText(saved, 'New invite link ready. The old one no longer works.', QUEUED.done), { duration: saved === 'queued' ? 6000 : 3800 });
        // My in-app invites carried the old link: they go again with the new one (beta round 4),
        // in the background. Only once the new link is on the server, or the rules would refuse them.
        if (saved !== 'queued') {
          reissueMyInvites(calId, token).then((n) => {
            if (n) toast(n === 1 ? 'Your app invite has gone again with the new link.' : `Your ${n} app invites have gone again with the new link.`);
          }).catch(() => {});
        }
      });
    }
  };
  return (
    <Sheet title="Invite people" onClose={onClose}>
      <div class="stack lg center">
        <AppInvites calId={calId} cal={cal} />
        <div class="divider"><span>or invite anyone with a link</span></div>
        <p class="muted">Show this code, or send the link. Anyone with it can join <strong>{cal.name}</strong>.</p>
        <div class="qr-wrap"><QR text={url} /></div>
        <p class="invite-link small" aria-label="Invite link">{url}</p>
        {/* WhatsApp across the top, Copy link and Share side by side below: fits the smallest
            phone, and each one goes onto its own line with the biggest text (beta round 5). */}
        <div class="invite-actions">
          <a class="btn whatsapp block" href={`https://wa.me/?text=${encodeURIComponent(inviteMessage({ group: cal.name, url, from: true }))}`} target="_blank" rel="noopener">
            <Icon name="share" size={18} /> Send on WhatsApp
          </a>
          <div class="invite-actions-pair">
            <button class="btn primary" onClick={copy}><Icon name="copy" size={18} /> Copy link</button>
            {navigator.share && <button class="btn" onClick={share}><Icon name="share" size={18} /> Share</button>}
          </div>
        </div>
        {isAdmin && (
          <button class="link-btn" onClick={reset} disabled={busy}><Icon name="refresh" size={16} /> Reset invite link</button>
        )}
      </div>
    </Sheet>
  );
}

/** Invite someone who already uses the app: tap a person you know, or type their email. */
function AppInvites({ calId, cal }) {
  const [people, setPeople] = useState(null);
  const [sent, setSent] = useState(new Set());
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [busy, run] = useAction();
  useEffect(() => {
    let live = true;
    Promise.all([peopleIKnow(calId), pendingFor(calId).catch(() => new Set())])
      .then(([list, pending]) => { if (live) { setPeople(list); setSent(pending); } })
      .catch(() => { if (live) setPeople([]); });
    return () => { live = false; };
  }, [calId]);
  const mark = (key) => setSent((prev) => new Set([...prev, key]));
  const invite = (p) => run(async () => {
    const r = await inviteMember(calId, cal, p.uid);
    haptic(10); mark(p.uid);
    toast(r === 'already' ? `${p.name} already has an invite waiting.` : r === 'queued' ? QUEUED.invite : `Invite sent to ${p.name}. It's waiting on their home page.`,
      { duration: r === 'queued' ? 6000 : 3800 });
  });
  const byEmail = (e) => {
    e.preventDefault();
    if (!looksLikeEmail(email)) {
      setEmailError(email.trim() ? 'That email address doesn\'t look right.' : 'Type their email address first.');
      const el = document.getElementById('ai-email');
      if (el) el.focus();
      return;
    }
    setEmailError('');
    run(async () => {
      const r = await inviteEmail(calId, cal, email);
      haptic(10); mark(email.trim().toLowerCase()); setEmail('');
      toast(r === 'already' ? 'That email already has an invite waiting.'
        : r === 'queued' ? `${QUEUED.invite} If they don't use the app yet, send them the link below too.`
          : 'Invite sent. If they use the app with that email, it\'s waiting on their home page. If not, send them the link below too.', { duration: 6000 });
    });
  };
  return (
    <section class="app-invites stack" aria-labelledby="ai-title">
      <h3 id="ai-title">Invite someone who uses the app</h3>
      <p class="small muted">It pops up on their home page, and they join with one tap.</p>
      {people === null ? <p class="small muted">Finding people you know...</p> : people.length > 0 && (
        <ul class="ai-people">
          {people.map((p) => {
            const done = sent.has(p.uid);
            return (
              <li key={p.uid}>
                <Avatar name={p.name} uid={p.uid} size={36} />
                <span class="grow truncate">{p.name}</span>
                <button class={`btn sm${done ? '' : ' primary'}`} disabled={busy || done} onClick={() => invite(p)}>
                  {done ? <><Icon name="check" size={16} /> Invited</> : 'Invite'}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {people !== null && people.length === 0 && <p class="small muted">People you share another group with will show here.</p>}
      <form class="row ai-email" onSubmit={byEmail} noValidate>
        <input id="ai-email" class="input grow" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" spellcheck={false}
          placeholder="Their email address" aria-label="Their email address" value={email}
          aria-invalid={emailError ? 'true' : undefined} aria-describedby={emailError ? 'ai-email-error' : undefined}
          onInput={(e) => { setEmail(e.currentTarget.value); if (emailError) setEmailError(''); }} />
        <button class="btn primary" type="submit" disabled={busy}>Send</button>
      </form>
      {emailError && <p class="error-text" id="ai-email-error" role="alert">{emailError}</p>}
    </section>
  );
}

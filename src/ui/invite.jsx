// Invite by link and QR code.
import qrcode from 'qrcode-generator';
import { useMemo } from 'preact/hooks';
import { Icon } from './icons.jsx';
import { Sheet, toast, confirmDialog, useAction } from './kit.jsx';
import { resetInvite } from '../store/calendarOps.js';
import { haptic } from '../lib/util.js';
import { publicOrigin } from '../native.js';

export const inviteUrl = (token) => `${publicOrigin()}/join/${token}`;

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
  const url = inviteUrl(cal.inviteToken);
  const [busy, run] = useAction();
  const copy = async () => {
    if (await copyText(url)) { haptic(10); toast('Invite link copied'); }
    else toast('Couldn\'t copy. Press and hold the link to copy it.', { bad: true });
  };
  const share = async () => {
    try { await navigator.share({ title: 'The Get Together', text: `Join "${cal.name}" on The Get Together so we can find a date.`, url }); }
    catch { /* cancelled */ }
  };
  const reset = async () => {
    const ok = await confirmDialog({
      title: 'Reset the invite?', danger: true, confirmLabel: 'Reset invite',
      body: 'The current link and QR code will stop working straight away. People already in the calendar are not affected.',
    });
    if (ok) run(async () => { await resetInvite(calId); toast('New invite link ready. The old one no longer works.'); });
  };
  return (
    <Sheet title="Invite people" onClose={onClose}>
      <div class="stack lg center">
        <p class="muted">Show this code, or send the link. Anyone with it can join <strong>{cal.name}</strong>.</p>
        <div class="qr-wrap"><QR text={url} /></div>
        <p class="invite-link small" aria-label="Invite link">{url}</p>
        <div class="row" style={{ justifyContent: 'center' }}>
          <button class="btn primary" onClick={copy} data-autofocus><Icon name="copy" size={18} /> Copy link</button>
          {navigator.share && <button class="btn" onClick={share}><Icon name="share" size={18} /> Share</button>}
        </div>
        {isAdmin && (
          <button class="link-btn" onClick={reset} disabled={busy}><Icon name="refresh" size={16} /> Reset invite link</button>
        )}
      </div>
    </Sheet>
  );
}

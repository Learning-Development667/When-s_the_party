// Shared building blocks: avatars, sheets, toasts, confirm dialogs, switches.
import { signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { createPortal } from 'preact/compat';
import { Icon } from './icons.jsx';
import { initials, colourFor, haptic, friendlyError } from '../lib/util.js';
import { back } from '../router.js';

/* ---------- Toasts ---------- */
const toasts = signal([]);
let toastId = 0;
export function toast(message, { bad = false, action = null, duration = 3800 } = {}) {
  if (!message) return;
  const id = ++toastId;
  toasts.value = [...toasts.value.slice(-2), { id, message, bad, action }];
  if (duration) setTimeout(() => { toasts.value = toasts.value.filter((t) => t.id !== id); }, duration);
  return id;
}
export function Toasts() {
  return (
    <div class="toasts" role="status" aria-live="polite">
      {toasts.value.map((t) => (
        <div key={t.id} class={`toast${t.bad ? ' bad' : ''}`}>
          <span>{t.message}</span>
          {t.action && <button onClick={() => { t.action.run(); toasts.value = toasts.value.filter((x) => x.id !== t.id); }}>{t.action.label}</button>}
        </div>
      ))}
    </div>
  );
}

/* ---------- Sheet (bottom sheet on phones, dialog on desktop) ---------- */
let openSheets = 0;
export function Sheet({ title, onClose, children, footer, labelledBy }) {
  const ref = useRef(null);
  const [closing, setClosing] = useState(false);
  const close = () => {
    if (closing) return;
    setClosing(true);
    setTimeout(() => onClose && onClose(), 170);
  };
  useEffect(() => {
    const previous = document.activeElement;
    openSheets += 1;
    document.body.style.overflow = 'hidden';
    const node = ref.current;
    const focusable = () => Array.from(node.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')).filter((el) => !el.disabled && el.offsetParent !== null);
    const first = node.querySelector('[data-autofocus]') || node;
    first.focus({ preventScroll: true });
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); close(); }
      if (e.key === 'Tab') {
        const items = focusable();
        if (!items.length) return;
        const a = items[0]; const z = items[items.length - 1];
        if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
        else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
      }
    };
    node.addEventListener('keydown', onKey);
    return () => {
      node.removeEventListener('keydown', onKey);
      openSheets -= 1;
      if (openSheets <= 0) { openSheets = 0; document.body.style.overflow = ''; }
      if (previous && previous.focus) { try { previous.focus({ preventScroll: true }); } catch { /* ignore */ } }
    };
  }, []);
  const id = labelledBy || 'sheet-title';
  // Rendered straight into <body> so it always sits over the whole screen.
  return createPortal(
    <div class={`overlay${closing ? ' closing' : ''}`} onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div class="sheet" role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} ref={ref}>
        <div class="sheet-grip" aria-hidden="true" />
        <div class="sheet-head">
          <h2 id={id}>{title}</h2>
          <button class="icon-btn" onClick={close} aria-label="Close"><Icon name="x" /></button>
        </div>
        <div class="sheet-body">{typeof children === 'function' ? children(close) : children}</div>
        {footer && <div class="sheet-foot">{typeof footer === 'function' ? footer(close) : footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/* ---------- Confirm dialog (promise based) ---------- */
const dialog = signal(null);
export function confirmDialog({ title, body, confirmLabel = 'OK', cancelLabel = 'Cancel', danger = false }) {
  return new Promise((resolve) => { dialog.value = { title, body, confirmLabel, cancelLabel, danger, resolve }; });
}
export function Dialogs() {
  const d = dialog.value;
  if (!d) return null;
  const done = (answer) => { dialog.value = null; d.resolve(answer); };
  return (
    <Sheet title={d.title} onClose={() => done(false)} labelledBy="confirm-title"
      footer={(close) => (<>
        <button class="btn" onClick={close}>{d.cancelLabel}</button>
        <button class={`btn ${d.danger ? 'danger' : 'primary'}`} data-autofocus onClick={() => { haptic(12); done(true); }}>{d.confirmLabel}</button>
      </>)}>
      {typeof d.body === 'string' ? <p class="muted">{d.body}</p> : d.body}
    </Sheet>
  );
}

/* ---------- Bits ---------- */
export function Avatar({ name, photo, uid, size = 40, title }) {
  return (
    <span class="avatar" style={{ '--size': `${size}px`, background: photo && photo.startsWith('data:image/') ? 'var(--surface-2)' : colourFor(uid || name) }} title={title} aria-hidden="true">
      {photo && photo.startsWith('data:image/') ? <img src={photo} alt="" loading="lazy" /> : initials(name)}
    </span>
  );
}

export function Switch({ checked, onChange, label, disabled, id }) {
  return (
    <span class="switch">
      <input id={id} type="checkbox" role="switch" checked={checked} disabled={disabled} aria-label={label}
        onChange={(e) => { haptic(8); onChange(e.currentTarget.checked); }} />
      <span class="track" aria-hidden="true" />
    </span>
  );
}

export function Spinner() { return <span class="spinner" role="status" aria-label="Loading" />; }

export function Empty({ icon = 'sparkles', title, children, action }) {
  return (
    <div class="empty">
      <div class="art" aria-hidden="true"><Icon name={icon} size={44} /></div>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function TopBar({ title, backTo, onBack, right, children }) {
  return (
    <header class="topbar">
      {(backTo || onBack) && (
        <button class="icon-btn" aria-label="Back" onClick={() => (onBack ? onBack() : back(backTo))}><Icon name="back" /></button>
      )}
      {children || <h1>{title}</h1>}
      {right}
    </header>
  );
}

export function Busy({ label = 'Loading' }) {
  return <div class="center" style={{ padding: '48px 0' }}><Spinner /><p class="sr-only">{label}</p></div>;
}

/** Runs an async action with a busy flag and friendly error toasts. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const run = async (fn, onError) => {
    if (busy) return undefined;
    setBusy(true);
    try { return await fn(); }
    catch (err) {
      console.error(err);
      if (onError) onError(err);
      else toast(err && err.userMessage ? err.userMessage : friendlyError(err), { bad: true });
      return undefined;
    } finally { if (alive.current) setBusy(false); }
  };
  return [busy, run];
}

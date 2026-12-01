// Shared building blocks: avatars, sheets, toasts, confirm dialogs, switches.
import { signal } from '@preact/signals';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { createPortal } from 'preact/compat';
import { Icon } from './icons.jsx';
import { initials, colourFor, haptic, friendlyError } from '../lib/util.js';
import { back } from '../router.js';
import { focusEl, restoreTarget } from '../lib/focusLater.js';
import { isHidden } from '../lib/hiddenList.js';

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
const sheetStack = []; // the open pop-ups' history steps, newest last
let sheetSeq = 0;
// A pop-up closed by a button gives its history step back a moment later. If another opens in
// the same moment (Suggest from a day's panel), that one takes the step over instead, so the
// Back from the first can't close the second.
let handoff = null;
/**
 * Moving to another screen from a button inside a pop-up: close the pop-up first, then call
 * this. It waits for the pop-up's own Back step to finish (or 400ms at most), so that step can't
 * land after the move and take the person straight back (beta round 4).
 */
export function afterSheetClosed(fn) {
  let done = false;
  let timer = null;
  const go = () => {
    if (done) return;
    done = true;
    window.removeEventListener('popstate', go);
    clearTimeout(timer);
    setTimeout(fn, 0);
  };
  window.addEventListener('popstate', go);
  timer = setTimeout(go, 400);
}
/**
 * dirty: true (or a function returning true) when the pop-up holds something the person has
 * typed or picked. Closing it then (tapping outside, Escape, the X or the phone's Back) asks
 * first. Buttons inside that call close() after saving are not asked.
 */
export function Sheet({ title, onClose, children, footer, labelledBy, dirty }) {
  const ref = useRef(null);
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const close = () => {
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    setTimeout(() => onClose && onClose(), 170);
  };
  const isDirty = () => (typeof dirtyRef.current === 'function' ? dirtyRef.current() : !!dirtyRef.current);
  const askingRef = useRef(false);
  /** Close by tapping outside, Escape, the X or Back: ask first if something would be lost. */
  const requestClose = async () => {
    if (closingRef.current || askingRef.current) return false;
    if (isDirty()) {
      askingRef.current = true;
      const ok = await confirmDialog({ title: 'Discard this?', body: 'What you\'ve typed or picked here will be lost.', confirmLabel: 'Discard', cancelLabel: 'Keep editing', danger: true });
      askingRef.current = false;
      if (!ok) return false;
    }
    close();
    return true;
  };
  // The phone's Back gesture closes the pop-up, not the screen underneath.
  // A layout effect, so it runs in the same moment as the previous pop-up's cleanup.
  useLayoutEffect(() => {
    const token = `s${++sheetSeq}`;
    const path = location.pathname;
    sheetStack.push(token);
    if (handoff && handoff.path === path) {
      handoff.cancel = true; handoff = null;
      history.replaceState({ ...(history.state || {}), gtSheet: token }, '');
    } else history.pushState({ ...(history.state || {}), gtSheet: token }, '');
    const onPop = async () => {
      if (sheetStack[sheetStack.length - 1] !== token) return; // only the top pop-up answers
      if (history.state && history.state.gtSheet === token) return;
      if (location.pathname !== path) return;
      const closed = await requestClose();
      if (!closed) history.pushState({ ...(history.state || {}), gtSheet: token }, ''); // stayed open: put the step back
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      const i = sheetStack.indexOf(token);
      if (i >= 0) sheetStack.splice(i, 1);
      // Closed by a button: take our history step off again (unless the screen moved on,
      // or another pop-up opens straight away and takes the step over).
      if (history.state && history.state.gtSheet === token && location.pathname === path) {
        const h = { path, cancel: false };
        handoff = h;
        queueMicrotask(() => {
          if (handoff === h) handoff = null;
          if (!h.cancel && history.state && history.state.gtSheet === token) history.back();
        });
      }
    };
  }, []);
  useEffect(() => {
    const previous = document.activeElement;
    openSheets += 1;
    document.body.style.overflow = 'hidden';
    const node = ref.current;
    const focusable = () => Array.from(node.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')).filter((el) => !el.disabled && el.offsetParent !== null);
    // A field or a confirm button that asked for it, or else the pop-up's own heading, so a
    // screen reader starts by saying what the pop-up is for, never on a Done button at the
    // bottom (beta round 5).
    const head = node.querySelector('.sheet-head h2');
    const first = node.querySelector('[data-autofocus]') || head || node;
    first.focus({ preventScroll: true });
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); requestClose(); }
      if (e.key === 'Tab') {
        const items = focusable();
        if (!items.length) return;
        const a = items[0]; const z = items[items.length - 1];
        const at = document.activeElement;
        // Focus on the pop-up itself (nothing inside asked for it) counts as before the first
        // item, so Shift+Tab wraps to the last one instead of escaping to the page behind.
        const before = at === node || at === head || !node.contains(at);
        if (e.shiftKey && (at === a || before)) { e.preventDefault(); z.focus(); }
        else if (!e.shiftKey && (at === z || (before && at !== node))) { e.preventDefault(); a.focus(); }
      }
    };
    node.addEventListener('keydown', onKey);
    return () => {
      node.removeEventListener('keydown', onKey);
      openSheets -= 1;
      if (openSheets <= 0) { openSheets = 0; document.body.style.overflow = ''; }
      // Back to what opened it, or the page's heading if that has gone (beta round 3).
      const to = restoreTarget(previous);
      if (to) focusEl(to, { preventScroll: true });
    };
  }, []);
  const id = labelledBy || 'sheet-title';
  // Rendered straight into <body> so it always sits over the whole screen.
  return createPortal(
    <div class={`overlay${closing ? ' closing' : ''}`} onMouseDown={(e) => { if (e.target === e.currentTarget) requestClose(); }}>
      <div class="sheet" role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} ref={ref}>
        <div class="sheet-grip" aria-hidden="true" />
        <div class="sheet-head">
          <h2 id={id} tabIndex={-1}>{title}</h2>
          <button class="icon-btn" onClick={requestClose} aria-label="Close"><Icon name="x" /></button>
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
/** Closes the open question as if Cancel was tapped: what it asked about has just changed (beta round 3). */
export function closeDialog() {
  const d = dialog.value;
  if (!d) return;
  dialog.value = null;
  d.resolve(false);
}
export function Dialogs() {
  const d = dialog.value;
  if (!d) return null;
  const done = (answer) => { dialog.value = null; d.resolve(answer); };
  return (
    <Sheet title={d.title} onClose={() => done(false)} labelledBy="confirm-title"
      footer={(close) => (<>
        {/* For something dangerous, the safe choice is the one already highlighted. */}
        <button class="btn" onClick={close} data-autofocus={d.danger ? true : undefined}>{d.cancelLabel}</button>
        <button class={`btn ${d.danger ? 'danger' : 'primary'}`} data-autofocus={d.danger ? undefined : true} onClick={() => { haptic(12); done(true); }}>{d.confirmLabel}</button>
      </>)}>
      {typeof d.body === 'string' ? <p class="muted">{d.body}</p> : d.body}
    </Sheet>
  );
}

/* ---------- Bits ---------- */
export function Avatar({ name, photo: given, uid, size = 40, title }) {
  // Someone I've hidden never shows me their photo (beta round 5): their initials instead.
  const photo = isHidden(uid) ? null : given;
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

/** wide: for screens whose page is .page.wide (1180px), so the header lines up with it. */
export function TopBar({ title, backTo, onBack, right, children, wide = false }) {
  return (
    <header class={`topbar${wide ? ' wide' : ''}`}>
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
  // A ref, not just state: a quick double tap arrives before the screen updates.
  const running = useRef(false);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const run = async (fn, onError) => {
    if (running.current) return undefined;
    running.current = true;
    setBusy(true);
    try { return await fn(); }
    catch (err) {
      console.error(err);
      if (onError) onError(err);
      else toast(err && err.userMessage ? err.userMessage : friendlyError(err), { bad: true });
      return undefined;
    } finally { running.current = false; if (alive.current) setBusy(false); }
  };
  return [busy, run];
}

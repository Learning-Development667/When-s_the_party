// The short first-time tour. Skippable, and can be replayed from Settings.
import { signal } from '@preact/signals';
import { useEffect, useRef, useState } from 'preact/hooks';
import { createPortal } from 'preact/compat';
import { Icon } from './icons.jsx';
import { toast } from './kit.jsx';
import { updateSettings } from '../store/profile.js';
import { profile } from '../store/session.js';
import { pushState, refreshPushState, enablePush } from '../store/push.js';
import { haptic, platform } from '../lib/util.js';

export const tourReplay = signal(false);

// One short sentence per card, so each fits on the smallest iPhone without scrolling.
const SLIDES = [
  { icon: 'party', title: 'Welcome to The Get Together', text: 'Find a date your friends can all make, then plan the party.' },
  { icon: 'edit', title: 'Mark your dates', text: 'Tap My dates on Home and mark the days you\'re busy. Every group you\'re in uses them, and nobody sees why.' },
  { icon: 'sparkles', title: 'See the best day', text: 'Each group shows its best date at the top. Mint days are when everyone\'s free.' },
  { icon: 'check', title: 'Suggest it and vote', text: 'Suggest a party and everyone votes Going, Maybe or Can\'t.' },
  { icon: 'bell', title: 'Don\'t miss the party', text: 'Turn on notifications to hear about new parties, votes closing and birthdays.', last: true },
];

export function Tour() {
  const p = profile.value;
  // Replaced by the "What's next" steps on the home page; only shown when replayed from Settings.
  const open = tourReplay.value;
  const [step, setStep] = useState(0);
  const ref = useRef(null);
  const returnTo = useRef(null);
  useEffect(() => {
    if (!open) return;
    // Remember where focus was (Replay the tour in Settings), to put it back when the tour closes.
    const at = document.activeElement;
    returnTo.current = at && at !== document.body ? at : null;
    setStep(0); refreshPushState();
  }, [open]);
  useEffect(() => { if (open && ref.current) ref.current.focus({ preventScroll: true }); }, [open, step]);
  if (!open) return null;

  const finish = () => {
    tourReplay.value = false;
    if (p && p.tourSeen !== true) updateSettings({ tourSeen: true }).catch(() => {});
    const back = returnTo.current;
    returnTo.current = null;
    // After the tour has gone, so focus isn't pulled into it as it closes.
    if (back) setTimeout(() => { if (back.isConnected && back.focus) back.focus({ preventScroll: true }); }, 0);
  };
  const slide = SLIDES[step];
  const next = () => { haptic(8); if (step < SLIDES.length - 1) setStep(step + 1); else finish(); };
  const turnOn = async () => {
    try { await enablePush(); toast('Notifications are on.'); }
    catch (err) { toast((err && err.userMessage) || 'Couldn\'t turn notifications on. You can try again in Settings.', { bad: true }); }
  };
  const pf = platform();
  const state = pushState.value;

  return createPortal(
    <div class="overlay tour-overlay" onKeyDown={(e) => {
      if (e.key === 'Escape') { finish(); return; }
      if (e.key !== 'Tab' || !ref.current) return;
      const items = Array.from(ref.current.querySelectorAll('button')).filter((el) => !el.disabled);
      if (!items.length) return;
      const first = items[0]; const last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }}>
      <div class="tour" role="dialog" aria-modal="true" aria-labelledby="tour-title" tabIndex={-1} ref={ref}>
        <button class="link-btn tour-skip" onClick={finish}>Skip</button>
        <div class="tour-art" key={step} aria-hidden="true"><Icon name={slide.icon} size={56} /></div>
        <h2 id="tour-title">{slide.title}</h2>
        <p>{slide.text}</p>
        {slide.last && state === 'off' && <button class="btn" onClick={turnOn}><Icon name="bell" size={18} /> Turn on notifications</button>}
        {slide.last && state === 'on' && <p class="notice small">Notifications are on for this device.</p>}
        {slide.last && state === 'needs-install' && (
          <p class="notice warn small">On iPhone, add the app to your home screen first: in Safari tap Share, then "Add to Home Screen". Then switch notifications on in Settings.</p>
        )}
        {slide.last && !pf.standalone && state !== 'needs-install' && <p class="small muted">Tip: add the app to your home screen from Settings for the full experience.</p>}
        <div class="tour-dots" role="img" aria-label={`Step ${step + 1} of ${SLIDES.length}`}>
          {SLIDES.map((_, i) => <i key={i} class={i === step ? 'on' : ''} />)}
        </div>
        <div class="row" style={{ width: '100%' }}>
          {step > 0 && <button class="btn" onClick={() => setStep(step - 1)}>Back</button>}
          <button class="btn party grow" onClick={next}>{step < SLIDES.length - 1 ? 'Next' : 'Let\'s go'}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

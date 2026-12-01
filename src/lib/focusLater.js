// Moving keyboard focus somewhere sensible after the thing that had it disappears (beta round 3:
// after "Yes, it's on" or "Suggest it" focus fell back to the top of the page).

/** Makes an element focusable from script (not a Tab stop) and focuses it. */
export function focusEl(el, { preventScroll = false } = {}) {
  if (!el || !el.focus) return false;
  if (el.getAttribute && el.getAttribute('tabindex') === null && !/^(A|BUTTON|INPUT|SELECT|TEXTAREA)$/.test(el.tagName || '')) el.setAttribute('tabindex', '-1');
  try { el.focus({ preventScroll }); } catch { return false; }
  return true;
}

/**
 * Where focus goes when a pop-up closes: back to what opened it, or, when that has gone (the
 * Confirm button is removed once a party is confirmed), to the page's main heading.
 */
export function restoreTarget(previous, doc = globalThis.document) {
  // Nothing had focus (a tap on an iPhone leaves it on the page): leave it be, as before.
  if (!previous || !previous.focus || previous === (doc && doc.body)) return null;
  if (previous.isConnected !== false) return previous;
  if (!doc) return null;
  return doc.querySelector('main h1') || doc.querySelector('main h2') || doc.querySelector('h1');
}

/**
 * Focuses the element matching selector once it is on screen (a screen may still be loading),
 * after pop-ups have finished closing. Gives up after timeout ms. Returns a cancel function.
 */
export function focusWhenReady(selector, { delay = 220, every = 60, timeout = 4000, doc = globalThis.document } = {}) {
  let timer = null;
  let stopped = false;
  const started = Date.now();
  const tryNow = () => {
    if (stopped || !doc) return;
    const el = doc.querySelector(selector);
    if (el && focusEl(el)) { stopped = true; return; }
    if (Date.now() - started >= timeout) { stopped = true; return; }
    timer = setTimeout(tryNow, every);
  };
  timer = setTimeout(tryNow, delay);
  return () => { stopped = true; clearTimeout(timer); };
}

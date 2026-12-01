// The real height of the bars stuck to the top of the screen, as CSS variables, so the bar
// under the tabs sits right under them and a month scrolled into view lands just below them
// (whatever the text size or screen). Elements marked data-sticky are measured:
//   --tabs-h    the group's tabs (data-sticky="tabs"), 0 when they scroll away
//   --sticky-h  the bottom edge of the lowest stuck bar, safe area included
import { useLayoutEffect } from 'preact/hooks';

let users = 0;

function measure() {
  const root = document.documentElement;
  let bottom = 0; let tabs = 0;
  for (const el of document.querySelectorAll('[data-sticky]')) {
    const cs = getComputedStyle(el);
    if (cs.position !== 'sticky' && cs.position !== 'fixed') continue;
    const h = el.getBoundingClientRect().height;
    if (el.getAttribute('data-sticky') === 'tabs') tabs = h;
    else bottom = Math.max(bottom, (parseFloat(cs.top) || 0) + h);
  }
  // The tabs' own bottom edge counts too (top + height).
  const t = document.querySelector('[data-sticky="tabs"]');
  if (tabs && t) bottom = Math.max(bottom, (parseFloat(getComputedStyle(t).top) || 0) + tabs);
  root.style.setProperty('--tabs-h', `${Math.round(tabs)}px`);
  if (bottom) root.style.setProperty('--sticky-h', `${Math.round(bottom)}px`);
  else root.style.removeProperty('--sticky-h');
}

/** Keeps --tabs-h and --sticky-h up to date while this screen is open. `key` re-measures when it changes. */
export function useStickyArea(key) {
  useLayoutEffect(() => {
    users += 1;
    measure();
    // Measured again after the first layout: the bar under the tabs moves once the tabs are known.
    const raf = requestAnimationFrame(measure);
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => measure()) : null;
    if (ro) document.querySelectorAll('[data-sticky]').forEach((el) => ro.observe(el));
    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(raf);
      if (ro) ro.disconnect();
      window.removeEventListener('resize', measure);
      users -= 1;
      if (users <= 0) {
        users = 0;
        document.documentElement.style.removeProperty('--tabs-h');
        document.documentElement.style.removeProperty('--sticky-h');
      } else requestAnimationFrame(measure); // another screen part is still using it
    };
  }, [key]);
}

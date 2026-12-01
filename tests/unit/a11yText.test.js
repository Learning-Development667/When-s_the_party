import { describe, it, expect, vi, afterEach } from 'vitest';
import { mustHaveLabel, mustHaveSpoken, placeLink, placeShort, todayLabel } from '../../src/lib/a11yText.js';
import { focusEl, focusWhenReady, restoreTarget } from '../../src/lib/focusLater.js';

describe('beta round 3, item 14: the must-have chip fits a small phone', () => {
  it('shows one or two first names in full', () => {
    expect(mustHaveLabel(['Ada Lovelace'])).toBe('Must have: Ada');
    expect(mustHaveLabel(['Ada Lovelace', 'Ben Jones'])).toBe('Must have: Ada and Ben');
  });
  it('shows two names then "and N more"', () => {
    expect(mustHaveLabel(['Ada', 'Ben', 'Cat'])).toBe('Must have: Ada, Ben and 1 more');
    expect(mustHaveLabel(['Ada', 'Ben', 'Cat', 'Dan', 'Eve'])).toBe('Must have: Ada, Ben and 3 more');
  });
  it('keeps full names when two share a first name', () => {
    expect(mustHaveLabel(['Sam Jones', 'Sam Smith'])).toBe('Must have: Sam Jones and Sam Smith');
    expect(mustHaveLabel(['Sam Jones', 'Ada', 'Sam Smith'])).toBe('Must have: Sam Jones, Ada and 1 more');
  });
  it('ignores blanks, and says nothing with nobody', () => {
    expect(mustHaveLabel([])).toBe('');
    expect(mustHaveLabel(['', '  ', 'Ada'])).toBe('Must have: Ada');
  });
  it('a screen reader hears everyone in full', () => {
    expect(mustHaveSpoken(['Ada Lovelace'])).toBe('Must have: Ada Lovelace');
    expect(mustHaveSpoken(['Ada', 'Ben', 'Cat Smith', 'Dan'])).toBe('Must have: Ada, Ben, Cat Smith and Dan');
    expect(mustHaveSpoken([])).toBe('');
  });
});

describe('beta round 3, item 26: today is said out loud', () => {
  it('starts today\'s label with "Today, " and leaves other days alone', () => {
    expect(todayLabel('Tuesday 1 December. Free', true)).toBe('Today, Tuesday 1 December. Free');
    expect(todayLabel('Wednesday 2 December. Free', false)).toBe('Wednesday 2 December. Free');
  });
});

describe('beta round 3, item 25: a pasted map link as the Place', () => {
  it('turns a map link into "Open map"', () => {
    const l = placeLink('https://maps.app.goo.gl/AbCdEfGhIjKlMnOp123');
    expect(l).toMatchObject({ label: 'Open map', host: 'maps.app.goo.gl', short: 'Map link' });
    expect(l.href).toBe('https://maps.app.goo.gl/AbCdEfGhIjKlMnOp123');
    expect(placeLink('https://www.google.com/maps/place/The+Crown/@51.5,-0.1,17z')).toMatchObject({ label: 'Open map', host: 'google.com' });
  });
  it('any other web address is "Open link", shown by its site', () => {
    expect(placeLink('http://www.thecrownpub.co.uk/bookings')).toMatchObject({ label: 'Open link', host: 'thecrownpub.co.uk', short: 'thecrownpub.co.uk' });
    expect(placeShort('https://thecrownpub.co.uk/a/very/long/path')).toBe('thecrownpub.co.uk');
  });
  it('leaves an ordinary place, or text with a link in it, as it is', () => {
    expect(placeLink('The Crown, Hackney')).toBeNull();
    expect(placeLink('The Crown https://maps.app.goo.gl/x')).toBeNull();
    expect(placeLink('javascript:alert(1)')).toBeNull();
    expect(placeLink('')).toBeNull();
    expect(placeShort(' The Crown ')).toBe('The Crown');
    expect(placeShort('https://maps.app.goo.gl/x')).toBe('Map link');
  });
});

/** A tiny stand-in for the page: elements that remember focus and tabindex. */
function fakeDoc() {
  const doc = { active: null, els: {}, body: { tagName: 'BODY', isConnected: true, focus() {} } };
  doc.make = (sel, tagName = 'H1') => {
    const attrs = {};
    const el = { tagName, isConnected: true, getAttribute: (k) => (k in attrs ? attrs[k] : null), setAttribute: (k, v) => { attrs[k] = v; }, focus: () => { doc.active = el; }, attrs };
    doc.els[sel] = el;
    return el;
  };
  doc.querySelector = (sel) => doc.els[sel] || null;
  return doc;
}

describe('beta round 3, item 23: focus goes somewhere sensible', () => {
  afterEach(() => vi.useRealTimers());

  it('a pop-up hands focus back to the button that opened it', () => {
    const doc = fakeDoc();
    const btn = doc.make('#btn', 'BUTTON');
    expect(restoreTarget(btn, doc)).toBe(btn);
  });
  it('when that button has gone, the page\'s main heading gets it', () => {
    const doc = fakeDoc();
    const btn = doc.make('#btn', 'BUTTON');
    btn.isConnected = false;
    const h1 = doc.make('main h1');
    expect(restoreTarget(btn, doc)).toBe(h1);
  });
  it('nothing focused before (a tap on an iPhone) stays as it was', () => {
    const doc = fakeDoc();
    doc.make('main h1');
    expect(restoreTarget(null, doc)).toBeNull();
    expect(restoreTarget(doc.body, doc)).toBeNull();
  });
  it('a heading is made focusable from script without becoming a Tab stop', () => {
    const doc = fakeDoc();
    const h1 = doc.make('main h1');
    expect(focusEl(h1)).toBe(true);
    expect(h1.attrs.tabindex).toBe('-1');
    expect(doc.active).toBe(h1);
    const btn = doc.make('#b', 'BUTTON');
    focusEl(btn);
    expect(btn.attrs.tabindex).toBeUndefined();
  });
  it('waits for the new party\'s heading to appear, then focuses it', () => {
    vi.useFakeTimers();
    const doc = fakeDoc();
    focusWhenReady('#party-title', { doc, delay: 200, every: 50, timeout: 2000 });
    vi.advanceTimersByTime(300);
    expect(doc.active).toBeNull();
    const h1 = doc.make('#party-title');
    vi.advanceTimersByTime(60);
    expect(doc.active).toBe(h1);
  });
  it('gives up quietly if the heading never comes', () => {
    vi.useFakeTimers();
    const doc = fakeDoc();
    focusWhenReady('#party-title', { doc, delay: 10, every: 50, timeout: 500 });
    vi.advanceTimersByTime(600);
    doc.make('#party-title');
    vi.advanceTimersByTime(1000);
    expect(doc.active).toBeNull();
  });
  it('can be cancelled', () => {
    vi.useFakeTimers();
    const doc = fakeDoc();
    doc.make('#party-title');
    const cancel = focusWhenReady('#party-title', { doc, delay: 100 });
    cancel();
    vi.advanceTimersByTime(500);
    expect(doc.active).toBeNull();
  });
});

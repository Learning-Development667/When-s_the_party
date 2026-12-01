import { describe, it, expect, beforeEach } from 'vitest';
import { cleanHints, firstName, hintsFrom, joinPathFromInput, joinPathFromParty, joinTokenFrom, looksLikeInviteToken, partySearch, safeDecode, switchAccountPath, tokenFromInput } from '../../src/lib/links.js';
import { googleCalendarUrl, partyShareText, partyUrl, phoneEvent } from '../../src/lib/partyLinks.js';

const TOKEN = 'AbCdEfGhIjKlMnOpQrStUv12';

describe('reading links safely', () => {
  it('a stray % never throws (a link cut short in a message)', () => {
    expect(safeDecode('abc%2')).toBe('abc%2');
    expect(safeDecode('a%2Fb')).toBe('a/b');
    expect(safeDecode('%E0%A4%A')).toBe('%E0%A4%A');
  });
  it('knows what a real invite code looks like', () => {
    expect(looksLikeInviteToken(TOKEN)).toBe(true);
    expect(looksLikeInviteToken('abc')).toBe(false);
    expect(looksLikeInviteToken('a/b')).toBe(false);
    expect(looksLikeInviteToken('')).toBe(false);
    expect(looksLikeInviteToken(`${TOKEN}%2`)).toBe(false);
  });
  it('finds the code in a pasted link or on its own', () => {
    expect(tokenFromInput(`https://x.web.app/join/${TOKEN}?g=Skidz&by=Olive`)).toBe(TOKEN);
    expect(tokenFromInput(`  ${TOKEN} `)).toBe(TOKEN);
    expect(tokenFromInput('hello there')).toBeNull();
  });
});

describe('invite hints survive pasting', () => {
  it('keeps who sent it and the group when a link is pasted into Join a group', () => {
    expect(joinPathFromInput(`https://x.web.app/join/${TOKEN}?g=Skidz%20Die%27n%20Out&by=Olive`))
      .toBe(`/join/${TOKEN}?g=Skidz+Die%27n+Out&by=Olive`);
    expect(joinPathFromInput(TOKEN)).toBe(`/join/${TOKEN}`);
    expect(joinPathFromInput('not a link')).toBeNull();
  });
  it('drops anything that is not a known hint, and trims long ones', () => {
    expect(cleanHints('?g=Skidz&evil=1&by=Olive#x')).toBe('?g=Skidz&by=Olive');
    expect(hintsFrom(`?by=${'x'.repeat(50)}`).by).toHaveLength(30);
    expect(hintsFrom('')).toEqual({ group: '', by: '', party: '' });
  });
  it('first names only', () => {
    expect(firstName('  Olive  Oyl ')).toBe('Olive');
    expect(firstName('')).toBe('');
  });
});

describe('links kept through sign in', () => {
  let store;
  beforeEach(() => {
    store = {};
    globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  });
  it('an invite keeps its hints even after an Apple or Google sign in drops the address', async () => {
    const { pendingJoin, linkHints } = await import('../../src/lib/pending.js');
    pendingJoin.set(TOKEN, '?g=Skidz&by=Olive');
    // Back from Apple: same invite, no hints in the address.
    pendingJoin.set(TOKEN, '');
    expect(linkHints({ token: TOKEN, search: '' })).toEqual({ group: 'Skidz', by: 'Olive', party: '' });
    // A different invite never borrows them.
    expect(linkHints({ token: 'SomeOtherInviteToken1234', search: '' })).toEqual({ group: '', by: '', party: '' });
    pendingJoin.clear();
    expect(pendingJoin.get()).toBeNull();
    expect(pendingJoin.search()).toBe('');
  });
  it('a party link opened signed out is remembered, and only ever our own party pages', async () => {
    const { pendingPath, linkHints } = await import('../../src/lib/pending.js');
    pendingPath.set('/c/cal123/party/p456', '?p=Summer%20bash&g=Skidz&x=1');
    expect(pendingPath.get()).toBe('/c/cal123/party/p456?g=Skidz&p=Summer+bash');
    expect(pendingPath.joinToken()).toBe('');
    pendingPath.set('/c/cal123/party/p456', '?p=Bash&j=AbCdEfGhIjKlMnOpQrStUv12');
    expect(pendingPath.get()).toBe('/c/cal123/party/p456?p=Bash&j=AbCdEfGhIjKlMnOpQrStUv12');
    expect(pendingPath.joinToken()).toBe('AbCdEfGhIjKlMnOpQrStUv12');
    pendingPath.set('/c/cal123/party/p456', '?p=Summer%20bash&g=Skidz&x=1');
    expect(linkHints({ search: '' })).toEqual({ group: 'Skidz', by: '', party: 'Summer bash' });
    store['gt.pendingPath'] = 'https://evil.example/c/a/party/b';
    expect(pendingPath.get()).toBeNull();
    store['gt.pendingPath'] = '/settings';
    expect(pendingPath.get()).toBeNull();
  });
});

describe('a party seen from outside its group', () => {
  beforeEach(() => {
    const store = {};
    globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  });
  it('opens straight after joining that group, once, and only for that group', async () => {
    const { afterJoin } = await import('../../src/lib/pending.js');
    afterJoin.set('/c/cal1/party/p1', 1000);
    expect(afterJoin.take('cal2', 2000)).toBeNull(); // joining another group leaves it waiting
    expect(afterJoin.take('cal1', 2000)).toBe('/c/cal1/party/p1');
    expect(afterJoin.take('cal1', 3000)).toBeNull();
  });
  it('can be looked at without being forgotten', async () => {
    const { afterJoin } = await import('../../src/lib/pending.js');
    afterJoin.set('/c/cal1/party/p1', 1000);
    expect(afterJoin.peek('cal2', 2000)).toBeNull();
    expect(afterJoin.peek('cal1', 2000)).toBe('/c/cal1/party/p1');
    expect(afterJoin.take('cal1', 2000)).toBe('/c/cal1/party/p1');
    expect(afterJoin.peek('cal1', 2000)).toBeNull();
  });
  it('is forgotten after a week, and never points anywhere else', async () => {
    const { afterJoin } = await import('../../src/lib/pending.js');
    afterJoin.set('/c/cal1/party/p1', 0);
    expect(afterJoin.take('cal1', 8 * 86400000)).toBeNull();
    afterJoin.set('/settings', 0);
    expect(afterJoin.take('cal1', 1)).toBeNull();
  });
});

describe('party links and calendar entries', () => {
  const party = { id: 'p1', title: 'Summer bash', date: '2027-06-12', time: '19:30', place: 'The Crown', details: 'Bring a bottle' };
  it('the party link says what it is, for the sign in page', () => {
    expect(partyUrl('https://x.web.app', 'c1', 'p1', { title: 'Summer bash', group: 'Skidz' })).toBe('https://x.web.app/c/c1/party/p1?p=Summer+bash&g=Skidz');
    expect(partyUrl('https://x.web.app', 'c1', 'p1')).toBe('https://x.web.app/c/c1/party/p1');
  });
  it('a shared party link carries the group invite code, and nothing else private', () => {
    const T = 'AbCdEfGhIjKlMnOpQrStUv12';
    const u = new URL(partyUrl('https://x.web.app', 'c1', 'p1', { title: 'Summer bash', group: 'Skidz', by: 'Olive Smith', join: T }));
    expect(u.pathname).toBe('/c/c1/party/p1');
    expect([...u.searchParams.keys()].sort()).toEqual(['by', 'g', 'j', 'p']);
    expect(u.searchParams.get('by')).toBe('Olive'); // first name only
    expect(u.searchParams.get('j')).toBe(T);
    // A missing or odd code is left out.
    expect(partyUrl('https://x', 'c1', 'p1', { join: 'short' })).toBe('https://x/c/c1/party/p1');
  });
  it('reads the invite code back from a party link, and sends a non-member through Join', () => {
    const T = 'AbCdEfGhIjKlMnOpQrStUv12';
    expect(joinTokenFrom(`?p=Bash&j=${T}`)).toBe(T);
    expect(joinTokenFrom('?j=bad%20code')).toBe('');
    expect(joinTokenFrom('')).toBe('');
    expect(partySearch(`?p=Bash&g=Skidz&x=1&j=${T}`)).toBe(`?g=Skidz&p=Bash&j=${T}`);
    expect(partySearch(`?j=${T}`)).toBe(`?j=${T}`);
    expect(partySearch('?j=nope&g=Skidz')).toBe('?g=Skidz');
    expect(joinPathFromParty(`?p=Bash&g=Skidz&by=Olive&j=${T}`)).toBe(`/join/${T}?g=Skidz&by=Olive&p=Bash`);
    expect(joinPathFromParty('?p=Bash')).toBeNull();
  });
  it('"Not you?" comes back to the same invite, or the party it came from', () => {
    const T = 'AbCdEfGhIjKlMnOpQrStUv12';
    expect(switchAccountPath(T, { group: 'Skidz', by: 'Olive' })).toBe(`/join/${T}?g=Skidz&by=Olive`);
    expect(switchAccountPath(T)).toBe(`/join/${T}`);
    expect(switchAccountPath(T, { group: 'Skidz', party: 'Bash', partyPath: '/c/c1/party/p1' })).toBe(`/c/c1/party/p1?g=Skidz&p=Bash&j=${T}`);
    expect(switchAccountPath(T, { partyPath: 'https://evil.example/c/a/party/b' })).toBe(`/join/${T}`);
    expect(switchAccountPath('../../x')).toBe('/');
  });
  it('the WhatsApp message has one link that works for people not in the group yet', () => {
    const text = partyShareText(party, 'https://x/p?j=T', { group: 'Skidz', joins: true });
    expect(text).toContain('Details and RSVP: https://x/p?j=T');
    expect(text).toContain('Not in Skidz yet? The same link lets you join first.');
    expect(text).not.toContain('Join here first');
    expect(text).not.toMatch(/—/);
  });
  it('the WhatsApp message carries the group invite for people not in it yet', () => {
    const text = partyShareText(party, 'https://x/p', { joinUrl: 'https://x/join/T', group: 'Skidz' });
    expect(text).toContain('Details and RSVP: https://x/p');
    expect(text).toContain('Not in Skidz yet? Join here first: https://x/join/T');
    expect(text).toContain('The Crown');
    expect(text).not.toMatch(/—/); // no em dashes
    expect(partyShareText({ ...party, place: '' }, 'https://x/p')).not.toContain('Join here first');
  });
  it('Google Calendar gets UK time, written as universal time', () => {
    const q = new URL(googleCalendarUrl(party, 'Skidz', 'https://x/p')).searchParams;
    expect(q.get('dates')).toBe('20270612T183000Z/20270612T213000Z');
    expect(q.get('ctz')).toBe('Europe/London');
    expect(new URL(googleCalendarUrl({ ...party, time: '' }, 'Skidz', '')).searchParams.get('dates')).toBe('20270612/20270613');
  });
  it('the phone gets the same moment, or an all-day event', () => {
    const e = phoneEvent(party, 'Skidz', 'https://x/p');
    expect(e.allDay).toBe(false);
    expect(new Date(e.start).toISOString()).toBe('2027-06-12T18:30:00.000Z');
    expect(e.end - e.start).toBe(3 * 3600000);
    expect(e.timeZone).toBe('Europe/London');
    expect(phoneEvent({ ...party, time: '' }, 'Skidz', '')).toMatchObject({ allDay: true, day: '2027-06-12' });
  });
});

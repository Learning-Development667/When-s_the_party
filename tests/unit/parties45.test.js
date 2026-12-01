// Beta rounds 4 and 5, parties area: tidying away a past party, the soonest vote on Home, the
// Edit party form's "changed" check, a half-written suggestion kept through a reload, a party
// link on poor signal, dead in-app invites after a reset, and "UK time" in pushes.
import { describe, it, expect } from 'vitest';
import { isTidyUp, missingParty, partyFormChanged, votesWaiting } from '../../src/lib/parties.js';
import { partyNews } from '../../scripts/jobs/partyNews.mjs';
import { partyConfirmed, partyMoved } from '../../scripts/jobs/messages.mjs';
import { clearDraft, draftKey, loadDraft, saveDraft } from '../../src/lib/partyDraft.js';
import { sentInvites } from '../../src/lib/inviteCheck.js';

const on = { told: { date: '2026-11-21', on: true, state: 'confirmed' } };

describe('deleting a party that has already happened (R4-11, R5-6)', () => {
  it('is tidying up, not calling it off, once its UK day has gone', () => {
    expect(isTidyUp({ date: '2026-11-21' }, '2026-12-01')).toBe(true);
    expect(isTidyUp({ date: '2026-12-01' }, '2026-12-01')).toBe(false); // today: still on
    expect(isTidyUp({ date: '2026-12-05' }, '2026-12-01')).toBe(false);
    expect(isTidyUp(null, '2026-12-01')).toBe(false);
  });
  it('the job sends no "Called off" push for a past party, even if asked', () => {
    expect(partyNews({ type: 'party_cancelled', party: null, log: on, date: '2026-11-21', ukToday: '2026-12-01' })).toBe(null);
    expect(partyNews({ type: 'party_cancelled', party: null, log: on, date: '2026-12-05', ukToday: '2026-12-01' }).kind).toBe('cancelled');
    // Called off on the day itself still tells people.
    expect(partyNews({ type: 'party_cancelled', party: null, log: on, date: '2026-12-01', ukToday: '2026-12-01' }).kind).toBe('cancelled');
  });
});

describe('party pushes say UK time (R4-22)', () => {
  it('confirmed and moved', () => {
    expect(partyConfirmed({ calName: 'G', partyTitle: 'Curry', date: '2026-12-19', time: '19:30', place: 'The Crown' }).body)
      .toBe('Saturday 19 December at 7.30pm UK time, The Crown. Tap to add it to your calendar. (G)');
    expect(partyMoved({ calName: 'G', partyTitle: 'Curry', date: '2026-12-19', time: '20:00', confirmed: true }).body)
      .toBe("It's now on Saturday 19 December at 8pm UK time. Update your calendar if you added it. (G)");
    // No time, no "UK time".
    expect(partyConfirmed({ calName: 'G', partyTitle: 'Curry', date: '2026-12-19', time: '' }).body).not.toMatch(/UK time/);
  });
});

describe("Home's What's next picks the vote closing soonest (R4-19)", () => {
  const ts = (iso) => ({ toMillis: () => Date.parse(iso), toDate: () => new Date(iso) });
  const future = '2099-01-01T00:00:00Z';
  const item = (id, date, deadline, cal) => ({ party: { id, date, status: 'proposed', votes: {}, voteDeadline: ts(deadline) }, cal: { id: cal } });
  it('sorts by deadline, then date, whatever the group order', () => {
    const items = [
      item('brunch', '2099-02-02', '2099-01-30T23:59:00Z', 'a'),
      item('football', '2099-01-12', '2099-01-08T23:59:00Z', 'b'),
      item('quiz', '2099-01-20', '2099-01-08T23:59:00Z', 'b'),
    ];
    expect(votesWaiting(items, 'me', '2026-12-01').map((x) => x.party.id)).toEqual(['football', 'quiz', 'brunch']);
  });
  it('leaves out parties I have answered, closed votes and past ones', () => {
    const answered = item('x', '2099-01-12', future, 'a'); answered.party.votes = { me: 'going' };
    const closed = item('y', '2099-01-12', '2020-01-01T00:00:00Z', 'a');
    const past = item('z', '2026-11-01', future, 'a');
    expect(votesWaiting([answered, closed, past], 'me', '2026-12-01')).toEqual([]);
  });
});

describe('the Suggest or Edit party form knows when it has changed (R4-18)', () => {
  const start = { title: 'Curry', date: '2026-12-19', time: '19:00', place: '', details: '', deadline: '2026-12-12' };
  it('a new date or time counts, as a name does', () => {
    expect(partyFormChanged(start, { ...start })).toBe(false);
    expect(partyFormChanged(start, { ...start, time: '20:00' })).toBe(true);
    expect(partyFormChanged(start, { ...start, date: '2026-12-20', deadline: '2026-12-13' })).toBe(true);
    expect(partyFormChanged(start, { ...start, title: 'Curry night' })).toBe(true);
    expect(partyFormChanged(start, { ...start, title: ' Curry  ' })).toBe(false); // only spaces
  });
  it('the voting deadline counts only once changed by hand', () => {
    expect(partyFormChanged(start, { ...start, deadline: '2026-12-10' })).toBe(false);
    expect(partyFormChanged(start, { ...start, deadline: '2026-12-10' }, { touchedDeadline: true })).toBe(true);
  });
});

describe('a party link on poor signal (R5-4)', () => {
  it('is never "called off" until the server has confirmed the list', () => {
    expect(missingParty({ synced: false })).toBe('loading');
    expect(missingParty({ synced: false, online: false })).toBe('not-here');
    expect(missingParty({ synced: false, waitedLong: true })).toBe('not-here');
    expect(missingParty({ synced: true })).toBe('gone');
    // This list had it and lost it: it really was deleted, even with no signal now.
    expect(missingParty({ synced: false, seen: true, online: false })).toBe('gone');
  });
});

describe('a half-written suggestion survives a reload (R5-25)', () => {
  const memory = () => {
    const m = new Map();
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
  };
  const now = Date.parse('2026-12-01T12:00:00Z');
  const form = { title: 'Curry night', date: '2026-12-19', time: '19:30', place: 'The Crown', details: '', deadline: '2026-12-12', touchedDeadline: true };
  it('is kept per person and group, and comes back', () => {
    const storage = memory();
    saveDraft('u1', 'g1', form, { now, storage });
    expect(loadDraft('u1', 'g1', { today: '2026-12-01', now, storage })).toEqual({
      title: 'Curry night', date: '2026-12-19', time: '19:30', place: 'The Crown', details: '', deadline: '2026-12-12', touchedDeadline: true,
    });
    expect(loadDraft('u2', 'g1', { today: '2026-12-01', now, storage })).toBe(null);
    expect(loadDraft('u1', 'g2', { today: '2026-12-01', now, storage })).toBe(null);
  });
  it('is forgotten when cleared, when empty, or after two days', () => {
    const storage = memory();
    saveDraft('u1', 'g1', form, { now, storage });
    clearDraft('u1', 'g1', { storage });
    expect(storage.m.has(draftKey('u1', 'g1'))).toBe(false);
    saveDraft('u1', 'g1', { ...form, title: ' ', place: '', details: '' }, { now, storage });
    expect(storage.m.has(draftKey('u1', 'g1'))).toBe(false);
    saveDraft('u1', 'g1', form, { now, storage });
    expect(loadDraft('u1', 'g1', { today: '2026-12-04', now: now + 3 * 86400000, storage })).toBe(null);
    expect(storage.m.has(draftKey('u1', 'g1'))).toBe(false);
  });
  it('a date that has gone is dropped, so the form picks a fresh one', () => {
    const storage = memory();
    saveDraft('u1', 'g1', { ...form, date: '2026-11-30', deadline: '2026-11-29' }, { now, storage });
    const d = loadDraft('u1', 'g1', { today: '2026-12-01', now, storage });
    expect(d.date).toBeUndefined();
    expect(d.deadline).toBeUndefined();
    expect(d.touchedDeadline).toBe(false);
    expect(d.title).toBe('Curry night');
  });
  it('broken storage just means no draft', () => {
    const storage = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('full'); }, removeItem: () => { throw new Error('x'); } };
    expect(() => saveDraft('u1', 'g1', form, { now, storage })).not.toThrow();
    expect(loadDraft('u1', 'g1', { now, storage })).toBe(null);
    expect(() => clearDraft('u1', 'g1', { storage })).not.toThrow();
  });
});

describe('in-app invites after the link is reset (R4-12)', () => {
  it('only invites with the current link are waiting; older ones can go again', () => {
    const sent = [
      { id: 'g_dan', toUid: 'dan', token: 'old' },
      { id: 'g~eve@x.com', toEmail: 'eve@x.com', token: 'new' },
      { id: 'g~fay@x.com', toEmail: 'fay@x.com', token: 'old' },
    ];
    const { live, dead } = sentInvites(sent, 'new');
    expect([...live]).toEqual(['eve@x.com']);
    expect(dead.map((i) => i.id)).toEqual(['g_dan', 'g~fay@x.com']);
  });
  it('no known link: nothing counts as waiting', () => {
    expect(sentInvites([{ toUid: 'dan', token: 'a' }], '').live.size).toBe(0);
  });
});

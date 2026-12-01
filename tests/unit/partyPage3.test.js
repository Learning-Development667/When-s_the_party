// Beta round 3, the party page: sharing and nudging while it's up for a vote (item 19), and
// the summary under the replies never counting a Can't as free (item 17).
import { describe, it, expect } from 'vitest';
import { partyRemindText, partyShareText } from '../../src/lib/partyLinks.js';
import { dayLabel, peopleLine, scoreDay, withOwnParties } from '../../src/lib/scoring.js';

const vote = { id: 'p1', title: 'New Year brunch', date: '2027-01-09', time: '11:00', place: 'The Crown', status: 'proposed' };

describe('sharing a party up for a vote', () => {
  it('says it is up for a vote and when voting closes', () => {
    const t = partyShareText(vote, 'https://x/p?j=T', { group: 'Skidz', joins: true, deadline: '2027-01-05' });
    expect(t).toContain('Up for a vote: New Year brunch');
    expect(t).toContain('Vote by Tuesday 5 January: https://x/p?j=T');
    expect(t).toContain('Not in Skidz yet? The same link lets you join first.');
    expect(t).not.toContain("It's on");
    expect(t).not.toContain('RSVP');
    expect(t).not.toMatch(/—/);
  });
  it('with no deadline, still asks for a vote', () => {
    expect(partyShareText(vote, 'https://x/p')).toContain('Can you make it? Vote here: https://x/p');
  });
  it('a confirmed party keeps its "It\'s on!" message', () => {
    const t = partyShareText({ ...vote, status: 'confirmed' }, 'https://x/p', { deadline: '2027-01-05' });
    expect(t).toContain("It's on! New Year brunch");
    expect(t).toContain('Details and RSVP: https://x/p');
    expect(t).not.toContain('Vote by');
  });
});

describe('nudging the people who have not replied', () => {
  it('names up to three and says when voting closes', () => {
    expect(partyRemindText(vote, 'https://x/p', { names: ['Freddie', 'Jack', 'Poppy'], deadline: '2027-01-05' }))
      .toBe('Freddie, Jack and Poppy, can you make New Year brunch on Saturday 9 January? Vote by Tuesday 5 January: https://x/p');
    expect(partyRemindText(vote, 'https://x/p', { names: ['Freddie'] }))
      .toBe('Freddie, can you make New Year brunch on Saturday 9 January? Vote here: https://x/p');
  });
  it('more than three: asks everyone without a list', () => {
    expect(partyRemindText(vote, 'https://x/p', { names: ['A', 'B', 'C', 'D'] })).toMatch(/^Can you make New Year brunch/);
  });
  it('a confirmed party asks who is coming', () => {
    expect(partyRemindText({ ...vote, status: 'confirmed' }, 'https://x/p', { names: ['Jack'] }))
      .toBe("Jack, are you coming to New Year brunch on Saturday 9 January? It's on! Reply here: https://x/p");
  });
  it('no em dashes', () => {
    for (const s of ['proposed', 'confirmed']) expect(partyRemindText({ ...vote, status: s }, 'u', { names: ['A', 'B'], deadline: '2027-01-05' })).not.toMatch(/—/);
  });
});

describe("the party page summary and a Can't", () => {
  const day = vote.date;
  const members = ['a', 'b', 'c', 'cat'].map((uid) => ({ uid }));
  // Everyone has marked the day free, then Cat says Can't to the party.
  const av = Object.fromEntries(members.map((m) => [m.uid, { days: { [day]: 'f' } }]));
  const party = { ...vote, votes: { a: 'going', cat: 'cant' } };

  it("counts Cat as busy on the party page, never as free", () => {
    const s = scoreDay(members, withOwnParties(av, [party], { cantIsBusy: true }), day);
    expect(s.busy).toHaveLength(1);
    expect(s.free.length).toBe(3);
    expect(peopleLine(s)).toBe('3 of 4 free, 1 busy');
    expect(dayLabel(s)).not.toBe('Everyone free');
  });
  it("the tester's group: 3 of 4 free and 1 maybe becomes 2 free, 1 maybe, 1 busy", () => {
    const mixed = { ...av, c: { days: { [day]: 'm' } } };
    const before = scoreDay(members, withOwnParties(mixed, [party], { cantIsBusy: false }), day);
    expect(peopleLine(before)).toBe('3 of 4 free, 1 maybe');
    const s = scoreDay(members, withOwnParties(mixed, [party], { cantIsBusy: true }), day);
    expect(peopleLine(s)).toBe('2 of 4 free, 1 maybe, 1 busy');
    expect(dayLabel(s)).not.toMatch(/everyone free/i);
  });
  it('beta round 5: the rest of the group (Dates tab, day panel, Best date, Suggest form) counts the Can\'t as busy too', () => {
    // withOwnParties is only ever used inside the party's own group, so the default is now the
    // same as the party page (round 2 left a Can't on a vote out everywhere but there).
    const s = scoreDay(members, withOwnParties(av, [party]), day);
    expect(s.free.length).toBe(3);
    expect(peopleLine(s)).toBe('3 of 4 free, 1 busy');
  });
  it('a Can\'t is never counted free on the party page, whatever they marked', () => {
    for (const mark of [undefined, 'f', 'm', 'b', 'a', 'e']) {
      const own = { ...av, cat: { days: mark ? { [day]: mark } : {} } };
      const s = scoreDay(members, withOwnParties(own, [party], { cantIsBusy: true }), day);
      expect(s.busy.length).toBe(1);
      expect(s.maybe.length).toBe(0);
      expect(s.unanswered).toBe(0);
    }
  });
});

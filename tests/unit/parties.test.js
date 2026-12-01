import { describe, it, expect } from 'vitest';
import { londonEndOfDay, londonMoment, londonOffsetMinutes, londonYmd } from '../../src/lib/dates.js';
import { canVoteNow, needsMyVote, openForVotes } from '../../src/lib/parties.js';
import { scoreDay, withOwnParties } from '../../src/lib/scoring.js';

const ts = (ms) => ({ toDate: () => new Date(ms), toMillis: () => ms });
const FUTURE = ts(Date.now() + 86400000 * 30);
const PAST = ts(Date.now() - 1000);

describe('voting deadlines are UK days', () => {
  it('closes at 23:59 UK time, in winter and in summer', () => {
    expect(londonEndOfDay('2027-01-15').toISOString()).toBe('2027-01-15T23:59:00.000Z');
    expect(londonEndOfDay('2027-07-15').toISOString()).toBe('2027-07-15T22:59:00.000Z');
  });
  it('reads back as the same day wherever the phone is', () => {
    expect(londonYmd(londonEndOfDay('2027-07-15'))).toBe('2027-07-15');
    expect(londonYmd(londonEndOfDay('2027-03-28'))).toBe('2027-03-28'); // the day the clocks change
  });
});

describe('parties are UK events', () => {
  it('a party time is UK time, in winter (GMT) and summer (BST)', () => {
    expect(londonMoment('2026-12-04', '19:00').toISOString()).toBe('2026-12-04T19:00:00.000Z');
    expect(londonMoment('2027-06-12', '19:30').toISOString()).toBe('2027-06-12T18:30:00.000Z');
    expect(londonMoment('2027-06-12').toISOString()).toBe('2027-06-11T23:00:00.000Z');
  });
  it('gets the days the clocks change right', () => {
    // 28 March 2027: clocks go forward at 1am. 9pm that evening is BST.
    expect(londonMoment('2027-03-28', '21:00').toISOString()).toBe('2027-03-28T20:00:00.000Z');
    expect(londonMoment('2027-03-28', '00:30').toISOString()).toBe('2027-03-28T00:30:00.000Z');
    // 31 October 2027: clocks go back at 2am. 7pm that evening is GMT.
    expect(londonMoment('2027-10-31', '19:00').toISOString()).toBe('2027-10-31T19:00:00.000Z');
    expect(londonMoment('2027-10-30', '19:00').toISOString()).toBe('2027-10-30T18:00:00.000Z');
  });
  it('knows how far UK clocks are from universal time', () => {
    expect(londonOffsetMinutes(Date.UTC(2027, 0, 15, 12))).toBe(0);
    expect(londonOffsetMinutes(Date.UTC(2027, 6, 15, 12))).toBe(60);
  });
  it('the same moment for everyone, whatever their phone is set to', () => {
    // Worked out from the date alone, never from the phone's own clock.
    const a = londonMoment('2026-12-04', '19:00').getTime();
    expect(a).toBe(Date.UTC(2026, 11, 4, 19, 0));
  });
});

describe('who can vote', () => {
  const today = '2027-01-10';
  it('no "vote now" for a party whose voting has closed or that has passed', () => {
    expect(openForVotes({ status: 'proposed', date: '2027-02-01', voteDeadline: FUTURE }, today)).toBe(true);
    expect(openForVotes({ status: 'proposed', date: '2027-02-01', voteDeadline: PAST }, today)).toBe(false);
    expect(openForVotes({ status: 'proposed', date: '2027-01-01', voteDeadline: FUTURE }, today)).toBe(false);
    expect(needsMyVote({ status: 'proposed', date: '2027-02-01', voteDeadline: FUTURE, votes: { me: 'going' } }, 'me', today)).toBe(false);
  });
  it('a late joiner can still say they\'re going to a confirmed party', () => {
    expect(canVoteNow({ status: 'confirmed', date: '2027-02-01', voteDeadline: PAST }, today)).toBe(true);
    expect(canVoteNow({ status: 'confirmed', date: '2027-01-01', voteDeadline: PAST }, today)).toBe(false);
  });
});

describe("a party's own day in its own group", () => {
  it('people going are free there, not busy because of it', () => {
    const members = ['a', 'b', 'c', 'd'].map((uid) => ({ uid }));
    const day = '2026-12-19';
    const av = { a: { days: {}, auto: { [day]: 'b' } }, b: { days: {}, auto: { [day]: 'b' } }, c: { days: {} }, d: { days: {}, auto: { [day]: 'm' } } };
    expect(scoreDay(members, av, day).level).toBe('low');
    const party = { status: 'confirmed', date: day, votes: { a: 'going', b: 'going', d: 'maybe' } };
    const s = scoreDay(members, withOwnParties(av, [party]), day);
    expect(s.free.length).toBe(3);
    expect(s.maybe.length).toBe(1);
    expect(s.level).toBe('good');
  });
  it("doesn't change which months a free-days marker has filled in", () => {
    const av = { a: { mode: 'free', days: { '2027-03-06': 'f' } } };
    const party = { status: 'confirmed', date: '2027-05-15', votes: { a: 'going' } };
    const s = scoreDay([{ uid: 'a' }], withOwnParties(av, [party]), '2027-05-16');
    expect(s.free.length).toBe(1);
    expect(s.unanswered).toBe(1);
  });
});

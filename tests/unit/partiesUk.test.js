// Beta round 2: parties are UK events, edits only send what changed, an admin's move keeps the
// organiser Going, Home's countdown skips parties I can't make, and the card prompts agree
// with the badge.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { londonEndOfDay, londonMoment, nextUkMidnightMs, toYmd, ukTodayYmd } from '../../src/lib/dates.js';
import { canVoteNow, myReplyPrompt, needsMyVote, nextPartyFor, openForVotes, partyEdits, partyProblems, votesAfterMove } from '../../src/lib/parties.js';

const ts = (ms) => ({ toDate: () => new Date(ms), toMillis: () => ms });

describe('one "today" for parties: the UK date', () => {
  // 2pm Saturday 5 December in the UK: 1am Sunday in Sydney, 9am Saturday in New York.
  const AT = new Date('2026-12-05T14:00:00Z');
  let tz;
  beforeAll(() => { tz = process.env.TZ; });
  afterAll(() => { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; });

  for (const zone of ['Europe/London', 'Australia/Sydney', 'America/New_York', 'Pacific/Kiritimati']) {
    it(`a phone in ${zone} gets the same UK today`, () => {
      process.env.TZ = zone;
      expect(ukTodayYmd(AT)).toBe('2026-12-05');
    });
  }
  it('the phone date differs abroad, which is why parties never use it', () => {
    process.env.TZ = 'Australia/Sydney';
    expect(toYmd(AT)).toBe('2026-12-06');
    process.env.TZ = 'Europe/London';
  });
  it('rolls over at UK midnight, in winter and summer', () => {
    expect(ukTodayYmd(new Date('2026-12-05T23:59:00Z'))).toBe('2026-12-05');
    expect(ukTodayYmd(new Date('2026-12-06T00:00:30Z'))).toBe('2026-12-06');
    expect(ukTodayYmd(new Date('2027-07-01T22:59:00Z'))).toBe('2027-07-01');
    expect(ukTodayYmd(new Date('2027-07-01T23:00:30Z'))).toBe('2027-07-02');
    expect(new Date(nextUkMidnightMs(Date.parse('2026-12-05T14:00:00Z'))).toISOString()).toBe('2026-12-06T00:00:05.000Z');
    expect(new Date(nextUkMidnightMs(Date.parse('2027-07-01T12:00:00Z'))).toISOString()).toBe('2027-07-01T23:00:05.000Z');
  });
  it("Saturday's 7pm party is still to come and open to replies in Sydney at 1am Sunday", () => {
    const today = ukTodayYmd(AT);
    const party = { status: 'confirmed', date: '2026-12-05', votes: {}, voteDeadline: ts(londonEndOfDay('2026-12-04').getTime()) };
    expect(party.date < today).toBe(false);
    expect(canVoteNow(party, today)).toBe(true);
    // A suggestion for that day is still open while its deadline is ahead.
    const open = { status: 'proposed', date: '2026-12-05', votes: {}, voteDeadline: ts(Date.now() + 3600000) };
    expect(openForVotes(open, today)).toBe(true);
    expect(openForVotes(open, '2026-12-06')).toBe(false); // what the Sydney phone date used to say
  });
  it('a New York evening suggestion gets a deadline that is not already past in the UK', () => {
    // 8pm Tuesday 1 December in New York is 1am Wednesday 2 December in the UK.
    const today = ukTodayYmd(new Date('2026-12-02T01:00:00Z'));
    expect(today).toBe('2026-12-02');
    const r = partyProblems({ title: 'Drinks', date: '2026-12-10', deadline: '2026-12-01', today });
    expect(r.problems.map((p) => p.field)).toContain('deadline');
    expect(partyProblems({ title: 'Drinks', date: '2026-12-10', deadline: '2026-12-02', today }).problems).toEqual([]);
  });
});

describe('editing a party sends only what changed (two phones)', () => {
  const base = { title: 'Christmas drinks', date: '2026-12-11', time: '19:00', place: 'The Crown', details: '' };
  it('changing only the place sends only the place', () => {
    expect(partyEdits(base, { ...base, place: 'The Swan', deadline: '2026-12-04' }, '2026-12-04')).toEqual({ place: 'The Swan' });
  });
  it('nothing changed sends nothing', () => {
    expect(partyEdits(base, { ...base, title: '  Christmas   drinks ', deadline: '2026-12-04' }, '2026-12-04')).toEqual({});
  });
  it('a move sends the date with its deadline', () => {
    expect(partyEdits(base, { ...base, date: '2026-12-18', deadline: '2026-12-11' }, '2026-12-04')).toEqual({ date: '2026-12-18', deadline: '2026-12-11' });
  });
  it('a new deadline on its own is sent', () => {
    expect(partyEdits(base, { ...base, deadline: '2026-12-06' }, '2026-12-04')).toEqual({ deadline: '2026-12-06' });
  });
});

describe('moving a party', () => {
  it('the organiser moving their own party stays Going', () => {
    expect(votesAfterMove({ createdBy: 'fred', votes: { fred: 'going', gail: 'cant' } })).toEqual({ fred: 'going' });
  });
  it("an admin moving someone else's party keeps the organiser Going and isn't put down themselves", () => {
    expect(votesAfterMove({ createdBy: 'fred', votes: { fred: 'going', olive: 'cant' } })).toEqual({ fred: 'going' });
  });
  it('a party whose organiser has left starts with nobody', () => {
    expect(votesAfterMove({ createdBy: null, votes: { olive: 'going' } })).toEqual({});
  });
});

describe("Home's countdown", () => {
  const now = Date.parse('2026-12-01T12:00:00Z');
  const cal = (parties) => ({ id: 'c', status: 'ok', data: { name: 'Skidz' }, parties });
  const p = (id, date, votes = {}, status = 'confirmed') => ({ id, title: id, date, time: '19:00', status, votes });
  it("skips a party I've said I can't make", () => {
    const next = nextPartyFor([cal([p('a', '2026-12-05', { fred: 'cant' }), p('b', '2026-12-12', { fred: 'going' })])], 'fred', now);
    expect(next.party.id).toBe('b');
    expect(next.start).toBe(londonMoment('2026-12-12', '19:00').getTime());
  });
  it('still counts a party I haven\'t answered, and never a suggestion', () => {
    expect(nextPartyFor([cal([p('s', '2026-12-03', {}, 'proposed'), p('a', '2026-12-05')])], 'fred', now).party.id).toBe('a');
  });
  it('a party counts until the end of its UK day', () => {
    const late = Date.parse('2026-12-05T23:30:00Z');
    expect(nextPartyFor([cal([p('a', '2026-12-05')])], 'fred', late).party.id).toBe('a');
    expect(nextPartyFor([cal([p('a', '2026-12-05')])], 'fred', late + 3600000)).toBe(null);
  });
});

describe("party cards agree with the Parties badge", () => {
  const today = '2026-12-01';
  const open = ts(Date.now() + 86400000 * 3);
  it('"Your vote needed" only where the badge counts one', () => {
    const party = { status: 'proposed', date: '2026-12-12', votes: {}, voteDeadline: open };
    expect(needsMyVote(party, 'fred', today)).toBe(true);
    expect(myReplyPrompt(party, 'fred', today)).toBe('needed');
  });
  it('a confirmed party I haven\'t answered asks "Are you going?" instead', () => {
    const party = { status: 'confirmed', date: '2026-12-12', votes: { olive: 'going' }, voteDeadline: open };
    expect(needsMyVote(party, 'fred', today)).toBe(false);
    expect(myReplyPrompt(party, 'fred', today)).toBe('going?');
    expect(myReplyPrompt({ ...party, votes: { fred: 'maybe' } }, 'fred', today)).toBe(null);
  });
  it('nothing for a past party', () => {
    expect(myReplyPrompt({ status: 'confirmed', date: '2026-11-30', votes: {} }, 'fred', today)).toBe(null);
  });
});

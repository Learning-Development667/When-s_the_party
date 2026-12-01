import { describe, it, expect } from 'vitest';
import {
  londonToday, partyNominated, partyConfirmed, voteClosing, birthdaySoon, datesNudge, birthdayKeysFor, recipientsFor,
} from '../../scripts/jobs/messages.mjs';

describe('notification wording', () => {
  const all = [
    partyNominated({ calName: "When's the Party", partyTitle: 'Summer barbecue', date: '2027-06-12', deadline: '2027-06-05', by: 'Mark' }),
    partyConfirmed({ calName: "When's the Party", partyTitle: 'Summer barbecue', date: '2027-06-12', time: '19:00', place: 'Our garden' }),
    voteClosing({ calName: "When's the Party", partyTitle: 'Summer barbecue', date: '2027-06-12' }),
    birthdaySoon({ name: 'Sam', date: '2027-06-14', calName: "When's the Party" }),
    datesNudge({ calNames: ["When's the Party"] }),
  ];
  it('reads well', () => {
    expect(all[0]).toEqual({ title: 'New party idea: Summer barbecue', body: "Mark suggested Saturday 12 Jun in When's the Party. Vote by Saturday 5 Jun." });
    expect(all[1].title).toBe("It's on! Summer barbecue");
    expect(all[1].body).toBe("Saturday 12 June at 7pm UK time, Our garden. Tap to add it to your calendar. (When's the Party)");
    expect(all[3].title).toBe("Sam's birthday is a week away");
    expect(datesNudge({ calNames: ['A', 'B', 'C'] }).body).toContain('your groups');
  });
  it('never uses an em dash and stays short', () => {
    for (const m of all) {
      expect(m.title + m.body).not.toMatch(/—/);
      expect(m.title.length).toBeLessThanOrEqual(60);
      expect(m.body.length).toBeLessThanOrEqual(170);
    }
  });
  it('long titles are trimmed', () => {
    expect(partyNominated({ calName: 'C', partyTitle: 'x'.repeat(80), date: '2027-06-12', deadline: '2027-06-05', by: 'M' }).title.length).toBe(60);
  });
  it('an emoji is never cut in half when trimming', () => {
    const t = partyNominated({ calName: 'C', partyTitle: 'x'.repeat(41) + '\u{1F389}\u{1F389}\u{1F389}', date: '2027-06-12', deadline: '2027-06-05', by: 'M' }).title;
    expect(t.isWellFormed ? t.isWellFormed() : true).toBe(true);
    expect(Array.from(t).length).toBeLessThanOrEqual(60);
  });
  it('a late birthday reminder says how long is left', () => {
    expect(birthdaySoon({ name: 'Sam', date: '2027-06-14', calName: 'C', daysAway: 5 }).title).toBe("Sam's birthday is in 5 days");
    expect(birthdaySoon({ name: 'Sam', date: '2027-06-14', calName: 'C', daysAway: 1 }).title).toBe("Sam's birthday is tomorrow");
  });
});

describe('helpers', () => {
  it('uses the UK date, including across midnight in summer time', () => {
    expect(londonToday(new Date('2027-06-30T23:30:00Z'))).toBe('2027-07-01');
    expect(londonToday(new Date('2027-01-31T23:30:00Z'))).toBe('2027-01-31');
  });
  it('29 February birthdays are picked up on 28 February in ordinary years', () => {
    expect(birthdayKeysFor('2027-02-28')).toEqual(['02-28', '02-29']);
    expect(birthdayKeysFor('2028-02-28')).toEqual(['02-28']);
    expect(birthdayKeysFor('2028-02-29')).toEqual(['02-29']);
    expect(birthdayKeysFor('2027-06-14')).toEqual(['06-14']);
  });
  it('only people who opted in and have a device get a push', () => {
    const users = [
      { uid: 'a', notify: { partyNew: true }, fcmTokens: { x: { token: 't1' }, y: { token: 't2' } } },
      { uid: 'b', notify: { partyNew: false }, fcmTokens: { x: { token: 't3' } } },
      { uid: 'c', fcmTokens: {} },
      { uid: 'd', fcmTokens: { x: { token: 't4' } } },
      null,
    ];
    expect(recipientsFor(users, 'partyNew', ['d'])).toEqual([{ uid: 'a', tokens: ['t1', 't2'] }]);
    expect(recipientsFor(users, 'partyNew')).toHaveLength(2);
  });
});

// Beta round 2: moved, back to voting and called off reach the people who were told, and
// "Last call" never goes for a party that is already confirmed.
import { describe, it, expect } from 'vitest';
import { partyNews, reminderWanted, toldBefore } from '../../scripts/jobs/partyNews.mjs';
import { partyMoved, partyReopened, partyCalledOff } from '../../scripts/jobs/messages.mjs';

const ts = (ms) => ({ toDate: () => new Date(ms), toMillis: () => ms });

describe('what people were told', () => {
  it('nothing yet', () => expect(toldBefore({})).toBe(null));
  it('older logs still count', () => {
    expect(toldBefore({ confirmedFor: 5 })).toEqual({ date: null, on: true, state: 'confirmed' });
    expect(toldBefore({ nominated: true })).toEqual({ date: null, on: false, state: 'proposed' });
  });
});

describe('follow-up pushes', () => {
  const on = { told: { date: '2026-12-05', on: true, state: 'confirmed' } };
  const party = (over = {}) => ({ date: '2026-12-05', status: 'confirmed', ...over });
  it('a confirmed party moved: everyone told it was on hears, under "Party confirmed"', () => {
    const n = partyNews({ type: 'party_updated', party: party({ date: '2026-12-12', status: 'proposed' }), log: on });
    expect(n).toEqual({ kind: 'moved', pref: 'partyConfirmed', told: { date: '2026-12-12', on: true, state: 'proposed' } });
  });
  it('a suggestion moved: people told about it hear, under "New party suggested"', () => {
    const n = partyNews({ type: 'party_updated', party: party({ date: '2026-12-12', status: 'proposed' }), log: { told: { date: '2026-12-05', on: false, state: 'proposed' } } });
    expect(n.kind).toBe('moved');
    expect(n.pref).toBe('partyNew');
  });
  it('back to voting', () => {
    expect(partyNews({ type: 'party_updated', party: party({ status: 'proposed' }), log: on }).kind).toBe('reopened');
  });
  it('only once: after the push it is remembered', () => {
    const first = partyNews({ type: 'party_updated', party: party({ status: 'proposed' }), log: on });
    expect(partyNews({ type: 'party_updated', party: party({ status: 'proposed' }), log: { told: first.told } })).toBe(null);
  });
  it('an edit to the place, or nobody told yet: no push', () => {
    expect(partyNews({ type: 'party_updated', party: party(), log: on })).toBe(null);
    expect(partyNews({ type: 'party_updated', party: party({ date: '2026-12-12' }), log: {} })).toBe(null);
  });
  it('called off: only for a party people were told is on', () => {
    expect(partyNews({ type: 'party_cancelled', party: null, log: on })).toEqual({ kind: 'cancelled', pref: 'partyConfirmed', told: null });
    expect(partyNews({ type: 'party_cancelled', party: null, log: { told: { date: '2026-12-05', on: false, state: 'proposed' } } })).toBe(null);
    expect(partyNews({ type: 'party_cancelled', party: null, log: {} })).toBe(null);
  });
});

describe('"Last call" reminders', () => {
  const now = Date.parse('2026-12-01T12:00:00Z');
  const deadline = now + 20 * 3600000;
  const p = (over = {}) => ({ status: 'proposed', date: '2026-12-05', voteDeadline: ts(deadline), ...over });
  it('goes for a party still up for a vote', () => expect(reminderWanted(p(), deadline, { now, ukToday: '2026-12-01' })).toBe(true));
  it('never for a confirmed party', () => expect(reminderWanted(p({ status: 'confirmed' }), deadline, { now, ukToday: '2026-12-01' })).toBe(false));
  it('not when the deadline moved or passed, or the party day has gone', () => {
    expect(reminderWanted(p(), deadline - 1, { now })).toBe(false);
    expect(reminderWanted(p(), deadline, { now: deadline + 1 })).toBe(false);
    expect(reminderWanted(p({ date: '2026-11-30' }), deadline, { now, ukToday: '2026-12-01' })).toBe(false);
  });
});

describe('wording', () => {
  const all = [
    partyMoved({ calName: "When's the Party", partyTitle: "Fred's 40th", date: '2026-12-12', time: '19:30', confirmed: false }),
    partyMoved({ calName: "When's the Party", partyTitle: "Fred's 40th", date: '2026-12-12', time: '', confirmed: true }),
    partyReopened({ calName: "When's the Party", partyTitle: "Fred's 40th", date: '2026-12-12' }),
    partyCalledOff({ calName: "When's the Party", partyTitle: "Fred's 40th", date: '2026-12-12' }),
  ];
  it('reads well', () => {
    expect(all[0]).toEqual({ title: "Moved: Fred's 40th", body: "Now suggested for Saturday 12 December at 7.30pm UK time, so replies were cleared. Tap to say if you can make it. (When's the Party)" });
    expect(all[1].body).toBe("It's now on Saturday 12 December. Update your calendar if you added it. (When's the Party)");
    expect(all[3].title).toBe("Called off: Fred's 40th");
  });
  it('no em dashes, and short enough for a lock screen', () => {
    for (const m of all) {
      expect(m.title + m.body).not.toMatch(/—/);
      expect(m.title.length).toBeLessThanOrEqual(60);
      expect(m.body.length).toBeLessThanOrEqual(170);
    }
  });
});

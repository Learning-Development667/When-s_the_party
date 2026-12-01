import { describe, it, expect } from 'vitest';
import { foldedDays, groupCopy, groupChanges, partyLayerChanges } from '../../src/lib/partyFold.js';
import { autoFromParties, statusOn, freeCoverage, answeredOn, scoreDay, withOwnParties, cleanAvailability, withoutDates } from '../../src/lib/scoring.js';
import { applyDiff } from '../../src/lib/availDiff.js';
import { checkInvites } from '../../src/lib/inviteCheck.js';

const D = '2027-01-16';
const days = (from, n) => Array.from({ length: n }, (_, i) => {
  const d = new Date(`${from}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + i); return d.toISOString().slice(0, 10);
});
const JAN = days('2027-01-01', 31);

describe('beta round 2: party days in group copies carry no party layer', () => {
  it('a group copy has no auto field, and every day reads exactly as it did with the layer', () => {
    const cases = [
      { days: {}, repeat: {}, auto: { [D]: 'b' } },
      { days: { [D]: 'm' }, repeat: {}, auto: { [D]: 'b' } },
      { days: { [D]: 'f' }, repeat: {}, auto: { [D]: 'b' } }, // marking busy days: a Free mark on purpose stays
      { days: { [D]: 'b' }, repeat: {}, auto: { [D]: 'm' } },
      { days: { [D]: 'e' }, repeat: {}, auto: { [D]: 'm' } },
      { days: {}, repeat: { 6: 'b' }, auto: { [D]: 'm' } },
      { mode: 'free', days: { [D]: 'f', '2027-01-20': 'f' }, repeat: {}, auto: { [D]: 'b' } },
      { mode: 'free', days: { '2027-01-20': 'f' }, repeat: {}, auto: { [D]: 'm' } },
      { mode: 'free', days: {}, repeat: { 6: 'f' }, auto: { [D]: 'b' } },
    ];
    for (const av of cases) {
      const copy = groupCopy(av);
      expect(copy).not.toHaveProperty('auto');
      // Beta rounds 4 and 5: only inside the range they've answered themselves. Outside it the
      // party day is left out, so it reads "hasn't added dates" like the rest of the month.
      const mine = { ...av, auto: {} };
      for (const ymd of JAN) {
        if (answeredOn(mine, ymd)) expect(statusOn(copy, ymd)).toBe(statusOn(av, ymd));
        else expect(answeredOn(copy, ymd)).toBe(false);
      }
      // Whether someone has answered a day doesn't change either, when they mark free days
      // (only Free fills in a month) or have marks or a pattern of their own that far ahead.
      const own = av.mode === 'free' || Object.keys(av.repeat).length || Object.keys(av.days).length;
      if (own) for (const ymd of JAN) expect(answeredOn(copy, ymd)).toBe(answeredOn(av, ymd));
    }
  });

  it('beta rounds 4 and 5: marking busy days, a party day past anything answered is left out, so that month still reads not filled in', () => {
    // (Round 2 folded it in, which made the whole month count as answered and free.)
    const av = { days: { '2026-12-24': 'b' }, repeat: {}, auto: { [D]: 'b' } };
    expect(answeredOn(av, '2027-01-10')).toBe(false);
    expect(groupCopy(av).days[D]).toBeUndefined();
    expect(answeredOn(groupCopy(av), '2027-01-10')).toBe(false);
    expect(answeredOn(groupCopy(av), D)).toBe(false);
    // Once they've answered January (a mark there, or "free on the other days up to January"), it's Busy there.
    expect(groupCopy({ ...av, thru: '2027-01' }).days[D]).toBe('b');
    expect(groupCopy({ ...av, days: { ...av.days, '2027-01-30': 'm' } }).days[D]).toBe('b');
    expect(groupCopy({ ...av, thru: '2027-02' }).days[D]).toBe('b');
  });
  it('beta round 5: someone with no dates of their own who replies to a party still has no dates in their other groups', () => {
    const members = [{ uid: 'kemi' }, { uid: 'x' }];
    const kemi = groupCopy({ days: {}, repeat: {}, auto: { [D]: 'm' } });
    expect(kemi.days).toEqual({});
    const availability = { kemi, x: { days: { '2027-01-20': 'b' }, repeat: {} } };
    expect(withoutDates(members, availability, '2026-12-01').map((m) => m.uid)).toEqual(['kemi']);
    for (const ymd of ['2026-12-04', '2027-01-29', D]) expect(answeredOn(kemi, ymd)).toBe(false);
    expect(scoreDay(members, availability, '2027-01-29').unanswered).toBe(1);
  });

  it("folded Busy and Maybe never fill in a month for someone marking free days", () => {
    const av = { mode: 'free', days: { '2027-03-05': 'f' }, repeat: {}, auto: { [D]: 'b', '2027-02-13': 'm', '2027-03-20': 'b' } };
    const copy = groupCopy(av);
    // Beta rounds 4 and 5: party days in months they haven't filled in are left out...
    expect(copy.days[D]).toBeUndefined();
    expect(copy.days['2027-02-13']).toBeUndefined();
    // ...and folded in where they have (March, with a Free mark).
    expect(copy.days['2027-03-20']).toBe('b');
    expect([...freeCoverage(copy)]).toEqual(['2027-03']);
    // So January still reads "hasn't added dates", the party day too.
    expect(answeredOn(copy, '2027-01-17')).toBe(false);
    expect(answeredOn(copy, D)).toBe(false);
    expect(statusOn(copy, '2027-01-17')).toBe('f');
    // A day they've marked themselves in a month not filled in still gets the party folded in.
    expect(groupCopy({ ...av, days: { ...av.days, [D]: 'm' } }).days[D]).toBe('b');
  });

  it("a party on someone's only Free day of a month keeps the month filled in (the day stays Free there)", () => {
    const av = { mode: 'free', days: { [D]: 'f' }, repeat: {}, auto: { [D]: 'b' } };
    const copy = groupCopy(av);
    expect(copy.days[D]).toBe('f');
    // The rest of January stays busy for their groups, not "hasn't added dates".
    expect(statusOn(copy, '2027-01-17')).toBe('b');
    expect(answeredOn(copy, '2027-01-17')).toBe(true);
    // With another Free day that month, the party day is Busy as usual.
    expect(foldedDays({ ...av, days: { [D]: 'f', '2027-01-23': 'f' } })[D]).toBe('b');
  });

  it("nothing in a group copy tells a party day from a day marked by hand", () => {
    const party = groupCopy({ days: { '2027-01-30': 'b' }, repeat: {}, auto: { [D]: 'b' } });
    const hand = groupCopy({ days: { '2027-01-30': 'b', [D]: 'b' }, repeat: {}, auto: {} });
    expect(party).toEqual(hand);
    // And outside the months answered, a party day looks exactly like no answer at all.
    expect(groupCopy({ days: {}, repeat: {}, auto: { [D]: 'b' } })).toEqual(groupCopy({ days: {}, repeat: {}, auto: {} }));
    expect(groupCopy({ days: {}, repeat: {}, thru: '2026-12', auto: { [D]: 'b' } })).toEqual(groupCopy({ days: {}, repeat: {}, thru: '2026-12', auto: {} }));
  });
});

describe('saving changes to my dates folds party days into what my groups get', () => {
  const before = cleanAvailability({ days: { '2027-01-20': 'b' }, repeat: {}, auto: { [D]: 'b' } }, '2026-12-01');
  it('every change also clears the old party layer and rewrites the party days', () => {
    const out = groupChanges(before, { 'days.2027-01-21': 'm' });
    expect(out).toEqual({ 'days.2027-01-21': 'm', auto: null, [`days.${D}`]: 'b' });
  });
  it('clearing my own mark on a party day leaves the party day busy in my groups', () => {
    const mine = cleanAvailability({ days: { [D]: 'm', '2027-01-30': 'b' }, repeat: {}, auto: { [D]: 'b' } }, '2026-12-01');
    expect(groupChanges(mine, { [`days.${D}`]: null })[`days.${D}`]).toBe('b');
    // Unless it was the only thing answering January: then the party day comes out too.
    const only = cleanAvailability({ days: { [D]: 'm' }, repeat: {}, auto: { [D]: 'b' } }, '2026-12-01');
    expect(groupChanges(only, { [`days.${D}`]: null })[`days.${D}`]).toBeNull();
  });
  it('saying "free on the other days up to January" brings a January party day into my groups', () => {
    const none = cleanAvailability({ days: {}, repeat: {}, auto: { [D]: 'b' } }, '2026-12-01');
    expect(groupChanges(none, { thru: '2027-01' })).toEqual({ thru: '2027-01', auto: null, [`days.${D}`]: 'b' });
    expect(groupChanges(none, { thru: '2026-12' })[`days.${D}`]).toBeNull();
  });
  it('marking a party day Free on purpose (marking busy days) frees it, as before', () => {
    expect(groupChanges(before, { [`days.${D}`]: 'f' })[`days.${D}`]).toBe('f');
  });
  it('switching to marking free days lets the party beat a Free mark', () => {
    const b = cleanAvailability({ days: { [D]: 'f', '2027-01-09': 'f' }, repeat: {}, auto: { [D]: 'b' } }, '2026-12-01');
    expect(groupChanges(b, {})[`days.${D}`]).toBe('f');
    expect(groupChanges(b, { mode: 'free' })[`days.${D}`]).toBe('b');
  });
  it('with no master copy to hand, the change goes as it is (and still clears the layer)', () => {
    expect(groupChanges(null, { 'days.2027-01-21': 'm' })).toEqual({ 'days.2027-01-21': 'm', auto: null });
  });
  it('the group copy after a change reads like the master copy after it', () => {
    const diff = { 'days.2027-01-21': 'm', [`days.${D}`]: 'e' };
    const copy = applyDiff(groupCopy(before), groupChanges(before, diff));
    delete copy.auto;
    const after = applyDiff(before, diff);
    for (const ymd of JAN) expect(statusOn(copy, ymd)).toBe(statusOn(after, ymd));
  });
});

describe('beta round 2: when a party is moved, reopened or called off, the busy day comes off', () => {
  it('party days that have gone go back to my own marks in every group copy', () => {
    const master = { days: { '2027-02-20': 'm' }, repeat: {}, auto: { [D]: 'b', '2027-02-20': 'b' } };
    const out = partyLayerChanges(master, {});
    expect(out).toEqual({ auto: null, [`days.${D}`]: null, 'days.2027-02-20': 'm' });
  });
  it('a new party day goes in, folded, and days that stay are written again', () => {
    const master = { days: { '2027-03-06': 'e' }, repeat: {}, auto: { [D]: 'b' } };
    const out = partyLayerChanges(master, { [D]: 'b', '2027-03-06': 'm' });
    expect(out).toEqual({ auto: null, [`days.${D}`]: 'b', 'days.2027-03-06': 'm' });
  });
  it('the scheduled job and the phone work the days out the same way, from the parties', () => {
    const parties = [
      { status: 'confirmed', date: D, votes: { me: 'going' } },
      { status: 'proposed', date: '2027-02-20', votes: { me: 'going' } }, // sent back to a vote: not a party day
    ];
    expect(autoFromParties(parties, 'me', '2026-12-01')).toEqual({ [D]: 'b' });
  });
});

describe("beta round 2: in a party's own group, a reply to a party still being voted on counts", () => {
  const members = ['a', 'b', 'c'].map((uid) => ({ uid }));
  it('Going on a party sent back to a vote is free there, even with a busy day left over', () => {
    const av = { a: { days: { [D]: 'b' } }, b: { days: {} }, c: { days: { [D]: 'b' } } };
    const party = { status: 'proposed', date: D, votes: { a: 'going', b: 'maybe', c: 'cant' } };
    const s = scoreDay(members, withOwnParties(av, [party]), D);
    expect(s.free.map((e) => e.uid)).toEqual(['a']);
    expect(s.maybe.map((e) => e.uid)).toEqual(['b']);
    expect(s.busy.map((e) => e.uid)).toEqual(['c']);
    // Beta round 5: a Can't on this group's party being voted on is busy here too, so the
    // Dates tab agrees with the party page (it never reaches their other groups).
    const free = scoreDay(members, withOwnParties({ c: { days: {} } }, [party]), D);
    expect(free.busy.map((e) => e.uid)).toEqual(['c']);
  });
  it('a confirmed party on the same day wins over a proposed one', () => {
    const av = { a: { days: {} } };
    const parties = [
      { status: 'confirmed', date: D, votes: { a: 'cant' } },
      { status: 'proposed', date: D, votes: { a: 'going' } },
    ];
    expect(scoreDay([{ uid: 'a' }], withOwnParties(av, parties), D).busy.length).toBe(1);
  });
});

describe('beta round 2: invites on Home show the real group, and dead ones go', () => {
  const inv = (id, extra = {}) => ({ id, calId: 'c1', calName: "Carol's Get Together", fromName: 'Alice', token: `t-${id}`, ...extra });
  it("uses the group's own name and owner, never the name the invite gives", async () => {
    const out = await checkInvites([inv('1')], async () => ({ calName: "Eve's Get Together", ownerName: 'Eve' }), () => {});
    expect(out).toEqual([{ ...inv('1'), calName: "Eve's Get Together", ownerName: 'Eve' }]);
  });
  it('drops (and tidies away) invites to a deleted group or a reset link, and waits on ones it can\'t check', async () => {
    const dropped = [];
    const lookup = async (i) => (i.id === 'gone' ? null : i.id === 'offline' ? undefined : { calName: 'Real', ownerName: '' });
    const out = await checkInvites([inv('gone'), inv('offline'), inv('ok')], lookup, (i) => dropped.push(i.id));
    expect(out.map((i) => i.id)).toEqual(['ok']);
    expect(dropped).toEqual(['gone']);
  });
});

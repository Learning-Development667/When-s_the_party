// Beta rounds 4 and 5: refused writes are isolated and explained, and invites and votes say
// plainly who and what they're about.
import { describe, it, expect } from 'vitest';
import { describeChange, groupsRefusedText, isolateRefused, refusedText } from '../../src/lib/refused.js';
import { inviteSender } from '../../src/lib/inviteCheck.js';
import { inviteOwnerName } from '../../src/lib/links.js';
import { voteRefusalText } from '../../src/lib/twoDevices.js';

const refusal = () => Object.assign(new Error('no'), { code: 'permission-denied' });
const offline = () => Object.assign(new Error('offline'), { code: 'unavailable' });

/** A pretend server that refuses any change containing one of the bad paths. */
function server(bad, { failWith = refusal } = {}) {
  const saved = {};
  const calls = [];
  const save = async (part) => {
    calls.push(Object.keys(part));
    if (Object.keys(part).some((k) => bad.includes(k))) throw failWith();
    Object.assign(saved, part);
    return 'saved';
  };
  return { save, saved, calls };
}
const isRefused = (e) => e && e.code === 'permission-denied';

describe('a refused change to my dates is isolated (beta round 4)', () => {
  it('saves everything else and names only the refused part', async () => {
    const diff = { 'days.2027-01-05': 'b', 'cycle.2': { s: 'b' }, 'days.2027-01-06': 'm', 'repeat.4': 'e', mode: 'free' };
    const srv = server(['cycle.2']);
    const out = await isolateRefused(diff, srv.save, isRefused, { known: true });
    expect(out.refused).toEqual(['cycle.2']);
    expect(out.unsent).toEqual([]);
    expect(out.result).toBe('saved');
    expect(srv.saved).toEqual({ 'days.2027-01-05': 'b', 'days.2027-01-06': 'm', 'repeat.4': 'e', mode: 'free' });
    // Known to be refused whole, so it isn't sent whole again.
    expect(srv.calls.some((c) => c.length === 5)).toBe(false);
  });
  it('finds several refused parts, in few tries', async () => {
    const diff = Object.fromEntries(Array.from({ length: 64 }, (_, i) => [`days.2027-02-${String((i % 28) + 1).padStart(2, '0')}x${i}`, 'b']));
    const keys = Object.keys(diff);
    const srv = server([keys[3], keys[40]]);
    const out = await isolateRefused(diff, srv.save, isRefused);
    expect(out.refused.sort()).toEqual([keys[3], keys[40]].sort());
    expect(Object.keys(srv.saved)).toHaveLength(62);
    expect(srv.calls.length).toBeLessThan(30);
  });
  it('a change that goes through whole is sent once', async () => {
    const srv = server([]);
    const out = await isolateRefused({ 'days.2027-01-05': 'b' }, srv.save, isRefused);
    expect(out).toEqual({ refused: [], unsent: [], result: 'saved' });
    expect(srv.calls).toHaveLength(1);
  });
  it('anything that fails for another reason (no signal) is left to send again, not called refused', async () => {
    const srv = server(['days.2027-01-05'], { failWith: offline });
    const out = await isolateRefused({ 'days.2027-01-05': 'b', 'days.2027-01-06': 'b' }, srv.save, isRefused, { known: true });
    expect(out.refused).toEqual([]);
    expect(out.unsent).toEqual(['days.2027-01-05']);
    expect(srv.saved).toEqual({ 'days.2027-01-06': 'b' });
  });
  it('reports the worst result of the parts that were saved', async () => {
    let n = 0;
    const save = async (part) => { if ('cycle.1' in part) throw refusal(); n += 1; return n === 1 ? 'queued' : 'partly'; };
    const out = await isolateRefused({ 'cycle.1': {}, 'days.2027-01-05': 'b', 'days.2027-01-06': 'b' }, save, isRefused, { known: true });
    expect(out.result).toBe('partly');
  });
  it('says what couldn\'t be saved in plain words', () => {
    expect(describeChange('days.2027-01-05')).toBe('Tuesday 5 January');
    expect(describeChange('repeat.2')).toBe('every Tuesday');
    expect(describeChange('cycle.0')).toBe('the repeating pattern on Sundays');
    expect(describeChange('mode')).toBe('the way you mark days');
    expect(describeChange('cycle.9')).toBe('a change');
    const one = refusedText(['cycle.2']);
    expect(one).toMatch(/^The repeating pattern on Tuesdays couldn't be saved, so it has been put back as it was\./);
    const many = refusedText(['cycle.1', 'cycle.2', 'days.2027-01-05', 'days.2027-01-06', 'repeat.3']);
    expect(many).toMatch(/^The repeating pattern on Mondays, the repeating pattern on Tuesdays, Tuesday 5 January and 2 more couldn't be saved, so they have/);
    expect(refusedText([])).toBe('');
    expect(groupsRefusedText(["Alice's Get Together"])).toMatch(/^Your dates are saved, but Alice's Get Together didn't take the change, so it may show/);
    expect(groupsRefusedText(['Work', 'Family'])).toMatch(/Work and Family didn't take the change, so they may show/);
    for (const t of [one, many, groupsRefusedText(['A'])]) expect(t).not.toMatch(/—/);
  });
});

describe('an invite names its sender as the receiver knows them (beta round 4)', () => {
  const inv = { fromUid: 'eve', fromName: 'Bob', calName: "Bob's birthday drinks" };
  it('from a group the receiver is already in with them, whatever name the invite gives', () => {
    expect(inviteSender(inv, { name: 'Eve', calName: "Alice's Get Together" })).toEqual({ who: "Eve, from Alice's Get Together,", note: '' });
  });
  it('someone they don\'t share a group with is called that, and their own name for themselves is only a note', () => {
    expect(inviteSender(inv, null)).toEqual({ who: 'Someone you don\'t share a group with', note: 'They gave their name as Bob.' });
    expect(inviteSender({ ...inv, fromName: '' }, null).note).toBe('');
  });
  it('the owner name on a public invite is worked out exactly as the rules do', () => {
    expect(inviteOwnerName('Alice Jones')).toBe('Alice');
    expect(inviteOwnerName('Alice')).toBe('Alice');
    expect(inviteOwnerName('')).toBe('');
    expect(inviteOwnerName(null)).toBe('');
    // A name starting with a space gives nothing, as in the rules, so it's left off rather than refused.
    expect(inviteOwnerName(' Alice')).toBe('');
  });
});

describe('a vote refused after the party moved or voting closed is explained (beta round 5)', () => {
  const at = (ms) => ({ toMillis: () => ms });
  const now = Date.UTC(2026, 11, 12, 0, 5);
  it('moved: says where to and asks again', () => {
    expect(voteRefusalText({ date: '2026-12-11' }, { date: '2026-12-19', status: 'proposed', voteDeadline: at(now + 86400000) }, now))
      .toBe('This party moved to Saturday 19 December. Please answer again.');
  });
  it('voting closed before the vote reached the group', () => {
    expect(voteRefusalText({ date: '2026-12-19' }, { date: '2026-12-19', status: 'proposed', voteDeadline: at(now - 60000) }, now))
      .toBe('Your vote didn\'t reach the group before voting closed.');
  });
  it('called off', () => {
    expect(voteRefusalText({ date: '2026-12-19' }, null, now)).toBe('This party has been called off.');
  });
  it('nothing to explain otherwise', () => {
    expect(voteRefusalText({ date: '2026-12-19' }, { date: '2026-12-19', status: 'proposed', voteDeadline: at(now + 60000) }, now)).toBe(null);
    expect(voteRefusalText({ date: '2026-12-19' }, { date: '2026-12-19', status: 'confirmed', voteDeadline: at(now - 60000) }, now)).toBe(null);
  });
});

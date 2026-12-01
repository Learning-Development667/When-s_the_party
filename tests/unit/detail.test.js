// Beta round 3, item 5: someone opened a party link before joining. The group's listeners
// were refused, the refused (dead) detail stayed cached, and after joining the party page said
// "called off" with 0 people until a reload. These pin down that a failed detail is never
// handed out again, that a group on my list is started again once my own writes are through,
// and that a group I'm not in stops retrying.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const fs = vi.hoisted(() => ({ listeners: [], stopped: 0, calIds: [] }));
vi.mock('firebase/firestore', () => ({
  doc: (_db, ...parts) => ({ path: parts.join('/') }),
  collection: (_db, ...parts) => ({ path: parts.join('/') }),
  query: (c) => ({ path: c.path }),
  where: () => ({}),
  orderBy: () => ({}),
  onSnapshot: (ref, a, b, c) => {
    const [next, error] = typeof a === "function" ? [a, b] : [b, c];
    const l = { path: ref.path, next, error, live: true };
    fs.listeners.push(l);
    return () => { l.live = false; fs.stopped += 1; };
  },
  updateDoc: () => Promise.resolve(),
  arrayRemove: () => ({}),
  waitForPendingWrites: () => Promise.resolve(),
  getDocFromServer: () => Promise.reject(new Error('offline')),
  getDocFromCache: () => Promise.reject(new Error('none')),
}));
vi.mock('../../src/firebase.js', () => ({ db: {} }));
vi.mock('../../src/store/session.js', async () => {
  const { signal } = await import('@preact/signals');
  return { user: signal({ uid: 'me' }), profile: signal({ displayName: 'Lou', calendarIds: [] }) };
});
vi.mock('../../src/ui/kit.jsx', () => ({ toast: () => {} }));
vi.mock('../../src/router.js', () => ({ navigate: () => {} }));

const { getDetail, detailEpoch, afterDetailFailure } = await import('../../src/store/calendars.js');
const { profile } = await import('../../src/store/session.js');

const denied = Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });
const live = (calId) => fs.listeners.filter((l) => l.live && l.path.startsWith(`calendars/${calId}/`));
const setList = (ids) => { profile.value = { ...profile.value, calendarIds: ids }; };

describe('the open group detail', () => {
  beforeEach(() => { vi.useFakeTimers(); fs.listeners = []; });
  afterEach(() => vi.useRealTimers());

  it('is shared while it works', () => {
    setList(['a']);
    const d = getDetail('a');
    expect(getDetail('a')).toBe(d);
    expect(live('a')).toHaveLength(3);
  });

  it('a failed detail is stopped and never handed out again', () => {
    setList([]);
    const d = getDetail('b');
    live('b')[0].error(denied);
    live('b').forEach((l) => l.error && l.error(denied)); // the others fail too: handled once
    expect(d.failed).toBe(true);
    expect(live('b').length).toBe(0);
    const fresh = getDetail('b');
    expect(fresh).not.toBe(d);
    expect(fresh.failed).toBe(false);
  });

  it('not in the group: gives up and shows empty lists rather than a spinner', () => {
    setList([]);
    const d = getDetail('c');
    live('c')[2].error(denied);
    expect(d.members.value).toEqual([]);
    expect(d.parties.value).toEqual([]);
    expect(d.availability.value).toEqual({});
  });

  it('in the group (my join still on its way): stays loading, then the screens get a fresh one', async () => {
    setList(['d']);
    const d = getDetail('d');
    const before = detailEpoch.value;
    live('d')[0].error(denied);
    // Not "called off" or "0 people" while it tries again.
    expect(d.parties.value).toBe(null);
    expect(d.members.value).toBe(null);
    await vi.runAllTimersAsync();
    expect(detailEpoch.value).toBe(before + 1);
    const fresh = getDetail('d');
    expect(fresh).not.toBe(d);
    expect(live('d')).toHaveLength(3);
    live('d')[2].next({ docs: [{ id: 'p1', data: () => ({ title: 'Brunch', date: '2027-01-09' }) }], docChanges: () => [{}], metadata: { fromCache: false } });
    expect(fresh.parties.value.map((p) => p.id)).toEqual(['p1']);
  });

  // Beta round 5: a party link opened on poor signal said "called off" because the first list
  // came from the phone's own copy, before the new party was on it.
  it('knows whether the server has confirmed the parties list', () => {
    setList(['e']);
    const d = getDetail('e');
    const parties = live('e')[2];
    const p1 = { id: 'p1', data: () => ({ title: 'Brunch', date: '2027-01-09' }) };
    parties.next({ docs: [], docChanges: () => [], metadata: { fromCache: true } });
    expect(d.parties.value).toEqual([]);
    expect(d.partiesSynced.value).toBe(false);
    // The server's answer, with the new party on it.
    parties.next({ docs: [p1], docChanges: () => [{}], metadata: { fromCache: false } });
    expect(d.partiesSynced.value).toBe(true);
    expect(d.seenParties.has('p1')).toBe(true);
    // Signal lost: back to "only the phone's copy", but the party it had is remembered.
    parties.next({ docs: [p1], docChanges: () => [], metadata: { fromCache: true } });
    expect(d.partiesSynced.value).toBe(false);
    expect(d.parties.value.map((p) => p.id)).toEqual(['p1']);
  });
});

describe('afterDetailFailure', () => {
  it('retries a group on my list a few times a minute, then gives up', () => {
    const t = 1_000_000;
    expect(afterDetailFailure('x', true, t)).toBe('retry');
    expect(afterDetailFailure('x', true, t + 1000)).toBe('retry');
    expect(afterDetailFailure('x', true, t + 2000)).toBe('retry');
    expect(afterDetailFailure('x', true, t + 3000)).toBe('give-up');
    // A minute later it may try again.
    expect(afterDetailFailure('x', true, t + 70000)).toBe('retry');
  });
  it('never retries a group I am not in', () => {
    expect(afterDetailFailure('y', false, 5)).toBe('give-up');
  });
});

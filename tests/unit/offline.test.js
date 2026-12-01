// Beta round 1, offline and weak signal. On one bar of signal the phone still says it's
// online and Firestore waits for ever, so buttons greyed out with no word. These pin down:
// writes stop waiting and say 'queued', slow checks give up with a plain message, and the
// screens get told which happened (so they never promise "everyone can see it" offline).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { settle, inTime, savedText, QUEUED, SLOW_TEXT } from '../../src/lib/settle.js';

const never = () => new Promise(() => {});

describe('settle', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('says saved when the server answers in time', async () => {
    await expect(settle(Promise.resolve(), 1000)).resolves.toBe('saved');
  });
  it('says queued when the server takes too long', async () => {
    const p = settle(never(), 1000);
    vi.advanceTimersByTime(1000);
    await expect(p).resolves.toBe('queued');
  });
  it('does not wait at all when the phone knows it is offline', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    const p = settle(never(), 3500);
    vi.advanceTimersByTime(0);
    await expect(p).resolves.toBe('queued');
    vi.unstubAllGlobals();
  });
  it('still fails when the write is refused in time', async () => {
    const err = Object.assign(new Error('no'), { code: 'permission-denied' });
    await expect(settle(Promise.reject(err), 1000)).rejects.toBe(err);
  });
  it('a refusal after it stopped waiting is not an unhandled rejection', async () => {
    vi.useRealTimers();
    let refuse;
    const write = new Promise((_, reject) => { refuse = reject; });
    await expect(settle(write, 5)).resolves.toBe('queued');
    const seen = vi.fn();
    process.on('unhandledRejection', seen);
    refuse(new Error('late'));
    await new Promise((r) => setTimeout(r, 20));
    process.off('unhandledRejection', seen);
    expect(seen).not.toHaveBeenCalled();
  });
});

describe('inTime', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('passes a quick answer straight through', async () => {
    await expect(inTime(Promise.resolve(42), 1000)).resolves.toBe(42);
  });
  it('gives up on a slow one with a plain message the screen can show', async () => {
    const p = inTime(never(), 1000);
    const caught = p.catch((e) => e);
    vi.advanceTimersByTime(1000);
    const e = await caught;
    expect(e.userMessage).toBe(SLOW_TEXT);
    expect(e.code).toBe('gt/slow');
  });
  it('keeps the real error when it fails in time', async () => {
    const err = new Error('gone');
    await expect(inTime(Promise.reject(err), 1000)).rejects.toBe(err);
  });
});

describe('words', () => {
  it('picks the offline words only when queued', () => {
    expect(savedText('saved', 'on', 'off')).toBe('on');
    expect(savedText('queued', 'on', 'off')).toBe('off');
  });
  it('never uses em dashes and never promises the group can see it', () => {
    for (const t of [...Object.values(QUEUED), SLOW_TEXT]) {
      expect(t).not.toMatch(/\u2014/);
      expect(t).not.toMatch(/everyone can/i);
    }
  });
});

/* ---------- The stores, with a fake Firestore whose server can be slow ---------- */
const fs = vi.hoisted(() => ({ commit: null, setDoc: null, updateDoc: null, getDocFromServer: null, getDocs: null, getDoc: null, writes: [] }));
vi.mock('firebase/firestore', () => {
  let n = 0;
  const ref = (...parts) => ({ id: parts[parts.length - 1] || `auto${++n}`, path: parts.join('/') });
  return {
    doc: (_db, ...parts) => (parts.length ? ref(...parts) : ref(`auto${++n}`)),
    collection: (_db, ...parts) => ({ path: parts.join('/') }),
    writeBatch: () => ({
      set: (r, d) => fs.writes.push(['set', r.path, d]),
      update: (r, d) => fs.writes.push(['update', r.path, d]),
      delete: (r) => fs.writes.push(['delete', r.path]),
      commit: () => fs.commit(),
    }),
    setDoc: (...a) => fs.setDoc(...a),
    updateDoc: (...a) => fs.updateDoc(...a),
    deleteDoc: () => Promise.resolve(),
    getDoc: (...a) => fs.getDoc(...a),
    getDocs: (...a) => fs.getDocs(...a),
    getDocFromCache: () => Promise.reject(new Error('none')),
    getDocFromServer: (...a) => fs.getDocFromServer(...a),
    serverTimestamp: () => 'now',
    deleteField: () => 'gone',
    arrayUnion: (...v) => ({ union: v }),
    arrayRemove: (...v) => ({ remove: v }),
    onSnapshot: () => () => {},
    query: () => ({}),
    where: () => ({}),
    Timestamp: { fromDate: (d) => ({ d }) },
  };
});
vi.mock('../../src/firebase.js', () => ({ db: {} }));
vi.mock('../../src/store/session.js', () => ({
  user: { value: { uid: 'me' } },
  profile: { value: { displayName: 'Jo Bloggs', calendarIds: [], photoV: 0 } },
}));
vi.mock('../../src/store/calendars.js', () => ({
  calendars: { value: {} }, expectGone: () => {}, myCalendarIds: () => [],
}));

const snap = (data) => ({ exists: () => !!data, data: () => data });

describe('stores on a weak signal', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('navigator', { onLine: true }); // one bar: the phone still says online
    fs.writes = [];
    fs.commit = never;
    fs.setDoc = never;
    fs.updateDoc = never;
    fs.getDoc = () => Promise.resolve(snap(null));
    fs.getDocs = () => Promise.resolve({ docs: [] });
    fs.getDocFromServer = (r) => Promise.resolve(snap(r.path.startsWith('invites/') ? { calId: 'cal1', calName: 'Skidz' } : null));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('suggesting a party says queued, so the screen does not say everyone can vote', async () => {
    const { nominateParty } = await import('../../src/store/partyOps.js');
    const p = nominateParty('cal1', { title: 'Barbecue', date: '2027-06-05', deadline: '2027-06-01' });
    await vi.advanceTimersByTimeAsync(4000);
    const r = await p;
    expect(r.saved).toBe('queued');
    expect(typeof r.id).toBe('string');
  });
  it('suggesting a party online says saved', async () => {
    fs.commit = () => Promise.resolve();
    const { nominateParty } = await import('../../src/store/partyOps.js');
    const r = await nominateParty('cal1', { title: 'Barbecue', date: '2027-06-05', deadline: '2027-06-01' });
    expect(r.saved).toBe('saved');
  });
  it('confirming a party reports queued', async () => {
    const { confirmParty } = await import('../../src/store/partyOps.js');
    const p = confirmParty('cal1', 'p1');
    await vi.advanceTimersByTimeAsync(4000);
    await expect(p).resolves.toBe('queued');
  });

  it('an invite with no signal comes back queued instead of hanging', async () => {
    const { inviteEmail, inviteMember } = await import('../../src/store/directInvites.js');
    const a = inviteEmail('cal1', { name: 'Skidz', inviteToken: 't' }, 'Friend@Example.com');
    const b = inviteMember('cal1', { name: 'Skidz', inviteToken: 't' }, 'u2');
    await vi.advanceTimersByTimeAsync(4000);
    await expect(a).resolves.toBe('queued');
    await expect(b).resolves.toBe('queued');
  });
  it('an invite still says sent or already when the server answers', async () => {
    const { inviteEmail } = await import('../../src/store/directInvites.js');
    fs.setDoc = () => Promise.resolve();
    await expect(inviteEmail('cal1', { name: 'S' }, 'a@b.co')).resolves.toBe('sent');
    fs.setDoc = () => Promise.reject(Object.assign(new Error('no'), { code: 'permission-denied' }));
    await expect(inviteEmail('cal1', { name: 'S' }, 'a@b.co')).resolves.toBe('already');
  });

  it('creating a group: the save stops waiting and says queued, with the new id', async () => {
    const { createCalendar } = await import('../../src/store/calendarOps.js');
    const p = createCalendar('Football lot');
    await vi.advanceTimersByTimeAsync(8000);
    const r = await p;
    expect(r.saved).toBe('queued');
    expect(r.id).toBeTruthy();
    // The group itself is in the batch (kept on the phone), so the screen can open it.
    expect(fs.writes.some(([k, path, d]) => k === 'set' && path === r.id && d.name === 'Football lot')).toBe(true);
  });
  it('creating a group: checks that hang give up with "taking a while", and nothing is written', async () => {
    fs.getDocs = never;
    const { createCalendar } = await import('../../src/store/calendarOps.js');
    const p = createCalendar('Football lot').catch((e) => e);
    await vi.advanceTimersByTimeAsync(8000);
    const e = await p;
    expect(e.userMessage).toBe(SLOW_TEXT);
    expect(fs.writes).toEqual([]);
  });
  it('joining: the save says queued; hanging checks give up', async () => {
    const { joinCalendar } = await import('../../src/store/calendarOps.js');
    const p = joinCalendar('abcdefghijklmnopqrstuvwx');
    await vi.advanceTimersByTimeAsync(8000);
    await expect(p).resolves.toEqual({ calId: 'cal1', saved: 'queued' });

    fs.getDocFromServer = never;
    const q = joinCalendar('abcdefghijklmnopqrstuvwx').catch((e) => e);
    await vi.advanceTimersByTimeAsync(8000);
    expect((await q).code).toBe('gt/slow');
  });
  it('joining online says saved, and a dead invite still says so', async () => {
    fs.commit = () => Promise.resolve();
    const { joinCalendar } = await import('../../src/store/calendarOps.js');
    await expect(joinCalendar('abcdefghijklmnopqrstuvwx')).resolves.toEqual({ calId: 'cal1', saved: 'saved' });
    fs.getDocFromServer = () => Promise.resolve(snap(null));
    await expect(joinCalendar('abcdefghijklmnopqrstuvwx')).rejects.toMatchObject({ code: 'gt/invite-gone' });
  });
});

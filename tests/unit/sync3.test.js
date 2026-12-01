// Beta round 3, offline and two devices: signing out never quietly drops unsent changes,
// anything confirmed after a question acts on what's there now (not a copy from before the
// question), and no button stays greyed out for ever on a weak signal.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { datesWaiting, finishesWithin, pendingDatesKey, UNSENT_DIALOG } from '../../src/lib/unsent.js';
import { fieldEdited, followField, partyChange, partyChangeText, switchedWay } from '../../src/lib/twoDevices.js';
import { availDiff, applyDiff } from '../../src/lib/availDiff.js';
import { applyBrush, cleanAvailability, markingMode, setMarkingMode } from '../../src/lib/scoring.js';
import { QUEUED, SLOW_TEXT } from '../../src/lib/settle.js';

const never = () => new Promise(() => {});

describe('signing out with changes not sent yet (item 1)', () => {
  it('My dates keeps its unsent changes under one key per account', () => {
    expect(pendingDatesKey('abc')).toBe('gt.pendingDates.abc');
  });
  it('sees unsent dates in My dates\' store', () => {
    expect(datesWaiting(JSON.stringify({ v: 2, diff: { 'days.2026-12-19': 'b' } }))).toBe(true);
    expect(datesWaiting(JSON.stringify({ days: { '2026-12-19': 'b' } }))).toBe(true); // an older copy
  });
  it('nothing waiting: no key, an empty change list, or rubbish', () => {
    expect(datesWaiting(null)).toBe(false);
    expect(datesWaiting('')).toBe(false);
    expect(datesWaiting(JSON.stringify({ v: 2, diff: {} }))).toBe(false);
    expect(datesWaiting('{not json')).toBe(false);
    expect(datesWaiting('null')).toBe(false);
  });

  describe('waiting a short while for Firestore\'s queue', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());
    it('done in time: nothing to lose', async () => {
      await expect(finishesWithin(Promise.resolve(), 2000)).resolves.toBe(true);
    });
    it('still waiting after the short wait: something is only on this phone', async () => {
      const p = finishesWithin(never(), 2000);
      await vi.advanceTimersByTimeAsync(2000);
      await expect(p).resolves.toBe(false);
    });
    it('a failed wait (already signed out) counts as nothing waiting', async () => {
      await expect(finishesWithin(Promise.reject(new Error('gone')), 2000)).resolves.toBe(true);
    });
  });

  it('the warning offers a clear choice, with staying signed in as the safe one', () => {
    expect(UNSENT_DIALOG.cancelLabel).toBe('Stay signed in');
    expect(UNSENT_DIALOG.confirmLabel).toBe('Sign out anyway');
    expect(UNSENT_DIALOG.danger).toBe(true);
    expect(UNSENT_DIALOG.body).toMatch(/lost/);
    for (const t of Object.values(UNSENT_DIALOG)) if (typeof t === 'string') expect(t).not.toMatch(/—/);
  });
});

describe('switching the way I mark days (item 2)', () => {
  const today = '2026-12-01';
  const clean = (x) => cleanAvailability(x, today);
  it('a day marked on my other phone while the question was open is kept', () => {
    const before = clean({ days: { '2026-12-31': 'm' }, repeat: {}, auto: {} });
    // The question is written from this copy...
    const shown = setMarkingMode(before, 'free');
    // ...then my iPad marks Christmas Eve busy, and it arrives before I tap Switch.
    const latest = clean(applyBrush(before, '2026-12-24', 'b'));
    const now = switchedWay(latest, 'free');
    const diff = availDiff(latest, clean(now));
    const after = clean(applyDiff(latest, diff));
    expect(after.days['2026-12-24']).toBe('b');
    expect(after.days['2026-12-31']).toBe('m');
    expect(markingMode(after)).toBe('free');
    // The old way (saving the copy from before the question) would have wiped it.
    expect(clean(applyDiff(latest, availDiff(latest, clean(shown)))).days['2026-12-24']).toBeUndefined();
  });
  it('already switched on the other phone: nothing to do', () => {
    const latest = setMarkingMode(clean({ days: {}, repeat: {}, auto: {} }), 'free');
    expect(switchedWay(latest, 'free')).toBeNull();
  });
});

describe('a group\'s name box with two phones (item 3)', () => {
  it('follows a rename made elsewhere while it hasn\'t been typed in', () => {
    expect(followField('Tess\'s Get Together', 'Tess\'s Get Together', 'Book club')).toEqual({ value: 'Book club', start: 'Book club' });
  });
  it('keeps what I typed', () => {
    expect(followField('Football lot', 'Tess\'s Get Together', 'Book club')).toBeNull();
  });
  it('nothing to follow when nothing moved', () => {
    expect(followField('A', 'A', 'A')).toBeNull();
    expect(followField('A', 'A', undefined)).toBeNull();
  });
  it('the old name after a rename elsewhere is not an edit, so Save stays off and closing asks nothing', () => {
    // Before following catches up: box and start are the old name, live is the new one.
    expect(fieldEdited('Tess\'s Get Together', 'Tess\'s Get Together', 'Book club')).toBe(false);
    expect(fieldEdited('Book club', 'Tess\'s Get Together', 'Book club')).toBe(false);
    expect(fieldEdited('Football lot', 'Tess\'s Get Together', 'Book club')).toBe(true);
    expect(fieldEdited('   ', 'A', 'A')).toBe(false);
    expect(fieldEdited(' Book  club ', 'Tess', 'Book club')).toBe(false);
  });
});

describe('a party question overtaken by another phone (item 8)', () => {
  const shown = { date: '2026-12-18', status: 'proposed' };
  it('spots a move, a call off and a confirm', () => {
    expect(partyChange(shown, null)).toBe('gone');
    expect(partyChange(shown, { date: '2026-12-19', status: 'proposed' })).toBe('moved');
    expect(partyChange(shown, { date: '2026-12-18', status: 'confirmed' })).toBe('status');
    expect(partyChange(shown, { date: '2026-12-18', status: 'proposed', title: 'New name' })).toBeNull();
    expect(partyChange({}, { date: '2026-12-19', status: 'confirmed' })).toBeNull(); // calling off cares only that it's there
  });
  it('says what happened in plain words', () => {
    expect(partyChangeText('gone', 'confirm', null)).toBe('This party has been called off.');
    expect(partyChangeText('moved', 'confirm', { date: '2026-12-19' })).toBe('This party has just moved to Saturday 19 December. Have a look before confirming.');
    expect(partyChangeText('status', 'confirm', { date: '2026-12-18', status: 'confirmed' })).toMatch(/already on/);
    expect(partyChangeText('status', 'reopen', { date: '2026-12-18', status: 'proposed' })).toMatch(/back to voting/);
    for (const kind of ['confirm', 'reopen', 'remove']) {
      for (const why of ['gone', 'moved', 'status']) {
        expect(partyChangeText(why, kind, { date: '2026-12-19', status: 'proposed' })).not.toMatch(/—/);
      }
    }
  });
});

/* ---------- The stores, with a fake Firestore whose server can be slow ---------- */
const fs = vi.hoisted(() => ({ commit: null, getDocFromServer: null, getDocs: null, deleteDoc: null, writes: [], gone: [], myCals: [] }));
vi.mock('firebase/firestore', () => {
  let n = 0;
  const ref = (...parts) => ({ id: parts[parts.length - 1] || `auto${++n}`, path: parts.join('/') });
  return {
    doc: (_db, ...parts) => (parts.length ? ref(...parts) : ref(`auto${++n}`)),
    collection: (_db, ...parts) => ({ path: parts.join('/') }),
    writeBatch: () => {
      const mine = [];
      return {
        set: (r, d) => mine.push(['set', r.path, d]),
        update: (r, d) => mine.push(['update', r.path, d]),
        delete: (r) => mine.push(['delete', r.path]),
        commit: () => { fs.writes.push(...mine); return fs.commit(mine); },
      };
    },
    setDoc: () => never(),
    updateDoc: () => never(),
    deleteDoc: (...a) => fs.deleteDoc(...a),
    getDoc: () => Promise.resolve({ exists: () => false, data: () => null }),
    getDocs: (...a) => fs.getDocs(...a),
    getDocsFromServer: (...a) => fs.getDocs(...a),
    getDocFromCache: () => Promise.reject(new Error('none')),
    getDocFromServer: (...a) => fs.getDocFromServer(...a),
    serverTimestamp: () => 'now',
    deleteField: () => 'gone',
    arrayUnion: (...v) => ({ union: v }),
    arrayRemove: (...v) => ({ remove: v }),
    onSnapshot: () => () => {},
    query: () => ({}),
    where: () => ({}),
    waitForPendingWrites: () => Promise.resolve(),
    Timestamp: { fromDate: (d) => ({ d }) },
  };
});
vi.mock('../../src/firebase.js', () => ({ db: {}, auth: {} }));
vi.mock('../../src/store/session.js', () => ({
  user: { value: { uid: 'me' } },
  profile: { value: { displayName: 'Jo Bloggs', calendarIds: [], photoV: 0 } },
  signOut: () => Promise.resolve(), leaveNoTrace: () => Promise.resolve(), credentialFrom: () => null,
}));
vi.mock('../../src/store/calendars.js', () => ({
  calendars: { value: {} }, expectGone: (id, on = true) => fs.gone.push([id, on]), myCalendarIds: () => fs.myCals,
}));
vi.mock('../../src/store/push.js', () => ({ disablePush: () => Promise.resolve() }));
vi.mock('../../src/native.js', () => ({ isNative: false, nativeCredential: () => null }));
vi.mock('firebase/auth', () => ({}));

const snap = (data) => ({ exists: () => !!data, data: () => data });
const docsFor = {
  'calendars/cal1': { name: 'Skidz', ownerId: 'owner', inviteToken: 'tok' },
  'calendars/mine': { name: 'Mine', ownerId: 'me', inviteToken: 'tok2' },
  'calendars/cal1/members/me': { role: 'member' },
  'calendars/cal1/parties/p1': { date: '2026-12-19', status: 'proposed' },
};

describe('weak signal: nothing stays greyed out (items 15 and 20)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('navigator', { onLine: true }); // one bar: the phone still says online
    fs.writes = [];
    fs.gone = [];
    fs.commit = never;
    fs.deleteDoc = never;
    fs.getDocs = () => Promise.resolve({ docs: [], forEach: () => {} });
    fs.getDocFromServer = (r) => Promise.resolve(snap(docsFor[r.path] || null));
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('leaving: the save stops waiting and says queued; the leave is still kept on the phone', async () => {
    const { leaveCalendar } = await import('../../src/store/calendarOps.js');
    const p = leaveCalendar('cal1');
    await vi.advanceTimersByTimeAsync(8000);
    await expect(p).resolves.toBe('queued');
    expect(fs.writes).toContainEqual(['delete', 'calendars/cal1/members/me']);
  });
  it('leaving: checks that hang give up with "taking a while", and nothing is written', async () => {
    fs.getDocFromServer = never;
    const { leaveCalendar } = await import('../../src/store/calendarOps.js');
    const p = leaveCalendar('cal1').catch((e) => e);
    await vi.advanceTimersByTimeAsync(8000);
    expect((await p).userMessage).toBe(SLOW_TEXT);
    expect(fs.writes).toEqual([]);
  });
  it('leaving: a party list that hangs gives up too', async () => {
    fs.getDocs = never;
    const { leaveCalendar } = await import('../../src/store/calendarOps.js');
    const p = leaveCalendar('cal1').catch((e) => e);
    await vi.advanceTimersByTimeAsync(8000);
    expect((await p).code).toBe('gt/slow');
  });
  it('leaving online says saved; refused later puts the group back on my list', async () => {
    fs.commit = () => Promise.resolve();
    const { leaveCalendar } = await import('../../src/store/calendarOps.js');
    await expect(leaveCalendar('cal1')).resolves.toBe('saved');
    let refuse;
    fs.commit = () => new Promise((_, r) => { refuse = r; });
    const p = leaveCalendar('cal1');
    await vi.advanceTimersByTimeAsync(8000);
    await expect(p).resolves.toBe('queued');
    refuse(Object.assign(new Error('no'), { code: 'permission-denied' }));
    await vi.advanceTimersByTimeAsync(0);
    expect(fs.gone).toContainEqual(['cal1', false]);
  });
  it('deleting a group: closing it stops waiting and says queued', async () => {
    const { deleteCalendar } = await import('../../src/store/calendarOps.js');
    const p = deleteCalendar('mine');
    await vi.advanceTimersByTimeAsync(8000);
    await expect(p).resolves.toBe('queued');
    expect(fs.writes).toContainEqual(['update', 'calendars/mine', { deleting: true, updatedAt: 'now' }]);
  });
  it('deleting a group: once closed, a slow clear-out does not hold the button', async () => {
    let calls = 0;
    fs.commit = () => (++calls === 1 ? Promise.resolve() : never());
    const { deleteCalendar } = await import('../../src/store/calendarOps.js');
    const p = deleteCalendar('mine');
    await vi.advanceTimersByTimeAsync(8000);
    await expect(p).resolves.toBe('queued');
  });
  it('deleting a group: a read that hangs gives up with "taking a while"', async () => {
    fs.getDocFromServer = never;
    const { deleteCalendar } = await import('../../src/store/calendarOps.js');
    const p = deleteCalendar('mine').catch((e) => e);
    await vi.advanceTimersByTimeAsync(8000);
    expect((await p).code).toBe('gt/slow');
    expect(fs.gone).toContainEqual(['mine', false]);
  });
  it('resetting the invite link and removing someone say queued instead of hanging', async () => {
    const { resetInvite, removeMember } = await import('../../src/store/calendarOps.js');
    const a = resetInvite('cal1');
    const b = removeMember('cal1', 'u2');
    await vi.advanceTimersByTimeAsync(8000);
    const r = await a;
    expect(r.saved).toBe('queued');
    expect(r.token).toHaveLength(24);
    await expect(b).resolves.toBe('queued');
  });
  it('resetting and removing give up on a read that hangs', async () => {
    fs.getDocFromServer = never;
    const { resetInvite, removeMember } = await import('../../src/store/calendarOps.js');
    const a = resetInvite('cal1').catch((e) => e);
    const b = removeMember('cal1', 'u2').catch((e) => e);
    await vi.advanceTimersByTimeAsync(8000);
    expect((await a).code).toBe('gt/slow');
    expect((await b).code).toBe('gt/slow');
  });
  it('the delete account plan gives up on a read that hangs', async () => {
    fs.myCals = ['cal1'];
    fs.getDocs = never;
    const { deletionPlan } = await import('../../src/store/account.js');
    const p = deletionPlan().catch((e) => e);
    await vi.advanceTimersByTimeAsync(8000);
    expect((await p).userMessage).toBe(SLOW_TEXT);
    fs.myCals = [];
  });
  it('saying no to an invite with no signal comes back straight away', async () => {
    const { declineInvite } = await import('../../src/store/directInvites.js');
    const p = declineInvite({ id: 'i1' });
    await vi.advanceTimersByTimeAsync(4000);
    await expect(p).resolves.toBe('queued');
  });
  it('the "done on this phone" words read plainly', () => {
    expect(QUEUED.done).toBe('Done on this phone. It will finish when you\'re back online.');
  });
});

describe('confirming a party that moved meanwhile (item 8)', () => {
  beforeEach(() => {
    vi.stubGlobal('navigator', { onLine: true });
    fs.writes = [];
    fs.getDocFromServer = (r) => Promise.resolve(snap(docsFor[r.path] || null));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('writes the date the question showed, so a stale confirm is refused by the rules', async () => {
    fs.commit = () => Promise.resolve();
    const { confirmParty } = await import('../../src/store/partyOps.js');
    await expect(confirmParty('cal1', 'p1', '2026-12-18')).resolves.toBe('saved');
    expect(fs.writes[0]).toEqual(['update', 'calendars/cal1/parties/p1', expect.objectContaining({ status: 'confirmed', date: '2026-12-18' })]);
  });
  it('a refusal because it moved says where it moved to', async () => {
    fs.commit = () => Promise.reject(Object.assign(new Error('no'), { code: 'permission-denied' }));
    const { confirmParty } = await import('../../src/store/partyOps.js');
    await expect(confirmParty('cal1', 'p1', '2026-12-18')).rejects.toMatchObject({
      userMessage: 'This party has just moved to Saturday 19 December. Have a look before confirming.',
    });
  });
  it('a refusal because it was called off says so, not "permission"', async () => {
    fs.commit = () => Promise.reject(Object.assign(new Error('no'), { code: 'permission-denied' }));
    const { confirmParty, deleteParty, reopenParty } = await import('../../src/store/partyOps.js');
    await expect(confirmParty('cal1', 'gone', '2026-12-18')).rejects.toMatchObject({ userMessage: 'This party has been called off.' });
    await expect(deleteParty('cal1', { id: 'gone', title: 'X', date: '2026-12-18' })).rejects.toMatchObject({ userMessage: 'This party has been called off.' });
    await expect(reopenParty('cal1', { id: 'gone', date: '2026-12-18' })).rejects.toMatchObject({ userMessage: 'This party has been called off.' });
  });
  it('confirmed with no signal, then refused once it\'s back because it moved: the screen is told why', async () => {
    vi.useFakeTimers();
    let refuse;
    fs.commit = () => new Promise((_, r) => { refuse = r; });
    const { confirmParty } = await import('../../src/store/partyOps.js');
    const told = [];
    const p = confirmParty('cal1', 'p1', '2026-12-18', { onLateRefusal: (why) => told.push(why) });
    await vi.advanceTimersByTimeAsync(4000);
    await expect(p).resolves.toBe('queued');
    vi.useRealTimers();
    refuse(Object.assign(new Error('no'), { code: 'permission-denied' }));
    await new Promise((r) => setTimeout(r, 10));
    expect(told).toEqual(['This party has just moved to Saturday 19 December. Have a look before confirming.']);
  });
  it('any other refusal is passed on as it was', async () => {
    const err = Object.assign(new Error('no'), { code: 'permission-denied' });
    fs.commit = () => Promise.reject(err);
    const { confirmParty } = await import('../../src/store/partyOps.js');
    // Same date and still there: not a two-phones problem.
    docsFor['calendars/cal1/parties/p2'] = { date: '2026-12-18', status: 'proposed' };
    await expect(confirmParty('cal1', 'p2', '2026-12-18')).rejects.toBe(err);
  });
});

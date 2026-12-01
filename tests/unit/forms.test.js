import { describe, it, expect } from 'vitest';
import { authErrorField, loginProblem, profileFormDirty } from '../../src/lib/forms.js';
import { partyProblems } from '../../src/lib/parties.js';
import { finishDeletePending, isReturningAccount, setFinishDelete, FINISH_DELETE_KEY, DELETED_KEY, markAccountDeleted, takeAccountDeleted } from '../../src/lib/firstRun.js';

describe('sign in form checks', () => {
  it('asks for the email first, then the password', () => {
    expect(loginProblem('signin', '', '')).toEqual({ field: 'email', text: 'Enter your email address.' });
    expect(loginProblem('signin', '   ', 'secret')).toEqual({ field: 'email', text: 'Enter your email address.' });
    expect(loginProblem('signin', 'a@b.co', '')).toEqual({ field: 'password', text: 'Enter your password.' });
  });
  it('only asks for 8 characters when creating an account', () => {
    expect(loginProblem('signup', 'a@b.co', 'short').field).toBe('password');
    expect(loginProblem('signin', 'a@b.co', 'short')).toBeNull();
    expect(loginProblem('signup', 'a@b.co', 'long enough')).toBeNull();
  });
  it('ties Firebase errors to the right box', () => {
    expect(authErrorField({ code: 'auth/invalid-credential' })).toBe('password');
    expect(authErrorField({ code: 'auth/wrong-password' })).toBe('password');
    expect(authErrorField({ code: 'auth/weak-password' })).toBe('password');
    expect(authErrorField({ code: 'auth/invalid-email' })).toBe('email');
    expect(authErrorField({ code: 'auth/email-already-in-use' })).toBe('email');
    expect(authErrorField({ code: 'auth/network-request-failed' })).toBeNull();
    expect(authErrorField(null)).toBeNull();
  });
});

describe('party form checks name the box', () => {
  const today = '2027-03-01';
  const base = { title: 'Barbecue', date: '2027-03-20', deadline: '2027-03-10', today };
  const fields = (args) => partyProblems(args).problems.map((p) => p.field);

  it('a good new party has no problems', () => {
    expect(partyProblems(base).problems).toEqual([]);
  });
  it('an empty name is about the title, and comes first', () => {
    const { problems } = partyProblems({ ...base, title: '  ' });
    expect(problems[0]).toEqual({ field: 'title', text: 'Give it a name.' });
  });
  it('date problems are about the date', () => {
    expect(fields({ ...base, date: '' })).toContain('date');
    expect(fields({ ...base, date: '2027-02-01', deadline: '2027-02-01' })[0]).toBe('date');
    const clash = partyProblems({ ...base, parties: [{ id: 'x', title: 'Quiz', date: '2027-03-20', status: 'proposed' }] }).problems;
    expect(clash[0].field).toBe('date');
    expect(clash[0].text).toMatch(/^"Quiz" is already on/);
  });
  it('a cancelled party on that day is no clash', () => {
    expect(partyProblems({ ...base, parties: [{ id: 'x', title: 'Quiz', date: '2027-03-20', status: 'cancelled' }] }).problems).toEqual([]);
  });
  it('voting problems are about the deadline', () => {
    expect(fields({ ...base, deadline: '' })).toEqual(['deadline']);
    expect(fields({ ...base, deadline: '2027-03-25' })).toEqual(['deadline']);
    expect(fields({ ...base, deadline: '2027-02-25' })).toEqual(['deadline']);
  });
  it('a confirmed party that keeps its date needs no deadline', () => {
    const party = { id: 'p', date: '2027-03-20', status: 'confirmed' };
    const r = partyProblems({ ...base, deadline: '', party });
    expect(r.askDeadline).toBe(false);
    expect(r.problems).toEqual([]);
    expect(partyProblems({ ...base, date: '2027-03-21', deadline: '', party }).askDeadline).toBe(true);
  });
});

describe('an interrupted account deletion', () => {
  const at = (iso) => new Date(iso).toUTCString();
  const now = Date.parse('2026-12-01T12:00:00Z');
  it('a brand new account is not returning', () => {
    expect(isReturningAccount({ creationTime: at('2026-12-01T11:58:00Z'), lastSignInTime: at('2026-12-01T11:58:00Z') }, now)).toBe(false);
  });
  it('an account made over 10 minutes ago, or signed in again since, is returning', () => {
    expect(isReturningAccount({ creationTime: at('2026-12-01T11:40:00Z'), lastSignInTime: at('2026-12-01T11:40:00Z') }, now)).toBe(true);
    expect(isReturningAccount({ creationTime: at('2026-12-01T11:55:00Z'), lastSignInTime: at('2026-12-01T11:58:00Z') }, now)).toBe(true);
  });
  it('missing details never show the delete option', () => {
    expect(isReturningAccount(null, now)).toBe(false);
    expect(isReturningAccount({}, now)).toBe(false);
  });
  it('remembers which account was interrupted, on this device', () => {
    const store = new Map();
    const storage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
    expect(finishDeletePending('u1', storage)).toBe(false);
    setFinishDelete('u1', storage);
    expect(store.get(FINISH_DELETE_KEY)).toBe('u1');
    expect(finishDeletePending('u1', storage)).toBe(true);
    expect(finishDeletePending('u2', storage)).toBe(false);
    setFinishDelete(null, storage);
    expect(finishDeletePending('u1', storage)).toBe(false);
  });
});

describe('goodbye after deleting an account', () => {
  it('is shown once, then forgotten', () => {
    const store = new Map();
    const storage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
    expect(takeAccountDeleted(storage)).toBe(false);
    markAccountDeleted(storage);
    expect(store.get(DELETED_KEY)).toBe('1');
    expect(takeAccountDeleted(storage)).toBe(true);
    expect(takeAccountDeleted(storage)).toBe(false);
  });
  it('survives storage that throws (private browsing)', () => {
    const storage = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); }, removeItem: () => {} };
    expect(() => markAccountDeleted(storage)).not.toThrow();
    expect(takeAccountDeleted(storage)).toBe(false);
  });
});

describe('profile form: unsaved changes', () => {
  const start = { name: 'Sam', day: '4', month: '7' };
  it('is clean as opened, and ignores spaces around the name', () => {
    expect(profileFormDirty({ ...start, photo: undefined }, start)).toBe(false);
    expect(profileFormDirty({ ...start, name: ' Sam ', photo: undefined }, start)).toBe(false);
  });
  it('notices a new name, birthday or photo', () => {
    expect(profileFormDirty({ ...start, name: 'Sammy', photo: undefined }, start)).toBe(true);
    expect(profileFormDirty({ ...start, day: '5', photo: undefined }, start)).toBe(true);
    expect(profileFormDirty({ ...start, month: '', photo: undefined }, start)).toBe(true);
    expect(profileFormDirty({ ...start, photo: 'data:image/webp;base64,AAAA' }, start)).toBe(true);
    expect(profileFormDirty({ ...start, photo: null }, start)).toBe(true); // photo removed
  });
});

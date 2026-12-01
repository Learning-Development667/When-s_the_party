// Guards the v1.12.56 fix: the store apps' phone calendar read never finished ("Looking..."
// for ever) because a Capacitor plugin was returned straight from an async function.
// Capacitor plugins are proxies that answer to any property name, "then" included, so the
// promise treated the plugin as a promise and waited on it for ever.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/** Like Capacitor's registerPlugin proxy: every unknown property, "then" too, is a method that never answers. */
const fakePlugin = (impl) => new Proxy({}, { get: (_, k) => impl[k] || (() => new Promise(() => {})) });

const impl = {
  requestAccess: async () => ({ granted: true }),
  busyTimes: async () => ({ spans: [{ s: '2027-01-05T10:00', e: '2027-01-05T11:00', t: 'Dentist', k: 'home' }] }),
  calendars: async () => ({ calendars: [{ id: 'home', name: 'Home', kind: 'own' }] }),
};
const state = { impl };

vi.mock('busy-calendar', () => ({ BusyCalendar: fakePlugin(new Proxy({}, { get: (_, k) => state.impl[k] })) }));

/** Rejects if `promise` hasn't settled within `ms`. */
const within = (promise, ms, why) => Promise.race([
  promise,
  new Promise((_, reject) => setTimeout(() => reject(new Error(why)), ms)),
]);

async function loadNative() {
  vi.resetModules();
  vi.stubGlobal('window', { Capacitor: { isNativePlatform: () => true, getPlatform: () => 'ios' } });
  return import('../../src/native.js');
}

describe('phone calendar in the store apps', () => {
  beforeEach(() => { state.impl = impl; });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('the fake plugin really is "thenable", like Capacitor\'s (so the next test means something)', async () => {
    const bad = async () => fakePlugin(impl);
    await expect(within(bad(), 200, 'hung')).rejects.toThrow('hung');
  });

  it('reads busy times quickly, without waiting on the plugin itself', async () => {
    const { readPhoneCalendar, isNative } = await loadNative();
    expect(isNative).toBe(true);
    await expect(within(readPhoneCalendar('2027-01-05', '2027-01-05'), 500, 'hung: plugin returned from async fn'))
      .resolves.toMatchObject({ spans: [{ title: 'Dentist', calId: 'home', allDay: false }], calendars: [{ id: 'home' }] });
  });

  it('says so clearly when calendar access is switched off', async () => {
    state.impl = { ...impl, requestAccess: async () => ({ granted: false }) };
    const { readPhoneCalendar } = await loadNative();
    await expect(within(readPhoneCalendar('2027-01-05', '2027-01-05'), 500, 'hung')).rejects.toMatchObject({ code: 'gt/calendar-denied' });
  });

  it('still shows the events when the calendar names are slow', async () => {
    state.impl = { ...impl, calendars: () => new Promise(() => {}) };
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const { readPhoneCalendar } = await loadNative();
      const read = readPhoneCalendar('2027-01-05', '2027-01-05');
      await vi.advanceTimersByTimeAsync(4100);
      await expect(read).resolves.toMatchObject({ spans: [{ title: 'Dentist' }], calendars: [] });
    } finally { vi.useRealTimers(); }
  });

  it('on the web it says import is coming soon', async () => {
    vi.resetModules();
    vi.stubGlobal('window', {});
    const { readPhoneCalendar, isNative } = await import('../../src/native.js');
    expect(isNative).toBe(false);
    await expect(readPhoneCalendar('2027-01-05', '2027-01-05')).rejects.toMatchObject({ code: 'gt/not-native' });
  });
});

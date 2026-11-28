// Loads the shared layer data. The scheduled job refreshes it in Firestore
// every week; until that has run, the app fetches it straight from the source.
import { signal, effect } from '@preact/signals';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase.js';
import { user } from './session.js';
import { parseBankHolidays, parseF1 } from '../lib/overlays.js';

export const f1Races = signal([]);
export const bankRows = signal([]);

const WEEK = 7 * 86400000;
const readCache = (key) => { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; } };
const writeCache = (key, rows) => { try { localStorage.setItem(key, JSON.stringify({ at: Date.now(), rows })); } catch { /* ignore */ } };

async function getJson(url) {
  const res = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function fallbackF1() {
  const cached = readCache('gt.f1');
  if (cached && Array.isArray(cached.rows)) { f1Races.value = cached.rows; if (Date.now() - cached.at < WEEK) return; }
  try {
    const year = new Date().getFullYear();
    const seasons = await Promise.all([year, year + 1].map((y) => getJson(`https://api.jolpi.ca/ergast/f1/${y}.json`).catch(() => null)));
    const rows = seasons.flatMap((s) => parseF1(s));
    if (rows.length) { f1Races.value = rows; writeCache('gt.f1', rows); }
  } catch { /* stay with whatever we have */ }
}

async function fallbackBank() {
  const cached = readCache('gt.bank');
  if (cached && Array.isArray(cached.rows)) { bankRows.value = cached.rows; if (Date.now() - cached.at < WEEK) return; }
  try {
    const rows = parseBankHolidays(await getJson('https://www.gov.uk/bank-holidays.json'));
    if (rows.length) { bankRows.value = rows; writeCache('gt.bank', rows); }
  } catch { /* stay with whatever we have */ }
}

let stops = [];
export function startOverlays() {
  effect(() => {
    stops.forEach((s) => s());
    stops = [];
    if (!user.value) return;
    stops.push(onSnapshot(doc(db, 'public', 'f1'), (snap) => {
      const races = snap.exists() ? snap.data().races : null;
      // Not saved by the weekly job yet: fetch it directly (it keeps its own weekly copy).
      // This must not wait for a "from the server" answer, which never comes for a missing document.
      if (Array.isArray(races) && races.length) f1Races.value = races;
      else fallbackF1();
    }, () => fallbackF1()));
    stops.push(onSnapshot(doc(db, 'public', 'bankHolidays'), (snap) => {
      const days = snap.exists() ? snap.data().days : null;
      if (Array.isArray(days) && days.length) bankRows.value = days;
      else fallbackBank();
    }, () => fallbackBank()));
  });
}

// Today's date that moves on at midnight, so an app left open overnight doesn't think
// it's still yesterday. Also checks again whenever the app comes back to the front.
import { useEffect, useState } from 'preact/hooks';
import { nextUkMidnightMs, todayYmd, ukTodayYmd } from './dates.js';

const nextPhoneMidnightMs = () => {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1, 0, 0, 5).getTime();
};

function useDay(read, nextMs) {
  const [today, setToday] = useState(read);
  useEffect(() => {
    let timer;
    const check = () => setToday((t) => { const now = read(); return now === t ? t : now; });
    const plan = () => {
      // Never more than six hours at a time, so a phone that sleeps through midnight still catches up.
      const wait = Math.min(Math.max(1000, nextMs() - Date.now()), 6 * 3600000);
      timer = setTimeout(() => { check(); plan(); }, wait);
    };
    plan();
    const onShow = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onShow);
    window.addEventListener('focus', check);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', onShow); window.removeEventListener('focus', check); };
  }, []);
  return today;
}

/** The phone's own date: for marking your own days. */
export function useToday() {
  return useDay(todayYmd, nextPhoneMidnightMs);
}

/**
 * The UK date, moving on at UK midnight: for anything about parties (they're UK events,
 * so a friend abroad sees the same "today", "past" and "voting closes" as everyone else).
 */
export function useUkToday() {
  return useDay(ukTodayYmd, () => nextUkMidnightMs());
}

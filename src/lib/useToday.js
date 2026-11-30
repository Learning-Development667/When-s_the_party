// Today's date that moves on at midnight, so an app left open overnight doesn't think
// it's still yesterday. Also checks again whenever the app comes back to the front.
import { useEffect, useState } from 'preact/hooks';
import { todayYmd } from './dates.js';

export function useToday() {
  const [today, setToday] = useState(todayYmd);
  useEffect(() => {
    let timer;
    const check = () => setToday((t) => { const now = todayYmd(); return now === t ? t : now; });
    const plan = () => {
      const n = new Date();
      const midnight = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1, 0, 0, 5);
      timer = setTimeout(() => { check(); plan(); }, midnight - n);
    };
    plan();
    const onShow = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onShow);
    window.addEventListener('focus', check);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', onShow); window.removeEventListener('focus', check); };
  }, []);
  return today;
}

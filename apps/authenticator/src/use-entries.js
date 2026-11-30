import { useEffect, useState } from 'react';
import { backendJSON, onHostEvent } from './bridge.js';

export function useEntries(mode, version) {
  const [snapshot, setSnapshot] = useState({ entries: [], error: '', loading: true });
  const [now, setNow] = useState(() => performance.now());

  useEffect(() => {
    if (!mode) return;
    let active = true;
    let inFlight = false;
    let refreshAgain = false;
    let timer;

    async function refresh() {
      clearTimeout(timer);
      if (!active || document.hidden) return;
      if (inFlight) { refreshAgain = true; return; }
      inFlight = true;
      refreshAgain = false;
      const requestedAt = performance.now();
      let next = 5000;
      try {
        const data = await backendJSON(mode === 'widget' ? '/widget' : '/entries');
        if (!active || refreshAgain) return;
        // Measure from request start so network delay cannot extend a code's display lifetime.
        const entries = data.entries.map((entry) => ({
          ...entry,
          expiresAt: requestedAt + entry.validForMs,
        }));
        setSnapshot({ entries, error: '', loading: false });
        const receivedAt = performance.now();
        setNow(receivedAt);
        next = entries.length ? Math.min(...entries.map((entry) => entry.expiresAt - receivedAt)) : 10_000;
        next = Math.max(500, Math.min(15_000, next + 150));
      } catch (error) {
        if (!active || refreshAgain) return;
        setSnapshot({ entries: [], error: error.message || '无法刷新口令', loading: false });
        next = 10_000;
      } finally {
        inFlight = false;
        if (active && !document.hidden) timer = setTimeout(refresh, refreshAgain ? 0 : next);
      }
    }

    const tick = () => setNow(performance.now());
    const onVisibility = () => {
      tick();
      if (document.hidden) clearTimeout(timer);
      else void refresh();
    };
    document.addEventListener('visibilitychange', onVisibility);
    const unsubscribe = onHostEvent('backend:changed', refresh);
    const clock = setInterval(tick, 250);
    void refresh();
    return () => {
      active = false;
      clearTimeout(timer);
      clearInterval(clock);
      document.removeEventListener('visibilitychange', onVisibility);
      unsubscribe();
    };
  }, [mode, version]);

  return { ...snapshot, now };
}

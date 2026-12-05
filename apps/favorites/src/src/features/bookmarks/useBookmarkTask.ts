import { useCallback, useEffect, useRef, useState } from 'react';
import { useHost, useSession } from '../../host/HostProvider';
import { canUse } from '../../shared/hooks/permission';
import { isAbort } from '../../shared/hooks/useRequest';
import { bookmarksText } from './locale';

/** A single application mutation/transfer at a time, with synchronous permission cancellation. */
export function useBookmarkTask() {
  const host = useHost();
  const { generation } = useSession();
  const pending = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const cancel = () => {
      pending.current?.abort();
      pending.current = null;
    };
    const unsubscribe = host.subscribeSession(() => {
      if (!canUse(host.getSession(), 'bookmarks') || host.getSession().generation !== generation) cancel();
    });
    setBusy(false);
    setError('');
    return () => {
      unsubscribe();
      cancel();
    };
  }, [generation, host]);
  const run = useCallback(
    async (operation: (signal: AbortSignal, current: () => boolean) => Promise<void>) => {
      const initial = host.getSession();
      if (pending.current || initial.generation !== generation || !canUse(initial, 'bookmarks')) return false;
      const controller = new AbortController();
      pending.current = controller;
      const current = () =>
        !controller.signal.aborted &&
        canUse(host.getSession(), 'bookmarks') &&
        host.getSession().generation === initial.generation &&
        host.getSession().user?.id === initial.user?.id;
      setBusy(true);
      setError('');
      try {
        await operation(controller.signal, current);
        return current();
      } catch (failure) {
        if (current() && !isAbort(failure))
          setError(failure instanceof Error ? failure.message : bookmarksText().operationFailed);
        return false;
      } finally {
        if (pending.current === controller) {
          pending.current = null;
          setBusy(false);
        }
      }
    },
    [generation, host],
  );
  return { run, busy, error, clearError: () => setError('') };
}

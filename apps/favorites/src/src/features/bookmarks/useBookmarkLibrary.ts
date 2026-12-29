import { useCallback, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useHost, useSession } from '../../host/HostProvider';
import { canUse } from '../../shared/hooks/permission';
import { onHostEvent } from '../../shared/sdk/bridge';
import { readBookmarks } from './api';
import { bookmarksText } from './locale';
import type { BookmarkLibrary, BookmarkNode } from './model';

/** Collection and desktop navigation share one account/session-scoped in-memory library. */
export function useBookmarkLibrary() {
  const host = useHost();
  const session = useSession();
  const client = useQueryClient();
  const active = canUse(session, 'bookmarks');
  const owner = session.user?.id;
  const generation = session.generation;
  const available = useCallback(() => {
    const current = host.getSession();
    return canUse(current, 'bookmarks') && current.user?.id === owner && current.generation === generation;
  }, [generation, host, owner]);
  const load = useCallback(
    async (signal: AbortSignal) => {
      if (!available() || signal.aborted) throw new DOMException(bookmarksText().sessionChanged, 'AbortError');
      const data = await readBookmarks(host, signal);
      if (!available() || signal.aborted) throw new DOMException(bookmarksText().sessionChanged, 'AbortError');
      return data;
    },
    [available, host],
  );
  const query = useQuery({
    queryKey: ['bookmark-library', owner, generation],
    queryFn: ({ signal }) => load(signal),
    enabled: active,
    refetchOnWindowFocus: true,
  });
  const refresh = useCallback(async () => {
    if (!available()) throw new DOMException(bookmarksText().sessionChanged, 'AbortError');
    await client.cancelQueries({ queryKey: ['bookmark-library', owner, generation], exact: true });
    return client.fetchQuery({
      queryKey: ['bookmark-library', owner, generation],
      queryFn: ({ signal }) => load(signal),
      staleTime: 0,
    });
  }, [available, client, generation, load, owner]);
  useEffect(() => {
    if (!active) return;
    const scope = { queryKey: ['bookmark-library', owner, generation], exact: true };
    let timer = 0;
    const trigger = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = 0;
        if (!available()) return;
        // 变更可能发生在分页读取中。先让保存操作等到自己的结果，再读取最新列表。
        if (client.isFetching(scope)) {
          trigger();
          return;
        }
        void client.invalidateQueries(scope);
      }, 150);
    };
    // 已打开的导航页由宿主保留，不属于窗口与小组件的同步通道。
    const unsubscribe = onHostEvent('backend:changed', trigger);
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: unknown } | null;
      if (event.source === window.parent && data && data.type === 'xyzos:widget:sync') {
        trigger();
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      unsubscribe();
      if (timer) window.clearTimeout(timer);
      window.removeEventListener('message', onMessage);
    };
  }, [active, available, client, generation, owner]);
  const acceptNode = useCallback(
    (node: BookmarkNode) => {
      if (!available()) return;
      client.setQueryData<BookmarkLibrary>(
        ['bookmark-library', owner, generation],
        (previous) =>
          previous && {
            ...previous,
            nodes: previous.nodes.some((item) => item.id === node.id)
              ? previous.nodes.map((item) => (item.id === node.id ? node : item))
              : [...previous.nodes, node],
          },
      );
    },
    [available, client, generation, owner],
  );
  return {
    active,
    data: active ? query.data : undefined,
    loading: query.isFetching,
    error: query.error,
    refresh,
    acceptNode,
    available,
  };
}

import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Icon } from '@xyzos/desk-ui';
import { useHost, useSession } from '../../host/HostProvider';
import type { OsHost } from '../../host/types';
import { canUse } from '../../shared/hooks/permission';
import { bookmarksText } from './locale';
import { bookmarkIcon, displayBookmarkIcon, type BookmarkLibrary, type BookmarkNode } from './model';

const queue = new WeakMap<OsHost, Promise<void>>();
async function serializedIcon<T>(host: OsHost, signal: AbortSignal, action: () => Promise<T>) {
  const previous = queue.get(host) ?? Promise.resolve();
  const result = previous
    .catch(() => {})
    .then(() => {
      if (signal.aborted) throw new DOMException(bookmarksText().iconRequestCancelled, 'AbortError');
      return action();
    });
  const completion = result.then(
    () => {},
    () => {},
  );
  queue.set(host, completion);
  try {
    return await result;
  } finally {
    if (queue.get(host) === completion) queue.delete(host);
  }
}

/** Match the original visible-icon queue. Only the gateway fetches and persists site artwork. */
export function BookmarkIcon({ node }: { node: BookmarkNode }) {
  const host = useHost();
  const session = useSession();
  const client = useQueryClient();
  const element = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  const [failed, setFailed] = useState('');
  const owner = session.user?.id;
  const generation = session.generation;
  useEffect(() => {
    const target = element.current;
    if (!target) return;
    if (typeof IntersectionObserver !== 'function') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '120px' },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, []);
  const icon = bookmarkIcon(node.iconData);
  const response = useQuery({
    queryKey: ['bookmark-icon', owner, generation, node.id, node.url],
    enabled: visible && !icon && node.kind === 'link' && canUse(session, 'bookmarks'),
    staleTime: Infinity,
    refetchOnMount: false,
    queryFn: ({ signal }) =>
      serializedIcon(host, signal, async () => {
        const allowed = () => canUse(host.getSession(), 'bookmarks') && host.getSession().generation === generation;
        if (!allowed()) throw new DOMException(bookmarksText().sessionChanged, 'AbortError');
        const seed = host
          .uuid()
          .replace(/[^a-f\d]/gi, '')
          .slice(0, 32);
        const result = await host.request<{ node?: BookmarkNode }>(
          `bookmarks/nodes/${node.id}/icon/extract?seed=${seed}`,
          {
            method: 'POST',
            signal,
            fallbackError: bookmarksText().iconUnavailable,
          },
        );
        if (signal.aborted || !allowed()) throw new DOMException(bookmarksText().iconRequestCancelled, 'AbortError');
        const data = bookmarkIcon(result.node?.iconData);
        if (data)
          client.setQueryData<BookmarkLibrary>(
            ['bookmark-library', owner, generation],
            (previous) =>
              previous && {
                ...previous,
                nodes: previous.nodes.map((item) =>
                  item.id === node.id && item.url === node.url ? { ...item, iconData: data } : item,
                ),
              },
          );
        return data;
      }),
  });
  const src = displayBookmarkIcon(icon || response.data || '');
  return (
    <span ref={element} className="desk-bookmark-icon" aria-hidden="true">
      {src && failed !== src ? (
        <img src={src} alt="" onError={() => setFailed(src)} />
      ) : (
        <Icon name={node.kind === 'folder' ? 'folder' : 'globe-2'} />
      )}
    </span>
  );
}

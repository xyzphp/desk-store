import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ConfigProvider } from '@xyzos/desk-ui';
import { backendJSON, currentContext, onHostEvent, requestInitIfNeeded, type InitContext } from '../shared/sdk/bridge';
import { backendUploadJSON, refreshDesktopMode } from '../shared/sdk/platform';
import { currentLocale, subscribeLocale } from '../shared/i18n/current';
import type { OsHost, RequestOptions, SessionState } from './types';

/** 原组件判断的应用授权标识；商店版进入页面即表示已授权。 */
export const bookmarksPermission = 'bookmarks';

interface LibraryPage {
  nodes?: { id: number; iconData?: string }[];
  meta?: unknown;
  desktopEnabled?: boolean;
  iconIds?: number[];
  next?: number;
}

const iconBatch = 64;

/** GET /library 分页（不含图标）后按 /icons/batch 补齐图标，合成原接口 GET /bookmarks 的响应。 */
async function readLibrary(options: RequestOptions) {
  const nodes: NonNullable<LibraryPage['nodes']> = [];
  let first: LibraryPage | undefined;
  let cursor = 0;
  for (let guard = 0; guard < 64; guard++) {
    const page = await backendJSON<LibraryPage>(`/library${cursor ? `?cursor=${cursor}` : ''}`, options);
    first ??= page;
    nodes.push(...(page.nodes ?? []));
    if (!page.next || page.next <= cursor) break;
    cursor = page.next;
  }
  const icons = new Map<number, string>();
  let pending = [...(first?.iconIds ?? [])];
  while (pending.length) {
    const ids = pending.slice(0, iconBatch);
    pending = pending.slice(iconBatch);
    const result = await backendJSON<{ icons?: Record<string, string>; rest?: number[] }>('/icons/batch', {
      ...options,
      method: 'POST',
      body: { ids },
    });
    for (const [id, icon] of Object.entries(result.icons ?? {})) icons.set(Number(id), icon);
    const rest = (result.rest ?? []).filter((id) => ids.includes(id));
    if (rest.length === ids.length) break;
    pending = [...rest, ...pending];
  }
  return {
    ok: true,
    nodes: nodes.map((node) => (icons.has(node.id) ? { ...node, iconData: icons.get(node.id) } : node)),
    meta: first?.meta,
    desktopEnabled: first?.desktopEnabled === true,
  };
}

/** 原接口路径 bookmarks/... 映射到商店版后端路由（README 接口映射表）。 */
function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const [route, query = ''] = path.split('?');
  if (route === 'bookmarks' && (options.method ?? 'GET') === 'GET') return readLibrary(options) as Promise<T>;
  const rest = route === 'bookmarks' ? '/library' : `/${route.replace(/^bookmarks\//, '')}`;
  const method = (options.method ?? 'GET').toUpperCase();
  const isMutation =
    method !== 'GET' && rest !== '/icons/batch' && rest !== '/preview' && rest !== '/icons/extract';
  const notifyWidgets = () => {
    if (typeof window !== 'undefined' && window.parent !== window) {
      window.parent.postMessage({ type: 'xyzos:widget:sync', data: { kind: 'refresh', ts: Date.now() } }, '*');
    }
  };
  if ((rest === '/preview' || rest === '/import') && options.body instanceof Blob) {
    const file = options.body;
    const params = new URLSearchParams(query);
    // 原版经 X-Import-Digest 请求头核对摘要；沙箱桥不透传自定义头，改为查询参数。
    const digest = Object.entries(options.headers ?? {}).find(([key]) => key.toLowerCase() === 'x-import-digest')?.[1];
    if (digest) params.set('digest', digest);
    const target = params.size ? `${rest}?${params}` : rest;
    const uploaded = backendUploadJSON<T>(
      target,
      file,
      file instanceof File ? file.name : 'bookmarks.html',
      options.signal,
      options.fallbackError,
    );
    return rest === '/import'
      ? uploaded.then((value) => {
          notifyWidgets();
          return value;
        })
      : uploaded;
  }
  const result = backendJSON<T>(query ? `${rest}?${query}` : rest, options);
  // 原版保存「桌面导航」开关后由宿主直接读到新设置；商店版要请系统重新读取 state_route，
  // 菜单栏的模式切换才会立即出现或收起「导航」入口（不必刷新页面）。
  if (rest === '/settings' && method === 'PUT') {
    return result.then(async (value) => {
      await refreshDesktopMode().catch(() => undefined);
      return value;
    });
  }
  if (isMutation) {
    return result.then((value) => {
      notifyWidgets();
      return value;
    });
  }
  return result;
}

function saveFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

const HostContext = createContext<OsHost | null>(null);
const SessionContext = createContext<SessionState>({ status: 'loading', generation: 0, siteName: '' });

export function AppHostProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState(() => currentLocale());
  const [session, setSession] = useState<SessionState>({ status: 'loading', generation: 0, siteName: '' });
  const current = useRef(session);
  const listeners = useRef(new Set<() => void>());
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } }));

  useEffect(() => subscribeLocale(setLocale), []);
  useEffect(() => {
    const apply = (raw: unknown) => {
      const context = (raw && typeof raw === 'object' ? (raw as InitContext) : currentContext()) ?? {};
      const next: SessionState = {
        status: 'ready',
        generation: current.current.generation + 1,
        siteName: document.title,
        user: {
          id: typeof context.user?.id === 'number' ? context.user.id : 1,
          displayName: typeof context.user?.displayName === 'string' ? context.user.displayName : '',
          isAdmin: false,
          apps: [bookmarksPermission],
        },
      };
      current.current = next;
      setSession(next);
      client.clear();
      for (const listener of listeners.current) listener();
    };
    const unsubscribe = onHostEvent('init', apply);
    requestInitIfNeeded();
    return unsubscribe;
  }, [client]);

  const host = useMemo<OsHost>(
    () => ({
      getSession: () => current.current,
      subscribeSession(listener) {
        listeners.current.add(listener);
        return () => void listeners.current.delete(listener);
      },
      request,
      saveFile,
      uuid: () =>
        typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`,
    }),
    [],
  );
  return (
    <ConfigProvider locale={locale}>
      <QueryClientProvider client={client}>
        <HostContext.Provider value={host}>
          <SessionContext.Provider value={session}>{children}</SessionContext.Provider>
        </HostContext.Provider>
      </QueryClientProvider>
    </ConfigProvider>
  );
}

export function useHost(): OsHost {
  const host = useContext(HostContext);
  if (!host) throw new Error('AppHostProvider missing');
  return host;
}

export const useSession = () => useContext(SessionContext);

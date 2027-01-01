export interface FrameAppearance {
  theme?: 'light' | 'dark';
  accent?: string;
  cardStyle?: 'frosted' | 'liquid' | 'clear';
  refraction?: boolean;
  chrome?: 'macos' | 'windows';
  skin?: Record<string, string>;
}

export interface FrameTheme {
  theme?: 'light' | 'dark';
  accent?: string;
  windowPlatform?: 'macos' | 'windows';
  appearance?: FrameAppearance;
}

export interface LaunchParams {
  subscriptionId?: string;
  action?: 'new' | 'settings';
  requested?: number;
}

export interface InitContext {
  appId?: string;
  locale?: string;
  theme?: FrameTheme;
  params?: LaunchParams;
  workspaceState?: Record<string, unknown> | null;
}

interface BackendEnvelope {
  ok?: boolean;
  status?: number;
  body?: string;
  bodyEncoding?: string;
  error?: string;
}

const host = typeof window !== 'undefined' && window.parent !== window ? window.parent : null;
const hostOrigin = (() => {
  if (typeof window === 'undefined') return '*';
  try {
    const origin = new URL(document.baseURI, window.location.href).origin;
    return origin && origin !== 'null' ? origin : '*';
  } catch {
    return '*';
  }
})();

interface PendingReq {
  resolve: (value: unknown) => void;
  reject: (reason?: unknown) => void;
}

const pending = new Map<string, PendingReq>();
const listeners = new Map<string, Set<(data: unknown) => void>>();
let seq = 0;
let context: InitContext | null = null;
let appliedSkinKeys: string[] = [];
let prefsQueue: Promise<unknown> = Promise.resolve();
let lastActivity = 0;

function emit(event: string, data: unknown) {
  for (const fn of listeners.get(event) ?? []) {
    try {
      fn(data);
    } catch {
      /* ignore listener errors */
    }
  }
}

export function applyHostTheme(theme: unknown) {
  if (!theme || typeof theme !== 'object') return;
  const root = document.documentElement;
  const t = theme as FrameTheme;
  const app = t.appearance;
  const mode = app?.theme ?? t.theme;
  if (mode === 'light' || mode === 'dark') {
    root.dataset.theme = mode;
  }
  const accent = app?.accent ?? t.accent;
  if (typeof accent === 'string' && accent && !/url\(|expression\(|[\u0000-\u001f]/i.test(accent)) {
    root.style.setProperty('--accent', accent);
  }
  if (app?.cardStyle) root.dataset.cardStyle = app.cardStyle;
  if (typeof app?.refraction === 'boolean') {
    if (app.refraction) root.dataset.refraction = '1';
    else delete root.dataset.refraction;
  }
  const platform = t.windowPlatform ?? app?.chrome;
  if (platform === 'macos' || platform === 'windows') {
    root.dataset.windowPlatform = platform;
    root.dataset.chrome = platform;
  }
  const nextKeys: string[] = [];
  const skin = app?.skin;
  if (skin && typeof skin === 'object') {
    for (const [key, val] of Object.entries(skin)) {
      if (!key.startsWith('--') || typeof val !== 'string') continue;
      if (/url\(|expression\(|[\u0000-\u001f]/i.test(val)) continue;
      root.style.setProperty(key, val);
      nextKeys.push(key);
    }
  }
  for (const oldKey of appliedSkinKeys) {
    if (!nextKeys.includes(oldKey)) root.style.removeProperty(oldKey);
  }
  appliedSkinKeys = nextKeys;
}

if (typeof window !== 'undefined') {
  window.addEventListener('message', (event: MessageEvent) => {
    if (!host || event.source !== host || event.origin !== hostOrigin) return;
    const msg = event.data as Record<string, unknown> | null;
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'xyzos:widget:sync') {
      emit('widget:sync', msg.data);
      return;
    }
    if (msg.__xyzos !== 1) return;
    if (typeof msg.id === 'string' && pending.has(msg.id)) {
      const req = pending.get(msg.id)!;
      pending.delete(msg.id);
      if (typeof msg.error === 'string' && msg.error) req.reject(new Error(msg.error));
      else req.resolve(msg.result);
      return;
    }
    if (typeof msg.event === 'string') {
      if (msg.event === 'init') {
        const init = (msg.data ?? {}) as InitContext;
        context = init;
        applyHostTheme(init.theme);
      } else if (msg.event === 'theme') {
        applyHostTheme(msg.data);
      }
      emit(msg.event, msg.data);
    }
  });

  window.addEventListener('pagehide', () => {
    for (const [, req] of pending) req.reject(new Error('Window unloaded'));
    pending.clear();
  });
}

export function onHostEvent(event: string, fn: (data: unknown) => void): () => void {
  let set = listeners.get(event);
  if (!set) {
    set = new Set();
    listeners.set(event, set);
  }
  set.add(fn);
  return () => {
    set?.delete(fn);
  };
}

export function getInitContext(): InitContext | null {
  return context;
}

export function callSdk<T = unknown>(method: string, args?: unknown, signal?: AbortSignal, timeoutMs = 15000): Promise<T> {
  return new Promise((resolve, reject) => {
    if (!host) {
      reject(new Error('宿主通信不可用'));
      return;
    }
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const id = `aisub-${++seq}`;
    const cleanup = () => {
      window.clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
      if (pending.delete(id)) {
        cleanup();
        reject(new DOMException('Aborted', 'AbortError'));
      }
    };
    const timer = timeoutMs
      ? window.setTimeout(() => {
          if (pending.delete(id)) {
            cleanup();
            reject(new Error('请求超时，请重试'));
          }
        }, timeoutMs)
      : 0;
    signal?.addEventListener('abort', onAbort, { once: true });
    pending.set(id, {
      resolve: (value) => {
        cleanup();
        resolve(value as T);
      },
      reject: (err) => {
        cleanup();
        reject(err);
      },
    });
    host.postMessage({ __xyzos: 1, id, method, args }, hostOrigin);
  });
}

export function signalReady() {
  if (!host) return Promise.resolve({ ok: true });
  return callSdk('ready', {});
}

export function platformCall<T = unknown>(
  capability: string,
  action: string,
  payload?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  return callSdk<T>('platform', { capability, action, payload }, signal);
}

/** 系统替应用保存和执行的定时；when 是写好的时间，不用自己解释规则。 */
export interface ScheduleTask {
  id: string;
  action: string;
  when: string;
  state: 'enabled' | 'paused' | 'attention' | 'ended';
  nextAt: number;
  last?: { state: string; summary?: string; finishedAt: number };
}

export interface ScheduleOptions {
  action?: string;
  name?: string;
  rule?: { type: 'daily'; time: string };
  params?: Record<string, unknown>;
}

/** 没有定时任务权限时 available 为 false，应隐藏入口。 */
export const listSchedules = () =>
  platformCall<{ available: boolean; tasks: ScheduleTask[] }>('schedules', 'list');

/** 打开系统窗口，由用户确认后返回任务，取消时为 null。等用户操作，不设超时。 */
export const setupSchedule = (options: ScheduleOptions, id?: string) =>
  callSdk<ScheduleTask | null>(
    'platform',
    { capability: 'schedules', action: id ? 'update' : 'create', payload: { ...options, id } },
    undefined,
    0,
  );

export const pauseSchedule = (id: string) => platformCall('schedules', 'pause', { id });

export async function backendRequest<T = unknown>(
  path: string,
  options: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  const method = (options.method ?? 'GET').toUpperCase();
  const body = options.body === undefined ? undefined : JSON.stringify(options.body);
  const res = await callSdk<BackendEnvelope>(
    'backend',
    {
      path,
      method,
      headers: body ? { 'content-type': 'application/json' } : {},
      ...(body !== undefined ? { body } : {}),
    },
    options.signal,
  );
  const status = Number(res?.status ?? 0);
  let text = res?.body ?? '';
  if (res?.bodyEncoding === 'base64' && text) {
    const bin = atob(text);
    const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
    text = new TextDecoder().decode(bytes);
  }
  let parsed: Record<string, unknown> | null = null;
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = null;
    }
  }
  if (!res?.ok || status < 200 || status >= 300) {
    const msg =
      (parsed && typeof parsed.error === 'string' && parsed.error) ||
      res?.error ||
      `请求失败（HTTP ${status || 'ERR'}）`;
    throw new Error(msg);
  }
  return (parsed ?? {}) as T;
}

export function getAppPrefs(): Promise<Record<string, unknown>> {
  return platformCall<Record<string, unknown>>('desktop.prefs', 'get')
    .then((v) => (v && typeof v === 'object' ? v : {}))
    .catch(() => ({}));
}

export function updateAppPrefs(patch: Record<string, unknown>): Promise<void> {
  const next = prefsQueue.then(async () => {
    const current = await getAppPrefs();
    await platformCall('desktop.prefs', 'set', { ...current, ...patch });
  });
  prefsQueue = next.catch(() => undefined);
  return next;
}

export function saveWorkspaceState(state: Record<string, unknown>): void {
  void platformCall('workspace.state', 'save', state).catch(() => undefined);
}

export function notifyHost(message: string, type: 'info' | 'success' | 'error' = 'info'): void {
  void platformCall('ui', 'toast', { message, type }).catch(() => undefined);
}

export function publishWidgetSync(payload: Record<string, unknown>): void {
  if (!host) return;
  try {
    host.postMessage({ type: 'xyzos:widget:sync', data: JSON.stringify(payload) }, hostOrigin);
  } catch {
    /* ignore */
  }
}

export function reportActivity(): void {
  const now = Date.now();
  if (!host || now - lastActivity < 1000) return;
  lastActivity = now;
  void callSdk('activity', {}).catch(() => undefined);
}

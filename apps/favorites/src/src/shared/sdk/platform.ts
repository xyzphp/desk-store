import { base64ToBytes, call, onHostEvent, platformCall, RequestError, type BackendResponse } from './bridge';

/** 桌面模式与顶层浮层用到的平台接口（docs/platform/01-capabilities.md）。 */
export const openUrl = (url: string, target: 'tab' | 'self' = 'tab') =>
  platformCall('ui', 'openUrl', { url, target }) as Promise<boolean>;
export const openOverlay = (path: string, params?: unknown, label?: string) =>
  platformCall('ui', 'openOverlay', { path, params, label }) as Promise<string>;
export const closeOverlay = (result?: unknown) => platformCall('ui', 'closeOverlay', { result }) as Promise<boolean>;
export const refreshDesktopMode = () => platformCall('ui', 'refreshDesktopMode') as Promise<boolean>;
export const openApp = (id: string, params?: Record<string, unknown>) =>
  platformCall('ui', 'openApp', { id, params }) as Promise<boolean>;
export const getAppPrefs = () => platformCall('desktop.prefs', 'get') as Promise<Record<string, unknown>>;
export const setAppPrefs = (value: Record<string, unknown>) =>
  platformCall('desktop.prefs', 'set', value) as Promise<boolean>;

let prefsQueue: Promise<unknown> = Promise.resolve();

/** 只改动偏好中的部分字段：读取当前偏好后合并写回，同一页面内的写入按顺序进行，避免互相覆盖。 */
export function updateAppPrefs(patch: Record<string, unknown>): Promise<boolean> {
  const run = prefsQueue.then(async () => {
    const current = await getAppPrefs().catch(() => ({}));
    return setAppPrefs({ ...(current && typeof current === 'object' ? current : {}), ...patch });
  });
  prefsQueue = run.catch(() => undefined);
  return run;
}

/** 等待某个浮层关闭，返回其结果（未带结果或被系统关闭时为 null）。 */
export function onOverlayClosed(listener: (id: string, result: unknown) => void) {
  return onHostEvent('overlay:closed', (data) => {
    const value = data as { id?: unknown; result?: unknown } | null;
    if (value && typeof value.id === 'string') listener(value.id, value.result ?? null);
  });
}

function decodeJSON(res: BackendResponse) {
  let text = res?.body ?? '';
  if (text && (res.encoding === 'base64' || res.bodyEncoding === 'base64'))
    text = new TextDecoder().decode(base64ToBytes(text));
  try {
    return text ? (JSON.parse(text) as unknown) : null;
  } catch {
    return null;
  }
}

/** 直传文件到本人范围（backendUpload），返回 JSON。 */
export async function backendUploadJSON<T>(
  path: string,
  file: Blob,
  filename: string,
  signal?: AbortSignal,
  fallbackError?: string,
): Promise<T> {
  const res = (await call('backendUpload', { path, file, filename, scope: 'account', headers: {} }, signal)) as BackendResponse;
  const parsed = decodeJSON(res) as { error?: unknown } | null;
  if (!res || res.status >= 400) {
    const message = parsed && typeof parsed.error === 'string' ? parsed.error : '';
    throw new RequestError(message || fallbackError || `请求失败（HTTP ${res?.status ?? 500}）`, res?.status ?? 500);
  }
  return parsed as T;
}

import { openUrl } from '../shared/sdk/platform';

/**
 * 沙箱页面自身打开的窗口会继承沙箱，外部网站无法正常使用；原组件中的 window.open 与
 * window.location.assign 在构建时替换为下面两个函数（build.mjs 的 define），改由宿主 ui.openUrl 打开，源码保持不变。
 */
export function favoritesOpen(url?: string | URL, target?: string, features?: string): WindowProxy | null {
  const href = url === undefined ? '' : String(url);
  if (/^https?:/i.test(href)) {
    void openUrl(href, 'tab').catch(() => undefined);
    return null;
  }
  // 以下标访问原生 open，避免被构建时的 define 替换回本函数。
  return (globalThis as unknown as Window)['open'](href, target, features);
}

export function favoritesOpenSelf(url: string | URL) {
  const href = String(url);
  if (/^https?:/i.test(href)) void openUrl(href, 'self').catch(() => undefined);
}

Object.assign(globalThis, { __favoritesOpen: favoritesOpen, __favoritesOpenSelf: favoritesOpenSelf });

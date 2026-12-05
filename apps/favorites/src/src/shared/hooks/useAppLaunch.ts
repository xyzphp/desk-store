import { currentContext } from '../sdk/bridge';

/** 窗口启动参数来自 init.params（打开方式等）；原组件只读取 params。 */
export function useAppLaunch() {
  const params = (currentContext() as { params?: unknown } | null)?.params;
  return { params: (params && typeof params === 'object' ? params : {}) as Record<string, unknown>, restored: false };
}

import { useEffect, useState } from 'react';
import { currentContext, onHostEvent } from '../sdk/bridge';

function readParams(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
}

/** 窗口启动参数来自 init.params 与后续 params 事件（小组件内嵌打开、跳转分组等）。 */
export function useAppLaunch() {
  const [params, setParams] = useState<Record<string, unknown>>(() =>
    readParams((currentContext() as { params?: unknown } | null)?.params),
  );
  useEffect(() => {
    const offInit = onHostEvent('init', (data) => {
      if (data && typeof data === 'object' && 'params' in data) {
        setParams(readParams((data as { params?: unknown }).params));
      }
    });
    const offParams = onHostEvent('params', (data) => {
      setParams(readParams(data));
    });
    return () => {
      offInit();
      offParams();
    };
  }, []);
  return { params, restored: false };
}

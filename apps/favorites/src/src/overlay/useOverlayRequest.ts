import { useEffect, useRef } from 'react';
import { onOverlayClosed, openOverlay } from '../shared/sdk/platform';

/** 原组件以 open 状态控制的视口级弹窗：状态变为打开时在宿主顶层浮层中打开 overlay/ 页面，关闭时回调结果。 */
export function useOverlayRequest(request: Record<string, unknown> | null, label: string, onClosed: (result: unknown) => void) {
  const key = request ? JSON.stringify(request) : '';
  const opened = useRef<{ key: string; id?: string }>({ key: '' });
  const latest = useRef(onClosed);
  latest.current = onClosed;
  useEffect(
    () =>
      onOverlayClosed((id, result) => {
        if (!opened.current.id || id !== opened.current.id) return;
        opened.current = { key: opened.current.key };
        latest.current(result);
      }),
    [],
  );
  useEffect(() => {
    if (!key) {
      opened.current = { key: '' };
      return;
    }
    if (opened.current.key === key) return;
    opened.current = { key };
    void openOverlay('overlay/', JSON.parse(key), label)
      .then((id) => {
        if (opened.current.key === key) opened.current = { key, id };
      })
      .catch(() => {
        if (opened.current.key === key) {
          opened.current = { key: '' };
          latest.current(null);
        }
      });
  }, [key, label]);
}

import { useCallback, useEffect, useRef, useState } from 'react';
import { errorText } from './format.js';

/**
 * 读取一份数据：保留上次结果，失败时给出错误文字；intervalMs 大于 0 时定时刷新。
 * key 变化（例如切换会话）时清空旧数据重新读取。
 */
export function useLoad(load, key, intervalMs = 0) {
  const [data, setData] = useState();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const loader = useRef(load);
  const sequence = useRef(0);
  useEffect(() => {
    loader.current = load;
  });
  const reload = useCallback(async () => {
    const current = ++sequence.current;
    setLoading(true);
    try {
      const result = await loader.current();
      if (current !== sequence.current) return;
      setData(result);
      setError('');
      return result;
    } catch (failure) {
      if (current === sequence.current) setError(errorText(failure));
    } finally {
      if (current === sequence.current) setLoading(false);
    }
  }, []);
  useEffect(() => {
    setData(undefined);
    setError('');
    void reload();
    if (!intervalMs) return undefined;
    const timer = setInterval(() => {
      if (!document.hidden) void reload();
    }, intervalMs);
    return () => {
      clearInterval(timer);
      sequence.current += 1;
    };
  }, [key, intervalMs, reload]);
  return { data, error, loading, reload, setData };
}

/** 包一层忙碌状态与错误提示，用于按钮触发的写操作。 */
export function useAction(onError) {
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (action) => {
    setBusy(true);
    try {
      return await action();
    } catch (failure) {
      onError?.(errorText(failure));
      return undefined;
    } finally {
      setBusy(false);
    }
  }, [onError]);
  return [busy, run];
}

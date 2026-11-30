import { useEffect, useRef, useState } from 'react';
import { callHost, onHostEvent } from './bridge.js';

export function useDesktopWidget(mode) {
  const [state, setState] = useState({ visible: false, loading: true, busy: false, error: '' });
  const alive = useRef(false);
  const pending = useRef(false);
  const revision = useRef(0);
  useEffect(() => {
    if (mode !== 'window') return;
    alive.current = true;
    const version = revision.current;
    const unsubscribe = onHostEvent('desktop-widget:changed', (data) => {
      if (typeof data?.visible !== 'boolean') return;
      revision.current++;
      setState((current) => ({ ...current, visible: data.visible, loading: false }));
    });
    callHost('platform', { capability: 'ui', action: 'getDesktopWidget' })
      .then((result) => {
        if (alive.current && version === revision.current) {
          setState({ visible: result.visible === true, loading: false, busy: false, error: '' });
        }
      })
      .catch((error) => {
        if (alive.current && version === revision.current) {
          setState((current) => ({ ...current, loading: false, error: error.message }));
        }
      });
    return () => { alive.current = false; revision.current++; unsubscribe(); };
  }, [mode]);

  async function setVisible(visible) {
    if (!alive.current || pending.current) return;
    pending.current = true;
    revision.current++;
    setState((current) => ({ ...current, busy: true, error: '' }));
    try {
      const result = await callHost('platform', { capability: 'ui', action: 'setDesktopWidget', payload: { visible } });
      if (alive.current) setState((current) => ({ ...current, visible: result.visible === true }));
    } catch (error) {
      if (alive.current) setState((current) => ({ ...current, error: error.message }));
    } finally {
      pending.current = false;
      if (alive.current) setState((current) => ({ ...current, busy: false }));
    }
  }
  return { ...state, setVisible };
}

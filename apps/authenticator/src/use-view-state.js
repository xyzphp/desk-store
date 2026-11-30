import { useEffect, useState } from 'react';
import { callHost } from './bridge.js';
import { safeSiteDraft } from './entry-details.jsx';

export function useViewState(mode, initial) {
  const [view, setView] = useState(() => ({
    search: typeof initial?.search === 'string' ? initial.search.slice(0, 100) : '',
    layout: initial?.layout === 'list' ? 'list' : 'grid',
    hidden: initial?.hidden === true,
    entryHidden: Object.fromEntries(
      Object.entries(initial?.entryHidden && typeof initial.entryHidden === 'object' ? initial.entryHidden : {})
        .filter(([id, hidden]) => /^[a-f0-9]{32}$/.test(id) && typeof hidden === 'boolean')
        .slice(-100),
    ),
    addOpen: initial?.addOpen === true,
    addName: typeof initial?.addName === 'string' ? initial.addName.slice(0, 100) : '',
    addSiteURL: typeof initial?.addSiteURL === 'string' ? safeSiteDraft(initial.addSiteURL) : '',
    addAccount: typeof initial?.addAccount === 'string' ? initial.addAccount.slice(0, 100) : '',
    editingID:
      typeof initial?.editingID === 'string' && /^[a-f0-9]{32}$/.test(initial.editingID) ? initial.editingID : '',
    editingName: typeof initial?.editingName === 'string' ? initial.editingName.slice(0, 100) : '',
    editingSiteURL: typeof initial?.editingSiteURL === 'string' ? safeSiteDraft(initial.editingSiteURL) : '',
    editingAccount: typeof initial?.editingAccount === 'string' ? initial.editingAccount.slice(0, 100) : '',
  }));
  const [error, setError] = useState('');
  useEffect(() => {
    if (mode !== 'window') return;
    let active = true;
    let retry;
    const save = () => {
      clearTimeout(retry);
      const payload = {
        ...view,
        addSiteURL: safeSiteDraft(view.addSiteURL),
        editingSiteURL: safeSiteDraft(view.editingSiteURL),
      };
      callHost('platform', { capability: 'workspace.state', action: 'save', payload })
        .then((saved) => {
          if (!active) return;
          if (saved === false) throw new Error('界面状态暂未保存');
          setError('');
        })
        .catch(() => {
          if (!active) return;
          setError('界面状态暂未保存，正在重试');
          retry = setTimeout(save, 5000);
        });
    };
    // The host captures the snapshot synchronously and debounces its server persistence.
    save();
    window.addEventListener('pagehide', save);
    return () => {
      active = false;
      clearTimeout(retry);
      window.removeEventListener('pagehide', save);
    };
  }, [mode, view]);
  return { view, update: (changes) => setView((current) => ({ ...current, ...changes })), error };
}

import { useEffect, useState } from 'react';
import { currentContext, onHostEvent } from '../shared/sdk/bridge';

/** 桌面外观快照（init.theme.appearance 与 theme 事件，见 docs/platform/01-capabilities.md）。 */
export interface HostAppearance {
  theme: 'light' | 'dark';
  accent: string;
  cardStyle: 'frosted' | 'liquid' | 'clear';
  chrome: 'windows' | 'macos';
  dockAlign: 'center' | 'left';
  skin: Record<string, string>;
}

const fallback: HostAppearance = { theme: 'light', accent: '', cardStyle: 'frosted', chrome: 'macos', dockAlign: 'center', skin: {} };
let applied = new Set<string>();

function read(theme: unknown): HostAppearance {
  const value = (theme && typeof theme === 'object' ? theme : {}) as { theme?: unknown; appearance?: Partial<HostAppearance> & { refraction?: boolean } };
  const appearance = value.appearance ?? {};
  return {
    theme: appearance.theme === 'dark' || value.theme === 'dark' ? 'dark' : 'light',
    accent: typeof appearance.accent === 'string' ? appearance.accent : '',
    // 浅色液态玻璃的基础材质是 frosted，由 refraction 标明桌面正在使用液态玻璃。
    cardStyle: appearance.refraction === true ? 'liquid' : appearance.cardStyle ?? fallback.cardStyle,
    chrome: appearance.chrome === 'windows' ? 'windows' : 'macos',
    dockAlign: appearance.dockAlign === 'left' ? 'left' : 'center',
    skin: appearance.skin && typeof appearance.skin === 'object' ? appearance.skin : {},
  };
}

/** 把宿主外观写到本页面根元素：主题、强调色与皮肤令牌（只写宿主白名单下发的变量）。 */
export function applyHostAppearance(value: HostAppearance, root = document.documentElement) {
  root.dataset.theme = value.theme;
  root.style.colorScheme = value.theme;
  if (value.accent) root.style.setProperty('--accent', value.accent);
  const next = new Set<string>();
  for (const [name, token] of Object.entries(value.skin)) {
    if (!name.startsWith('--')) continue;
    root.style.setProperty(name, token);
    next.add(name);
  }
  for (const name of applied) if (!next.has(name)) root.style.removeProperty(name);
  applied = next;
}

export function useHostAppearance() {
  const [value, setValue] = useState<HostAppearance>(() => read((currentContext() as { theme?: unknown } | null)?.theme));
  useEffect(() => {
    const update = (theme: unknown) => {
      const next = read(theme);
      applyHostAppearance(next);
      setValue(next);
    };
    update((currentContext() as { theme?: unknown } | null)?.theme);
    const offInit = onHostEvent('init', (data) => update((data as { theme?: unknown } | null)?.theme));
    const offTheme = onHostEvent('theme', update);
    return () => {
      offInit();
      offTheme();
    };
  }, []);
  return value;
}

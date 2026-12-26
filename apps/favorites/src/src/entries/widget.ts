import './widget.css';

type SourceMode = 'pinned' | 'all' | `folder:${number}`;
type GridStyle = 'icon' | 'card' | 'chip';
type ViewState = 'browse' | 'add' | 'settings';

interface WidgetGlass {
  text?: string;
  text2?: string;
  chipBg?: string;
  chipBorder?: string;
  textShadow?: string;
  accent?: string;
}

interface BookmarkNode {
  id: number;
  parentId: number;
  kind: 'folder' | 'link';
  title: string;
  url?: string;
  position: number;
  origin: 'manual' | 'html';
  desktopPinned: boolean;
  openMode?: 'tab' | 'current' | 'iframe';
  iconData?: string;
}

interface LibraryPage {
  ok?: boolean;
  nodes?: BookmarkNode[];
  iconIds?: number[];
  next?: number;
  error?: string;
}

interface InstancePrefs {
  source?: SourceMode;
  style?: GridStyle;
  showDomain?: boolean;
  showLabels?: boolean;
  updatedAt?: number;
}

const SVG = {
  bookmark:
    '<svg class="fav-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>',
  pin: '<svg class="fav-svg is-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>',
  folder:
    '<svg class="fav-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"/></svg>',
  plus: '<svg class="fav-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14"/><path d="M5 12h14"/></svg>',
  settings:
    '<svg class="fav-svg" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
  refresh:
    '<svg class="fav-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg>',
  search:
    '<svg class="fav-svg is-sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>',
  close:
    '<svg class="fav-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>',
  back: '<svg class="fav-svg is-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>',
  next: '<svg class="fav-svg is-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>',
  chevron:
    '<svg class="fav-svg is-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
  external:
    '<svg class="fav-svg is-sm" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>',
  embed:
    '<svg class="fav-svg is-sm" viewBox="0 0 24 24" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18"/><path d="M9 21V9"/></svg>',
  check:
    '<svg class="fav-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
};

const MONOGRAM_COLORS = ['#0a84ff', '#6366f1', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4', '#ef4444'];
const PNG_DATA_RE = /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/;

function esc(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]!));
}

function setVar(name: string, value?: string) {
  if (typeof value === 'string' && value.trim()) {
    document.documentElement.style.setProperty(name, value);
  } else {
    document.documentElement.style.removeProperty(name);
  }
}

function safeHref(raw?: string): string {
  if (!raw) return '';
  try {
    const parsed = new URL(raw.trim());
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && !parsed.username && !parsed.password
      ? parsed.href
      : '';
  } catch {
    return '';
  }
}

function normalizeQuickUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return safeHref(trimmed);
  if (/^[^\s/]+\.[^\s/]+/.test(trimmed) || /^localhost(:\d+)?(\/|$)/i.test(trimmed)) {
    return safeHref(`https://${trimmed}`);
  }
  return '';
}

function hostLabel(raw?: string): string {
  const href = safeHref(raw);
  if (!href) return '';
  try {
    return new URL(href).hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

function fallbackTitleFromUrl(href: string): string {
  const host = hostLabel(href);
  if (host) return host;
  return href.slice(0, 48);
}

function monogramMeta(title: string, url?: string): { letter: string; color: string } {
  const text = (title || hostLabel(url) || '?').trim();
  const letter = (Array.from(text)[0] ?? '?').toUpperCase();
  let hash = 0;
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  return { letter, color: MONOGRAM_COLORS[hash % MONOGRAM_COLORS.length]! };
}

function randomSeed32(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function nodePosSort(a: BookmarkNode, b: BookmarkNode) {
  return a.position - b.position || a.id - b.id;
}

export function mountFavoritesWidget() {
  const host = window.parent !== window ? window.parent : null;
  const hostOrigin = (() => {
    try {
      const origin = new URL(document.baseURI, window.location.href).origin;
      return origin && origin !== 'null' ? origin : '*';
    } catch {
      return '*';
    }
  })();

  const urlParams = new URLSearchParams(window.location.search);
  const defaultSize = '3x2';
  document.body.dataset.size = urlParams.get('size') || defaultSize;
  if (urlParams.get('theme') === 'dark' || urlParams.get('theme') === 'light') {
    document.documentElement.dataset.theme = urlParams.get('theme')!;
  }

  const root = document.getElementById('app')!;
  const pending = new Map<string, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  let seq = 0;
  let sdkReady = false;
  let appId = 'favorites';
  let instanceKey = 'bookmarks:default';
  let locale = 'zh-CN';
  let locked = false;
  let loading = true;
  let loadedOnce = false;
  let errorText = '';
  let loadSeq = 0;
  let refreshTimer = 0;
  let toastTimer = 0;
  let toastText = '';

  let nodes: BookmarkNode[] = [];
  let iconIds = new Set<number>();
  const iconCache = new Map<number, string>();
  const iconAttempted = new Set<number>();
  const iconInFlight = new Set<number>();
  let librarySignature = '';
  let ignoreBackendChangedUntil = 0;
  let lastTabsOverflow = false;

  // 每个小组件实例独立持久化配置
  let prefsLoaded = false;
  let config: Required<Pick<InstancePrefs, 'source' | 'style' | 'showDomain' | 'showLabels'>> = {
    source: 'pinned',
    style: 'icon',
    showDomain: true,
    showLabels: true,
  };
  let hasExplicitSource = false;

  // 当前视图交互状态
  let view: ViewState = 'browse';
  let activeTab: SourceMode | null = null;
  let drillFolderId: number | null = null;
  let searchQuery = '';
  let openPicker: 'source' | 'parent' | null = null;

  // 随手收藏草稿
  let draftUrl = '';
  let draftTitle = '';
  let draftParentId = 0;
  let draftPinned = true;
  let saving = false;
  let formError = '';

  const isEN = () => locale.toLowerCase().startsWith('en');

  const tr = () =>
    isEN()
      ? {
          pinned: 'Pinned',
          all: 'All Bookmarks',
          rootFolder: 'All Bookmarks (Root)',
          quickAdd: 'Quick Add',
          settings: 'Widget Settings',
          refresh: 'Refresh',
          searchPlaceholder: 'Search bookmarks…',
          back: 'Back',
          urlLabel: 'Website URL',
          urlPlaceholder: 'github.com or https://…',
          titleLabel: 'Title (optional)',
          titlePlaceholder: 'Auto-filled from domain',
          folderLabel: 'Folder',
          pinLabel: 'Pin to Quick Access',
          save: 'Save',
          saving: 'Saving…',
          cancel: 'Cancel',
          done: 'Done',
          openManager: 'Manage All',
          sourceLabel: 'Display Source',
          styleLabel: 'Layout Style',
          styleIcon: 'Icons',
          styleCard: 'Cards',
          styleChip: 'Tags',
          showDomain: 'Show domain subtitle',
          showLabels: 'Show titles under icons',
          loading: 'Loading bookmarks…',
          locked: 'Desktop locked',
          emptyAll: 'No bookmarks yet',
          emptyPinned: 'No pinned bookmarks yet',
          emptyFolder: 'This folder is empty',
          emptySearch: 'No matching bookmarks',
          switchAll: 'Show All',
          invalidUrl: 'Enter a valid http/https website URL',
          savedToast: 'Bookmark saved',
          openFailed: 'Cannot open link',
        }
      : {
          pinned: '置顶常用',
          all: '全部书签',
          rootFolder: '全部书签（根目录）',
          quickAdd: '随手收藏',
          settings: '小组件设置',
          refresh: '刷新',
          searchPlaceholder: '搜索收藏名称或网址…',
          back: '返回',
          urlLabel: '网址',
          urlPlaceholder: '粘贴网址，如 github.com',
          titleLabel: '名称（选填）',
          titlePlaceholder: '留空自动按域名命名',
          folderLabel: '放入分组',
          pinLabel: '同时置顶到常用',
          save: '保存',
          saving: '保存中…',
          cancel: '取消',
          done: '完成',
          openManager: '打开收藏夹',
          sourceLabel: '显示内容',
          styleLabel: '展示样式',
          styleIcon: '图标',
          styleCard: '卡片',
          styleChip: '标签',
          showDomain: '卡片模式显示域名',
          showLabels: '图标下方显示名称',
          loading: '读取收藏中…',
          locked: '桌面已锁定',
          emptyAll: '还没有收藏网址',
          emptyPinned: '还没有置顶常用收藏',
          emptyFolder: '当前分组还没有收藏',
          emptySearch: '没有找到匹配的书签',
          switchAll: '看全部书签',
          invalidUrl: '请输入有效的 http/https 网址',
          savedToast: '已添加到收藏夹',
          openFailed: '无法打开该网址',
        };

  function showToast(text: string) {
    toastText = text;
    if (toastTimer) window.clearTimeout(toastTimer);
    render();
    toastTimer = window.setTimeout(() => {
      toastTimer = 0;
      toastText = '';
      render();
    }, 2200);
  }

  function applyTheme(theme: unknown, glass?: WidgetGlass) {
    const obj = theme && typeof theme === 'object' ? (theme as { theme?: string; accent?: string; appearance?: { theme?: string; accent?: string } }) : null;
    const modeVal = typeof theme === 'string' ? theme : obj?.appearance?.theme ?? obj?.theme;
    if (modeVal === 'light' || modeVal === 'dark') document.documentElement.dataset.theme = modeVal;
    const accent = obj?.appearance?.accent ?? obj?.accent;
    if (typeof accent === 'string' && accent) setVar('--accent', accent);
    if (glass && typeof glass === 'object') {
      setVar('--text', glass.text);
      setVar('--text-2', glass.text2);
      setVar('--chip', glass.chipBg);
      setVar('--border', glass.chipBorder);
      setVar('--text-shadow', glass.textShadow);
      if (glass.accent) setVar('--accent', glass.accent);
    }
  }

  // 转发悬停光效、右键菜单（输入框内保留系统粘贴菜单）与触屏选中
  let hoverFrame = 0;
  let hoverPoint: { x: number; y: number } | null = null;
  document.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType !== 'mouse' || !host) return;
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      hoverPoint = {
        x: Math.max(0, Math.min(1, event.clientX / w)),
        y: Math.max(0, Math.min(1, event.clientY / h)),
      };
      if (!hoverFrame) {
        hoverFrame = requestAnimationFrame(() => {
          hoverFrame = 0;
          if (hoverPoint) {
            host.postMessage({ type: 'xyzos:widget:hover', x: hoverPoint.x, y: hoverPoint.y }, hostOrigin);
          }
        });
      }
    },
    { passive: true },
  );
  document.addEventListener('contextmenu', (event) => {
    if (!host) return;
    if ((event.target as Element | null)?.closest('input, textarea, select')) return;
    event.preventDefault();
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    host.postMessage(
      {
        type: 'xyzos:widget:menu',
        x: Math.max(0, Math.min(1, event.clientX / w)),
        y: Math.max(0, Math.min(1, event.clientY / h)),
      },
      hostOrigin,
    );
  });
  document.addEventListener(
    'touchstart',
    (event) => {
      if (!host || (event.target as Element | null)?.closest('button, input, select, label')) return;
      host.postMessage({ type: 'xyzos:widget:tap' }, hostOrigin);
    },
    { passive: true },
  );

  function callSdk<T = unknown>(method: string, args?: unknown, timeoutMs = 15000): Promise<T> {
    return new Promise((resolve, reject) => {
      if (!host) {
        reject(new Error('Host unavailable'));
        return;
      }
      const id = `fav-w-${++seq}`;
      const timer = window.setTimeout(() => {
        if (pending.delete(id)) reject(new Error(isEN() ? 'Request timed out' : '请求超时'));
      }, timeoutMs);
      pending.set(id, {
        resolve: (val) => {
          window.clearTimeout(timer);
          resolve(val as T);
        },
        reject: (err) => {
          window.clearTimeout(timer);
          reject(err);
        },
      });
      host.postMessage({ __xyzos: 1, id, method, args }, hostOrigin);
    });
  }

  function platformCall<T = unknown>(capability: string, action: string, payload?: unknown): Promise<T> {
    return callSdk<T>('platform', { capability, action, payload });
  }

  async function backendJSON<T>(
    path: string,
    options: { method?: string; body?: unknown; timeoutMs?: number } = {},
  ): Promise<T> {
    const headers: Record<string, string> = {};
    let body = '';
    if (options.body !== undefined) {
      body = JSON.stringify(options.body);
      headers['Content-Type'] = 'application/json';
    }
    const res = await callSdk<{ ok?: boolean; status?: number; body?: string; bodyEncoding?: string; encoding?: string; error?: string }>(
      'backend',
      {
        path,
        method: options.method ?? 'GET',
        headers,
        body,
        bodyEncoding: 'text',
      },
      options.timeoutMs ?? 15000,
    );
    const status = Number(res?.status ?? 0);
    let text = res?.body ?? '';
    if ((res?.bodyEncoding === 'base64' || res?.encoding === 'base64') && text) {
      const bin = atob(text);
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      text = new TextDecoder().decode(bytes);
    }
    const parsed = text ? (JSON.parse(text) as T & { error?: string }) : null;
    if (status < 200 || status >= 300 || !parsed) {
      throw new Error((parsed as { error?: string } | null)?.error || res?.error || `HTTP ${status || 500}`);
    }
    return parsed;
  }

  function parseSource(raw: unknown): SourceMode | null {
    if (raw === 'pinned' || raw === 'all') return raw;
    if (typeof raw === 'string' && /^folder:-?\d+$/.test(raw)) {
      const id = Number(raw.slice(7));
      if (Number.isSafeInteger(id) && id !== 0) return `folder:${id}`;
    }
    return null;
  }

  function folderIdFromSource(src: SourceMode): number | null {
    if (!src.startsWith('folder:')) return null;
    const id = Number(src.slice(7));
    return Number.isSafeInteger(id) && id !== 0 ? id : null;
  }

  async function loadInstancePrefs() {
    try {
      const all = (await platformCall<Record<string, unknown>>('desktop.prefs', 'get')) ?? {};
      const widgets = all.widgets && typeof all.widgets === 'object' ? (all.widgets as Record<string, unknown>) : {};
      const mine = widgets[instanceKey];
      if (mine && typeof mine === 'object' && !Array.isArray(mine)) {
        const entry = mine as InstancePrefs;
        const parsedSrc = parseSource(entry.source);
        if (parsedSrc) {
          config.source = parsedSrc;
          hasExplicitSource = true;
        }
        if (entry.style === 'icon' || entry.style === 'card' || entry.style === 'chip') {
          config.style = entry.style;
        }
        if (typeof entry.showDomain === 'boolean') config.showDomain = entry.showDomain;
        if (typeof entry.showLabels === 'boolean') config.showLabels = entry.showLabels;
      }
    } catch {
      /* ignore prefs read failure */
    } finally {
      prefsLoaded = true;
    }
  }

  let prefsWriteQueue: Promise<unknown> = Promise.resolve();
  function saveInstancePrefs() {
    const snapshot: InstancePrefs = {
      source: config.source,
      style: config.style,
      showDomain: config.showDomain,
      showLabels: config.showLabels,
      updatedAt: Date.now(),
    };
    hasExplicitSource = true;
    prefsWriteQueue = prefsWriteQueue
      .catch(() => undefined)
      .then(async () => {
        const rawCurrent = await platformCall<Record<string, unknown>>('desktop.prefs', 'get').catch(
          (): Record<string, unknown> => ({}),
        );
        const current: Record<string, unknown> =
          rawCurrent && typeof rawCurrent === 'object' && !Array.isArray(rawCurrent) ? rawCurrent : {};
        const prevMap =
          current.widgets && typeof current.widgets === 'object' && !Array.isArray(current.widgets)
            ? { ...(current.widgets as Record<string, InstancePrefs>) }
            : {};
        prevMap[instanceKey] = snapshot;
        // 最多保留最近 32 个小组件实例配置，避免超出 16 KB 偏好上限
        const entries = Object.entries(prevMap);
        if (entries.length > 32) {
          entries.sort((a, b) => Number(b[1]?.updatedAt ?? 0) - Number(a[1]?.updatedAt ?? 0));
          const trimmed: Record<string, InstancePrefs> = {};
          for (const [k, v] of entries.slice(0, 32)) trimmed[k] = v;
          await platformCall('desktop.prefs', 'set', { ...current, widgets: trimmed });
        } else {
          await platformCall('desktop.prefs', 'set', { ...current, widgets: prevMap });
        }
      })
      .catch(() => undefined);
  }

  function notifyOtherSurfaces() {
    if (host) {
      host.postMessage({ type: 'xyzos:widget:sync', data: { kind: 'refresh', ts: Date.now() } }, hostOrigin);
    }
  }

  function openMainApp(params?: Record<string, unknown>) {
    void platformCall('ui', 'openApp', {
      id: appId,
      params: { ...(params ?? {}), requested: Date.now() },
    }).catch(() => undefined);
  }

  function openBookmark(node: BookmarkNode) {
    const href = safeHref(node.url);
    if (!href) return;
    if (node.openMode === 'iframe') {
      openMainApp({ embedId: node.id });
      return;
    }
    void platformCall('ui', 'openUrl', { url: href, target: 'tab' }).catch(() => {
      showToast(tr().openFailed);
    });
  }

  function buildIndex() {
    const byId = new Map<number, BookmarkNode>();
    const children = new Map<number, BookmarkNode[]>();
    for (const node of nodes) {
      byId.set(node.id, node);
      const list = children.get(node.parentId) ?? [];
      list.push(node);
      children.set(node.parentId, list);
    }
    for (const list of children.values()) list.sort(nodePosSort);
    return { byId, children };
  }

  function folderPathLabel(folderId: number, byId: Map<number, BookmarkNode>): string {
    const parts: string[] = [];
    const seen = new Set<number>();
    let cur = byId.get(folderId);
    while (cur && !seen.has(cur.id) && parts.length < 16) {
      seen.add(cur.id);
      parts.unshift(cur.title);
      cur = byId.get(cur.parentId);
    }
    return parts.join(' / ');
  }

  function flatFolderOptions(byId: Map<number, BookmarkNode>, children: Map<number, BookmarkNode[]>): { id: number; label: string }[] {
    const out: { id: number; label: string }[] = [];
    const visit = (parentId: number, prefix: string, depth: number) => {
      if (depth > 8) return;
      for (const node of children.get(parentId) ?? []) {
        if (node.kind !== 'folder') continue;
        const label = prefix ? `${prefix} / ${node.title}` : node.title;
        out.push({ id: node.id, label });
        visit(node.id, label, depth + 1);
      }
    };
    visit(0, '', 0);
    return out;
  }

  function parseGridSize() {
    const size = document.body.dataset.size || defaultSize;
    const [cStr, rStr] = size.split('x');
    const cols = Number(cStr) || 3;
    const rows = Number(rStr) || 2;
    return { size, cols, rows };
  }

  const isBarMode = () => parseGridSize().rows === 1;

  function effectiveSource(byId: Map<number, BookmarkNode>): SourceMode {
    const chosen = activeTab ?? config.source;
    const fid = folderIdFromSource(chosen);
    if (fid !== null) {
      return byId.get(fid)?.kind === 'folder' ? chosen : 'all';
    }
    // 首次未手动设置时：如果还没有置顶链接，自动落到「全部书签」以免空白
    if (!hasExplicitSource && chosen === 'pinned') {
      const hasPinned = nodes.some((n) => n.kind === 'link' && n.desktopPinned);
      if (!hasPinned && nodes.some((n) => n.kind === 'link')) return 'all';
    }
    return chosen;
  }

  function computeDisplayItems() {
    const { byId, children } = buildIndex();
    const src = effectiveSource(byId);
    const q = searchQuery.trim().toLowerCase();
    const barMode = isBarMode();

    let items: BookmarkNode[] = [];
    let heading = tr().pinned;
    let folderContextId = 0;
    let breadcrumb = '';

    if (q && !barMode) {
      heading = src === 'pinned' ? tr().pinned : src === 'all' ? tr().all : byId.get(folderIdFromSource(src) ?? 0)?.title ?? tr().all;
      items = nodes
        .filter((n) => {
          if (n.kind !== 'link') return false;
          const path = folderPathLabel(n.parentId, byId);
          return `${n.title} ${n.url ?? ''} ${path}`.toLowerCase().includes(q);
        })
        .sort(nodePosSort);
    } else if (!barMode && drillFolderId !== null && byId.get(drillFolderId)?.kind === 'folder') {
      const folder = byId.get(drillFolderId)!;
      heading = folder.title;
      folderContextId = folder.id;
      breadcrumb = folderPathLabel(folder.id, byId);
      const kids = children.get(folder.id) ?? [];
      items = [...kids.filter((n) => n.kind === 'folder'), ...kids.filter((n) => n.kind === 'link')];
    } else if (src === 'pinned') {
      heading = tr().pinned;
      folderContextId = 0;
      items = nodes.filter((n) => n.kind === 'link' && n.desktopPinned).sort(nodePosSort);
    } else if (src === 'all') {
      heading = tr().all;
      folderContextId = 0;
      if (barMode) {
        items = nodes.filter((n) => n.kind === 'link').sort(nodePosSort);
      } else {
        const rootKids = children.get(0) ?? [];
        const rootLinks = rootKids.filter((n) => n.kind === 'link');
        const rootFolders = rootKids.filter((n) => n.kind === 'folder');
        // 根目录链接优先，其次所有文件夹，若根目录只有子文件夹则同时展示前若干常用链接方便直达
        items = rootLinks.length > 0 ? [...rootLinks, ...rootFolders] : [...rootFolders, ...nodes.filter((n) => n.kind === 'link').sort(nodePosSort)];
      }
    } else {
      const fid = folderIdFromSource(src) ?? 0;
      const folder = byId.get(fid);
      heading = folder?.title ?? tr().all;
      folderContextId = fid;
      const kids = children.get(fid) ?? [];
      if (barMode) {
        // 单行快捷栏直接展示该文件夹及其子目录内的链接
        const folderIds = new Set<number>([fid]);
        const collect = (id: number, depth: number) => {
          if (depth > 8) return;
          for (const child of children.get(id) ?? []) {
            if (child.kind === 'folder' && !folderIds.has(child.id)) {
              folderIds.add(child.id);
              collect(child.id, depth + 1);
            }
          }
        };
        collect(fid, 0);
        items = nodes.filter((n) => n.kind === 'link' && folderIds.has(n.parentId)).sort(nodePosSort);
      } else {
        items = [...kids.filter((n) => n.kind === 'link'), ...kids.filter((n) => n.kind === 'folder')];
      }
    }

    return { byId, children, src, heading, folderContextId, breadcrumb, items };
  }

  function computeLibrarySignature(list: BookmarkNode[], ids: Set<number>): string {
    const nodePart = list
      .map(
        (n) =>
          `${n.id}|${n.parentId}|${n.kind}|${n.position}|${n.desktopPinned ? 1 : 0}|${n.openMode ?? ''}|${n.title}|${n.url ?? ''}`,
      )
      .join('\n');
    const iconPart = Array.from(ids).sort((a, b) => a - b).join(',');
    return `${nodePart}\n#icons:${iconPart}`;
  }

  let iconBatchRunning = false;
  function ensureVisibleIcons(items: BookmarkNode[]) {
    const needed: number[] = [];
    for (const item of items) {
      if (item.kind !== 'link') continue;
      if (iconCache.has(item.id) || iconAttempted.has(item.id) || iconInFlight.has(item.id) || !iconIds.has(item.id)) continue;
      needed.push(item.id);
      if (needed.length >= 48) break;
    }
    if (!needed.length || iconBatchRunning || locked || !sdkReady) return;
    iconBatchRunning = true;
    for (const id of needed) {
      iconInFlight.add(id);
      iconAttempted.add(id);
    }
    // POST /icons/batch 是只读查询，宿主桥会对所有 POST 广播 backend:changed，短暂抑制自触发重刷。
    ignoreBackendChangedUntil = Date.now() + 1200;
    void backendJSON<{ icons?: Record<string, string> }>('/icons/batch', {
      method: 'POST',
      body: { ids: needed },
    })
      .then((res) => {
        ignoreBackendChangedUntil = Date.now() + 800;
        let updated = false;
        for (const [k, v] of Object.entries(res.icons ?? {})) {
          if (typeof v === 'string' && PNG_DATA_RE.test(v)) {
            const id = Number(k);
            if (iconCache.get(id) !== v) {
              iconCache.set(id, v);
              updated = true;
            }
          }
        }
        return updated;
      })
      .catch(() => false)
      .then((updated) => {
        for (const id of needed) iconInFlight.delete(id);
        iconBatchRunning = false;
        if (updated && !locked) render();
      });
  }

  async function loadLibrary(silent = false) {
    if (!sdkReady || locked) return;
    const token = ++loadSeq;
    if (!silent) {
      iconAttempted.clear();
      loading = true;
      render();
    }
    let changed = !silent;
    try {
      if (!prefsLoaded) await loadInstancePrefs();
      const allNodes: BookmarkNode[] = [];
      const nextIconIds = new Set<number>();
      let cursor = 0;
      for (let guard = 0; guard < 64; guard++) {
        const page = await backendJSON<LibraryPage>(`/library${cursor ? `?cursor=${cursor}` : ''}`);
        if (token !== loadSeq || locked) return;
        allNodes.push(...(page.nodes ?? []));
        if (cursor === 0) {
          for (const id of page.iconIds ?? []) nextIconIds.add(id);
        }
        if (!page.next || page.next <= cursor) break;
        cursor = page.next;
      }
      const nextSig = computeLibrarySignature(allNodes, nextIconIds);
      if (nextSig !== librarySignature || !loadedOnce || errorText) {
        for (const id of nextIconIds) {
          if (!iconIds.has(id)) iconAttempted.delete(id);
        }
        nodes = allNodes;
        iconIds = nextIconIds;
        librarySignature = nextSig;
        loadedOnce = true;
        errorText = '';
        changed = true;
      }
    } catch (err) {
      if (token !== loadSeq || locked) return;
      errorText = err instanceof Error ? err.message : isEN() ? 'Failed to load' : '加载失败';
      changed = true;
    } finally {
      if (token === loadSeq) {
        const wasLoading = loading;
        loading = false;
        if (changed || wasLoading) render();
      }
    }
  }

  function scheduleRefresh() {
    if (locked) return;
    if (refreshTimer) window.clearTimeout(refreshTimer);
    refreshTimer = window.setTimeout(() => {
      refreshTimer = 0;
      void loadLibrary(true);
    }, 150);
  }

  function openQuickAdd() {
    const { byId } = buildIndex();
    const src = effectiveSource(byId);
    const fid = drillFolderId ?? folderIdFromSource(src) ?? 0;
    draftUrl = '';
    draftTitle = '';
    draftParentId = byId.get(fid)?.kind === 'folder' ? fid : 0;
    draftPinned = src === 'pinned';
    formError = '';
    openPicker = null;
    view = 'add';
    render();
    window.requestAnimationFrame(() => {
      root.querySelector<HTMLInputElement>('[data-field="url"]')?.focus();
    });
  }

  async function submitQuickAdd() {
    if (saving) return;
    const t = tr();
    const href = normalizeQuickUrl(draftUrl);
    if (!href) {
      formError = t.invalidUrl;
      if (isBarMode()) showToast(t.invalidUrl);
      else render();
      root.querySelector<HTMLInputElement>('[data-field="url"]')?.focus();
      return;
    }
    const title = draftTitle.trim() || fallbackTitleFromUrl(href);
    const targetParent = draftParentId;
    const creatingInImported = targetParent > 0;
    saving = true;
    formError = '';
    render();
    try {
      const created = await backendJSON<{ ok?: boolean; node?: BookmarkNode }>('/nodes', {
        method: 'POST',
        body: {
          kind: 'link',
          title,
          url: href,
          parentId: creatingInImported ? 0 : targetParent,
          desktopPinned: draftPinned,
          openMode: 'tab',
        },
      });
      let savedNode = created.node;
      if (!savedNode || !savedNode.id) throw new Error('Invalid response');
      if (creatingInImported && savedNode.parentId !== targetParent) {
        const moved = await backendJSON<{ ok?: boolean; node?: BookmarkNode }>('/move', {
          method: 'PUT',
          body: { id: savedNode.id, parentId: targetParent },
        });
        if (moved.node) savedNode = moved.node;
      }
      nodes = [...nodes.filter((n) => n.id !== savedNode!.id), savedNode];
      librarySignature = computeLibrarySignature(nodes, iconIds);
      saving = false;
      view = 'browse';
      draftUrl = '';
      draftTitle = '';
      notifyOtherSurfaces();
      showToast(t.savedToast);

      // 后台自动提取网站图标（不阻塞操作）
      const newId = savedNode.id;
      void backendJSON<{ ok?: boolean; node?: { iconData?: string } }>(
        `/nodes/${newId}/icon/extract?seed=${randomSeed32()}`,
        { method: 'POST', timeoutMs: 18000 },
      )
        .then((res) => {
          const icon = res?.node?.iconData;
          if (typeof icon === 'string' && PNG_DATA_RE.test(icon)) {
            iconIds.add(newId);
            iconCache.set(newId, icon);
            notifyOtherSurfaces();
            if (!locked) render();
          }
        })
        .catch(() => undefined);
    } catch (err) {
      saving = false;
      formError = err instanceof Error ? err.message : isEN() ? 'Failed to save' : '保存失败';
      if (isBarMode()) showToast(formError);
      else render();
    }
  }

  function renderIconInner(node: BookmarkNode): string {
    if (node.kind === 'folder') return SVG.folder;
    const cached = iconCache.get(node.id) || (node.iconData && PNG_DATA_RE.test(node.iconData) ? node.iconData : '');
    if (cached) return `<img src="${esc(cached)}" alt="" loading="lazy" />`;
    const mono = monogramMeta(node.title, node.url);
    return `<span class="fav-monogram" style="background:${esc(mono.color)}">${esc(mono.letter)}</span>`;
  }

  function renderNodeGridItem(node: BookmarkNode, style: GridStyle): string {
    const isFolder = node.kind === 'folder';
    const dataAttr = isFolder ? `data-folder-id="${node.id}"` : `data-link-id="${node.id}"`;
    const domain = hostLabel(node.url);
    const titleAttr = isFolder ? node.title : `${node.title}${domain ? ` · ${domain}` : ''}`;

    if (style === 'card') {
      const badge = isFolder ? '' : node.openMode === 'iframe' ? SVG.embed : SVG.external;
      return `<button type="button" class="fav-card" ${dataAttr} title="${esc(titleAttr)}">
        <span class="fav-card-icon${isFolder ? ' is-folder' : ''}">${renderIconInner(node)}</span>
        <span class="fav-card-copy">
          <span class="fav-card-title">${esc(node.title)}</span>
          ${!isFolder && config.showDomain && domain ? `<span class="fav-card-sub">${esc(domain)}</span>` : ''}
        </span>
        ${badge ? `<span class="fav-card-badge">${badge}</span>` : ''}
      </button>`;
    }

    if (style === 'chip') {
      return `<button type="button" class="fav-chip-item" ${dataAttr} title="${esc(titleAttr)}">
        <span class="fav-chip-icon">${renderIconInner(node)}</span>
        <span class="fav-chip-label">${esc(node.title)}</span>
      </button>`;
    }

    return `<button type="button" class="fav-tile" ${dataAttr} title="${esc(titleAttr)}">
      <span class="fav-tile-icon${isFolder ? ' is-folder' : ''}">${renderIconInner(node)}</span>
      <span class="fav-tile-label">${esc(node.title)}</span>
    </button>`;
  }

  function renderGlassPicker(
    kind: 'source' | 'parent',
    currentValue: string,
    options: { value: string; label: string }[],
  ): string {
    const isOpen = openPicker === kind;
    const active = options.find((opt) => opt.value === currentValue) ?? options[0];
    const leadIcon = currentValue === 'pinned' ? SVG.pin : currentValue === 'all' || currentValue === '0' ? SVG.bookmark : SVG.folder;
    return `<div class="fav-picker">
      <button type="button" class="fav-picker-trigger${isOpen ? ' is-open' : ''}" data-toggle-picker="${kind}" aria-expanded="${isOpen}">
        <span class="fav-picker-trigger-main">
          ${leadIcon}
          <span class="fav-picker-trigger-label">${esc(active?.label ?? '')}</span>
        </span>
        <span class="fav-picker-chevron">${SVG.chevron}</span>
      </button>
      ${
        isOpen
          ? `<div class="fav-picker-menu fav-scroll" role="listbox">${options
              .map((opt) => {
                const selected = opt.value === currentValue;
                return `<button type="button" class="fav-picker-opt${selected ? ' is-selected' : ''}" role="option" aria-selected="${selected}" data-pick-kind="${kind}" data-pick-value="${esc(opt.value)}">
                  <span class="fav-picker-opt-label">${esc(opt.label)}</span>
                  ${selected ? `<span class="fav-picker-opt-check">${SVG.check}</span>` : ''}
                </button>`;
              })
              .join('')}</div>`
          : ''
      }
    </div>`;
  }

  function renderQuickBar() {
    const t = tr();
    const { cols } = parseGridSize();
    const { byId, children, src, items } = computeDisplayItems();
    const folders = flatFolderOptions(byId, children);

    if (locked) {
      root.innerHTML = `<div class="fav-bar"><div class="fav-bar-empty">${esc(t.locked)}</div></div>`;
      return;
    }

    if (view === 'add') {
      const narrow = cols <= 3;
      root.innerHTML = `<form class="fav-bar" data-quick-form>
        <div class="fav-bar-form">
          <input class="fav-input" data-field="url" type="text" value="${esc(draftUrl)}" placeholder="${esc(t.urlPlaceholder)}" autocomplete="off" />
          ${!narrow ? `<input class="fav-input is-title" data-field="title" type="text" value="${esc(draftTitle)}" placeholder="${esc(t.titlePlaceholder)}" autocomplete="off" />` : ''}
        </div>
        <button type="submit" class="fav-btn is-primary" ${saving ? 'disabled' : ''}>${esc(saving ? t.saving : t.save)}</button>
        <button type="button" class="fav-icon-btn" data-close-panel title="${esc(t.cancel)}" aria-label="${esc(t.cancel)}">${SVG.close}</button>
      </form>${toastText ? `<div class="fav-toast">${esc(toastText)}</div>` : ''}`;
      return;
    }

    if (view === 'settings') {
      const sourcePills = [
        { value: 'pinned', label: t.pinned },
        { value: 'all', label: t.all },
        ...folders.map((f) => ({ value: `folder:${f.id}`, label: f.label })),
      ];
      root.innerHTML = `<div class="fav-bar">
        <div class="fav-bar-pills fav-scroll-x" data-wheel-x>
          ${sourcePills
            .map(
              (item) =>
                `<button type="button" class="fav-tab${config.source === item.value ? ' is-active' : ''}" data-bar-source="${esc(item.value)}">${esc(item.label)}</button>`,
            )
            .join('')}
        </div>
        <span class="fav-bar-divider" aria-hidden="true"></span>
        <div class="fav-bar-tools">
          ${
            cols >= 4
              ? `<button type="button" class="fav-btn${config.showLabels ? ' is-primary' : ''}" data-toggle-labels>${esc(
                  config.showLabels ? (isEN() ? 'Titles' : '显名') : isEN() ? 'Icons' : '仅图标',
                )}</button>`
              : ''
          }
          ${cols >= 5 ? `<button type="button" class="fav-btn" data-open-app>${esc(t.openManager)}</button>` : ''}
          <button type="button" class="fav-icon-btn is-active" data-close-panel title="${esc(t.done)}" aria-label="${esc(t.done)}">${SVG.check}</button>
        </div>
      </div>`;
      return;
    }

    if (!loadedOnce) {
      root.innerHTML = `<div class="fav-bar">
        <div class="fav-bar-empty">${esc(errorText || t.loading)}</div>
        <div class="fav-bar-tools">
          <button type="button" class="fav-icon-btn${loading ? ' is-spin' : ''}" data-refresh title="${esc(t.refresh)}" aria-label="${esc(t.refresh)}">${SVG.refresh}</button>
        </div>
      </div>`;
      return;
    }

    const visibleLinks = items.filter((n) => n.kind === 'link').slice(0, 60);
    ensureVisibleIcons(visibleLinks);

    const listHtml = visibleLinks.length
      ? `<div class="fav-bar-list fav-scroll-x" data-wheel-x>${visibleLinks
          .map((node) => {
            const domain = hostLabel(node.url);
            const tip = `${node.title}${domain ? ` · ${domain}` : ''}`;
            const compact = !config.showLabels;
            return `<button type="button" class="fav-bar-item${compact ? ' is-compact' : ''}" data-link-id="${node.id}" title="${esc(tip)}">
              <span class="fav-bar-item-icon">${renderIconInner(node)}</span>
              ${!compact ? `<span class="fav-bar-item-label">${esc(node.title)}</span>` : ''}
            </button>`;
          })
          .join('')}</div>`
      : `<div class="fav-bar-empty">
          <span>${esc(src === 'pinned' ? t.emptyPinned : t.emptyAll)}</span>
          ${src === 'pinned' && nodes.some((n) => n.kind === 'link') ? `<button type="button" class="fav-btn" data-switch-all>${esc(t.switchAll)}</button>` : ''}
        </div>`;

    root.innerHTML = `<div class="fav-bar">
      ${listHtml}
      <span class="fav-bar-divider" aria-hidden="true"></span>
      <div class="fav-bar-tools">
        <button type="button" class="fav-icon-btn" data-open-add title="${esc(t.quickAdd)}" aria-label="${esc(t.quickAdd)}">${SVG.plus}</button>
        <button type="button" class="fav-icon-btn" data-open-settings title="${esc(t.settings)}" aria-label="${esc(t.settings)}">${SVG.settings}</button>
      </div>
    </div>${toastText ? `<div class="fav-toast">${esc(toastText)}</div>` : ''}`;
  }

  function renderGridWidget() {
    const t = tr();
    const { cols, rows } = parseGridSize();
    const compact = cols <= 2 && rows <= 2;
    const tall = rows >= 3;
    const { byId, children, src, heading, breadcrumb, items } = computeDisplayItems();
    const folders = flatFolderOptions(byId, children);

    if (locked) {
      root.innerHTML = `<div class="fav-widget"><div class="fav-empty">${esc(t.locked)}</div></div>`;
      return;
    }

    if (view === 'add') {
      const folderOptions = [
        { value: '0', label: t.rootFolder },
        ...folders.map((f) => ({ value: String(f.id), label: f.label })),
      ];
      root.innerHTML = `<div class="fav-widget">
        <header class="fav-head">
          <span class="fav-title-btn">${SVG.plus}<span class="fav-title-text">${esc(t.quickAdd)}</span></span>
          <button type="button" class="fav-icon-btn" data-close-panel title="${esc(t.cancel)}" aria-label="${esc(t.cancel)}">${SVG.close}</button>
        </header>
        <form class="fav-panel fav-scroll" data-quick-form>
          <div class="fav-field">
            ${!compact ? `<label class="fav-label">${esc(t.urlLabel)}</label>` : ''}
            <input class="fav-input" data-field="url" type="text" value="${esc(draftUrl)}" placeholder="${esc(t.urlPlaceholder)}" autocomplete="off" />
          </div>
          <div class="fav-field">
            ${!compact ? `<label class="fav-label">${esc(t.titleLabel)}</label>` : ''}
            <input class="fav-input" data-field="title" type="text" value="${esc(draftTitle)}" placeholder="${esc(t.titlePlaceholder)}" autocomplete="off" />
          </div>
          ${
            !compact
              ? `<div class="fav-field">
                  <label class="fav-label">${esc(t.folderLabel)}</label>
                  ${renderGlassPicker('parent', String(draftParentId), folderOptions)}
                </div>
                <label class="fav-check">
                  <input type="checkbox" data-field="pinned"${draftPinned ? ' checked' : ''} />
                  <span>${esc(t.pinLabel)}</span>
                </label>`
              : ''
          }
          ${formError ? `<div class="fav-form-err">${esc(formError)}</div>` : ''}
          <div class="fav-form-foot">
            <button type="button" class="fav-btn" data-close-panel>${esc(t.cancel)}</button>
            <button type="submit" class="fav-btn is-primary" ${saving ? 'disabled' : ''}>${esc(saving ? t.saving : t.save)}</button>
          </div>
        </form>
      </div>`;
      return;
    }

    if (view === 'settings') {
      const sourceOptions = [
        { value: 'pinned', label: t.pinned },
        { value: 'all', label: t.all },
        ...folders.map((f) => ({ value: `folder:${f.id}`, label: f.label })),
      ];
      root.innerHTML = `<div class="fav-widget">
        <header class="fav-head">
          <span class="fav-title-btn">${SVG.settings}<span class="fav-title-text">${esc(t.settings)}</span></span>
          <button type="button" class="fav-icon-btn is-active" data-close-panel title="${esc(t.done)}" aria-label="${esc(t.done)}">${SVG.check}</button>
        </header>
        <div class="fav-panel fav-scroll">
          <div class="fav-field">
            <label class="fav-label">${esc(t.sourceLabel)}</label>
            ${renderGlassPicker('source', config.source, sourceOptions)}
          </div>
          <div class="fav-field">
            <label class="fav-label">${esc(t.styleLabel)}</label>
            <div class="fav-seg">
              <button type="button" class="fav-seg-btn${config.style === 'icon' ? ' is-active' : ''}" data-pref-style="icon">${esc(t.styleIcon)}</button>
              <button type="button" class="fav-seg-btn${config.style === 'card' ? ' is-active' : ''}" data-pref-style="card">${esc(t.styleCard)}</button>
              <button type="button" class="fav-seg-btn${config.style === 'chip' ? ' is-active' : ''}" data-pref-style="chip">${esc(t.styleChip)}</button>
            </div>
          </div>
          ${
            config.style === 'card' && !compact
              ? `<label class="fav-check">
                  <input type="checkbox" data-pref-domain${config.showDomain ? ' checked' : ''} />
                  <span>${esc(t.showDomain)}</span>
                </label>`
              : ''
          }
          <div class="fav-form-foot">
            <button type="button" class="fav-btn" data-open-app>${esc(t.openManager)}</button>
            <button type="button" class="fav-btn is-primary" data-close-panel>${esc(t.done)}</button>
          </div>
        </div>
      </div>`;
      return;
    }

    const headIcon = src === 'pinned' ? SVG.pin : src === 'all' ? SVG.bookmark : SVG.folder;
    const head = `<header class="fav-head">
      <button type="button" class="fav-title-btn" data-open-settings title="${esc(t.settings)}">
        ${headIcon}
        <span class="fav-title-text">${esc(heading)}</span>
        ${!compact && loadedOnce ? `<span class="fav-count">${items.length}</span>` : ''}
        ${!compact ? SVG.chevron : ''}
      </button>
      <div class="fav-actions">
        <button type="button" class="fav-icon-btn" data-open-add title="${esc(t.quickAdd)}" aria-label="${esc(t.quickAdd)}">${SVG.plus}</button>
        <button type="button" class="fav-icon-btn" data-open-settings title="${esc(t.settings)}" aria-label="${esc(t.settings)}">${SVG.settings}</button>
        ${!compact ? `<button type="button" class="fav-icon-btn${loading ? ' is-spin' : ''}" data-refresh title="${esc(t.refresh)}" aria-label="${esc(t.refresh)}">${SVG.refresh}</button>` : ''}
      </div>
    </header>`;

    if (!loadedOnce) {
      root.innerHTML = `<div class="fav-widget">${head}<div class="fav-empty">${esc(errorText || t.loading)}</div></div>`;
      return;
    }

    // 大尺寸（rows >= 3）在「置顶 / 全部」模式下显示顶层分组快速切换栏，单分组绑定保持专注视图
    const topFolders = (children.get(0) ?? []).filter((n) => n.kind === 'folder').slice(0, 24);
    const showTabs = tall && !searchQuery.trim() && (config.source === 'pinned' || config.source === 'all');
    const tabsHtml = showTabs
      ? `<div class="fav-tabs-bar">
            <button type="button" class="fav-tabs-nav" data-tabs-step="-1"${lastTabsOverflow ? '' : ' hidden'} aria-label="${esc(t.back)}">${SVG.back}</button>
            <div class="fav-tabs fav-scroll-x" data-wheel-x>
              <button type="button" class="fav-tab${src === 'pinned' && drillFolderId === null ? ' is-active' : ''}" data-tab="pinned">${esc(t.pinned)}</button>
              <button type="button" class="fav-tab${src === 'all' && drillFolderId === null ? ' is-active' : ''}" data-tab="all">${esc(t.all)}</button>
              ${topFolders
                .map(
                  (f) =>
                    `<button type="button" class="fav-tab${src === `folder:${f.id}` && drillFolderId === null ? ' is-active' : ''}" data-tab="folder:${f.id}">${esc(f.title)}</button>`,
                )
                .join('')}
            </div>
            <button type="button" class="fav-tabs-nav" data-tabs-step="1"${lastTabsOverflow ? '' : ' hidden'} aria-label="Next">${SVG.next}</button>
          </div>`
      : '';

    const searchHtml = tall
      ? `<div class="fav-search-wrap">
          <span class="fav-search-icon">${SVG.search}</span>
          <input class="fav-search-input" data-search type="text" value="${esc(searchQuery)}" placeholder="${esc(t.searchPlaceholder)}" autocomplete="off" />
          ${searchQuery ? `<button type="button" class="fav-search-clear" data-clear-search aria-label="${esc(t.cancel)}">${SVG.close}</button>` : ''}
        </div>`
      : '';

    const crumbHtml =
      drillFolderId !== null && !searchQuery.trim()
        ? `<div class="fav-crumb">
            <button type="button" class="fav-back-btn" data-drill-back>${SVG.back}<span>${esc(t.back)}</span></button>
            <span class="fav-crumb-path">${esc(breadcrumb)}</span>
          </div>`
        : '';

    const visibleItems = items.slice(0, 160);
    ensureVisibleIcons(visibleItems);

    let bodyHtml = '';
    if (visibleItems.length === 0) {
      const emptyMsg = searchQuery.trim()
        ? t.emptySearch
        : nodes.length === 0
          ? t.emptyAll
          : src === 'pinned'
            ? t.emptyPinned
            : t.emptyFolder;
      bodyHtml = `<div class="fav-empty">
        <div class="fav-empty-title">${esc(emptyMsg)}</div>
        <div class="fav-empty-actions">
          ${!searchQuery.trim() ? `<button type="button" class="fav-btn is-primary" data-open-add>${SVG.plus}<span>${esc(t.quickAdd)}</span></button>` : ''}
          ${src === 'pinned' && nodes.some((n) => n.kind === 'link') && !searchQuery.trim() ? `<button type="button" class="fav-btn" data-switch-all>${esc(t.switchAll)}</button>` : ''}
          ${nodes.length === 0 ? `<button type="button" class="fav-btn" data-open-app>${esc(t.openManager)}</button>` : ''}
        </div>
      </div>`;
    } else {
      const gridClass =
        config.style === 'card' ? 'fav-grid-card' : config.style === 'chip' ? 'fav-grid-chip' : 'fav-grid-icon';
      bodyHtml = `<div class="fav-body fav-scroll">
        <div class="${gridClass}">
          ${visibleItems.map((item) => renderNodeGridItem(item, config.style)).join('')}
        </div>
      </div>`;
    }

    root.innerHTML = `<div class="fav-widget">
      ${head}
      ${searchHtml}
      ${tabsHtml}
      ${crumbHtml}
      ${bodyHtml}
    </div>${toastText ? `<div class="fav-toast">${esc(toastText)}</div>` : ''}`;
  }

  let resetBodyScroll = false;

  function syncTabsNavState() {
    const tabsEl = root.querySelector<HTMLElement>('.fav-tabs');
    const prevBtn = root.querySelector<HTMLButtonElement>('[data-tabs-step="-1"]');
    const nextBtn = root.querySelector<HTMLButtonElement>('[data-tabs-step="1"]');
    if (!tabsEl || !prevBtn || !nextBtn) return;
    const barWidth = tabsEl.parentElement?.clientWidth || tabsEl.clientWidth;
    const overflow = tabsEl.scrollWidth - barWidth > 2;
    lastTabsOverflow = overflow;
    prevBtn.hidden = !overflow;
    nextBtn.hidden = !overflow;
    if (overflow) {
      prevBtn.disabled = tabsEl.scrollLeft <= 1;
      nextBtn.disabled = tabsEl.scrollLeft + tabsEl.clientWidth >= tabsEl.scrollWidth - 2;
    }
  }

  function render() {
    // 保留搜索框输入焦点与各类容器滚动位置，避免异步回填图标或切页签时跳回顶部/最左
    const activeEl = document.activeElement as HTMLInputElement | null;
    const isSearchFocused = activeEl?.hasAttribute('data-search') === true;
    const selStart = isSearchFocused ? activeEl.selectionStart : null;
    const selEnd = isSearchFocused ? activeEl.selectionEnd : null;

    const prevBodyTop = resetBodyScroll ? 0 : (root.querySelector<HTMLElement>('.fav-body')?.scrollTop ?? 0);
    const prevPanelTop = root.querySelector<HTMLElement>('.fav-panel')?.scrollTop ?? 0;
    const prevPickerTop = root.querySelector<HTMLElement>('.fav-picker-menu')?.scrollTop ?? 0;
    const prevTabsLeft = root.querySelector<HTMLElement>('.fav-tabs')?.scrollLeft ?? 0;
    const prevBarLeft = root.querySelector<HTMLElement>('.fav-bar-list')?.scrollLeft ?? 0;
    const prevPillsLeft = root.querySelector<HTMLElement>('.fav-bar-pills')?.scrollLeft ?? 0;
    resetBodyScroll = false;

    const barMode = isBarMode();
    document.body.dataset.mode = barMode ? 'bar' : 'grid';
    if (barMode) renderQuickBar();
    else renderGridWidget();

    const nextBody = root.querySelector<HTMLElement>('.fav-body');
    if (nextBody && prevBodyTop) nextBody.scrollTop = prevBodyTop;
    const nextPanel = root.querySelector<HTMLElement>('.fav-panel');
    if (nextPanel && prevPanelTop) nextPanel.scrollTop = prevPanelTop;
    const nextPicker = root.querySelector<HTMLElement>('.fav-picker-menu');
    if (nextPicker && prevPickerTop) nextPicker.scrollTop = prevPickerTop;
    const nextTabs = root.querySelector<HTMLElement>('.fav-tabs');
    if (nextTabs) {
      if (prevTabsLeft) nextTabs.scrollLeft = prevTabsLeft;
      nextTabs.addEventListener('scroll', syncTabsNavState, { passive: true });
      syncTabsNavState();
      window.requestAnimationFrame(syncTabsNavState);
    }
    const nextBar = root.querySelector<HTMLElement>('.fav-bar-list');
    if (nextBar && prevBarLeft) nextBar.scrollLeft = prevBarLeft;
    const nextPills = root.querySelector<HTMLElement>('.fav-bar-pills');
    if (nextPills && prevPillsLeft) nextPills.scrollLeft = prevPillsLeft;

    if (isSearchFocused) {
      const nextInput = root.querySelector<HTMLInputElement>('[data-search]');
      if (nextInput) {
        nextInput.focus();
        if (selStart !== null && selEnd !== null) nextInput.setSelectionRange(selStart, selEnd);
      }
    }
  }

  root.addEventListener('click', (event) => {
    const btn = (event.target as Element | null)?.closest('button');
    if (!btn) return;
    if (btn.hasAttribute('data-refresh')) {
      void loadLibrary(false);
      return;
    }
    if (btn.hasAttribute('data-open-add')) {
      openQuickAdd();
      return;
    }
    if (btn.hasAttribute('data-open-settings')) {
      view = view === 'settings' ? 'browse' : 'settings';
      openPicker = null;
      render();
      return;
    }
    if (btn.hasAttribute('data-close-panel')) {
      view = 'browse';
      openPicker = null;
      formError = '';
      render();
      return;
    }
    const pickerKind = btn.dataset.togglePicker;
    if (pickerKind === 'source' || pickerKind === 'parent') {
      openPicker = openPicker === pickerKind ? null : pickerKind;
      render();
      return;
    }
    const pickKind = btn.dataset.pickKind;
    const pickVal = btn.dataset.pickValue;
    if (pickKind === 'source' && pickVal) {
      const parsed = parseSource(pickVal);
      if (parsed) {
        config.source = parsed;
        activeTab = null;
        drillFolderId = null;
        saveInstancePrefs();
      }
      openPicker = null;
      render();
      return;
    }
    if (pickKind === 'parent' && pickVal !== undefined) {
      const id = Number(pickVal);
      if (Number.isSafeInteger(id)) draftParentId = id;
      openPicker = null;
      render();
      return;
    }
    const barSource = btn.dataset.barSource;
    if (barSource) {
      const parsed = parseSource(barSource);
      if (parsed) {
        config.source = parsed;
        activeTab = null;
        drillFolderId = null;
        saveInstancePrefs();
        render();
      }
      return;
    }
    if (btn.hasAttribute('data-open-app')) {
      const fid = drillFolderId ?? folderIdFromSource(config.source) ?? 0;
      openMainApp(fid ? { folderId: fid } : undefined);
      return;
    }
    if (btn.hasAttribute('data-switch-all')) {
      config.source = 'all';
      activeTab = null;
      drillFolderId = null;
      saveInstancePrefs();
      render();
      return;
    }
    if (btn.hasAttribute('data-clear-search')) {
      searchQuery = '';
      render();
      return;
    }
    if (btn.hasAttribute('data-drill-back')) {
      const { byId } = buildIndex();
      const cur = drillFolderId !== null ? byId.get(drillFolderId) : undefined;
      const boundId = folderIdFromSource(activeTab ?? config.source);
      if (cur && cur.parentId && cur.parentId !== boundId) {
        drillFolderId = cur.parentId;
      } else {
        drillFolderId = null;
      }
      render();
      return;
    }
    if (btn.hasAttribute('data-toggle-labels')) {
      config.showLabels = !config.showLabels;
      saveInstancePrefs();
      render();
      return;
    }
    const styleVal = btn.dataset.prefStyle;
    if (styleVal === 'icon' || styleVal === 'card' || styleVal === 'chip') {
      config.style = styleVal;
      saveInstancePrefs();
      render();
      return;
    }
    const tabStep = btn.dataset.tabsStep;
    if (tabStep) {
      const tabsEl = root.querySelector<HTMLElement>('.fav-tabs');
      if (tabsEl) {
        const dir = Number(tabStep) < 0 ? -1 : 1;
        tabsEl.scrollBy({ left: dir * Math.max(120, Math.round(tabsEl.clientWidth * 0.65)), behavior: 'smooth' });
      }
      return;
    }
    const tabVal = btn.dataset.tab;
    if (tabVal) {
      const parsed = parseSource(tabVal);
      if (parsed) {
        activeTab = parsed;
        drillFolderId = null;
        resetBodyScroll = true;
        render();
        const activeTabEl = root.querySelector<HTMLElement>('.fav-tab.is-active');
        activeTabEl?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
      }
      return;
    }
    if (btn.dataset.folderId) {
      const id = Number(btn.dataset.folderId);
      if (Number.isSafeInteger(id) && id !== 0) {
        drillFolderId = id;
        render();
      }
      return;
    }
    if (btn.dataset.linkId) {
      const id = Number(btn.dataset.linkId);
      const node = nodes.find((n) => n.id === id && n.kind === 'link');
      if (node) openBookmark(node);
    }
  });

  root.addEventListener('input', (event) => {
    const target = event.target as HTMLInputElement | HTMLSelectElement | null;
    if (!target) return;
    if (target.hasAttribute('data-search')) {
      searchQuery = target.value;
      render();
      return;
    }
    const field = target.dataset.field;
    if (field === 'url') {
      draftUrl = target.value;
      if (formError) {
        formError = '';
        const errEl = root.querySelector('.fav-form-err');
        if (errEl) errEl.textContent = '';
      }
    } else if (field === 'title') {
      draftTitle = target.value;
    }
  });

  root.addEventListener('change', (event) => {
    const target = event.target as HTMLInputElement | HTMLSelectElement | null;
    if (!target) return;
    if (target.hasAttribute('data-pref-source')) {
      const parsed = parseSource(target.value);
      if (parsed) {
        config.source = parsed;
        activeTab = null;
        drillFolderId = null;
        saveInstancePrefs();
        render();
      }
      return;
    }
    if (target.hasAttribute('data-pref-domain') && target instanceof HTMLInputElement) {
      config.showDomain = target.checked;
      saveInstancePrefs();
      return;
    }
    if (target.dataset.field === 'parent') {
      const id = Number(target.value);
      if (Number.isSafeInteger(id)) draftParentId = id;
    } else if (target.dataset.field === 'pinned' && target instanceof HTMLInputElement) {
      draftPinned = target.checked;
    }
  });

  root.addEventListener('submit', (event) => {
    const form = (event.target as Element | null)?.closest('form[data-quick-form]');
    if (!form) return;
    event.preventDefault();
    void submitQuickAdd();
  });

  // 鼠标滚轮横向滚动单行栏与分组标签条
  root.addEventListener(
    'wheel',
    (event) => {
      const scroller = (event.target as Element | null)?.closest<HTMLElement>('[data-wheel-x]');
      if (!scroller) return;
      if (scroller.scrollWidth <= scroller.clientWidth + 1) return;
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      if (!delta) return;
      event.preventDefault();
      scroller.scrollLeft += delta;
      if (scroller.classList.contains('fav-tabs')) syncTabsNavState();
    },
    { passive: false },
  );

  root.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (openPicker) {
        event.preventDefault();
        openPicker = null;
        render();
      } else if (view !== 'browse') {
        event.preventDefault();
        view = 'browse';
        formError = '';
        render();
      }
    }
  });

  window.addEventListener('message', (event) => {
    const msg = event.data as Record<string, unknown> | null;
    if (!host || event.source !== host || event.origin !== hostOrigin || !msg || typeof msg !== 'object') return;
    if (msg.type === 'xyzos:widget:theme') {
      applyTheme(msg.theme, msg.glass as WidgetGlass | undefined);
      if (typeof msg.size === 'string' && msg.size !== document.body.dataset.size) {
        document.body.dataset.size = msg.size;
        render();
      }
      return;
    }
    if (msg.type === 'xyzos:widget:size' && typeof msg.size === 'string') {
      if (msg.size !== document.body.dataset.size) {
        document.body.dataset.size = msg.size;
        render();
      }
      return;
    }
    if (msg.type === 'xyzos:widget:sync') {
      scheduleRefresh();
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
    if (msg.event === 'init') {
      sdkReady = true;
      const data = (msg.data ?? {}) as { appId?: string; windowId?: string; locale?: string; theme?: unknown };
      if (typeof data.appId === 'string' && data.appId) appId = data.appId;
      if (typeof data.windowId === 'string' && data.windowId) instanceKey = data.windowId;
      if (typeof data.locale === 'string' && data.locale) locale = data.locale;
      applyTheme(data.theme);
      void loadLibrary(false);
    } else if (msg.event === 'locale' && typeof msg.data === 'string') {
      locale = msg.data;
      render();
    } else if (msg.event === 'theme') {
      applyTheme(msg.data);
    } else if (msg.event === 'backend:changed') {
      if (Date.now() >= ignoreBackendChangedUntil) scheduleRefresh();
    } else if (msg.event === 'lock') {
      locked = true;
      nodes = [];
      librarySignature = '';
      iconCache.clear();
      iconAttempted.clear();
      render();
    } else if (msg.event === 'unlock') {
      locked = false;
      void loadLibrary(false);
    }
  });

  window.addEventListener('resize', syncTabsNavState);

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && sdkReady && !locked) scheduleRefresh();
  });

  window.addEventListener('pagehide', () => {
    if (refreshTimer) window.clearTimeout(refreshTimer);
    if (toastTimer) window.clearTimeout(toastTimer);
    pending.clear();
  });

  render();
  if (host) void callSdk('ready', {}).catch(() => undefined);
}

mountFavoritesWidget();

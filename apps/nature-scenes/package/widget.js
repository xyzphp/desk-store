/* 自然风景桌面小组件：快捷切换森林、草原与星空场景，并控制动态效果 */
const host = window.parent !== window ? window.parent : null;
const hostOrigin = (() => {
  try {
    const origin = new URL(document.baseURI).origin;
    return origin && origin !== 'null' ? origin : '*';
  } catch {
    return '*';
  }
})();

const params = new URLSearchParams(location.search);
if (params.get('size')) document.body.dataset.size = params.get('size');
if (params.get('theme') === 'dark' || params.get('theme') === 'light') {
  document.documentElement.dataset.theme = params.get('theme');
}

const pending = new Map();
let seq = 0;
let sdkReady = false;
let state = null;
let busy = false;
let errorText = '';
let locale = 'zh-CN';
let refreshTimer = 0;
let stateSeq = 0;
let pendingRefresh = false;

const root = document.getElementById('app');

const SCENE_POSTERS = {
  default: { light: './wallpapers/forest.webp', dark: './wallpapers/forest.webp' },
  grassland: { light: './wallpapers/grassland-day.webp', dark: './wallpapers/grassland-night.webp' },
  galaxy: { light: './wallpapers/galaxy-day.webp', dark: './wallpapers/galaxy-night.webp' },
};

const SVG = {
  trees: '<svg class="wp-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 10v.2A3 3 0 0 1 8.9 16H5a3 3 0 0 1-1-5.8V10a3 3 0 0 1 6 0Z"/><path d="M7 16v6"/><path d="M13 19v3"/><path d="M12 19h8.3a1 1 0 0 0 .7-1.7L18 14h.3a1 1 0 0 0 .7-1.7L16 9h.2a1 1 0 0 0 .8-1.7L13 3l-1.4 1.5"/></svg>',
  motion: '<svg class="wp-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/></svg>',
  sliders: '<svg class="wp-svg" viewBox="0 0 24 24" aria-hidden="true"><line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/></svg>',
};

const isEN = () => locale.toLowerCase().startsWith('en');
const copy = () =>
  isEN()
    ? {
        title: 'Nature Scenes',
        active: 'Active',
        apply: 'Use',
        motion: 'Motion',
        settings: 'Nature Scenes settings',
        forest: 'Forest',
        loading: 'Loading Nature Scenes…',
        failed: 'Unable to load wallpaper state',
      }
    : {
        title: '自然风景',
        active: '使用中',
        apply: '设为壁纸',
        motion: '动态',
        settings: '自然风景设置',
        forest: '森林',
        loading: '正在读取自然风景设置…',
        failed: '无法读取壁纸状态',
      };

const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function setCssVar(name, value) {
  if (typeof value === 'string' && value.trim()) document.documentElement.style.setProperty(name, value);
  else document.documentElement.style.removeProperty(name);
}

function applyTheme(theme, glass) {
  const mode = typeof theme === 'string' ? theme : theme?.theme;
  if (mode === 'light' || mode === 'dark') document.documentElement.dataset.theme = mode;
  if (typeof theme === 'object' && theme?.accent) setCssVar('--accent', theme.accent);
  if (glass && typeof glass === 'object') {
    setCssVar('--text', glass.text);
    setCssVar('--text-2', glass.text2);
    setCssVar('--chip', glass.chipBg);
    setCssVar('--border', glass.chipBorder);
    setCssVar('--text-shadow', glass.textShadow);
    setCssVar('--accent', glass.accent);
  }
}

function callSdk(method, args) {
  return new Promise((resolve, reject) => {
    if (!host) return reject(new Error('Host unavailable'));
    const id = `ns-${++seq}`;
    const timer = setTimeout(() => {
      if (pending.delete(id)) reject(new Error('Request timed out'));
    }, 15000);
    pending.set(id, {
      resolve: (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      reject: (err) => {
        clearTimeout(timer);
        reject(err);
      },
    });
    host.postMessage({ __xyzos: 1, id, method, args }, hostOrigin);
  });
}

const wallpaperCall = (action, payload) =>
  callSdk('platform', { capability: 'wallpaper.control', action, payload });

async function loadState() {
  if (!sdkReady) return;
  const token = ++stateSeq;
  try {
    const next = await wallpaperCall('get', { includeImages: false });
    if (token !== stateSeq) return;
    state = next;
    if (next?.locale) locale = next.locale;
    errorText = '';
    render();
  } catch (err) {
    if (token !== stateSeq) return;
    errorText = err?.message || copy().failed;
    render();
  }
}

function scheduleRefresh() {
  if (busy) {
    pendingRefresh = true;
    return;
  }
  if (refreshTimer) clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    refreshTimer = 0;
    void loadState();
  }, 120);
}

async function applyPatch(patch) {
  if (busy || !sdkReady) return;
  busy = true;
  pendingRefresh = false;
  const token = ++stateSeq;
  render();
  try {
    const next = await wallpaperCall('update', { ...patch, includeImages: false });
    if (token !== stateSeq) return;
    state = next;
    errorText = '';
  } catch (err) {
    if (token === stateSeq) errorText = err?.message || copy().failed;
  } finally {
    busy = false;
    render();
    if (pendingRefresh) {
      pendingRefresh = false;
      scheduleRefresh();
    }
  }
}

async function activateWallpaper() {
  if (busy || !sdkReady) return;
  busy = true;
  pendingRefresh = false;
  const token = ++stateSeq;
  render();
  try {
    const next = await wallpaperCall('activate', { includeImages: false });
    if (token !== stateSeq) return;
    if (next && typeof next === 'object' && Array.isArray(next.scenes)) {
      state = next;
    } else {
      await loadState();
    }
    errorText = '';
  } catch (err) {
    if (token === stateSeq) errorText = err?.message || copy().failed;
  } finally {
    busy = false;
    render();
    if (pendingRefresh) {
      pendingRefresh = false;
      scheduleRefresh();
    }
  }
}

function render() {
  const t = copy();
  if (!state) {
    root.innerHTML = `<div class="wp-empty">${esc(errorText || t.loading)}</div>`;
    return;
  }
  const dark = document.documentElement.dataset.theme === 'dark';
  const scenes = (Array.isArray(state.scenes) ? state.scenes : []).filter((sc) => !sc.custom);
  const compact = document.body.dataset.size === '2x2';
  root.dataset.active = state.active ? 'true' : 'false';

  const statusPill = state.active
    ? `<span class="wp-pill is-live"><span class="wp-dot"></span><span>${esc(t.active)}</span></span>`
    : state.canActivate
      ? `<button type="button" class="wp-pill is-accent" data-activate${busy ? ' disabled' : ''}>${esc(t.apply)}</button>`
      : '';

  const motionBtn = compact
    ? ''
    : `<button type="button" class="wp-pill" data-motion aria-pressed="${state.motion !== false}"${busy ? ' disabled' : ''}>${SVG.motion}<span>${esc(t.motion)}</span></button>`;

  const settingsBtn =
    !compact && state.canActivate
      ? `<button type="button" class="wp-icon-btn" data-open-settings title="${esc(t.settings)}" aria-label="${esc(t.settings)}">${SVG.sliders}</button>`
      : '';

  const sceneCards = scenes
    .map((sc) => {
      const id = String(sc.id);
      const label = sc.default ? t.forest : (isEN() && sc.titleEn) || sc.title || id;
      const poster = SCENE_POSTERS[id]
        ? dark
          ? SCENE_POSTERS[id].dark
          : SCENE_POSTERS[id].light
        : SCENE_POSTERS.default.light;
      const active = state.scene === id;
      return `<button type="button" class="wp-scene" data-scene="${esc(id)}" aria-pressed="${active}"${busy ? ' disabled' : ''}>
        <img src="${esc(poster)}" alt="" loading="lazy" draggable="false" />
        <span class="wp-scene-label">${esc(label)}</span>
      </button>`;
    })
    .join('');

  root.innerHTML = `
    <header class="wp-head">
      <div class="wp-title">${SVG.trees}<span>${esc(t.title)}</span></div>
      <div class="wp-head-actions">${statusPill}${motionBtn}${settingsBtn}</div>
    </header>
    <div class="wp-scenes">${sceneCards}</div>
  `;
}

root.addEventListener('click', (event) => {
  const btn = event.target.closest('button');
  if (!btn || btn.disabled) return;
  const autoActivate = !state?.active && Boolean(state?.canActivate);
  if (btn.hasAttribute('data-activate')) {
    void activateWallpaper();
    return;
  }
  if (btn.hasAttribute('data-open-settings')) {
    void wallpaperCall('openSettings', {}).catch(() => {});
    return;
  }
  if (btn.hasAttribute('data-motion')) {
    void applyPatch({ motion: state?.motion === false, ...(autoActivate ? { activate: true } : {}) });
    return;
  }
  if (btn.dataset.scene) {
    if (btn.dataset.scene === state?.scene) {
      if (autoActivate) void activateWallpaper();
      return;
    }
    void applyPatch({ scene: btn.dataset.scene, ...(autoActivate ? { activate: true } : {}) });
  }
});

window.addEventListener('message', (event) => {
  const msg = event.data;
  if (!host || event.source !== host || event.origin !== hostOrigin || !msg || typeof msg !== 'object') return;
  if (msg.type === 'xyzos:widget:theme') {
    applyTheme(msg.theme, msg.glass);
    if (typeof msg.size === 'string') document.body.dataset.size = msg.size;
    render();
    return;
  }
  if (msg.type === 'xyzos:widget:size' && typeof msg.size === 'string') {
    document.body.dataset.size = msg.size;
    render();
    return;
  }
  if (msg.__xyzos !== 1) return;
  if (msg.id !== undefined && pending.has(msg.id)) {
    const req = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) req.reject(new Error(msg.error));
    else req.resolve(msg.result);
    return;
  }
  if (msg.event === 'init') {
    sdkReady = true;
    if (msg.data?.locale) locale = msg.data.locale;
    applyTheme(msg.data?.theme);
    void loadState();
  } else if (msg.event === 'locale' && typeof msg.data === 'string') {
    locale = msg.data;
    render();
  } else if (msg.event === 'theme') {
    applyTheme(msg.data);
    render();
  } else if (msg.event === 'wallpaper:control') {
    scheduleRefresh();
  }
});

window.addEventListener('pagehide', () => {
  if (refreshTimer) clearTimeout(refreshTimer);
});

render();
if (host) callSdk('ready', {}).catch(() => {});

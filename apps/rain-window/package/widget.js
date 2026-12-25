/* 雨窗桌面小组件：快捷切换窗外场景、开关动态水滴与调节雨滴密度 */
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
let customBlobUrl = '';
let refreshTimer = 0;
let stateSeq = 0;
let pendingRefresh = false;

const root = document.getElementById('app');

const SCENE_POSTERS = {
  default: { light: './wallpapers/river-light.jpg', dark: './wallpapers/river-dark.jpg' },
  'city-river': { light: './wallpapers/city-river.jpg', dark: './wallpapers/city-river.jpg' },
  'forest-lake': { light: './wallpapers/forest-lake.jpg', dark: './wallpapers/forest-lake.jpg' },
};

const SVG = {
  rain: '<svg class="wp-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"/><path d="M8 19v1"/><path d="M8 14v1"/><path d="M16 19v1"/><path d="M16 14v1"/><path d="M12 21v1"/><path d="M12 16v1"/></svg>',
  sliders: '<svg class="wp-svg" viewBox="0 0 24 24" aria-hidden="true"><line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/></svg>',
};

const isEN = () => locale.toLowerCase().startsWith('en');
const copy = () =>
  isEN()
    ? {
        title: 'Rain Window',
        active: 'Active',
        apply: 'Use',
        settings: 'Rain Window settings',
        river: 'River',
        custom: 'Custom',
        off: 'Off',
        rain: 'Rain',
        sparse: 'Light',
        normal: 'Normal',
        dense: 'Heavy',
        loading: 'Loading Rain Window…',
        failed: 'Unable to load wallpaper state',
      }
    : {
        title: '雨窗',
        active: '使用中',
        apply: '设为壁纸',
        settings: '雨窗设置',
        river: '雾中河湾',
        custom: '我的背景',
        off: '关雨',
        rain: '雨滴',
        sparse: '稀疏',
        normal: '标准',
        dense: '密集',
        loading: '正在读取雨窗设置…',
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
    const id = `rw-${++seq}`;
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

function updateCustomBlob(blob) {
  if (customBlobUrl) {
    URL.revokeObjectURL(customBlobUrl);
    customBlobUrl = '';
  }
  if (blob instanceof Blob) {
    customBlobUrl = URL.createObjectURL(blob);
  }
}

async function loadState() {
  if (!sdkReady) return;
  const token = ++stateSeq;
  try {
    const next = await wallpaperCall('get', { includeImages: true });
    if (token !== stateSeq) return;
    state = next;
    if (next?.locale) locale = next.locale;
    updateCustomBlob(next?.customPosterBlob);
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
    const next = await wallpaperCall('update', { ...patch, includeImages: Boolean(state?.hasCustomUpload) });
    if (token !== stateSeq) return;
    state = next;
    if (next?.customPosterBlob) updateCustomBlob(next.customPosterBlob);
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
    const next = await wallpaperCall('activate', { includeImages: Boolean(state?.hasCustomUpload) });
    if (token !== stateSeq) return;
    if (next && typeof next === 'object' && Array.isArray(next.scenes)) {
      state = next;
      if (next.customPosterBlob) updateCustomBlob(next.customPosterBlob);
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
  const scenes = Array.isArray(state.scenes) ? state.scenes : [];
  const compact = document.body.dataset.size === '2x2';
  root.dataset.active = state.active ? 'true' : 'false';

  const statusPill = state.active
    ? `<span class="wp-pill is-live"><span class="wp-dot"></span><span>${esc(t.active)}</span></span>`
    : state.canActivate
      ? `<button type="button" class="wp-pill is-accent" data-activate${busy ? ' disabled' : ''}>${esc(t.apply)}</button>`
      : '';

  const settingsBtn = state.canActivate
    ? `<button type="button" class="wp-icon-btn" data-open-settings title="${esc(t.settings)}" aria-label="${esc(t.settings)}">${SVG.sliders}</button>`
    : '';

  const sceneCards = scenes
    .map((sc) => {
      const id = String(sc.id);
      const label = sc.default
        ? t.river
        : sc.custom
          ? t.custom
          : (isEN() && sc.titleEn) || sc.title || id;
      const poster = sc.custom
        ? customBlobUrl || SCENE_POSTERS.default.light
        : (SCENE_POSTERS[id] ? (dark ? SCENE_POSTERS[id].dark : SCENE_POSTERS[id].light) : SCENE_POSTERS.default.light);
      const active = state.scene === id;
      return `<button type="button" class="wp-scene" data-scene="${esc(id)}" aria-pressed="${active}"${busy ? ' disabled' : ''}>
        <img src="${esc(poster)}" alt="" loading="lazy" draggable="false" />
        <span class="wp-scene-label">${esc(label)}</span>
      </button>`;
    })
    .join('');

  const hasDensity = state.hasDensity !== false;
  const rainChoice = state.rainEnabled === false ? 'off' : state.rainDensity || 'normal';
  const rainButtons = hasDensity
    ? [
        { id: 'off', label: t.off },
        { id: 'sparse', label: t.sparse },
        { id: 'normal', label: t.normal },
        { id: 'dense', label: t.dense },
      ]
    : [
        { id: 'off', label: t.off },
        { id: 'normal', label: t.rain },
      ];

  const rainSeg = `<div class="wp-seg${hasDensity ? '' : ' two-col'}" role="group" aria-label="Rain density">
    ${rainButtons
      .map(
        (opt) =>
          `<button type="button" class="wp-seg-btn" data-rain="${esc(opt.id)}" aria-pressed="${rainChoice === opt.id}"${busy ? ' disabled' : ''}>${esc(opt.label)}</button>`,
      )
      .join('')}
  </div>`;

  root.innerHTML = `
    <header class="wp-head">
      <div class="wp-title">${SVG.rain}<span>${esc(t.title)}</span></div>
      <div class="wp-head-actions">${statusPill}${compact ? '' : settingsBtn}</div>
    </header>
    <div class="wp-scenes${scenes.length >= 4 ? ' has-four' : ''}">${sceneCards}</div>
    ${rainSeg}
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
  if (btn.dataset.scene) {
    if (btn.dataset.scene === state?.scene) {
      if (autoActivate) void activateWallpaper();
      return;
    }
    void applyPatch({ scene: btn.dataset.scene, ...(autoActivate ? { activate: true } : {}) });
    return;
  }
  if (btn.dataset.rain) {
    const next = btn.dataset.rain;
    if (next === 'off') {
      void applyPatch({ rainEnabled: false, ...(autoActivate ? { activate: true } : {}) });
    } else {
      void applyPatch({
        rainEnabled: true,
        ...(state?.hasDensity !== false ? { rainDensity: next } : {}),
        ...(autoActivate ? { activate: true } : {}),
      });
    }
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
  updateCustomBlob(null);
});

render();
if (host) callSdk('ready', {}).catch(() => {});

/* 水族馆桌面小组件：快捷切换海底场景、运行模式、鱼群数量与气泡设置 */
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
let dragging = false;
let stateSeq = 0;
let pendingRefresh = false;

const root = document.getElementById('app');

const SCENE_POSTERS = {
  default: { light: './wallpapers/reef-light.webp', dark: './wallpapers/reef-dark.webp' },
  seagrass: { light: './wallpapers/seagrass.webp', dark: './wallpapers/seagrass.webp' },
  sunforest: { light: './wallpapers/sunforest.webp', dark: './wallpapers/sunforest.webp' },
  starlight: { light: './wallpapers/starlight.webp', dark: './wallpapers/starlight.webp' },
};

const SVG = {
  fish: '<svg class="wp-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 12c.94-3.46 4.94-6 8.5-6 3.56 0 6.06 2.54 7 6-.94 3.47-3.44 6-7 6s-7.56-2.53-8.5-6Z"/><path d="M18 12v.5"/><path d="M16 17.93a9.77 9.77 0 0 1 0-11.86"/><path d="M7 10.67C5.4 8.5 3.6 7.5 2 7.5c.8 1.6 1.2 3 1.2 4.5s-.4 2.9-1.2 4.5c1.6 0 3.4-1 5-3.17"/></svg>',
  sliders: '<svg class="wp-svg" viewBox="0 0 24 24" aria-hidden="true"><line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/></svg>',
};

const isEN = () => locale.toLowerCase().startsWith('en');
const copy = () =>
  isEN()
    ? {
        title: 'Aquarium',
        active: 'Active',
        apply: 'Use',
        settings: 'Aquarium settings',
        reef: 'Coral Reef',
        custom: 'Custom',
        eco: 'Eco',
        balanced: 'Balanced',
        smooth: 'Smooth',
        fish: 'Fish',
        bubbles: 'Bubbles',
        size: 'Size',
        loading: 'Loading Aquarium…',
        failed: 'Unable to load wallpaper state',
      }
    : {
        title: '水族馆',
        active: '使用中',
        apply: '设为壁纸',
        settings: '水族馆设置',
        reef: '珊瑚礁',
        custom: '我的背景',
        eco: '节能',
        balanced: '均衡',
        smooth: '流畅',
        fish: '鱼群数量',
        bubbles: '气泡密度',
        size: '气泡大小',
        loading: '正在读取水族馆设置…',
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
    const id = `aq-${++seq}`;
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
  if (dragging || busy) {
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
  const visibleScenes = compact ? scenes.slice(0, 4) : scenes;
  root.dataset.active = state.active ? 'true' : 'false';

  const statusPill = state.active
    ? `<span class="wp-pill is-live"><span class="wp-dot"></span><span>${esc(t.active)}</span></span>`
    : state.canActivate
      ? `<button type="button" class="wp-pill is-accent" data-activate${busy ? ' disabled' : ''}>${esc(t.apply)}</button>`
      : '';

  const settingsBtn =
    !compact && state.canActivate
      ? `<button type="button" class="wp-icon-btn" data-open-settings title="${esc(t.settings)}" aria-label="${esc(t.settings)}">${SVG.sliders}</button>`
      : '';

  const sceneCards = visibleScenes
    .map((sc) => {
      const id = String(sc.id);
      const label = sc.default
        ? t.reef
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

  const mode = state.aquariumMode || 'balanced';
  const aq = state.aquarium || { fishCount: 18, bubbleDensity: 55, bubbleSize: 100 };

  const controls = compact
    ? ''
    : `<div class="wp-controls">
        <div class="wp-seg" role="group" aria-label="Aquarium mode">
          <button type="button" class="wp-seg-btn" data-mode="eco" aria-pressed="${mode === 'eco'}"${busy ? ' disabled' : ''}>${esc(t.eco)}</button>
          <button type="button" class="wp-seg-btn" data-mode="balanced" aria-pressed="${mode === 'balanced'}"${busy ? ' disabled' : ''}>${esc(t.balanced)}</button>
          <button type="button" class="wp-seg-btn" data-mode="smooth" aria-pressed="${mode === 'smooth'}"${busy ? ' disabled' : ''}>${esc(t.smooth)}</button>
        </div>
        <div class="wp-sliders">
          <label class="wp-slider-row">
            <span class="wp-slider-label">${esc(t.fish)}</span>
            <input class="wp-range" type="range" min="1" max="48" step="1" value="${Number(aq.fishCount) || 18}" data-slider="fishCount"${busy ? ' disabled' : ''} />
            <output class="wp-slider-val" data-out="fishCount">${Number(aq.fishCount) || 18}</output>
          </label>
          <label class="wp-slider-row">
            <span class="wp-slider-label">${esc(t.bubbles)}</span>
            <input class="wp-range" type="range" min="0" max="100" step="1" value="${Number(aq.bubbleDensity) ?? 55}" data-slider="bubbleDensity"${busy ? ' disabled' : ''} />
            <output class="wp-slider-val" data-out="bubbleDensity">${Number(aq.bubbleDensity) ?? 55}%</output>
          </label>
          <label class="wp-slider-row wp-slider-extra">
            <span class="wp-slider-label">${esc(t.size)}</span>
            <input class="wp-range" type="range" min="50" max="200" step="5" value="${Number(aq.bubbleSize) || 100}" data-slider="bubbleSize"${busy ? ' disabled' : ''} />
            <output class="wp-slider-val" data-out="bubbleSize">${Number(aq.bubbleSize) || 100}%</output>
          </label>
        </div>
      </div>`;

  root.innerHTML = `
    <header class="wp-head">
      <div class="wp-title">${SVG.fish}<span>${esc(t.title)}</span></div>
      <div class="wp-head-actions">${statusPill}${settingsBtn}</div>
    </header>
    <div class="wp-scenes${visibleScenes.length >= 5 ? ' has-five' : ''}">${sceneCards}</div>
    ${controls}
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
  if (btn.dataset.mode && (btn.dataset.mode !== state?.aquariumMode || autoActivate)) {
    void applyPatch({ aquariumMode: btn.dataset.mode, ...(autoActivate ? { activate: true } : {}) });
  }
});

root.addEventListener('input', (event) => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement) || !input.dataset.slider) return;
  dragging = true;
  const key = input.dataset.slider;
  const out = root.querySelector(`[data-out="${key}"]`);
  if (out) out.textContent = key === 'fishCount' ? input.value : `${input.value}%`;
});

root.addEventListener('change', (event) => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement) || !input.dataset.slider || !state?.aquarium) return;
  dragging = false;
  const key = input.dataset.slider;
  const val = Number(input.value);
  if (!Number.isFinite(val)) return;
  const autoActivate = !state?.active && Boolean(state?.canActivate);
  void applyPatch({ aquarium: { ...state.aquarium, [key]: val }, ...(autoActivate ? { activate: true } : {}) });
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

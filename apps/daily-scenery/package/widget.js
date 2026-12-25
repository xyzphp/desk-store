/* 每日风景桌面小组件：预览今日壁纸、一键换图、切换轮换模式与回看历史风景 */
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
let changing = false;
let errorText = '';
let locale = 'zh-CN';
let posterUrl = '';
let historyUrls = [];
let refreshTimer = 0;
let stateSeq = 0;
let pendingRefresh = false;
let errorTimer = 0;

const root = document.getElementById('app');

const SVG = {
  refresh: '<svg class="ds-wp-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg>',
  sliders: '<svg class="ds-wp-svg" viewBox="0 0 24 24" aria-hidden="true"><line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/></svg>',
};

const isEN = () => locale.toLowerCase().startsWith('en');
const isTall = () => {
  const s = document.body.dataset.size || '3x2';
  return s === '3x3' || s === '4x3';
};

const copy = () =>
  isEN()
    ? {
        title: 'Daily Scenery',
        active: 'Active',
        apply: 'Use',
        next: 'Next',
        changing: 'Loading…',
        settings: 'Daily Scenery settings',
        daily: 'Daily',
        interval: 'Interval',
        manual: 'Manual',
        slideshow: 'Slide',
        history: 'Recent scenery',
      }
    : {
        title: '每日风景',
        active: '使用中',
        apply: '设为壁纸',
        next: '换一张',
        changing: '换图中…',
        settings: '每日风景设置',
        daily: '每日',
        interval: '定时',
        manual: '手动',
        slideshow: '幻灯片',
        history: '最近风景',
      };

const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function applyTheme(theme, glass) {
  const mode = typeof theme === 'string' ? theme : theme?.theme;
  if (mode === 'light' || mode === 'dark') document.documentElement.dataset.theme = mode;
  const accent = (glass && glass.accent) || (typeof theme === 'object' ? theme?.accent : '');
  if (typeof accent === 'string' && accent.trim()) {
    document.documentElement.style.setProperty('--accent', accent);
  }
}

function callSdk(method, args) {
  return new Promise((resolve, reject) => {
    if (!host) return reject(new Error('Host unavailable'));
    const id = `ds-${++seq}`;
    const timer = setTimeout(() => {
      if (pending.delete(id)) reject(new Error('Request timed out'));
    }, 30000);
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

function revokeUrls() {
  if (posterUrl) {
    URL.revokeObjectURL(posterUrl);
    posterUrl = '';
  }
  for (const url of historyUrls) {
    if (url) URL.revokeObjectURL(url);
  }
  historyUrls = [];
}

function absorbSnapshot(next) {
  revokeUrls();
  state = next;
  if (next?.locale) locale = next.locale;
  if (next?.posterBlob instanceof Blob) {
    posterUrl = URL.createObjectURL(next.posterBlob);
  }
  if (Array.isArray(next?.history)) {
    historyUrls = next.history.map((item) =>
      item?.posterBlob instanceof Blob ? URL.createObjectURL(item.posterBlob) : '',
    );
  }
}

function setError(message) {
  if (errorTimer) {
    clearTimeout(errorTimer);
    errorTimer = 0;
  }
  errorText = message || '';
  if (errorText) {
    errorTimer = setTimeout(() => {
      errorTimer = 0;
      errorText = '';
      render();
    }, 5000);
  }
}

async function loadState() {
  if (!sdkReady) return;
  const token = ++stateSeq;
  try {
    const next = await wallpaperCall('get', { includeImages: true, includeHistory: isTall() });
    if (token !== stateSeq) return;
    absorbSnapshot(next);
    setError('');
    render();
  } catch (err) {
    if (token !== stateSeq) return;
    setError(err?.message || '');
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
  }, 160);
}

async function runAction(action, payload, isNext = false) {
  if (busy || !sdkReady) return;
  busy = true;
  changing = isNext;
  pendingRefresh = false;
  setError('');
  const token = ++stateSeq;
  render();
  try {
    const next = await wallpaperCall(action, {
      ...payload,
      includeImages: true,
      includeHistory: isTall(),
    });
    if (token !== stateSeq) return;
    if (next && typeof next === 'object' && 'rotation' in next) {
      absorbSnapshot(next);
    } else {
      await loadState();
    }
    setError('');
  } catch (err) {
    if (token === stateSeq) setError(err?.message || '');
  } finally {
    busy = false;
    changing = false;
    render();
    if (pendingRefresh) {
      pendingRefresh = false;
      scheduleRefresh();
    }
  }
}

function render() {
  const t = copy();
  const compact = document.body.dataset.size === '2x2';
  const imgSrc = posterUrl || './wallpapers/bing-default.jpg';
  const imgInfo = state?.rotation?.image;
  const caption = errorText || imgInfo?.title || t.title;
  const hasError = Boolean(errorText);
  const dateText = hasError ? '' : imgInfo?.date || '';
  const mode = state?.rotation?.options?.mode || 'daily';
  root.dataset.active = state?.active ? 'true' : 'false';

  const statusPill = state?.active
    ? `<span class="ds-wp-pill is-live"><span class="ds-wp-dot"></span><span>${esc(t.active)}</span></span>`
    : state?.canActivate
      ? `<button type="button" class="ds-wp-pill is-accent" data-activate${busy ? ' disabled' : ''}>${esc(t.apply)}</button>`
      : `<span class="ds-wp-pill">${esc(t.title)}</span>`;

  const nextIcon = SVG.refresh.replace('class="ds-wp-svg"', `class="ds-wp-svg${changing ? ' is-spin' : ''}"`);
  const nextBtn = `<button type="button" class="ds-wp-pill is-accent" data-next${busy ? ' disabled' : ''}>${nextIcon}<span>${esc(changing ? t.changing : t.next)}</span></button>`;
  const settingsBtn =
    !compact && state?.canActivate
      ? `<button type="button" class="ds-wp-icon-btn" data-open-settings title="${esc(t.settings)}" aria-label="${esc(t.settings)}">${SVG.sliders}</button>`
      : '';

  const modesHtml = `<div class="ds-wp-modes" role="group" aria-label="Rotation mode">
    ${[
      { id: 'daily', label: t.daily },
      { id: 'interval', label: t.interval },
      { id: 'manual', label: t.manual },
      { id: 'slideshow', label: t.slideshow },
    ]
      .map(
        (opt) =>
          `<button type="button" class="ds-wp-mode-btn" data-mode="${opt.id}" aria-pressed="${mode === opt.id}"${busy ? ' disabled' : ''}>${esc(opt.label)}</button>`,
      )
      .join('')}
  </div>`;

  const historyItems = Array.isArray(state?.history) ? state.history : [];
  const historyHtml =
    isTall() && historyItems.length > 0
      ? `<div class="ds-wp-history" role="group" aria-label="${esc(t.history)}">
          ${historyItems
            .map((item, idx) => {
              const thumb = historyUrls[idx];
              if (!thumb) return '';
              const active = imgInfo?.id === item.id;
              return `<button type="button" class="ds-wp-thumb" data-history="${esc(item.id)}" aria-pressed="${active}" title="${esc(item.title || t.history)}"${busy ? ' disabled' : ''}>
                <img src="${esc(thumb)}" alt="" loading="lazy" draggable="false" />
              </button>`;
            })
            .join('')}
        </div>`
      : '';

  root.innerHTML = `
    <img class="ds-wp-bg" src="${esc(imgSrc)}" alt="" draggable="false" />
    <div class="ds-wp-scrim" aria-hidden="true"></div>
    <header class="ds-wp-top">
      ${statusPill}
      <div class="ds-wp-actions">${nextBtn}${settingsBtn}</div>
    </header>
    <footer class="ds-wp-bottom">
      <div class="ds-wp-caption">
        <span class="ds-wp-title${hasError ? ' is-error' : ''}" title="${esc(caption)}">${esc(caption)}</span>
        ${dateText ? `<span class="ds-wp-date">${esc(dateText)}</span>` : ''}
      </div>
      ${modesHtml}
      ${historyHtml}
    </footer>
  `;
}

root.addEventListener('click', (event) => {
  const btn = event.target.closest('button');
  if (!btn || btn.disabled) return;
  const autoActivate = !state?.active && Boolean(state?.canActivate);
  if (btn.hasAttribute('data-activate')) {
    void runAction('activate', {});
    return;
  }
  if (btn.hasAttribute('data-next')) {
    void runAction('next', autoActivate ? { activate: true } : {}, true);
    return;
  }
  if (btn.hasAttribute('data-open-settings')) {
    void wallpaperCall('openSettings', {}).catch(() => {});
    return;
  }
  if (btn.dataset.mode && (btn.dataset.mode !== state?.rotation?.options?.mode || autoActivate)) {
    void runAction('update', { mode: btn.dataset.mode, ...(autoActivate ? { activate: true } : {}) });
    return;
  }
  if (btn.dataset.history && (btn.dataset.history !== state?.rotation?.image?.id || autoActivate)) {
    void runAction('selectHistory', { imageId: btn.dataset.history, ...(autoActivate ? { activate: true } : {}) });
  }
});

window.addEventListener('message', (event) => {
  const msg = event.data;
  if (!host || event.source !== host || event.origin !== hostOrigin || !msg || typeof msg !== 'object') return;
  if (msg.type === 'xyzos:widget:theme') {
    applyTheme(msg.theme, msg.glass);
    if (typeof msg.size === 'string') {
      const wasTall = isTall();
      document.body.dataset.size = msg.size;
      if (!wasTall && isTall() && sdkReady) void loadState();
      else render();
    }
    return;
  }
  if (msg.type === 'xyzos:widget:size' && typeof msg.size === 'string') {
    const wasTall = isTall();
    document.body.dataset.size = msg.size;
    if (!wasTall && isTall() && sdkReady) void loadState();
    else render();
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
  } else if (msg.event === 'wallpaper:control') {
    scheduleRefresh();
  }
});

window.addEventListener('pagehide', () => {
  if (refreshTimer) clearTimeout(refreshTimer);
  if (errorTimer) clearTimeout(errorTimer);
  revokeUrls();
});

render();
if (host) callSdk('ready', {}).catch(() => {});

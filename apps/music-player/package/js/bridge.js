const host = window.parent !== window ? window.parent : null;
const hostOrigin = (() => {
  try {
    const origin = new URL(document.baseURI).origin;
    return origin && origin !== 'null' ? origin : '*';
  } catch {
    return '*';
  }
})();
const pending = new Map();
const listeners = new Map();
let sequence = 0;
let context = null;

function emit(event, data) {
  for (const fn of listeners.get(event) ?? []) fn(data);
}

function setCssVar(style, name, value) {
  if (typeof value === 'string' && value.trim()) style.setProperty(name, value);
  else style.removeProperty(name);
}

export function applyTheme(theme, glass) {
  if (theme) {
    const mode = typeof theme === 'string' ? theme : theme.theme;
    if (mode === 'light' || mode === 'dark') {
      document.documentElement.dataset.theme = mode;
    }
    if (typeof theme === 'object' && typeof theme.accent === 'string' && theme.accent) {
      document.documentElement.style.setProperty('--accent', theme.accent);
    }
  }
  if (glass && typeof glass === 'object' && document.body.dataset.mode === 'widget') {
    const s = document.documentElement.style;
    setCssVar(s, '--text', glass.text);
    setCssVar(s, '--text-2', glass.text2);
    setCssVar(s, '--chip', glass.chipBg);
    setCssVar(s, '--border', glass.chipBorder);
    setCssVar(s, '--text-shadow', glass.textShadow);
    setCssVar(s, '--accent', glass.accent);
    if (typeof glass.cardStyle === 'string' && glass.cardStyle) {
      document.body.dataset.cardStyle = glass.cardStyle;
    } else {
      delete document.body.dataset.cardStyle;
    }
  }
}

window.addEventListener('message', (event) => {
  const msg = event.data;
  if (!host || event.source !== host || event.origin !== hostOrigin || !msg || typeof msg !== 'object') return;
  if (msg.type === 'xyzos:widget:sync' && typeof msg.data === 'string') {
    let update;
    try { update = JSON.parse(msg.data); } catch { return; }
    if (update && typeof update === 'object') emit('sync', update);
    return;
  }
  if (msg.type === 'xyzos:proxy:response') {
    pending.get(msg.id)?.resolve(msg);
    return;
  }
  if (msg.type === 'xyzos:widget:theme') {
    applyTheme(msg.theme, msg.glass);
    if (typeof msg.size === 'string') document.body.dataset.size = msg.size;
    return;
  }
  if (msg.type === 'xyzos:widget:size' && typeof msg.size === 'string') {
    document.body.dataset.size = msg.size;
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
    context = msg.data;
    applyTheme(context?.theme);
    emit('init', context);
    emit('launch', context?.params);
    if (context?.params?.openWith?.url) emit('openFile', context.params.openWith);
  } else if (context && msg.event === `app:params:${context.appId}`) {
    emit('launch', msg.data);
    if (msg.data?.openWith?.url) emit('openFile', msg.data.openWith);
  } else if (msg.event === 'theme') {
    applyTheme(msg.data);
  }
});

function request(message, signal) {
  if (!host || hostOrigin === '*') return Promise.reject(new Error('请在系统桌面中运行本应用'));
  signal?.throwIfAborted();
  const id = `r${++sequence}`;
  let timer;
  let abort;
  return new Promise((resolve, reject) => {
    abort = () => reject(signal.reason);
    signal?.addEventListener('abort', abort, { once: true });
    if (message.type) timer = setTimeout(() => reject(new Error('音乐库请求超时')), 30000);
    // Closing the window detaches its SDK while the pinned card can still play.
    if (message.args?.capability === 'workspace.state') timer = setTimeout(() => reject(new Error('工作区未连接')), 5000);
    pending.set(id, { resolve, reject });
    host.postMessage({ ...message, id }, hostOrigin);
  }).finally(() => {
    pending.delete(id);
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  });
}

export function libraryRequest(path, query, signal, mediaOffset) {
  return request({ type: 'xyzos:proxy', proxy: 'library', method: 'GET', path, query, mediaOffset }, signal);
}

export function platform(capability, action, payload) {
  return request({ __xyzos: 1, method: 'platform', args: { capability, action, payload } });
}

export function sync(message) {
  if (host && hostOrigin !== '*') host.postMessage({ type: 'xyzos:widget:sync', data: JSON.stringify(message) }, hostOrigin);
}

export function openPlayer(view) {
  return platform('ui', 'openApp', { id: context?.appId, params: { musicView: view, requested: Date.now() } });
}

export function on(event, fn) {
  listeners.set(event, [...(listeners.get(event) ?? []), fn]);
  if (event === 'openFile' && context?.params?.openWith?.url) fn(context.params.openWith);
}

export function resolveMediaUrl(url) {
  try {
    return hostOrigin !== '*' ? new URL(url, hostOrigin).href : url;
  } catch {
    return url;
  }
}

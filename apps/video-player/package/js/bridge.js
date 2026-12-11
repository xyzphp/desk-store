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
    if (glass.text) s.setProperty('--text', glass.text);
    if (glass.text2) s.setProperty('--text-2', glass.text2);
    if (glass.chipBg) s.setProperty('--chip', glass.chipBg);
    if (glass.chipBorder) s.setProperty('--border', glass.chipBorder);
    if (glass.textShadow) s.setProperty('--text-shadow', glass.textShadow);
    if (glass.accent) s.setProperty('--accent', glass.accent);
  }
}

window.addEventListener('message', (event) => {
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'xyzos:widget:theme') {
    applyTheme(msg.theme, msg.glass);
    if (typeof msg.size === 'string') document.body.dataset.size = msg.size;
    return;
  }
  if (msg.type === 'xyzos:widget:size' && typeof msg.size === 'string') {
    document.body.dataset.size = msg.size;
    return;
  }
  if (event.source !== host || (hostOrigin !== '*' && event.origin !== hostOrigin) || msg.__xyzos !== 1) return;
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
    if (context?.params?.openWith?.url) emit('openFile', context.params.openWith);
  } else if (context && msg.event === `app:params:${context.appId}`) {
    if (msg.data?.openWith?.url) emit('openFile', msg.data.openWith);
  } else if (msg.event === 'theme') {
    applyTheme(msg.data);
  }
});

export function call(method, args) {
  if (!host) return Promise.reject(new Error('请在系统桌面中运行本应用'));
  return new Promise((resolve, reject) => {
    const id = `r${++sequence}`;
    pending.set(id, { resolve, reject });
    host.postMessage({ __xyzos: 1, id, method, args }, hostOrigin);
  });
}

export function platform(capability, action, payload) {
  return call('platform', { capability, action, payload });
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

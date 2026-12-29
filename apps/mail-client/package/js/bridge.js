const host = window.parent;
const origin = new URL(document.baseURI).origin;
const pending = new Map();
const listeners = new Map();
let context;
let sequence = 0;
let skinKeys = [];

function applyTheme(theme = {}) {
  const appearance = theme.appearance ?? {};
  const root = document.documentElement;
  root.dataset.theme = (appearance.theme ?? theme.theme) === 'dark' ? 'dark' : 'light';
  root.dataset.cardStyle = appearance.cardStyle ?? 'frosted';
  root.dataset.chrome = appearance.chrome ?? 'windows';
  root.dataset.windowPlatform = theme.windowPlatform ?? root.dataset.chrome;
  if (appearance.refraction) root.dataset.refraction = '1';
  else delete root.dataset.refraction;
  for (const key of skinKeys) root.style.removeProperty(key);
  skinKeys = [];
  for (const [key, value] of Object.entries({ ...appearance.skin, '--accent': appearance.accent ?? theme.accent })) {
    if (!key.startsWith('--') || typeof value !== 'string' || /url\s*\(|expression|[\u0000-\u001f]/i.test(value))
      continue;
    root.style.setProperty(key, value);
    skinKeys.push(key);
  }
}

function cancelRequests() {
  for (const settle of pending.values()) settle(undefined, new DOMException('Closed', 'AbortError'));
}

window.addEventListener('pagehide', cancelRequests);
window.addEventListener('message', (event) => {
  const message = event.data;
  if (event.source !== host || event.origin !== origin || message?.__xyzos !== 1) return;
  const { id, result, error, event: name, data } = message;
  if (id !== undefined) {
    pending.get(id)?.(result, error ? new Error(error) : null);
    return;
  }
  if (name === 'init') {
    cancelRequests();
    context = data;
    applyTheme(data.theme);
    document.documentElement.lang = data.locale || 'zh-CN';
  } else if (name === 'theme') {
    applyTheme(data);
  } else if (name === 'locale') {
    document.documentElement.lang = data;
  } else if (name === 'lock') {
    cancelRequests();
  }
  for (const listener of listeners.get(name) ?? []) listener(data);
});

export function on(name, listener) {
  if (!listeners.has(name)) listeners.set(name, new Set());
  const group = listeners.get(name);
  group.add(listener);
  if (name === 'init' && context) listener(context);
  return () => group.delete(listener);
}

function call(method, args, timeout = 35000) {
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    const settle = (value, error) => {
      clearTimeout(timer);
      pending.delete(id);
      if (error) reject(error);
      else resolve(value);
    };
    const timer = setTimeout(() => settle(undefined, new DOMException('Timeout', 'TimeoutError')), timeout);
    pending.set(id, settle);
    try {
      host.postMessage({ __xyzos: 1, id, method, args }, origin);
    } catch (error) {
      settle(undefined, error);
    }
  });
}

export const platform = (capability, action, payload = {}) => {
  const interactive = action === 'accounts.setup' || action === 'confirm';
  return call('platform', { capability, action, payload }, interactive ? 30 * 60 * 1000 : 35000);
};

let lastActivity = 0;
for (const name of ['pointerdown', 'keydown', 'wheel', 'touchstart']) {
  document.addEventListener(
    name,
    (event) => {
      if (!context || !event.isTrusted || Date.now() - lastActivity < 1000) return;
      lastActivity = Date.now();
      void call('activity').catch(() => {});
    },
    { capture: true, passive: true },
  );
}

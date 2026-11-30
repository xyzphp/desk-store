const host = window.parent;
const origin = new URL(document.baseURI).origin;
const pending = new Map();
let sequence = 0;
const listeners = new Map();

export function onHostEvent(name, listener) {
  if (!listeners.has(name)) listeners.set(name, new Set());
  listeners.get(name).add(listener);
  return () => listeners.get(name)?.delete(listener);
}

export function connect(onReady) {
  let context;
  const systemPlatform = /^win/i.test(navigator.platform) ? 'windows' : 'macos';
  function setAppearance(theme) {
    document.documentElement.dataset.theme = theme?.theme === 'dark' ? 'dark' : 'light';
    const windowPlatform = ['macos', 'windows'].includes(theme?.windowPlatform) ? theme.windowPlatform : systemPlatform;
    return { windowPlatform };
  }
  function receive(event) {
    if (event.source !== host || event.origin !== origin) return;
    const message = event.data;
    if (message?.__xyzos === 1) {
      const complete = pending.get(message.id);
      if (complete) complete(message);
      if (message.event === 'init') {
        context = {
          mode: 'window',
          workspaceState: message.data?.workspaceState,
          appearance: setAppearance(message.data?.theme),
        };
        onReady(context);
      }
      if (message.event === 'theme' && context?.mode === 'window') {
        context = { ...context, appearance: setAppearance(message.data) };
        onReady(context);
      }
      listeners.get(message.event)?.forEach((listener) => listener(message.data));
    }
    if (message?.type === 'xyzos:widget:theme') {
      document.documentElement.dataset.theme = message.theme === 'dark' ? 'dark' : 'light';
      if (message.compact === true) {
        document.documentElement.dataset.compact = 'true';
        context = { mode: 'widget', appearance: setAppearance({ theme: message.theme }) };
        onReady(context);
      }
    }
  }
  window.addEventListener('message', receive);
}

export async function callHost(method, args) {
  const id = `request-${++sequence}`;
  const response = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      pending.delete(id);
      reject(new Error('桌面连接超时，请刷新后重试'));
    }, 10_000);
    pending.set(id, ({ error, result }) => {
      pending.delete(id);
      clearTimeout(timeout);
      if (error) reject(new Error(error));
      else resolve(result);
    });
    host.postMessage({ __xyzos: 1, id, method, args }, origin);
  });
  return response;
}

export async function backendJSON(path, method = 'GET', data) {
  const args = { path, method };
  if (data !== undefined) {
    args.headers = { 'Content-Type': 'application/json' };
    args.body = JSON.stringify(data);
  }
  const response = await callHost('backend', args);
  let parsed = null;
  try {
    if (response?.body) parsed = JSON.parse(response.body);
  } catch {
    throw new Error('口令库返回了无效响应');
  }
  if (!response?.ok) {
    throw new Error(parsed?.error || '无法访问个人口令库');
  }
  return parsed;
}

let lastActivity = 0;
export function reportWidgetHeight(height) {
  host.postMessage({ type: 'xyzos:widget:resize', height }, origin);
}

export function reportActivity(event) {
  if (!event.isTrusted || performance.now() - lastActivity < 1000) return;
  lastActivity = performance.now();
  host.postMessage({ __xyzos: 1, id: `request-${++sequence}`, method: 'activity' }, origin);
}

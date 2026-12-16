// 与桌面宿主的 postMessage 桥：只用 SDK 协议（__xyzos: 1），不直接访问网关。
const parent = window.parent;
const origin = new URL(document.baseURI).origin;
const pending = new Map();
const events = new Map();
let sequence = 0;
let context;
let listener;

function receive(event) {
  if (event.source !== parent || event.origin !== origin || event.data?.__xyzos !== 1) return;
  const { id, result, error, event: name, data } = event.data;
  if (id !== undefined) {
    pending.get(id)?.(result, error);
    return;
  }
  if (name === 'init') context = data;
  else if (context && name === 'theme') context = { ...context, theme: data };
  else if (context && name === 'locale') context = { ...context, locale: data };
  else if (context && name === 'help:open') context = { ...context, helpRequest: (context.helpRequest ?? 0) + 1 };
  else if (context && name === `app:params:${context.appId}`) context = { ...context, params: data, paramsRevision: (context.paramsRevision ?? 0) + 1 };
  else {
    for (const handler of events.get(name) ?? []) handler(data);
    return;
  }
  document.documentElement.lang = context.locale || 'zh-CN';
  document.documentElement.dataset.theme = context.theme?.theme === 'dark' ? 'dark' : 'light';
  listener?.(context);
}

window.addEventListener('message', receive);

/** timeoutMs 为 0 时不限时：容器请求可能要等管理员在系统确认框里输入密码。 */
export function call(method, args, timeoutMs = 28_000) {
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    const timeout = timeoutMs ? setTimeout(() => {
      pending.delete(id);
      reject(new Error('请求超时 / Request timed out'));
    }, timeoutMs) : undefined;
    pending.set(id, (value, error) => {
      clearTimeout(timeout);
      pending.delete(id);
      if (error) reject(new Error(error));
      else resolve(value);
    });
    parent.postMessage({ __xyzos: 1, id, method, args }, origin);
  });
}

export function connect(onContext) {
  listener = onContext;
  if (context) listener(context);
  else void call('ready').catch(() => {});
}

export function platform(capability, action, payload, timeoutMs) {
  return call('platform', { capability, action, payload }, timeoutMs);
}

/**
 * 容器引擎请求。path 是能力内的相对路径（例如 items/docker:<id>/stop）；host 为节点编号，空为本机。
 * 高风险操作由宿主弹出密码确认后自动重发，这里只拿到最终结果。
 */
export function engine(method, path, { host = '', query = {}, body } = {}) {
  const params = { ...query };
  if (host) params.host = host;
  return platform('containers', 'request', { method, path, query: params, body }, method === 'GET' ? 60_000 : 0);
}

export function openTerminal(target) {
  return platform('containers', 'terminal', target);
}

export function confirm(options) {
  return platform('ui', 'confirm', options, 0);
}

export function toast(title, type = 'success') {
  return platform('ui', 'toast', { title, type }).catch(() => {});
}

export function openApp(id, params) {
  return platform('ui', 'openApp', { id, params }).catch(() => false);
}

export function saveWorkspace(state) {
  return platform('workspace.state', 'save', state).catch(() => {});
}

let activityAt = 0;
export function reportActivity(event) {
  if (!event.isTrusted || performance.now() - activityAt < 1000) return;
  activityAt = performance.now();
  void call('activity').catch(() => {});
}

const parent = window.parent;
const origin = new URL(document.baseURI).origin;
const pending = new Map();
let sequence = 0;
let context;
let listener;

function receive(event) {
  if (event.source !== parent || event.origin !== origin || event.data?.__xyzos !== 1) return;
  const { id, result, error, event: name, data } = event.data;
  pending.get(id)?.(result, error);
  if (name === 'init') {
    context = data;
  } else if (context && name === 'theme') {
    context = { ...context, theme: data };
  } else if (context && name === 'locale') {
    context = { ...context, locale: data };
  } else if (context && name === 'help:open') {
    context = { ...context, helpRequest: (context.helpRequest ?? 0) + 1 };
  } else {
    return;
  }
  document.documentElement.lang = context.locale || 'zh-CN';
  document.documentElement.dataset.theme = context.theme?.theme === 'dark' ? 'dark' : 'light';
  listener?.(context);
}

window.addEventListener('message', receive);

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

export function platform(capability, action, payload) {
  return call('platform', { capability, action, payload }, capability === 'directory.pick' ? 0 : 28_000);
}

export function terminal(action, payload) {
  return platform('terminal.ssh', action, payload);
}

let activityAt = 0;
export function reportActivity(event) {
  if (!event.isTrusted || performance.now() - activityAt < 1000) return;
  activityAt = performance.now();
  void call('activity').catch(() => {});
}

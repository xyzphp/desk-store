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

/** timeoutMs 为 0 时不限时，用于等待用户在系统确认框里操作。 */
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

/** 客服请求。path 是能力内的相对路径（例如 conversations/<id>/messages），能看什么、能做什么都由宿主判断。 */
export function support(method, path, { query = {}, body, timeoutMs } = {}) {
  return platform('support', 'request', { method, path, query, body }, timeoutMs);
}

/** 由桌面完成身份确认、凭据输入和接入配置。旧宿主走原来的设置入口。 */
export function hasChannelSetup() {
  return context?.supportSetup === true;
}

export function canConfigureChannels() {
  return context?.channelSetup === true;
}

export function configureChannels() {
  return platform('channels.configure', 'open', {}, 0);
}

export function setupChannel(kind, id) {
  return platform('support', 'setup', id ? { kind, id } : { kind }, 0);
}

/** 把文字保存成自己「文件管理」里的文件。 */
export function saveFile(name, text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return platform('files.save', 'save', { name, dataBase64: btoa(binary) }, 60_000);
}

/** 48 位十六进制编号，用来避免重复发送。 */
export function requestId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(24)), (byte) => byte.toString(16).padStart(2, '0')).join('');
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

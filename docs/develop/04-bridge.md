# 沙箱与桥接

应用页面运行在不透明源浏览器沙箱中，与外部服务、应用后端和平台能力通信均通过受控消息桥接完成；格式 2 应用还可直接复用系统托管的组件库。

## 1. 沙箱运行约束

页面运行在 `sandbox="allow-scripts"` 的 iframe 中：

- 拿不到登录会话 Cookie，不能直接发起同源或跨域网络请求；
- `localStorage`、`sessionStorage` 与 IndexedDB 不可用（状态持久化请使用 `workspace.state` 或后端存储）；
- 无法访问桌面壳 DOM 或其他应用窗口；锁屏时窗口自动销毁。

所有 `postMessage` 通信的目标源均取 `new URL(document.baseURI).origin`，接收回复时严格校验 `event.source === window.parent && event.origin === hostOrigin`。同一窗口最多允许 8 个并发请求，重复 `id` 会被忽略。

## 2. 格式 1 桥接协议

### 受控代理（`xyzos:proxy`）

```js
const hostOrigin = new URL(document.baseURI).origin;
const pending = new Map();

window.addEventListener('message', (event) => {
  if (event.source !== window.parent || event.origin !== hostOrigin) return;
  const data = event.data || {};
  if (data.type !== 'xyzos:proxy:response') return;
  const resolve = pending.get(data.id);
  if (resolve) {
    pending.delete(data.id);
    resolve(data);
  }
});

function callProxy(name, path, options = {}) {
  return new Promise((resolve) => {
    const id = `req-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    pending.set(id, resolve);
    window.parent.postMessage(
      {
        type: 'xyzos:proxy',
        id,
        proxy: name,
        path,
        method: options.method || 'GET',
        query: options.query || '',
        body: options.body || '',
        contentType: options.contentType || '',
        mediaOffset: options.mediaOffset,
      },
      hostOrigin,
    );
  });
}
// 返回：{ type, id, ok, status, contentType, body, error? }
```

支持媒体代理的宿主允许无请求体 GET 指定 `mediaOffset`（从 0 开始的字节偏移）。网关按 `max_response_bytes` 请求 Range，每段最多 1 MiB。成功返回 `encoding: "base64"`、`body`、`contentType`、`mediaSize`（总字节数，最多 96 MiB）。按解码字节数累加偏移；只有首段容得下整个文件时才接受 HTTP 200，否则需 206 与匹配的 `Content-Range`。只接受音频、JPEG、PNG、WebP、AVIF 或 `application/octet-stream`。失败时先检查 `ok` 和 `status`，不尝试解码。省略 `mediaOffset` 沿用文本响应。

### 窗口与小组件同步（`xyzos:widget:sync`）

声明 `background_audio: true` 的小组件固定后，支持该能力的桌面为同时声明 `ui` 和 `audio/*` 打开方式的应用保留一个首页实例。后台只接收同步消息并可通过已授权的代理发起无请求体的 GET，不提供窗口 SDK。打开窗口后接收 `init`，不可因此自动播放或重置已有进度。移除最后一个小组件且窗口已关闭、锁屏或失去授权时释放页面。

声明 `ui` 和 `surfaces.widgets` 后，可向宿主发送 `{type: 'xyzos:widget:sync', data: JSON.stringify(message)}`，同一桌面、同一账号会话中该应用另一侧的窗口或小组件接收相同结构。收发均校验来源和当前授权，`data` 限 65536 个 UTF-16 代码单元。只传必要状态和操作，不传凭据、临时文件链接或原始音频。宿主不保存历史，卡片初始化时应主动请求状态。

### 系统接口（`xyzos:api`）

声明 `gateway_api` 前缀后，可以当前用户身份访问白名单内的系统接口：

```js
window.parent.postMessage(
  { type: 'xyzos:api', id: 'api-1', path: '/xyzos/api/example', method: 'GET' },
  new URL(document.baseURI).origin,
);
// 回复：{ type: 'xyzos:api:response', id, ok, status, contentType, body, encoding }
```

用户无权访问时返回 `401` / `403`；会话、账号、角色、令牌与凭据类端点永久拒绝。请求体上限 256 KB，响应上限 4 MB（二进制以 `encoding: "base64"` 返回）。

### 上游页面（`gateway_page`）

声明 `gateway_page` 时，目标系统经对应只读代理加载上游网页并自动改写同源相对路径，外部来源资源不会被加载。

## 3. 格式 2 消息协议（`__xyzos: 1`）

| 方向 | 结构 | 说明 |
| --- | --- | --- |
| 页面 → 壳 | `{ __xyzos: 1, id, method, args }` | `id` 为 ≤ 128 字符字符串或安全整数 |
| 壳 → 页面（回复） | `{ __xyzos: 1, id, result }` 或 `{ __xyzos: 1, id, error }` | 失败时 `error` 为可读文本 |
| 壳 → 页面（事件） | `{ __xyzos: 1, event, data }` | 宿主下发的状态与生命周期事件 |

### 窗口背景

宿主在窗口或整个后台绘制一层背景。将 `html`、`body`、工作区和分栏的背景设为 `var(--ds-app-background, transparent)`，让渐变跨区域连续显示。卡片、浮层和媒体画面按内容需要保留底色。

### 宿主事件

| 事件 | 说明 |
| --- | --- |
| `init` | 页面加载完成时触发：`{ windowId, appId, params, theme, workspaceState, permissions, locale }` |
| `theme` | 主题变化 `{ mode, theme, accent, wallpaper }`，页面写入 `<html data-theme>` 与 `--accent` |
| `locale` | 语言标签变化（BCP 47），传给组件库 `ConfigProvider` |
| `app:params:{appId}` | 窗口已打开时通过「用…打开」或深链再次触发时下发新 `params` |
| `help:open` | 用户点击系统的「使用帮助」，仅发给声明了 `ui.window-help` 的窗口，不带数据。应用在当前页面打开自己的分步引导 |
| `backend:changed` | 同一桌面中该应用经后端桥成功写入后触发，事件只携带重新读取信号。仍授权且已加载的窗口或后端卡片可按自身允许的路由刷新，其他设备依靠原刷新策略 |
| `desktop-widget:changed` | 本桌面的卡片显示偏好变化，`data: { visible: boolean }` 仅包含当前应用的值。存活且仍授权、声明了桌面卡片的窗口可接收 |

### 桥接方法

- **`backend`**：调用 `backend.routes` 声明的 Wasm 后端接口，`args: { path, method?, headers?, body?, bodyEncoding? }`，返回 `{ ok, status, headers, body, encoding }`；
- **`backendUpload`**：直传 `File` / `Blob`（上限 50 MB）到后端 `POST` 路由，`args: { path, file, filename?, scope?, headers? }`；
- **`platform`**：调用已声明的平台能力 `{ capability, action, payload }`，完整清单见 [能力总览](../platform/01-capabilities.md)；
- **`activity` / `closeWindow`**：刷新闲置锁屏计时（每秒最多一次）/ 请求关闭当前窗口。

### 个人邮箱

只有 `mail-client` 的格式 2 窗口能声明和使用 `mail`。调用 `{ capability: "mail", action: "accounts.setup", payload: {} }` 打开系统接入窗口，编辑时在 `payload` 中提供 `accountId`。应用取得编号后重新请求 `accounts.list`，后续按返回的 `revision` 操作。宿主直接处理凭据，应用工作区只保存选择的邮箱编号、文件夹和分区。收发信及标记参数见[个人邮箱](../spec/04-platform-v1.md#个人邮箱)。

`messages.get` 返回 `data.text` 和可选的 `data.html`。排版正文只交给带空 `sandbox`、禁止外部资源和表单提交的独立阅读框。应用从 `text` 读取文字版本，兼容只返回纯文本的宿主。

### 应用内完成设置

声明 `app.setup` 后，窗口可用 `XYZOSSDK.platform.setup` 读取和保存本应用的后端配置，并请宿主打开网站选择窗口：

```js
const setup = await XYZOSSDK.platform.setup.get();
if (setup.editable && !setup.items.find((item) => item.key === 'api_key')?.configured) {
  // 显示首次设置，提交后保存
  await XYZOSSDK.platform.setup.save({ api_key: value });
}
```

保密项不会回传，留空表示不修改。限制和网站选择见[平台接口合同](../spec/04-platform-v1.md#应用内完成设置)。

### 让成员设置定时

声明 `schedules` 后，页面用 `XYZOSSDK.platform.schedules` 的 `list`、`create`、`update`、`pause`、`remove` 管理本应用的定时。`create` 和 `update` 打开系统窗口，等成员确认后才返回，自行实现桥接时不要给这两个动作设置超时：

```js
const task = await XYZOSSDK.platform.schedules.update(id, { rule: { type: 'weekly', time: '18:00', weekdays: [5] } });
```

声明方法和后端示例见[让成员设置定时](../platform/01-capabilities.md#schedules让成员设置定时)。

### 授权访客渠道

格式 2 窗口可声明 `channels.configure`，在 `init.channelSetup` 为真时调用 `XYZOSSDK.platform.channels.configure()`。由管理员选择网站或飞书访客机器人并确认。接管声明 `channels.receive` 和 `channels.content`，发送另需 `channels.send`。只读订阅声明 `channels.observe`，可另申请 `channels.content`。

应用仅获得所选渠道的编号和授权方式。Wasm 后端在 `context.entry=channel` 处理事件，按投递编号去重，并在收到新消息时通过 `host.platform_call` 调用 `channels.reply` 或 `channels.send`。详见[渠道授权](../spec/04-platform-v1.md#访客渠道)和[渠道事件](../spec/02-backend.md#渠道事件)。

## 4. 托管组件库（`@xyzos/desk-ui`）

列表和侧栏的新增入口使用 `<IconButton variant="quiet" icon="plus" label={addLabel} onClick={onAdd} />`，置于标题行或工具栏右侧。`label` 写明操作对象，供悬停提示和读屏使用。多个创建类型共用一个入口时，用菜单列出各项名称。表单提交和空状态引导保留文字。

格式 2 页面可在 `<head>` 声明托管组件库元标签，由目标系统注入与宿主一致的 React 与 `@xyzos/desk-ui` 导入映射和样式表，无需打进安装包：

```html
<meta name="xyzos-desk-ui" content="1">
```

使用构建工具时，将以下 5 个模块设为外部依赖：

```ts
export default defineConfig({
  build: {
    rollupOptions: {
      external: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', '@xyzos/desk-ui'],
    },
  },
});
```

有界面的新应用优先使用托管组件库和系统外观。在应用窗口里，目标系统自动写入 `<html data-theme>`、`--accent` 和皮肤令牌，并让页面和最外层布局透明，露出桌面画的窗口背景。较早的系统版本不会自动处理，需要兼容时按 `init` 与 `theme` 事件自己同步。

不要给 `html`、`body`、`:root` 写底色和字体，`appcheck` 会拒绝这样的应用。卡片用 `--bg-panel` 等令牌，强调色用 `--accent`，字体用 `--font`。语言按 `init` 与 `locale` 事件传给 `ConfigProvider`。

# 前端与宿主桥接

## 页面与 UI

静态页面把资源放在 `package/`，引用使用相对路径。需要构建时把工程放在 `src/`，提交锁文件，在应用根目录配置下面的构建声明。

```json
{
  "ui": { "toolchain": "node@22", "command": "build", "output": "dist" }
}
```

`command` 是 `src/package.json` 的脚本名，产物取 `src/dist/`。`appcheck` 在构建前按锁文件安装依赖，再合并产物。应用可通过公开 npm 包安装并精确锁定 `@xyzos/desk-ui`、React 与构建工具，根据目标宿主版本选择兼容组件。

目标支持托管 UI 时，格式 2 页面可在 head 声明 `<meta name="xyzos-desk-ui" content="1">`，由宿主注入 React、Desk UI 的导入映射与样式。构建时 external 列表为 `react`、`react-dom`、`react-dom/client`、`react/jsx-runtime`、`@xyzos/desk-ui`。根据宿主支持的加载方式生成入口，实机核对不透明源 iframe 中的模块加载。需要自包含的界面可以输出单一 IIFE 与包内样式，React 使用同一份运行时。

主题来自 `init` 和 `theme` 事件，更新 `html[data-theme]` 与 `--accent`。语言来自 `init.locale` 与 `locale` 事件，传给 `ConfigProvider`。文字至少 12px，按钮提供禁用、加载、错误与键盘焦点反馈。

## 格式 2 协议

父窗口来源取 `new URL(document.baseURI).origin`。发送结构如下。

```js
window.parent.postMessage(
  { __xyzos: 1, id: requestId, method: 'backend', args: { path: '/items', method: 'GET' } },
  new URL(document.baseURI).origin,
);
```

接收时同时校验 `event.source === window.parent`、`event.origin === hostOrigin`、`message.__xyzos === 1`，再按请求 ID 匹配。响应为 `{__xyzos: 1, id, result}` 或 `{__xyzos: 1, id, error}`。宿主事件为 `{__xyzos: 1, event, data}`。模块加载后可发送 `ready` 获取初始化上下文，事件监听应先注册。

实现 bridge 的 pending 请求表，设置超时，支持 AbortSignal，结束时移除监听与计时器，卸载时拒绝剩余请求。后端返回的 `result` 含 HTTP `status`、`body`、`headers` 与编码信息，需要先核对成功状态再解析正文。页面输入通过框架转义渲染。

| 方法 | 参数与用途 |
| --- | --- |
| `backend` | `{path, method, headers?, body?, bodyEncoding?}`，访问清单后端路由 |
| `backendUpload` | `{path, file, filename?, scope?, headers?}`，上传 File / Blob |
| `platform` | `{capability, action, payload}`，调用清单授权的平台能力 |
| `activity` | 可信用户输入更新闲置计时，每秒最多一次 |
| `closeWindow` | 请求关闭本窗口 |
| `ready` | 请求宿主初始化上下文 |

格式 1 代理采用 `xyzos:proxy` 消息，见 [代理](proxy.md)。

## 工作区恢复

有状态窗口通过 `workspace.state` 采集当前选择、筛选、布局与可恢复业务草稿，监听 `init.workspaceState` 还原。保存前采用字段白名单，排除凭据、密码、令牌、临时文件与大块服务端结果。

恢复时重新读取当前用户可访问的数据，保留草稿的原修订号。恢复过程只还原浏览和编辑状态。通过 platform 方法调用 `{capability: "workspace.state", action: "get"}` 读取，使用 `action: "save"` 和白名单 payload 保存。保存中、文件未上传或正在输入机密信息时报告不可安全恢复状态，具体生命周期和大小限制按公开的 [工作区协议](https://github.com/xyzphp/desk-store/blob/main/docs/platform/01-capabilities.md) 与目标宿主版本接入。

完整 bridge 合同见 [沙箱与桥接](https://github.com/xyzphp/desk-store/blob/main/docs/develop/04-bridge.md)。

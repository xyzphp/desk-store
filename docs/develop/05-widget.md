# 桌面卡片

声明 `desktop_widget: true` 的应用可在浏览器桌面卡片栏展示实时状态卡片，支持**声明式数据卡片（推荐）**与**自定义 iframe 卡片**两种模式。

> **首选声明式卡片**：数据来源于 JSON 接口时优先配置 `widget` 字段，由系统原生组件渲染，不执行包内脚本、开销极低，且自动适配系统卡片样式与深浅色主题。

## 1. 声明式数据卡片（`widget`）

```json
{
  "desktop_widget": true,
  "widget": {
    "title": "资源配额监控",
    "proxy": "status",
    "path": "/api/usage",
    "refresh_seconds": 300,
    "updated_path": "fetched_at",
    "metrics": [
      { "label": "CPU 使用率", "value_path": "cpu.used_percent" },
      {
        "label": "周期剩余额度",
        "value_path": "quota.used_percent",
        "reset_path": "quota.reset_at",
        "invert": true
      }
    ]
  }
}
```

### 字段参考

| 字段 | 必需 | 规则 |
| --- | --- | --- |
| `title` | 是 | 卡片标题，≤ 64 字符，纯文本渲染 |
| `proxy` | 是 | 已在 `proxies` 和 `permissions` 中声明的代理键名 |
| `path` | 是 | 命中该代理 `GET` 白名单的接口路径 |
| `refresh_seconds` | 否 | 自动刷新间隔，范围 `60–3600` 秒，默认 `900` |
| `updated_path` | 否 | 响应中更新时间字段的点分路径 |
| `metrics` | 是 | 1–4 项进度条指标：`label`、`value_path`（指向 0–100 数值）、可选 `invert: true`（显示 `100 - 值`）与可选 `reset_path` |

所有 `*_path` 仅支持最多 8 段的点分属性名，不支持表达式，并禁止 `__proto__`、`prototype`、`constructor`。

## 2. 多账号切换器（`account_selector`）

当上游接口支持按账号或实例切换指标时，可补充 `account_selector`，卡片顶部自动显示分段切换栏，每位用户独立保存当前选中项：

```json
"account_selector": {
  "path": "/api/accounts",
  "items_path": "accounts",
  "id_path": "id",
  "label_path": "name",
  "default_path": "primary_account_id",
  "query_param": "account_id"
}
```

- `path` 须位于同一代理的 `GET` 白名单内，且该代理须声明 `"pass_query": true`；
- 系统先拉取列表（最多 64 项），再以 `widget.path?{query_param}={选中 ID}` 请求指标；
- 声明后自动生成 `widget.account_selector` 能力标记。

## 3. 自定义 iframe 卡片

仅声明 `"desktop_widget": true` 而省略 `widget` 时，目标系统在卡片容器中加载应用页面，并通过消息同步主题与紧凑态：

```js
const hostOrigin = new URL(document.baseURI).origin;

window.addEventListener('message', (event) => {
  if (event.source !== window.parent || event.origin !== hostOrigin) return;
  const data = event.data || {};
  if (data.type === 'xyzos:widget:theme') {
    document.documentElement.dataset.theme = data.theme; // 'light' | 'dark'
    document.body.classList.toggle('is-compact', Boolean(data.compact));
  }
});
```

### 只读后端数据

格式 2 的包内卡片可在 `backend.routes` 声明 `{ "path": "/widget", "methods": ["GET"], "visibility": "app" }`，商店会生成 `widget.backend_read`。收到 `compact: true` 后可向宿主发送：

```js
window.parent.postMessage({
  __xyzos: 1, id: 'widget-request', method: 'backend',
  args: { path: '/widget', method: 'GET' },
}, hostOrigin);
```

宿主按窗口后端桥的信封返回同一 `id` 的 `result` 或 `error`。校验回复的来源和窗口，响应状态、编码和正文按普通后端桥处理。卡片桥仅接受无查询参数、无正文的 `GET /widget`，逐次检查会话与应用授权。该路由应返回最少的展示数据，账号私有数据使用 `account` 存储。卡片允许用户操作触发的剪贴板写入。

同一桌面的窗口通过后端桥完成成功写入后，该应用的已加载卡片收到 `{ __xyzos: 1, event: 'backend:changed' }`，可再次读取 `GET /widget`。事件只发送失效信号，接收后仍按原桥校验重新获取数据。

### 独立临时值卡片

支持集合视图的宿主可直接读取同一 `GET /widget` 路由的 `cards` 字段，并将每项渲染成独立的系统卡片。

```json
{
  "cards": [
    {
      "id": "sample-entry",
      "title": "示例服务",
      "subtitle": "sample@example.com",
      "detail": "https://example.com",
      "value": "246810",
      "validForMs": 23000,
      "periodMs": 30000
    }
  ]
}
```

- 最多 100 项。`id` 是 1–64 位字母、数字、下划线或连字符，不可重复。
- 标题为 0–100 字，副标题最多 100 字，详情最多 2048 字，值为 1–128 字，所有文字禁止控制字符。标题、副标题和详情的空文字自动省略，空标题使用无标题栏的内容视图。
- `periodMs` 为 1000–300000 的整数毫秒，`validForMs` 为 0–周期之间的有限数值。剩余时间包含网络消耗，过期后停止展示和复制。
- `cards: []` 表示没有要显示的卡片；省略字段保留 iframe 视图。需要兼容旧宿主时，同时保留原 iframe 使用的响应字段。
- 每项使用公共 DesktopCard、ExpiringValue 和 CountdownProgress，具名卡片可独立折叠，所有卡片可排序。无标题栏时通过卡片空白处拖动或聚焦卡片后使用宿主键盘定位。排序标识为 `custom:<app-slug>:<item-id>`，旧应用位置用于首次展开，之后按条目标识恢复。
- 复制旁提供逐项显隐按钮，换值保留选择，遮蔽时仍可主动复制。选择按账号和条目标识保存在当前浏览器，仅存布尔偏好。
- 每应用合并读取，最长 15 秒刷新一次，临近到期提前刷新。显式空集合也定期读取，隐藏页面暂停，重新显示立即刷新，同桌面成功写入触发刷新。失败时清空临时值并允许重试。
- 授权、会话、锁屏和账号归属仍由宿主和后端逐次验证。集合内容仅保存在内存，工作区恢复只保存布局标识。

### iframe 内容高度

具有上述只读后端能力的包内卡片，可在内容尺寸变化后发送以下消息。宿主校验当前 iframe、`Origin: null`、文档已加载及当前授权，仅接受有限数值，向上取整后限制在 64–640px。应用需为超过上限的内容保留滚动。

```js
window.parent.postMessage({ type: 'xyzos:widget:resize', height: 280 }, hostOrigin);
```

可使用 `ResizeObserver` 监听内容容器并仅在高度变化时上报。普通 iframe 卡片继续使用默认高度。

## 4. 显示控制与容错

- 是否在桌面显示卡片由每位用户在外观设置中自主控制；
- 应用停用、卸载、撤权或锁屏后卡片立即清除；
- 刷新失败时声明式卡片保留最近一次有效数据并标注异常状态，支持手动重试。

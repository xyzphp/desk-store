# 入口与公开页

通过 `manifest.json` 的 `surfaces` 字段，格式 2 应用可以统一声明桌面窗口内的页面分级权限、浏览器独立标签页以及对外开放的公开页面（支持服务端渲染 SSR 与标准订阅端点）。

## 1. `surfaces` 字段结构

```json
{
  "surfaces": {
    "home": "/",
    "window": {
      "pages": [
        { "path": "/", "visibility": "app" },
        { "path": "/settings/", "visibility": "permission:config.manage" }
      ]
    },
    "standalone": { "enabled": true },
    "public": {
      "pages": [
        { "path": "/", "visibility": "public" }
      ],
      "alias": "/example",
      "session": "optional"
    }
  }
}
```

| 字段 | 说明 |
| --- | --- |
| `home` | 桌面窗口默认加载的起始路径，省略为 `/` |
| `window.pages` | 按**最长前缀匹配**控制窗口子路径权限；未列出的路径默认沿用 `app` |
| `standalone.enabled` | 设为 `true` 允许在浏览器新标签页通过 `{站点根}/apps/<slug>/...` 打开（仍校验登录态与应用权限） |
| `public.pages` | 公开页面路径前缀集合（`visibility: "public"` 仅允许出现在 `public` 入口） |
| `public.alias` | 建议绑定的简洁站点路径，不能占用系统保留路径，需管理员确认生效 |
| `public.session` | `"none"`（默认，纯匿名）或 `"optional"`（访客已登录时向后端提供脱敏身份，页面仍在沙箱内运行） |

> **安全默认策略**：声明 `surfaces.public` 的应用安装后**公开入口默认关闭**，需由管理员在应用管理中显式开启并核准别名。

## 2. 公开页 SSR 与订阅路由约定

当应用同时声明 `surfaces.public` 与 `backend` 时，目标系统对公开入口请求优先匹配以下 `visibility: "public"` 后端路由（未声明则回落包内静态资源）：

| 访客访问路径 | 优先匹配的后端路由 | 常见用途 |
| --- | --- | --- |
| `{公开根}/` | `GET /public/ssr` | 公开首页服务端渲染 HTML |
| `{公开根}/{subpath}` | `GET /public/ssr/{subpath}` | 详情页、归档或列表页 SSR |
| `{公开根}/rss.xml` | `GET /public/rss.xml` | RSS 订阅源 |
| `{公开根}/feed.xml` | `GET /public/feed.xml` | Feed 订阅源 |
| `{公开根}/sitemap.xml` | `GET /public/sitemap.xml` | 搜索引擎站点地图 |

当 SSR 路由返回 `text/html` 时，目标系统自动注入 `<base>`、只读公开上下文与安全响应头（禁止后端自行下发 `Set-Cookie`、`Content-Security-Policy` 或 `Access-Control-*`）。

## 3. 公开路由的强制隔离边界

1. **存储只读隔离**：`visibility: "public"` 路由与 `public` 入口**仅允许只读访问 `public` 存储**，不能读写 `shared` 或 `account` 存储。业务侧应在发布公开数据时显式写入 `public` 库，撤回时同步清理。
2. **禁止用户态宿主能力**：公开路由无法调用 `api_call`、`ai.complete`、`ai.image`、`files.save` 与 `image.sanitize`；若需输出作者已登记引用的文件，可通过 `files.reference.read` 或 `send_file: "file:<id>"` 在核实业务公开状态后输出。
3. **配置请求限频**：所有公开路由建议显式设置 `rate_limit`（如 `"120/min"` 或 `"60/min"`），保护后端并发资源。次数按访客地址分别计算，全部访客合计不超过它的 20 倍：

```json
{
  "routes": [
    { "path": "/public/ssr", "methods": ["GET", "HEAD"], "visibility": "public", "rate_limit": "120/min" },
    { "path": "/public/ssr/*", "methods": ["GET", "HEAD"], "visibility": "public", "rate_limit": "120/min" },
    { "path": "/public/rss.xml", "methods": ["GET", "HEAD"], "visibility": "public", "rate_limit": "60/min" },
    { "path": "/public/sitemap.xml", "methods": ["GET", "HEAD"], "visibility": "public", "rate_limit": "60/min" }
  ]
}
```

## 4. 在窗口中安全跳转公开页

不要在前端硬编码 `/p/<slug>/` 或假设管理员已绑定别名，应通过平台能力 `ui / openPublicSite` 由宿主解析当前实际生效的地址：

```js
await invoke('platform', {
  capability: 'ui',
  action: 'openPublicSite',
  payload: { path: '/' },
});
```

## 5. 桌面模式入口 `surfaces.desktop`

声明后，菜单栏的模式切换多出一个入口（与“桌面”“待办”并列）。进入后目标系统在工作区最底层铺满视口加载该页面，菜单栏、桌面卡片列、任务栏 / Dock 与窗口都在其上；切走后页面保留但隐藏。

```json
{
  "surfaces": {
    "desktop": {
      "path": "/navigation/",
      "title": "收藏导航",
      "title_en": "Favorites",
      "icon": "compass",
      "state_route": "/desktop/state"
    }
  },
  "platform": { "uses": ["ui", "desktop.prefs", "wallpaper.mirror"] }
}
```

| 字段 | 说明 |
| --- | --- |
| `path` | 包内 HTML 页面或带 `index.html` 的目录 |
| `title` / `title_en` | 模式切换中显示的名称（1–16 字） |
| `icon` | 组件库图标名，可省略 |
| `state_route` | 可选：已声明、非 `public` 的 `GET` 路由，返回 `{ "available": true \| false }`，决定当前账号是否显示该入口；应用内开关变化后调用 `ui.refreshDesktopMode()` |

页面运行约定：

- `init.surface` 为 `desktop`，`init.insets` 与后续 `insets` 事件给出系统界面占用的区域：`{ top, right, bottom, left, workarea, cards }`（CSS 像素）。页面应把内容放在 `workarea` 内，并为右侧卡片列（`cards.width`，窄屏时为底部 `cards.height`）留出空间；卡片列顶部在工作区顶部下方 84px，页面可把这一行用作标题或搜索栏。
- 页面根背景透明；声明 `wallpaper.mirror` 时用镜像壁纸铺满视口作为最底层。
- 右键菜单、弹出层位于页面内，会被系统卡片列与菜单栏盖住，应按 `insets` 留出安全区。需要盖住整个桌面的对话框使用 `ui.openOverlay`。
- `workspaceState` 在本次登录内跨模式切换保留，刷新后不恢复；需要长期保存的界面偏好用 `desktop.prefs`。
- 页面调用 `closeWindow` 等同于切回“桌面”。

## 6. 桌面小组件 `surfaces.widgets`

格式 2 应用可声明 1–4 个包内小组件入口，供用户添加到桌面网格。小组件复用应用授权，不额外授予文件、网络或后端权限；不支持 `gateway_page`。应用仍须声明主界面 `entry`。

```json
{
  "surfaces": {
    "widgets": [{
      "id": "overview",
      "title": "概览",
      "title_en": "Overview",
      "entry": "widget.html",
      "sizes": ["2x1", "2x2"],
      "default_size": "2x2",
      "allow_rail": true,
      "transparent": true
    }]
  }
}
```

| 字段 | 规则 |
| --- | --- |
| `id` | 应用内唯一，1–32 个小写字母、数字、连字符或下划线，首字符为字母或数字 |
| `title` / `title_en` / `description` | 标题必填且最多 24 字；英文标题可选且最多 32 字；说明可选且最多 80 字；均不得有首尾空白或控制字符 |
| `entry` | 指向包内存在的相对 HTML 文件，不得含 `..`、反斜杠、查询或片段 |
| `sizes` | 1–12 个不重复的 `WxH` 网格尺寸，单边范围 1–6 |
| `default_size` | 必须出现在 `sizes` 中 |
| `allow_rail` | 是否允许放入右侧卡片栏，默认 `false` |
| `background_audio` | 默认 `false`。同时声明 `ui` 和 `open_with.types` 中的 `audio/*` 时，可让已固定的卡片与窗口共用一个播放页。使用同一个首页作为音频入口，见[窗口与小组件同步](../develop/04-bridge.md#窗口与小组件同步xyzoswidgetsync) |
| `transparent` | 是否使用透明底色，默认 `true` |

页面以 `sandbox="allow-scripts"` 加载，保持无同源权限。壳传入当前主题、强调色与尺寸，初始尺寸可从查询参数 `size` 读取，变化时接收 `xyzos:widget:size` 消息。应用必须核对父窗口和既有桥接协议；锁屏后页面卸载。清单生成能力标记 `surface.widgets`，安装目标须支持该标记。

小组件应能在没有标题栏的卡片内独立使用。宿主可保留卡片边缘用于拖动、右键用于显示系统菜单。应用内的主要操作应可通过可见控件和键盘完成，不依赖右键或宿主标题栏。

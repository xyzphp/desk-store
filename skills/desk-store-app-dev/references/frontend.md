# 前端与宿主桥接

## 手机窗口

每个页面入口都支持手机，包含主窗口、设置、阅读页、预览及小组件。声明 `width=device-width, initial-scale=1`，保留缩放。按应用窗口可用空间排版。竖屏参考宽度 ≤680px，横屏参考高度 ≤480px 且宽度 ≤960px。小组件按自己的容器尺寸布局。

- 多栏界面复用 `Workspace` 和 `SegmentedControl variant="panes"`。窄屏一次显示一个分区，选择列表项进入内容，始终保留返回列表的入口。切换时保留表单、筛选、滚动位置和连接。旧宿主可用默认分段控件，页面负责布局与可见性。
- 触摸目标建议至少 40px，输入字号 16px。长标题可换行，代码、表格和工具条独立滚动。考虑软键盘、底部安全区和横竖屏切换。触摸操作不可依赖悬停。
- 通用能力先在 Desk UI 封装，同步 API、示例代码、可操作演示和变更记录。用示例数据覆盖列表进入详情、返回、切换分区及草稿保留。验收覆盖 320px、390px、横屏、宽屏、深浅色和键盘。

## 页面与 UI

静态页面把资源放在 `package/`，引用使用相对路径。需要构建时把工程放在 `src/`，提交锁文件，在应用根目录配置下面的构建声明。

```json
{
  "ui": { "toolchain": "node@22", "command": "build", "output": "dist" }
}
```

`command` 是 `src/package.json` 的脚本名，产物取 `src/dist/`。`appcheck` 在构建前按锁文件安装依赖，再合并产物。应用可通过公开 npm 包安装并精确锁定 `@xyzos/desk-ui`、React 与构建工具，根据目标宿主版本选择兼容组件。

目标支持托管 UI 时，格式 2 页面可在 head 声明 `<meta name="xyzos-desk-ui" content="1">`，由宿主注入 React、Desk UI 的导入映射与样式。构建时 external 列表为 `react`、`react-dom`、`react-dom/client`、`react/jsx-runtime`、`@xyzos/desk-ui`。根据宿主支持的加载方式生成入口，实机核对不透明源 iframe 中的模块加载。需要自包含的界面可以输出单一 IIFE 与包内样式，打包时将 `react` 与 `react-dom` 显式 alias 到同一份依赖并在构建脚本中核对 `metafile` 仅存在单个 React 运行时，避免多副本导致 Hooks 异常。

### 优先使用系统外观

有界面的新应用一律使用托管组件库和系统外观，不自己定一套底色、强调色和字体。系统会把主题、强调色和皮肤写进页面，并把窗口背景（内容区渐变）画在应用下面。

- 不给 `html`、`body`、`:root`、`#root`、`#app` 写底色和字体。`appcheck` 发现后会报错，应用不能打包。
- 确实需要底色时写在内部的卡片上，用 `--bg-panel` 等令牌。强调色用 `--accent`，字体用 `--font`。
- 壁纸、公开页面，以及需要自己画面的游戏和播放器可以不用托管组件库。`appcheck` 只给出提示。

没有使用托管组件库的页面，或者桌面模式、浮层和小组件，按 `init` 和 `theme` 事件自己同步外观：
- 除同步 `html[data-theme]` 与 `--accent` 外，同步应用 `theme.appearance` 中的 `cardStyle`（`data-card-style`）、`refraction`（`data-refraction`）、`windowPlatform`/`chrome`（`data-window-platform`、`data-chrome`）以及 `appearance.skin` 中的 `--*` 皮肤令牌（仅写入 `--` 开头且不含 `url(`、`expression` 或控制字符的值，并在切换皮肤时移除旧键）。
- 主框架优先复用 Desk UI 的 `AppLayout`、`NavSidebar`、`Workspace surface="ambient"` 与 `DocumentPane`，自动继承宿主柔光渐变背景与字体，不另起一套平铺底色或自定义按钮样式。
- 行内或窄容器中的 `SegmentedControl` 使用 `variant="settings"` 按内容自适应宽度，避免默认等宽平分导致长选项文字溢出。
- 语言来自 `init.locale` 与 `locale` 事件，传给 `ConfigProvider`。文字至少 12px，按钮提供禁用、加载、错误与键盘焦点反馈。

## 交互与表单设计

面向最终用户的配置和管理界面尽量降低理解门槛，减少技术术语与跨区切换：

- **去技术字段**：避免要求用户手填「排序值（数字）」「URL 标识（Slug）」「站内路径（如 `/items/foo`）」或展示原始文件名 / SEO / Alt 等开发术语。列表排序优先做拖拽排序（配合后端批量排序接口）；URL 标识由后端按名称自动生成并保证唯一；站内跳转改为分组下拉选择（内置页面 / 分类 / 具体条目）；媒体选择器展示友好名称而非存储文件名。
- **分段对照实时预览**：多区块配置页（如站点、主题、门户设置）优先采用「左侧配置卡片 + 右侧对应组件实时预览」逐段并排布局，而非将整页预览塞在另一标签或独立大面板里。每段预览可带未保存提示、桌面/手机视口切换与当前编辑项聚焦联动。
- **字段级双语与平台 AI 一键翻译**：双语内容管理将「中 / EN」切换直接放在每个双语输入框标签右侧，切至外文时在框旁展示源文参考并同步切换该段右侧预览语言；不在前端硬编码外文覆盖，全部双语文案入库可维护。接入平台 `ai.complete` 能力时，可提供单字段与整表一键翻译（复用宿主默认文本模型，应用不接触模型密钥与地址），翻译结果回填草稿由用户确认后再保存。
- **应用内私有媒体预览**：不透明源 iframe 无法直接借 Cookie 访问受保护媒体，通过 `backend` 桥接拉取二进制后转为 `URL.createObjectURL` 缓存展示，并在收到 `lock` 事件或组件卸载时统一调用 `URL.revokeObjectURL` 释放。

## 图标规范

- 图标使用纯矢量 SVG（`width="1024" height="1024" viewBox="0 0 1024 1024"`、满幅圆角 `rx="225"`、文件不超过 64 KiB），遵循宿主统一的高光倒角与层级质感，字母或品牌纹样转成纯几何路径，不依赖系统字体。
- 图标同时出现在桌面、Dock、商店卡片、窗口标题栏（`24px`）乃至公网官网标签页 Favicon（`16px`），必须在浅色与深色背景及小尺寸下都保持完整轮廓。浅色或白色主体四周建议保留深色微边框或清晰外缘，避免在浅色标题栏和白底标签页中边缘“融掉”。
- 带公网站点的应用可直接复用包根目录的 `icon.svg` 作为 `<link rel="icon" type="image/svg+xml" href="icon.svg" />`，保持应用与站点视觉一致。

## 使用帮助

有窗口界面的新应用都要带使用帮助，让第一次打开的人知道先做什么。

1. 在清单的 `platform.uses` 中声明 `ui.window-help`，并设置 `requires.platform`。系统随后在窗口标题栏显示「使用帮助」（`?` 图标），手机上在控制中心显示。**不要在应用侧栏或页脚重复放置「使用引导」按钮**。
2. 监听宿主事件 `help:open`，在当前页面打开 Desk UI 的 `Tour`。事件不带数据，每次点击都从第一步开始。
3. 步骤按当前页面生成：先用一句话说明用途，再依次指向主要操作。目标不可见时略过该步，切换应用内页面或栏目时关闭引导。
4. 中英文文案同步，每步只讲一件事，按钮名与界面一致。引导不代替用户提交、保存或读取凭据。
5. **首次自动弹出必须用 `desktop.prefs` 持久化，严禁用 `workspace.state`**：`workspace.state` 在关闭窗口后即清空，存那里会导致每次打开应用都重复弹出。需要首次自动引导时，在 `platform.uses` 声明 `desktop.prefs`（属静默能力，升级不弹额外权限确认），按账号持久化 `guideSeen: true`：
   - 仅在挂载完成且未锁屏时检查一次（加 `ref` 防锁屏解锁重复触发），延后 650–900ms 等待布局稳定后再弹出；期间若用户手动触发 `help:open` 应取消定时器。
   - **首次自动弹出时即刻写入 `guideSeen: true`，关闭回调中也再写一次**，防止用户直接关闭窗口未点「跳过/完成」导致下次重复弹出。
   - `desktop.prefs` 调用失败或不可用（如独立标签页模式）时静默跳过自动弹出，避免陷入重复弹窗；用户随时仍可通过标题栏 `?` 重看。

```jsx
const GUIDE_SEEN_KEY = 'guideSeen';
const [tourSteps, setTourSteps] = useState(null);
const checkedRef = useRef(false);
const manualRef = useRef(false);

useEffect(() => onHostEvent('help:open', () => {
  manualRef.current = true;
  setTourSteps(buildSteps());
}), []);

useEffect(() => {
  if (!ready || locked || checkedRef.current) return;
  checkedRef.current = true;
  let cancelled = false;
  let timer = 0;
  platformCall('desktop.prefs', 'get')
    .then((prefs) => {
      if (cancelled || manualRef.current || prefs?.[GUIDE_SEEN_KEY] === true) return;
      timer = window.setTimeout(() => {
        if (cancelled || manualRef.current) return;
        setTourSteps(buildSteps());
        void updateAppPrefs({ [GUIDE_SEEN_KEY]: true }).catch(() => undefined);
      }, 650);
    })
    .catch(() => undefined);
  return () => {
    cancelled = true;
    window.clearTimeout(timer);
  };
}, [ready, locked]);

// 切换应用内页面/栏目时关闭旧引导
useEffect(() => { setTourSteps(null); }, [section]);

{tourSteps && (
  <Tour
    open
    steps={tourSteps}
    onClose={() => {
      setTourSteps(null);
      void updateAppPrefs({ [GUIDE_SEEN_KEY]: true }).catch(() => undefined);
    }}
  />
)}
```

`onHostEvent` 是应用自己的桥接监听函数，需要按下文校验消息来源；`updateAppPrefs` 应串行先读后合并写回，避免并发覆盖其他应用偏好键。旧宿主不认识 `ui.window-help` 时会在安装前提示缺少能力。功能变化后同步更新步骤和 CHANGELOG。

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

## 工作区恢复与应用偏好

两类持久化能力职责不同，不可混用：

- **`workspace.state`（窗口级草稿恢复）**：用于有状态窗口采集当前选择、筛选、布局与未保存业务草稿，监听 `init.workspaceState` 还原，**窗口关闭后即清除**。保存前采用字段白名单，排除凭据、密码、令牌、临时文件与大块服务端结果；恢复时先重新读取当前用户可访问的数据并保留草稿的原修订号，只还原浏览和编辑状态。通过 platform 方法调用 `{capability: "workspace.state", action: "get"}` 读取，`action: "save"` 保存。
- **`desktop.prefs`（账号级持久偏好）**：按账号和 `appId` 持久保存在宿主偏好中（单应用上限 16 KiB），**跨关闭窗口、刷新页面与版本升级保留**。适合保存「首次新手引导已看过」「默认预览视口」「展开收起状态」等轻量界面偏好；同样不可存放密码、密钥或私密正文。读写调用 `{capability: "desktop.prefs", action: "get"}` 与 `action: "set"`，局部更新时应串行读取合并后写回。

保存中、文件未上传或正在输入机密信息时报告不可安全恢复状态，具体生命周期和大小限制按公开的 [工作区协议](https://github.com/xyzphp/desk-store/blob/main/docs/platform/01-capabilities.md) 与目标宿主版本接入。

完整 bridge 合同见 [沙箱与桥接](https://github.com/xyzphp/desk-store/blob/main/docs/develop/04-bridge.md)。

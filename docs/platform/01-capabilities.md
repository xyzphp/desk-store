# 能力总览

平台接口 v1 定义了格式 2 应用与目标系统交互的标准输出能力。应用在 `manifest.json` 的 `platform.uses` 中按最小权限声明所需能力，或在 `platform.provides` 中注册声明式扩展点；未声明的能力调用会被宿主直接拒绝。

完整底层合同见 [平台接口 v1 规范](../spec/04-platform-v1.md)。

```json
{
  "requires": { "platform": 1 },
  "platform": {
    "uses": ["identity", "ui", "notify", "workspace.state"],
    "provides": {
      "settings": { "fields": [] }
    }
  }
}
```

## 1. 能力分类地图

| 能力域 | 能力名（`platform.uses`） | 调用端 | 详细文档 |
| --- | --- | --- | --- |
| **身份与组织** | `identity`、`directory.pick` | 前端 / 后端（`identity`） | 本页第 2 节 |
| **系统交互与状态** | `ui`、`ui.window-help`、`notify`、`workspace.state` | 前端 / 后端（`notify`） | 本页第 3 节 |
| **应用内设置** | `app.setup` | 前端 | [平台接口合同](../spec/04-platform-v1.md#应用内完成设置) |
| **定时** | `schedules` | 前端（执行时调用后端） | 本页第 3 节、[平台接口合同](../spec/04-platform-v1.md#定时) |
| **个人邮箱** | `mail` | 仅 `mail-client` 窗口 | [个人邮箱合同](../spec/04-platform-v1.md#个人邮箱) |
| **站点应用协作** | `site.service` | 后端 | [后端接口](../spec/02-backend.md#35-http_fetchproxy_fetchapi_call-与-platform_call-载荷协议) |
| **文件与媒体** | `files.pick`、`files.save`、`files.reference`、`image.sanitize` | 前端 / 后端 | [文件与媒体](02-files-and-media.md) |
| **托管 AI** | `ai.complete`、`ai.image`（附带 `ai.models` 查询） | 前端 / 后端（仅补全） | [AI 接口](03-ai-and-models.md) |
| **声明式扩展点** | `provides.settings`、`provides.open_with`、`provides.builtin_import` | 宿主管理面集成 | [扩展点规范](04-extensions.md) |
| **AI 工具与技能** | 顶层 `mcp` 与 `skills` 字段 | 宿主 AI 助手 | [MCP 与技能](05-mcp-and-skills.md) |
| **多端与公开入口** | 顶层 `surfaces` 字段 | 窗口 / 独立页 / 公开页 | [入口与公开页](06-surfaces-and-public.md) |
| **SSH 终端** | `terminal.ssh`、`terminal.host-key`、`terminal.commands`、`terminal.password-commands`、`terminal.sharing`、`terminal.files` | 指定应用窗口，支持用户共享、加密密码常用项、SFTP 文件传输与只读文本预览 | [SSH 终端](../../apps/ssh-terminal/README.md) |

> **兼容性自动标记**：清单中声明的每一项都会自动生成 `uses.<能力名>` 或 `provides.<扩展点>` 能力标记；目标系统仅实现其中一部分时，安装前会自动提示缺少的能力。

## 2. 身份与成员选择

### `identity`：读取当前调用者脱敏身份

- **前端调用**：`method: "platform"`, `{ capability: "identity", action: "me" }`；
- **后端调用**：`appkit.IdentityMe()`（仅已认证入口可用）；
- **返回结构**：`{ id, displayName, avatarUrl? }`。为保护隐私，不返回登录用户名、邮箱或手机号。

### `directory.pick`：系统选人弹窗

- **前端调用**：`{ capability: "directory.pick", action: "pick", payload: { multiple?: boolean } }`；
- **返回结构**：选中成员数组 `[{ id, displayName }]`，用户取消时返回 `null`；
- **选择体验**：宿主默认展示符合条件成员的第一页，每页 20 人，可翻页或按姓名、账号搜索，跨页与搜索保留本次选择；
- **隔离边界**：应用无法主动枚举系统全量用户，且选人弹窗仅展示已获授本应用的成员。

## 3. 界面交互、通知与工作区恢复

### `ui`：原生提示、对话框与跨应用导航

| `action` | `payload` | 说明 |
| --- | --- | --- |
| `toast` | `{ title, message?, type?: "info" \| "success" \| "error" }` | 弹出系统统一轻提示条 |
| `alert` / `confirm` | `{ title, message?, okText?, cancelText?, danger? }` | 弹出系统确认框，`confirm` 返回布尔值 |
| `openApp` | `{ id, params? }` | 打开当前用户有权使用的其他应用（`params.openWith` 会被剥离） |
| `openPublicSite` | `{ path? }` | 在新标签页打开本应用已启用的公开入口（`path` 仅允许站内相对路径） |
| `resolveLink` / `openLink` | `{ uri }` | 解析或打开 `xyzos://app/{slug}/{path}` 跨应用深链 |
| `getDesktopWidget` | 无 | 桌面窗口读取本应用的卡片显示偏好，返回 `{ visible }` |
| `setDesktopWidget` | `{ visible: boolean }` | 桌面窗口设置本应用的卡片显示偏好并返回 `{ visible }`，与外观设置共用当前账号的偏好；开启时展开桌面卡片栏 |
| `openUrl` | `{ url, target?: "tab" \| "self" }` | 在浏览器新标签页（默认）或当前标签页打开外部 `http(s)` 网址；沙箱页面自身弹出的窗口会继承沙箱，外部网站应改用它打开。每个页面 10 秒内最多 10 次 |
| `openOverlay` | `{ path, params?, label? }` | 在浏览器顶层打开本应用的全视口浮层页，返回浮层 `id`；用于需要盖住整个桌面的编辑框、导入框与内嵌预览（见下文） |
| `closeOverlay` | `{ result? }` | 仅浮层页可调用：关闭自身，`result`（≤ 64 KB JSON）经 `overlay:closed` 事件交给发起页面 |
| `refreshDesktopMode` | 无 | 让目标系统重新读取 `surfaces.desktop.state_route`，更新桌面模式入口的显示 |

卡片显示方法要求清单声明 `desktop_widget: true` 和 `platform.uses: ["ui"]`。宿主绑定当前存活窗口和应用，检查会话、锁屏和授权。SDK 对应 `XYZOSSDK.platform.ui.getDesktopWidget()` / `setDesktopWidget(visible)`。外观设置变化时窗口收到 `desktop-widget:changed` 事件及本应用的 `{ visible }`。独立页和紧凑卡片缺少桌面窗口环境时调用失败。

桌面窗口初始上下文的 `theme.windowPlatform` 和后续 `theme` 事件提供当前标题栏风格（`windows` 或 `macos`）。应用使用托管组件库时，可将其传给 `Modal.titlebarPlatform`，对话框随宿主外观设置更新。

`theme.appearance` 是桌面外观快照：`{ theme, accent, cardStyle, refraction?, chrome, dockAlign, skin }`。可选布尔值 `refraction` 为 `true` 时，桌面正在使用液态玻璃，此时浅色主题的 `cardStyle` 仍是 `frosted`；缺省或为 `false` 时使用 `cardStyle`。`cardStyle` 为当前玻璃材质（`frosted` / `liquid` / `clear`），`chrome` 为任务栏风格，`skin` 是皮肤白名单与系统壁纸蒙版令牌（总计 ≤ 16 KB）。页面在初始化与每次 `theme` 事件时把这些值写到自己的根元素，并清理已移除的变量，即可与桌面卡片、菜单栏保持同一套配色、圆角与玻璃效果。壁纸镜像直接使用系统下发的 `--ds-wallpaper-scrim-color`、`--ds-wallpaper-scrim` 与 `--ds-wallpaper-contrast-scrim`，强度由用户在系统外观中设置，应用无需为数值变化重新发版。

**顶层浮层**：`openOverlay` 打开的页面铺满浏览器视口、背景透明，位于菜单栏、任务栏与全部窗口之上；目标系统不绘制遮罩，页面里组件库 `Modal` 的遮罩层本身铺满视口，效果与系统对话框一致。浮层页 `init.surface` 为 `overlay`，`init.params` 为传入的 `params`；页面根背景须保持透明。每个发起页面同时最多一个浮层；会话变化、锁屏或发起页面关闭时浮层随之关闭（不回传结果）。

### `ui.window-help`：使用帮助

声明后，系统在本应用窗口的标题栏显示「使用帮助」，手机上在控制中心显示。用户点击时，窗口收到不带数据的 `help:open` 事件，由应用打开自己的分步引导。有窗口界面的新应用都应提供，写法见[使用帮助](../../skills/desk-store-app-dev/references/frontend.md#使用帮助)。

### `desktop.prefs`：桌面偏好

`{ capability: "desktop.prefs", action: "get" }` 读取、`action: "set"`（`payload` 为 JSON 对象，≤ 16 KB）整体替换本应用在当前账号桌面偏好中的一小段设置，适合“常用项排序、折叠状态”等跟随桌面外观同步的界面偏好。不要保存业务数据或密钥。

### `wallpaper.mirror`：壁纸镜像

只能与 `surfaces.desktop` 一起声明。桌面模式页会收到 `wallpaper` 事件：`{ name, motion, image?, media?, assets?, slideshow? }`——内置壁纸只给 `name`；用户上传的底图以 `image`（Blob）给出；商店壁纸给出 `media` 描述与 `assets`（`{ 资源路径: Blob }`）。页面用组件库 `Wallpaper` 渲染同一张壁纸作为最底层，页面内的 `backdrop-filter` 因而与桌面玻璃效果一致。`motion` 为 `false` 时（页面隐藏或用户关闭动态壁纸）应停止动画。

### `wallpaper.control`：自作用域壁纸控制

只能与 `platform.provides.wallpaper` 一起声明，供壁纸应用在桌面小组件或窗口中直接调整**自身**壁纸参数（不暴露其他应用或无关系统设置）：

- `get`：读取本应用壁纸启用状态、场景、雨滴/水族馆参数或每日轮换与历史缩略图（需鉴权图片由宿主以 `Blob` 返回）；
- `activate`：将本应用设为当前桌面壁纸（需调用者具备系统外观设置权限）；
- `update`：保存场景、动态水滴、水族馆运行模式/鱼群/气泡或轮换策略；
- `next` / `selectHistory`：轮换壁纸一键换图或选用最近历史图片；
- `openSettings`：直达本应用在「系统设置 → 外观设置」中的完整配置页。

当桌面壁纸启用状态或本应用壁纸参数在别处变化时，宿主会下发 `wallpaper:control` 事件通知刷新。

### `notify`：站内通知

- **前端调用**：`{ capability: "notify", action: "send", payload: { title, body? } }`，仅发给**调用者本人**；
- **后端调用**：`appkit.NotifySend(title, body, userID)`，存在调用者时 `userID` 可省，无调用者（如定时任务）时必填；目标账号必须正常且已获授本应用；
- **字段约束**：标题 1–100 字，正文 ≤ 500 字，受系统频率限制。

### `site.service`：站点应用协作

仅后端模块可用。访客入口可按双方配置调用同一站点中的只读目录或受控写入服务。访客入口、定时任务或已登录窗口的非公开 POST 可通过 `target` 指定后台调用的目标应用。两端声明相同的 `site_key`。例如 `demo-source` 在 `task_send` 填写 `demo-receiver:sync-v1`，`demo-receiver` 在 `task_accept` 填写 `demo-source:sync-v1`。多项用逗号分隔。接收端须检查 `entry=task`、`x-site-id`、`x-site-key` 和 `x-site-caller`。宿主只允许一跳，接收方按调用方提供的正文独立核验业务范围。

### `app.setup`：应用内完成设置

安装后需要填写配置的应用，可以在自己的窗口里带用户完成设置，应用管理中的原始配置项默认收起：

- **读取**：`{ capability: "app.setup", action: "get" }` 返回 `{ editable, sites, items }`，保密项只返回是否已设置；
- **保存**：`{ capability: "app.setup", action: "save", payload: { values } }` 写入清单 `backend.config` 声明的配置，需要应用管理权限；
- **选择网站**：`{ capability: "app.setup", action: "site", payload: { key, name } }` 由宿主窗口列出或登记网站，应用只得到选中的一个。

首次打开时检查 `editable` 和未设置的必填项，给出最少的步骤和合理的默认值。能自动生成的内容不要让用户填写。

### `schedules`：让成员设置定时

需要按成员选的时间做事的应用，不要自己写定时器，也不要让页面常开。在清单声明能做什么，时间交给系统：

```json
{
  "platform": { "uses": ["schedules", "notify"] },
  "backend": {
    "routes": [{ "path": "/jobs/check-due", "methods": ["POST"], "visibility": "app" }],
    "schedule_actions": [
      { "name": "check-due", "title": "检查即将到期的记录", "title_en": "Check for records about to expire", "route": "/jobs/check-due", "repeatable": true }
    ]
  }
}
```

页面请系统打开设置窗口，成员确认后返回任务：

```js
const { schedules } = XYZOSSDK.platform;
const { available, tasks } = await schedules.list();
if (available && !tasks.length) {
  const task = await schedules.create({ action: 'check-due', rule: { type: 'daily', time: '09:00' } });
  if (task) showTime(task.when, task.nextAt); // 取消时为 null
}
```

后端处理到点的调用，`c.User()` 就是设置任务的成员。解析请求用单独的包 `github.com/xyzphp/desk-store/sdk/appkit/schedules`：

```go
r.HandleSchedule("/jobs/check-due", func(c *appkit.Context) {
	event, err := schedules.Parse(c)
	if err != nil || c.User() == nil {
		c.Error(http.StatusBadRequest, "请求格式无效")
		return
	}
	today, _, _ := strings.Cut(event.LocalTime, "T")
	count, err := remindDue(today) // 读取该成员的数据，用 appkit.NotifySend 通知
	if err != nil {
		c.Error(http.StatusInternalServerError, "检查失败")
		return
	}
	c.JSON(http.StatusOK, map[string]any{"summary": fmt.Sprintf("已提醒 %d 项", count)})
})
```

- `available` 为 `false` 时隐藏入口。成员可能在系统设置里改过任务，窗口重新获得焦点时重新读取。
- 关掉页面和浏览器后仍会执行，执行结果、失败重试和通知由系统处理，应用不用另外保存时间。
- 动作可以安全地重复执行时才声明 `repeatable`。做法是先记下处理到哪里，再次执行时跳过已完成的部分。
- 时间固定、与成员无关的维护任务仍用 `backend.schedules`。

完整示例见 [AI 订阅账单](../../apps/ai-subscriptions/README.md#到期提醒)，字段和限制见[平台接口合同](../spec/04-platform-v1.md#定时)与[后端合同](../spec/02-backend.md#成员设置的定时schedule_actions)。

### `mail` 个人邮箱

每个登录账号在系统窗口中配置自己的邮箱。应用可请求连接设置、查看邮箱摘要、同步邮件、读取正文、切换标记和发送纯文本。凭据由宿主验证并加密保存。接口参数及权限见[个人邮箱合同](../spec/04-platform-v1.md#个人邮箱)。

### `workspace.state`：刷新状态恢复

因沙箱禁用了 `localStorage`，有状态界面应通过 `workspace.state` 保存筛选条件、选中项与未提交草稿：

- **读取**：页面加载时随 `init` 事件的 `workspaceState` 下发，也可调用 `{ capability: "workspace.state", action: "get" }`；
- **保存**：调用 `{ capability: "workspace.state", action: "save", payload: <可 JSON 序列化对象> }`，按账号与窗口独立存储在服务端；
- **安全约束**：仅存放界面恢复字段，**严禁保存密码、密钥或令牌**，且恢复时不得自动提交发布或重放删除动作。

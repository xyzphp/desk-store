# 平台接口 v1（草案）

格式 2 应用的界面页面与目标系统交互的合同：消息协议、平台能力、声明式扩展点与托管组件库。清单字段（`platform.uses`、`platform.provides`）见[应用包格式 2](01-package-v2.md#6-platform平台能力与扩展点)；目标系统只实现其中一部分时，商店按能力标记显示“当前系统不支持”。示例应用见 [`apps/markdown-reader`](../../apps/markdown-reader/)。

需要后端的能力与扩展点（`tasks`、`realtime`、`lifecycle`、`search` 等）由[后端模块](02-backend.md)的宿主函数提供，不在本文范围。

## 1. 消息协议

页面运行在不透明源沙箱中，经 `window.parent.postMessage` 与桌面壳通信。目标源取页面基址的源：`new URL(document.baseURI).origin`；收到消息时同样校验 `event.source === window.parent` 与 `event.origin`。

| 方向 | 消息 |
| --- | --- |
| 页面 → 壳 | `{ __xyzos: 1, id, method, args }`；`id` 为页面内唯一的字符串（≤ 128 个字符）或安全整数 |
| 壳 → 页面（回复） | `{ __xyzos: 1, id, result }` 或 `{ __xyzos: 1, id, error }`（`error` 为可显示的文字） |
| 壳 → 页面（事件） | `{ __xyzos: 1, event, data }` |

同一窗口最多 8 个请求同时进行，重复的 `id` 被忽略。页面卸载、会话变化或锁屏时，未完成的请求不再回复。

### 事件

| 事件 | `data` |
| --- | --- |
| `init` | 每次页面加载完成时发送：`{ windowId, appId, params, theme, workspaceState, permissions, locale, surface, insets? }`。`theme` 为 `{ mode, theme, accent, wallpaper, windowPlatform, appearance }`（`theme` 是 `light` / `dark`，`appearance` 见下文），`permissions` 是当前账号拥有的应用内权限名，`locale` 为 BCP 47 语言标签，`surface` 为 `window` / `desktop` / `overlay` / `standalone` / `public`，`insets` 只在 `desktop` 入口提供 |
| `theme` | 主题或外观变化，结构同 `init.theme`；页面应写入 `<html data-theme>` 与 `--accent`，并按 `appearance` 写入根属性与变量（托管组件库的 `HostAppearanceRoot` 会自动处理） |
| `insets` | 仅 `desktop` 入口：系统界面占用的区域变化，`{ top, right, bottom, left, workarea: { x, y, width, height }, cards: { width, height, railHeight } }`（CSS 像素，相对页面视口）。页面据此布局，避免内容落在系统界面下方 |
| `wallpaper` | 仅声明 `wallpaper.mirror` 的 `desktop` 入口：当前壁纸 `{ name, motion, image?, media?, assets?, slideshow? }`：内置壁纸只有 `name`，上传底图为 `image`（Blob），商店壁纸为 `media` 与 `assets`（`{ 资源路径: Blob }`）；`motion` 为 `false` 时页面应停止动画（页面隐藏或用户关闭动态壁纸）；壁纸、主题或轮播变化时重发 |
| `wallpaper:control` | 仅声明 `wallpaper.control` 的窗口或小组件入口：本应用壁纸启用状态或设置发生变化时下发 `{ appId }`，页面据此刷新展示 |
| `overlay:closed` | 本页面用 `ui.openOverlay` 打开的浮层关闭，`{ id, result }` |
| `locale` | 界面语言变化 |
| `help:open` | 声明 `ui.window-help` 的应用窗口收到此事件后，可在当前页打开使用引导。事件由宿主向目标窗口下发。 |
| `app:params:{appId}` | 窗口已打开时再次以启动参数打开本应用，`data` 为新的 `params` |

`permissions` 只供界面显示判断；目标系统对页面、接口与能力按同一授权独立检查。

`appearance` 让页面与桌面使用同一套组件库外观：`{ theme, accent, cardStyle, refraction?, chrome, dockAlign, skin }`。可选布尔值 `refraction` 为 `true` 时，桌面正在使用液态玻璃，此时浅色主题的 `cardStyle` 仍是 `frosted`；缺省或为 `false` 时使用 `cardStyle`。`cardStyle` 为 `frosted` / `liquid` / `clear`（玻璃材质），`chrome` 为 `macos` / `windows`，`dockAlign` 为 `center` / `left`，`skin` 是当前皮肤与系统外观输出的 CSS 自定义属性（目标系统按白名单过滤，只含 `--` 开头的设计令牌，值不含 `url(`、`expression` 与控制字符，合计 ≤ 16 KB）。系统壁纸蒙版使用 `--ds-wallpaper-scrim-color`、`--ds-wallpaper-scrim` 与 `--ds-wallpaper-contrast-scrim`。页面在初始化和每次 `theme` 事件时写入这些变量，并清理快照中已移除的变量，即可实时跟随宿主强度；采用相同令牌的旧组件库可直接使用下发值。蒙版默认浅色 10%、暗色透明，范围由宿主校验为 0–100%。减少透明度、增加对比度、强制颜色与减少动效是浏览器媒体查询，在沙箱页面中自动生效。

当前账号在桌面选择的字体不经 `appearance` 下发。目标系统在登录后打开的包内页面里写入 `--font` 和所需的 `@font-face`，更换字体时自动更新，页面不用处理事件。页面写 `font-family: var(--font, system-ui, sans-serif)` 即可跟随，使用托管组件库的页面已经这样写。没有选择字体时不写入 `--font`，由页面的备用值决定。带 `style-src` 或 `font-src` 限制的页面需要允许同源样式、内联样式和同源字体。分享给访客的公开页面不包含账号字体。

### 方法

| `method` | `args` | 说明 |
| --- | --- | --- |
| `platform` | `{ capability, action, payload }` | 调用平台能力，见第 2 节；`capability` 须在 `platform.uses` 中声明（扩展点自带的能力按 `platform.provides`） |
| `backend` | `{ path, method?, headers?, body?, bodyEncoding? }` | 调用本应用在 `backend.routes` 声明的后端路由；`path` 须以 `/` 开头（可带查询串），`method` 为 `GET HEAD POST PUT PATCH DELETE`（默认 `GET`），`bodyEncoding` 为 `utf8`（默认）或 `base64`（上限 1 MB）。返回 `{ ok, status, headers, body, encoding }`（`encoding` 为 `text` 或 `base64`） |
| `backendUpload` | `{ path, file, filename?, scope?, headers? }` | 经目标系统直传大文件到指定 `POST` 后端路由（`file` 为 `File` 或 `Blob`，上限 50 MB 且受应用文件配额约束；`scope` 为 `shared` / `public` / `account`）；目标系统落盘后将临时路径与摘要交给模块，返回结构同 `backend` |
| `activity` | — | 用户正在操作页面，用于闲置锁屏计时；每秒最多一次 |
| `closeWindow` | — | 关闭当前窗口 |

## 2. 平台能力

| 能力 / 动作 | `payload` | `result` |
| --- | --- | --- |
| `identity` / `me` | — | `{ id, displayName, avatarUrl? }`；不含用户名、邮箱、手机号 |
| `notify` / `send` | `{ title, body? }` | 以应用名义给**调用者本人**发站内通知；标题 1–100 个字符、正文 ≤ 500 个字符；目标系统可限制频率 |
| `mail` | 见[个人邮箱](#个人邮箱) | 仅 `mail-client` 窗口可管理本人邮箱、读取邮件、更新标记及发信 |
| `directory.pick` / `pick` | `{ multiple? }` | 系统选人窗口默认展示第一页，每页 20 人，可翻页或按姓名、账号搜索，跨页保留选择。返回选中成员 `[{ id, displayName }]`，取消为 `null`；只能选到已启用且能使用本应用的成员。分页浏览和搜索由宿主完成，应用只接收确认的选择 |
| `files.pick` / `pick` | — | 系统文件选择窗口，返回 `{ fileId, name, mediaType, size, url, expiresAt }`，取消为 `null` |
| `files.reference` / `add`、`remove`、`list` | `add`/`remove`: `{ fileId, refKey? }` | 登记、解除或查询应用对已选管理文件的引用；被引用文件禁止回收或删除，应用卸载时自动释放 |
| `files.save` / `save` | `{ name, file? \| dataBase64?, refKey? }` | 把新文件保存到**调用者本人**的文件管理根目录（需调用者有文件管理权限，≤ 20 MB；规则同文件管理上传：PNG / JPEG 校验并重新编码、配额、默认存储位置），同名时自动改为 `名称 (2).ext`；SDK 接受 `Blob` / `File` 并自动转成 Base64。返回 `{ fileId, name, mediaType, size, width?, height?, refKey? }`；`refKey` 非空且声明了 `files.reference` 时同时登记引用 |
| `image.sanitize` / `sanitize` | `{ fileId?, dataBase64?, format?, quality?, destPath? }` | 仅接受 PNG / JPEG 并重新编码清洗；传 `destPath` 时写入应用 `/data/...` 存储并返回 `{ path, mediaType, width, height, size, sha256 }`，否则返回 `dataBase64` |
| `ai.models` / `list` | — | 声明了 `ai.complete` 或 `ai.image` 任一项即可调用，按当前账号权限返回脱敏可用模型 `{ models: [{ id, name, imageEnabled }], defaultModelId, textEnabled, imageEnabled }`（不含供应商地址、密钥或未授权模型） |
| `ai.complete` / `complete` | `{ modelId?, system?, messages: [{ role, content }], maxOutput?, responseFormat? }` | 用目标系统的指定或默认文本模型补全文本（省略 `modelId` 时按当前账号可用范围优先走默认模型，指定无权模型返回 403），返回 `{ text, model, usage: { inputTokens, outputTokens } }`；`role` 只能是 `user` / `assistant` 且最后一条为 `user`，最多 40 条、合计 ≤ 100000 字，`system` ≤ 8000 字，`responseFormat` 为 `text` / `json`；应用拿不到模型地址与密钥，按应用每日计量，超出管理员设定的上限返回 429，上限为 0 时返回 403 |
| `ai.image` / `generate` | `{ modelId?, prompt, size?, quality?, destPath? }` | 生成一张 PNG：支持可选 `modelId`（校验当前账号权限与生图规则，缺省优先默认生图模型）；`prompt` ≤ 4000 字，`size` 为 `auto` 或 `宽x高` 比例（1:3–3:1），`quality` 为 `auto` / `low` / `medium` / `high`；传 `destPath` 时写入应用 `/data/...` 存储并返回 `{ path, mediaType, width, height, size }`，否则返回 `dataBase64`；需目标系统已开启生图，计量与限额同上 |
| `ui` / `toast` | `{ title, message?, type? }` | 系统通知条，`type` 为 `info` / `success` / `error` |
| `ui` / `alert`、`confirm` | `{ title, message?, okText?, cancelText?, danger? }` | 系统对话框；`confirm` 返回布尔值 |
| `ui` / `openApp` | `{ id, params? }` | 打开用户能使用的其他应用；`params.openWith` 会被去掉 |
| `ui` / `openPublicSite` | `{ path? }` | 在新标签页打开本应用的公开页（需声明 `surfaces.public` 且管理员已开启公开入口）；`path` 是公开页内的相对路径，不能含协议、主机或 `..` |
| `ui` / `getDesktopWidget`、`setDesktopWidget` | 设置时传 `{ visible: boolean }` | 返回 `{ visible }`；桌面存活窗口读写本应用的卡片个人显示偏好，与外观设置同步，开启时展开卡片栏。要求 `desktop_widget: true`，逐次检查会话及应用权限；缺少桌面窗口环境时拒绝。偏好变化时 `desktop-widget:changed` 下发本应用的 `{ visible }` |
| `ui` / `resolveLink`、`openLink` | `{ uri }` | 解析或打开 `xyzos://app/{slug}/{path}` 跨应用深链（在桌面打开窗口，在独立页跳转对应独立地址） |
| `ui` / `openUrl` | `{ url, target }` | 打开外部网址：`target` 为 `tab`（新标签页，`noopener noreferrer`）或 `self`（当前标签页离开桌面）。只接受 `http:` / `https:`，不能含用户名密码与控制字符，≤ 2048 字节；目标系统可限制频率。沙箱页面直接 `window.open` 打开的页面仍处于沙箱中，打开外部网站应使用本方法 |
| `ui` / `openOverlay` | `{ path, params?, label? }` | 在浏览器顶层打开本应用的全视口浮层页（`path` 为包内 HTML 页面）；目标系统只提供一个透明背景、位于最顶层的页面容器，不绘制遮罩，遮罩由页面内组件库 `Modal` 自身绘制（页面根背景须保持透明，`color-scheme` 与 `init.theme.theme` 一致）；返回浮层 `id`。浮层页的 `init.surface` 为 `overlay`、`init.params` 为传入的 `params`；同一窗口同时最多一个浮层，会话变化、锁屏或发起页面关闭时浮层随之关闭 |
| `ui` / `closeOverlay` | `{ result? }` | 仅浮层页可调用：关闭自身，`result`（可 JSON 序列化，≤ 64 KB）经 `overlay:closed` 事件交给发起页面 |
| `ui` / `refreshDesktopMode` | — | 让目标系统重新调用 `surfaces.desktop.state_route`，更新本应用桌面模式的可见性（例如用户在窗口中切换了开关） |
| `desktop.prefs` / `get`、`set` | `set` 传可 JSON 序列化的对象（≤ 16 KB） | 本应用按账号保存在**当前浏览器**的偏好（与桌面外观偏好同一存储），换浏览器不会同步；`get` 未设置时返回 `{}` |
| `wallpaper.control` / `get`、`activate`、`update`、`next`、`selectHistory`、`openSettings` | 仅限声明了 `platform.provides.wallpaper` 的窗口或小组件入口；`get` 支持 `{ includeHistory?, includeImages? }`，`update` 仅接受本壁纸类型允许的参数（如 `scene`、`rainEnabled`、`rainDensity`、`aquarium`、`aquariumMode`、`motion`、`mode`），`selectHistory` 传 `{ imageId }` | 严格限定读写**调用者自身**的壁纸状态、切换启用自己、换图/选历史或打开本应用的系统外观设置页；需会话鉴权的动态/历史图片由宿主以 `Blob` 返回，不暴露带 Cookie 的内部接口地址 |
| `workspace.state` / `get`、`save` | `save` 传可 JSON 序列化的状态 | 窗口刷新后恢复的状态，按账号与窗口保存，目标系统可限制大小 |
| `settings` / `get` | — | 应用设置的当前值（见 3.1），只需声明扩展点 `settings` |
| `terminal.ssh` / `list`、`save`、`delete`、`open`、`input`、`poll`、`close`、`run` | 连接、会话或命令标识，具体字段由宿主的接口文档给出 | 为 `ssh-terminal` 窗口预留。宿主逐次检查会话、连接权限和目标地址，并校验主机密钥指纹。宿主可额外限制目标网段。其他应用不得声明该能力。 |
| `terminal.ssh` / `probe`、`trust` | `{id, revision}`，确认时另带 `fingerprint` | 需要清单同时声明 `terminal.host-key`。仅所有者可读取或确认未信任目标的主机密钥。确认时重新读取并匹配后保存，每次正式连接继续校验。 |
| `terminal.ssh` / `commands` | `{id, revision, before, commands}` | 需要清单同时声明 `terminal.commands`。所有者按连接修订与旧列表更新保存的命令，保留交互会话，返回 `{commands}`。 |
| `terminal.ssh` / `commands`、`input`（密码常用项） | 新建项 `{name, kind: 'password', password}`；已有项另带 `id`，留空密码保留。填入使用 `{sessionId, commandId, commandRevision}` | 同时声明 `terminal.commands` 和 `terminal.password-commands`。密码最多 2048 字节，排除控制字符与换行。仅所有者维护，授权接收方可使用。宿主加密保存，响应只返回名称、`command: ''`、类型、编号、`hasPassword` 和 `passwordRevision`，`before` 使用原响应列表。填入时宿主复核当前会话及连接授权并解密写入，返回状态，不附加换行；禁止混传 data 或尺寸。过期密码修订返回 409。 |
| `terminal.ssh` / `save`（指定用户共享） | 连接字段及 `shareScope: 'private'/'users'/'all'`、`sharedUserIds: number[]` | 需声明 `terminal.sharing`。`users` 需 1–100 个不重复的其他启用账号，具有本应用直接或角色授权，其他范围传空名单。选人复用 `directory.pick`。保存时由宿主复核资格，并在同一事务更新连接与授权关系。接收方只获得连接权，维护、删除、信任主机及修改常用命令均限定所有者。 |
| `support` / `request` | `{ method, path, query?, body? }`，`path` 为能力内的相对路径 | 为 `customer-service` 窗口预留，见[客服](#22-客服)。其他应用不得声明该能力。 |
| `support` / `setup` | `{ kind, id? }` | 由宿主打开客服渠道配置或个人绑定窗口，返回是否已保存。可用条件及参数见[客服](#22-客服)。 |
| `app.setup` / `get`、`save`、`site` | `save` 传 `{ values }`，`site` 传 `{ key, name }` | 在应用窗口内完成安装后的设置，见[应用内完成设置](#应用内完成设置) |
| `schedules` / `list`、`create`、`update`、`pause`、`remove` | 见[定时](#定时) | 成员在应用里设置定时，由目标系统确认、保存和按时执行 |
| `channels.configure` / `open` | `{}` | 在宿主窗口选择已有访客渠道并确认权限，见[访客渠道](#访客渠道) |

SSH `list` 返回的连接新增 `shareScope`，指定用户共享的所有者另收到 `sharedUsers: [{id, displayName}]`，接收方不收到名单。旧 `shared` 仅表示全局共享。省略新字段的旧包仍可维护原有私有及全局共享连接，编辑指定用户共享连接返回 409 并提示更新应用。会话建立、输入、输出和持续校验检查连接授权，撤销共享或应用权限后结束受影响的会话。密码和私钥由宿主保存。

普通命令继续使用 `{name, command}`。密码常用项密文绑定应用安装、所有者、连接及常用项编号，宿主排除响应中的明文和密文。修改密码会更新修订标识，删除后旧编号失效。密码内容不进入安装包、恢复草稿或操作日志，终端回显由远端程序控制。带密码的常用项拒绝通过兼容的 `run` 接口执行。

文件读取地址（`files.pick` 与 `open_with`）：页面直接 `fetch(url)` 读取，不带 Cookie、允许跨源；地址绑定当前会话、应用与文件，**一次性**，在 `expiresAt`（毫秒时间戳）前有效，读取时重新检查授权。应用不能列出用户的文件或成员。

### 2.1 SSH SFTP 文件传输

仅 `ssh-terminal` 窗口可使用 `terminal.files`，同时声明 `terminal.ssh`，兼容标记为 `uses.terminal.files`。应用通过标准 platform 桥调用以下动作，控制接口为 POST `/xyzos/api/platform/v1/apps/ssh-terminal/terminal/files/{action}`。

| 动作 | 参数 | 结果 |
| --- | --- | --- |
| `list` | `{sessionId,path?}`，省略读取默认目录，其他为最多 4096 字节的绝对路径 | `{supported:true,path,items,truncated,maxFileSize}`，最多展示 2000 项，项目为 `{name,size,modified,directory,regular}`，modified 使用 Unix 毫秒。 |
| `preview` | `{sessionId,path}`，必填绝对路径 | `{supported:true,name,content,encoding:"UTF-8",size}`，只读 UTF-8 普通文本，最大 1 MiB，支持空文件与 BOM，size 为读取字节数。413 超限、415 二进制 / 其他编码、422 非普通文件，404 不存在、403 无权限。20 秒超时，读取前后复核会话、清单与连接授权，响应 no-store，内容排除日志与工作区恢复。应用 1.4.0 使用，旧宿主返回 404。 |
| `prepare` | `{sessionId,path,direction,size?,overwrite?}`，direction 为 upload/download，上传声明字节数 | 同名且未确认覆盖返回 `{exists:true}`，否则返回 `{supported:true,transfer,url}`。仅普通文件，单文件最多 1 GiB，覆盖需设备支持 `posix-rename@openssh.com`。 |
| `status` | `{sessionId,transferId}` | `{transfer}`，含 `id,name,direction,size,bytes,state,error?,code?`，状态为 pending/running/completed/failed/cancelled/expired。 |
| `cancel` | `{sessionId,transferId}` | 返回最新 transfer，撤销待开始任务或取消正在传输的任务。 |

设备拒绝 SFTP 或初始化即关闭时，list / prepare 返回 `{supported:false,reason:"sftp_unavailable"}`，页面显示设备未启用或不允许 SFTP 并提供重新检查入口。传输中发生该错误时 transfer.code 为 sftp_unavailable。普通访问权限、文件不存在、网络错误独立显示。文件通道独立于交互终端。

内容接口 `files/content/{sessionId}/{transferId}` 使用 prepare 返回的地址，下载 GET、上传 PUT、预检 OPTIONS。地址随机、90 秒内一次有效，绑定账号、应用安装、登录会话、SSH 会话与确定的路径、方向、大小，预检不消耗地址。上传不带浏览器凭据，原生下载仅凭该地址鉴权。控制接口保留 Origin / CSRF，内容请求及持续传输复核会话、锁屏、清单和连接授权。每会话同时一个文件操作，最多保留 8 个任务，单次最长 30 分钟。普通账号、角色与共享关系沿用终端授权，远端文件权限由 SSH 账号决定。个人令牌、MCP、Wasm 与其他应用排除该能力。

上传流式写入同目录随机临时文件，成功后重命名；覆盖使用原子替换并继承原权限，新文件为 0600。取消或失败尝试清理，设备断线可能留下临时文件。下载使用 attachment、octet-stream、nosniff、no-store，完成表示已传输至浏览器。关闭窗口、锁屏、退出、断连或撤权终止任务。恢复状态仅记录页面与最近目录，排除传输地址、任务、本地文件和内容。

### 个人邮箱

格式 2 应用 `mail-client` 在 `platform.uses` 声明 `mail`，兼容标记为 `uses.mail`。此能力只供已授权的桌面窗口通过 `platform` 方法调用。宿主以当前未锁屏的登录账号限定邮箱归属。邮箱由宿主保管，较新的宿主在卸载应用后仍会保留。所有参数在 `payload` 中传递。

| `action` | 参数 | 成功结果 |
| --- | --- | --- |
| `accounts.list` | `{}` | `{ok, accounts}`，每项含 `id`、`label`、`email`、`revision` |
| `accounts.setup` | 新增用 `{}`，编辑用 `{accountId}` | 系统表单验证并保存，返回 `{accountId}`，取消返回 `null` |
| `accounts.delete` | `accountId, revision` | 用户确认后移除本人配置，返回 `{ok}` |
| `sync` | `accountId, revision, folder`，翻页时再传上一页的 `before, uidValidity` | `{ok, data}`，其中 `data` 含 `folder, uidValidity, messages`，首页另含 `folders`，还有更早邮件时返回 `before` |
| `messages.get` | `accountId, revision, folder, uidValidity, uid` | `{ok, data}`，其中 `data` 含 `text, hasAttachment, seen, flagged`，有可用排版时另含 `html` |
| `messages.flags` | 同读取，另传 `flag`（`seen` 或 `flagged`）和布尔值 `enabled` | `{ok, data}`，其中 `data` 含更新后的 `seen, flagged` |
| `send` | `accountId, revision, to, subject, text` | 发信服务器接收后返回 `{ok}` |

`accountId` 为列表中的 `id`，由 32 位小写十六进制字符组成。`revision` 从 1 开始。配置字段和凭据仅由系统表单处理。`accounts.delete` 由应用先请求 `ui.confirm`，以邮箱地址指明移除对象。

初始文件夹为 `INBOX`。每页最多 50 条，摘要含 `uid, subject, from, to, seen, flagged` 和可选的毫秒时间戳 `date`。窗口从 `init.clock` 和后续 `clock` 事件读取桌面时钟设置。分页游标 `before`、`uid` 和 `uidValidity` 是正的 32 位无符号整数。标记更新只修改指定属性。读取正文时保留原已读状态，应用可在展示成功后另行标记。

`text` 优先使用邮件的纯文本版本，缺失时从 HTML 提取文字。`html` 是宿主过滤后的内联正文，保留表格、段落和安全样式，移除脚本、表单、跳转和外部资源，图片使用替代文字。每个正文部分最多 2 MiB。应用仅在禁用脚本、导航和外部加载的沙箱中展示排版，缺少 `html` 时直接展示 `text`，兼容旧宿主。

发件人来自已验证的邮箱设置，每次发给一个 ASCII 邮箱地址，主题最多 200 字，纯文本正文最多 64 KiB。调用失败时桥接 Promise 以错误结束。权限失效需重新授权，配置版本冲突或文件夹有效期变化需重新同步，发信结果未确认时由用户核实后决定是否重试。

### 应用内完成设置

声明 `app.setup` 的格式 2 应用可在桌面窗口读写自己的 `backend.config`。兼容标记为 `uses.app.setup`。

| 动作 | 结果 |
| --- | --- |
| `get` | `{ editable, sites, items: [{ key, configured, value }] }`。`editable` 表示当前用户可以修改应用设置，`sites` 表示可以选择网站。保密项的 `value` 为空，无修改权限时 `items` 为空 |
| `save` | 提交 `{ values: { 键: 字符串 } }`，1–24 项，每项最多 4096 个字符，返回 `{ ok: true }` |
| `site` | 宿主窗口列出已登记的网站，可按建议的 `key`（编号）和 `name` 登记新网站。返回是否已完成 |

- `save` 拒绝 `site_`、`task_`、`service_`、`action_` 开头的键。网站由用户在宿主窗口确认，宿主写入 `site_key`、`site_origin` 和 `site_access`。
- 使用 `site` 时，清单需声明上述三个普通配置项和至少一个 `/site/` 路由。`site_access` 由宿主按清单填写。更新后新增了 `/site/` 路由时，应提示用户重新选择网站。
- 前端隐藏按钮只用于改善体验，权限由宿主在每次请求时检查。

### 定时

声明 `schedules` 和 [`backend.schedule_actions`](02-backend.md#成员设置的定时schedule_actions) 的格式 2 应用可以让成员设置定时。兼容标记为 `uses.schedules`。应用不自己计时，也不保存时间和执行结果。

| 动作 | 参数 | 结果 |
| --- | --- | --- |
| `list` | — | `{ available, tasks }`，只含当前成员在本应用里设置的任务。没有定时任务权限时 `available` 为 `false`，应用应隐藏入口 |
| `create` | `{ action, name?, rule?, zone?, catchUp?, params? }` | 打开系统窗口，成员确认后保存并启用，返回任务，取消为 `null` |
| `update` | `{ id, name?, rule?, zone?, catchUp?, params? }` | 同上，省略的项沿用原来的内容。已暂停的任务确认后重新启用 |
| `pause` | `{ id }` | 暂停，返回 `true` |
| `remove` | `{ id }` | 删除任务和它的运行记录，返回 `true` |

`name`、`rule`、`zone`、`catchUp` 只是建议，成员可以在窗口里修改，以返回的任务为准。无法识别的建议使用默认值。`params` 为 JSON 对象，最多 4 KB，执行时原样交给后端，不要放入密钥。

`rule` 的写法：

| 类型 | 示例 |
| --- | --- |
| 每天 | `{ "type": "daily", "time": "09:00" }` |
| 每周 | `{ "type": "weekly", "time": "09:00", "weekdays": [1, 2, 3, 4, 5] }`，`0` 是周日 |
| 每月 | `{ "type": "monthly", "time": "09:00", "days": [1, 15], "lastDay": true }` |
| 固定间隔 | `{ "type": "every", "every": 120, "start": "2026-01-01T09:00" }`，`every` 为分钟 |
| 一次 | `{ "type": "once", "at": "2026-01-01T09:00" }` |
| cron | `{ "type": "cron", "cron": "0 9 * * 1-5" }` |

除“一次”外可加 `"until": "2026-12-31"`。时间按任务的 `zone` 计算，省略时使用成员的时区。

任务的字段：`{ id, action, title, titleEn?, name, params, rule, zone, catchUp, when, state, reason?, nextAt, failures, revision, last? }`。

- `when` 是按界面语言写好的时间，例如“每天 09:00”，应用直接显示即可。
- `state` 为 `enabled`、`paused`、`attention`（需要成员处理）或 `ended`（已执行完）。应用停用时 `nextAt` 为 `0`。
- `last` 是最近一次执行 `{ id, state, reason?, summary?, trigger, dueAt, startedAt, finishedAt }`，`summary` 来自后端的响应。`state` 为 `queued`、`running`、`succeeded`、`failed`、`skipped`、`unknown` 或 `canceled`。

`create` 和 `update` 只能在桌面窗口和独立页面调用，小组件只能使用其他动作。成员也可以在系统设置里修改、暂停和删除这些任务，窗口重新获得焦点时应再次读取 `list`。每人的任务数量和最短间隔由目标系统的管理员设置。

### 访客渠道

声明 `channels.configure` 的格式 2 应用在有 `init.channelSetup` 的窗口调用 `XYZOSSDK.platform.channels.configure()`。宿主按网站、机器人管理权限筛选已有网站和飞书访客机器人。选择与确认均由宿主完成。成功返回 `{id, mode}`，`mode` 为 `receive`、`observe` 或 `revoke`，取消返回 `null`。成员个人渠道独立运行。

- `channels.receive` 和 `channels.content` 允许申请接管并读取新消息。每个渠道同时只有一个处理方。`channels.send` 允许额外申请发送权限。
- `channels.observe` 允许申请订阅。默认只读事件摘要，增加正文须声明 `channels.content` 并再次确认。订阅方无发送权限。
- 授权绑定应用安装实例，窗口关闭后继续有效。停用或撤权后停止投递，停止接管时渠道暂停，管理员可以重新指定处理方。
- 通用应用用 Wasm 后端处理[渠道事件](02-backend.md#渠道事件)。既有接待应用由宿主适配原会话与分配接口。

### 2.2 客服

仅 `customer-service` 窗口可使用 `support`，兼容标记为 `uses.support`。应用只负责界面，访客会话、分配规则、渠道凭据和收发都由宿主保存和处理。宿主逐次检查登录会话、应用权限、应用内权限 `supervise`（客服主管）、`manage`（客服管理）、`data`（访客数据）、`knowledge`（知识库管理）和会话归属，不对访问令牌开放。

客服 1.7.1 起，`queue` 在界面中显示为「客服组」，`entry` 显示为「接入渠道」，会话状态 `waiting` 显示为「待接待」。沿用现有路径、字段和状态值。

客服 1.8.0 起，宿主在窗口的 `init` 中声明 `supportSetup: true` 时，可调用 `XYZOSSDK.platform.support.setup({ kind, id? })`。仅限已声明 `support` 的 `customer-service` 窗口。该调用等待用户完成或取消，返回是否已保存。宿主重新读取配置、执行凭据验证和写入，应用只刷新列表。旧宿主沿用设置页和 `PUT entries/{id}`。

| `kind` | 操作和授权 |
| --- | --- |
| `page`、`widget` | 新建独立聊天页或网站嵌入，需 `manage` 和网站接入管理权限 |
| `feishu` | 新建客服机器人，需 `manage` 和消息渠道管理权限 |
| `edit`、`install` | 按 `id`（接入渠道编号）编辑或查看已保存的链接与代码，需 `manage` 和对应连接管理权限。`install` 仅适用于网页渠道 |
| `phone` | 打开本人的消息渠道绑定窗口，需聊天和智能体权限。开启手机接待仍由本人在 `phone` 确认 |

| 路径 | 用途 |
| --- | --- |
| GET `desk`、PUT `state` | 自己的接待状态、队列和进行中的会话，约每 4 秒读取一次，`viewing` 表示正在看的会话 |
| PUT `answering` | 让自己的智能体直接回答访客 `{ open, away }`，分别对应上班和离开时，不写的不变 |
| GET / PUT `phone` | 自己绑定的消息渠道，是否在那里接待访客 `{ bindingId, active, drafts }`。管理员没有开放时 `allowed` 为 `false` |
| GET `queues`、GET `records` | 可以转接的客服组和客服、已结束的会话 |
| GET `conversations/{id}`，POST `conversations/{id}/{action}` | 读取对话，`action` 为 `read`、`claim`、`messages`、`drafts`、`transfer`、`close`、`reopen`、`tasks`、`agent` |
| POST `conversations/{id}/assist` | `{ action: "polish" \| "complete", text, seq }` 返回 `reply`，带建议文字、模型和可用的知识依据。`{ action: "knowledge", kind, messageIds }` 返回问答或文章草稿 `item` |
| POST `ai` | `{ action: "polish", baseId, kind, title, aliases, body, allowInternal? }` 润色可编辑的知识，返回 `item`，包含 `kind`、`title`、`aliases`、`body` 和 `model`。仅内部知识需用户确认后传 `allowInternal: true` |
| GET / PUT `reception`、POST `drafts/{id}/discard` | 读取当前账号可调用的默认模型名称 `defaultModel`、各客服组的回复方式和智能体接待说明。`queues[].useDefaultModel=true` 与非零 `agentId` 互斥。旧宿主缺少 `defaultModel` 时省略新字段。丢弃草稿使用 POST |
| GET / POST `knowledge`，PUT / DELETE `knowledge/{id}`，GET / POST `knowledge/{id}/items`，GET / PUT / DELETE `items/{id}`，POST `items/{id}/report` | 知识库和内容，修改全局的需要 `knowledge` |
| POST `search`、POST `answer` | 在知识库里查找、生成回答，后者可能需要两分钟 |
| GET `gaps`，POST `gaps/{id}/done`，POST `gaps/{id}/ignore` | 没答上的问题和内容反馈 |
| POST `messages/{id}/retry`、PUT `visitors/{id}` | 重新发送，修改访客备注名 |
| GET `projects`、GET `projects/{id}` | 可以创建任务的项目及成员 |
| GET `manage`，POST `queues`，PUT / DELETE `queues/{id}`，PUT `entries/{id}`，PUT `settings` | 需要 `manage` |
| GET `visitors/{id}/export`，DELETE `visitors/{id}` | 需要 `data` |

`desk` 的 `me` 返回 `supervise`、`manage`、`data` 和 `phone`，没有 `supervise` 时是旧版宿主，只有 `manage` 一项管理权限。查看全部会话和接管同事的会话需要 `supervise`。队列带 `shared`，为 `false` 时成员看不到彼此正在接待和已结束的会话。

`manage` 的入口带 `platform`，`web` 表示网页渠道，可选 `kind` 为 `page`（独立聊天页）、`widget`（网站嵌入）或 `both`（两种方式）。`canConnect` 和 `canAddSites` 表示当前账号能否管理机器人和网站，后者在旧版宿主上不返回。只有网站管理者能读取 `siteId`。对话里的 `page` 事件是访客发起咨询时所在的页面，`title` 为页面标题，`note` 为不带参数的网址。

会话的写请求带读取时得到的 `revision`，会话已变化时返回 409。发送和创建任务另带 48 位十六进制的 `clientId`，重复提交只生效一次。

`conversations/{id}` 在会话由当前用户负责时，另返回 `agent` 和 `draft`。宿主只把草稿交给负责的客服，从不自动发送。`agent.answers` 表示现在可以交给智能体直接回答，用 `agent` 动作的 `{ agent }` 切换。采用草稿时，在 `messages` 的请求里带上 `draftId`。模型调用由宿主完成并计入本应用的 AI 上限，应用不需要声明 `ai.complete`。

客服 1.11.0 在 `reception` 返回 `replyOptions` 时，保存传 `replyVersion: 1` 和每组 `destination`。模型模式为 `mode: model`、`useDefaultModel: true`、`agentId: 0`，支持 `modelId`、`roleName`、`persona`，模型编号留空跟随默认。专家模板仅复制公开角色字段。智能体接待为 `mode: runtime`、`useDefaultModel: false`，在组和 `destination` 指定相同的 `agentId`，可填 `instructions`。`visitorStatus` 为 `online` 或 `wake` 才能选用。`destination` 为空时沿用原有语义。知识试答 `answer` 可传 `queueId` 使用本人在该组的配置，与 `agentId` 互斥。

客服 1.10.0 在 `desk.me.aiAssist` 为 `true` 时提供编辑建议。知识和回复润色、会话整理使用当前账号可用的默认模型。只有正在人工接待的负责客服可以优化回复，`seq` 取自当前会话，消息变化返回 409。`complete` 沿用客服组的回复来源和访客可用的知识范围，缺少有效引用时返回 400。`knowledge` 只处理当前可见会话中明确选择的 `visitor`、`staff` 消息，按原顺序整理，限 1 到 30 条、合计 8000 字，至少一条人工回复。用户采用建议后分别走原有的内容保存、消息发送接口。

客服组的 `aiMode` 为 `off`、`draft` 或 `answer`，`answer` 允许客服开启 AI 自动回复，`humanTopics` 是转人工关键词。会话的 `agent` 表示 AI 正在回答，`needsPerson` 表示待人工回复。消息的 `kind` 为 `agent` 时由 AI 直接发出，`draftBy` 是回复来源名称。`kind` 为 `auto` 时是系统消息。`desk` 的 `me` 没有 `answering` 时是不支持自动回复的旧版宿主。

返回内容不含机器人凭据，也不含访客在渠道里的编号。

## 3. 声明式扩展点

扩展点参数须是对象，≤ 8 KB，安装时校验，不合法时拒绝安装。

### 3.1 settings：应用设置

```json
{ "settings": { "fields": [
  { "key": "default_view", "type": "select", "title": "默认视图", "options": ["list", { "value": "board", "title": "看板" }], "default": "list" },
  { "key": "page_size", "type": "number", "title": "每页条数", "min": 5, "max": 100, "integer": true, "default": 20 },
  { "key": "welcome", "type": "text", "title": "欢迎语", "required": true, "maxLength": 100 },
  { "key": "show_archived", "type": "boolean", "title": "显示已归档" }
] } }
```

| 字段 | 规则 |
| --- | --- |
| `fields` | ≤ 32 个；为空时系统不显示设置入口 |
| `key` | `^[a-z][a-z0-9_]{0,31}$`，唯一 |
| `type` | `text`（单行，`maxLength` 默认 200、最大 2000；可选 `options` 作为逗号分隔标签快速选项）、`textarea`（多行，默认与最大 4000）、`number`（`min`、`max`、`integer`）、`boolean`、`select`（`options` 1–50 项，字符串或 `{ value, title }`，值 1–64 个字符且唯一） |
| `title` / `description` | 标题 ≤ 32 个字符（缺省为 `key`），说明 ≤ 200 个字符，不含控制字符 |
| `required` | 只用于文本字段 |
| `default` | 须满足字段规则；缺省时文本为空、数字为 0（按 `min` / `max` 收拢）、开关为 `false`、选择为第一项 |

管理员在系统的应用管理中按字段填写，系统校验并保存一份全应用共用的值。页面用 `settings` / `get` 读取，未保存的字段为默认值；应用更新后清单删掉的键丢弃，不再合法的值回到默认值。能使用该应用的成员都能读到设置，**不能用来保存密码或密钥**。

### 3.2 open_with：用…打开

```json
{ "open_with": { "types": ["text/markdown", ".md", "image/*"], "path": "/editor/" } }
```

| 字段 | 规则 |
| --- | --- |
| `types` | 1–20 项：MIME 类型、`type/*` 或扩展名（`.md`）；不区分大小写，不允许 `*/*` |
| `path` | 可选，从文件管理打开时加载的窗口页面（须是包内 HTML 页面，目录形式找 `index.html`）；缺省为 `surfaces.home` |

需要应用有窗口界面（`entry`）。用户在系统文件管理中对单个文件选择“用…打开”后，系统检查文件可读、类型匹配，签发与 `files.pick` 相同的一次性读取地址，并以启动参数 `params.openWith = { name, mediaType, size, url, expiresAt }` 打开应用窗口；窗口已打开时发送 `app:params:{appId}` 事件。启动参数不随窗口状态保存，刷新后不会重放。匹配按媒体类型（忽略参数）与扩展名。

### 3.3 builtin_import：导入内置功能配置

```json
{ "builtin_import": { "sources": ["articles.site"], "route": "/import/builtin" } }
```

| 字段 | 规则 |
| --- | --- |
| `sources` | 1 项起，目前识别 `articles.site`（目标系统原内置文章站点的站点设置、站点图片与一言记录；目标系统下线对应内置功能后仍保留键名识别以兼容既有包清单，预览返回 `configured: false` 且无待导入记录） |
| `route` | 必填，须在 `backend.routes` 中以非 `public` 的 `POST` 声明 |

需要后端模块。管理员在目标系统的应用管理中点击“导入内置配置”后，目标系统以 `POST` 调用 `route`，请求上下文 `entry` 为 `import`、调用者为该管理员，请求体为：

```json
{ "source": "articles.site", "exported_at": 1700000000000,
  "data": { "configured": true, "config": { "name": "...", "logoImage": 12, "...": "..." }, "revision": 3, "updated_at": 1700000000000,
    "files": [{ "file_id": "file:12", "name": "logo.png", "media_type": "image/png", "size": 2048, "width": 64, "height": 64 }],
    "quotes": [{ "day": "2026-11-26", "text": "...", "status": "ready", "source": "api", "fetched_at": 0, "updated_at": 0 }],
    "missing_files": ["file:99"] } }
```

`config` 保持目标系统内置站点设置的原始结构，其中的图片字段是文件编号数字（对应 `files` 中的 `file:<id>`）；`missing_files` 是配置引用、但已不在文件管理中的图片。目标系统会以文件所有者的名义为本应用登记这些图片的引用（需要 `platform.uses` 含 `files.reference`），应用随后可用 `files.reference.read` 或 `send_file: "file:<id>"` 读取；路由返回 `status >= 400` 时撤回本次新登记的引用。可重复导入，应用应按覆盖写入处理；请求体不超过 1 MB。当目标系统无可用内置源数据（例如未配置或已下线内置文章站点、`configured: false` 且 `quotes` 为空）时，触发 `POST` 导入会由宿主直接拒绝并返回 `409 Conflict`，不会清空应用已有配置。

## 4. 托管组件库与主题

目标系统可以托管与自身同一版本的 `@xyzos/desk-ui` 与 React，应用不必打包进安装包：

- 页面在 `<head>` 中写 `<meta name="xyzos-desk-ui" content="1">`，目标系统返回该页面时注入导入映射与样式表；页面以 `<script type="module">` 直接 `import` `react`、`react-dom`、`react-dom/client`、`react/jsx-runtime` 与 `@xyzos/desk-ui`，所有入口共用一个 React 实例。只对格式 2 应用生效。
- 有构建步骤的应用把上述模块标为外部依赖（如 Vite `build.rollupOptions.external`）。
- 组件库的浅色 / 深色令牌按 `<html data-theme>` 生效，强调色读取 `--accent`；页面按 `init` 与 `theme` 事件写入。语言按 `init.locale` 与 `locale` 事件传给 `ConfigProvider`。
- 目标系统只托管组件库与 React，其他依赖由应用自行打包。

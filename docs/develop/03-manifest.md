# 清单参考

## 命令行工具与插件

格式 2 的 `extensions.1` 扩展允许只有 CLI 的包，也可随业务应用分发插件。以下字段合并到清单中；`cli` 只接受 npm、Python 的精确三段数字版本。插件只能按键引用本包声明的组件。新声明随安装包验签，不自动执行或授权，管理员核对包名、版本后先启用软件，再启用插件。

```json
{
  "cli": [{"key":"formatter","kind":"npm","package":"prettier","version":"3.5.3"}],
  "plugins": [{"key":"formatting","cli":["formatter"]}]
}
```

每类最多 16 项，键为小写字母开头、由小写字母、数字和连字符组成的 2 至 32 位标识。插件还可通过 `skills` 引用本包技能名称列表，或用 `mcp: true` 引用本包的 MCP。扩展包自身使用三段数字版本，更新时增加版本号。

`package/manifest.json` 是应用包与目标系统之间的核心契约文件（UTF-8 JSON），解析时**拒绝未知字段**。商店展示信息写在 `store.json`，不要写入清单。

> **格式判定**：格式 1 的全部字段在格式 2 中保留；只要使用了 `requires`、`access`、`surfaces`、`platform`、`backend`、`mcp`、`skills` 中的任一字段，`format` 必须为 `2`。

## 动态壁纸

格式 2 的 `platform.provides.wallpaper` 声明一套昼夜壁纸。应用包须包含 HTML 入口。视频壁纸的每种主题提供视频和封面，水族馆提供封面与鱼类图集，轮换壁纸提供本地封面与固定图片源声明。两种主题可共用文件。

```json
{
  "wallpaper": {
    "light": { "video": "wallpapers/light.mp4", "poster": "wallpapers/light.jpg" },
    "dark": { "video": "wallpapers/dark.mp4", "poster": "wallpapers/dark.jpg" }
  }
}
```

路径相对安装包根目录，仅允许 `wallpapers/` 下的单层文件名。主文件名以小写字母或数字开头，可含小写字母、数字、下划线或连字符，最多 64 个字符。视频使用 MP4，推荐静音 H.264 循环。封面使用 JPEG、PNG 或 WebP。校验器核对文件存在性、文件头与声明类型，仅接收声明过的 MP4。普通单文件 2 MiB、解压总量 16 MiB、ZIP 18 MiB 的上限适用。

商店发布版本时生成 `provides.wallpaper` 能力标记。宿主从当前账号已授权、已启用的应用中读取壁纸，通过带会话的应用资源地址读取媒体。封面显示在外观设置的桌面壁纸网格，用户点选后由桌面负责主题切换、静音循环和静态封面回退。

### 可更换底图

在 `wallpaper` 内加入可选的 `backgrounds`，由宿主提供个人设置及独立动画层。

```json
{
  "backgrounds": {
    "effect": "rain",
    "overlay": "wallpapers/glass-rain.mp4",
    "density_overlays": {
      "sparse": "wallpapers/glass-rain-sparse.mp4",
      "dense": "wallpapers/glass-rain-dense.mp4"
    },
    "scenes": [
      { "id": "lake", "title": "雾中湖景", "title_en": "Misty Lake", "light": "wallpapers/lake.jpg" }
    ]
  }
}
```

- 雨滴效果使用 `effect: "rain"`，水族馆效果见下文。可选 `overlay` 指向包内单段 MP4。前景以中灰 `#808080` 为透明基准，亮暗像素分别表现玻璃水珠的高光和阴影。沿用壁纸视频的路径、文件头和大小限制，推荐静音 H.264 循环。
- 声明 `overlay` 后，默认场景使用 `light.poster` 和 `dark.poster` 作为底图，所有场景及上传图共用前景视频。切换底图时同一视频继续播放。清单仍需保留原昼夜视频，未声明 `overlay` 的版本沿用默认视频和宿主提供的雨滴。
- 可选 `density_overlays` 同时提供 `sparse` 与 `dense` 两段前景 MP4，标准密度使用 `overlay`。声明密度变体时必须保留标准前景，三段视频分别校验包内路径、存在性、文件头和大小。所有场景及上传图使用同一组密度选项。
- `scenes` 最多 8 组。每组 `id` 唯一，以小写字母或数字开头，可含小写字母、数字、下划线或连字符，最多 32 字符。宿主保留 `default` 与 `custom`。
- `title` 必填，`title_en` 可选，两者最长 40 字符。每组需提供 `light` 图片，可选独立 `dark` 图片。省略暗图时，宿主将同一底图调成夜色，保持画面位置一致。场景文件沿用封面路径、类型、内容与大小校验。
- 宿主依照当前账号保存场景、亮暗上传图片、水滴开关与密度，另一侧缺图时使用默认场景对应封面。水滴默认开启、密度默认标准。关闭水滴后保留背景与密度，播放还需遵循壁纸动态开关、减少动态效果偏好和页面可见性。仅提供标准前景的旧包保留水滴开关，隐藏密度选择。
- 含 `backgrounds` 的版本附加 `provides.wallpaper.backgrounds`，声明前景视频时另加 `provides.wallpaper.overlay`，声明密度变体时另加 `provides.wallpaper.density`。商店按能力筛选兼容版本。

### 水族馆效果

`effect: "aquarium"` 使用宿主内置的受限鱼群渲染器。每种主题只声明 `poster`，`backgrounds.aquarium.sprites` 提供 1–10 个已知鱼类图集，生成 `provides.wallpaper.aquarium` 能力标记。

```json
{
  "wallpaper": {
    "light": { "poster": "wallpapers/reef-light.webp" },
    "dark": { "poster": "wallpapers/reef-dark.webp" },
    "backgrounds": {
      "effect": "aquarium",
      "aquarium": {
        "sprites": { "clownfish": "wallpapers/fish-clownfish.webp" }
      },
      "scenes": [
        { "id": "lagoon", "title": "海草浅湾", "title_en": "Seagrass Lagoon", "light": "wallpapers/lagoon.webp" }
      ]
    }
  }
}
```

- 鱼类标识为 `cardinalfish`、`chromis`、`anthias_pink`、`damselfish`、`blue_tang`、`yellow_tang`、`wrasse`、`butterflyfish`、`yellow_goby`、`clownfish`。
- 图集沿用封面的包内路径、JPEG / PNG / WebP、文件头与大小校验。每种鱼使用横向十帧，常规单帧 290 × 268，蓝倒吊图集头朝左，其他头朝右。蝴蝶鱼使用等分十帧，鱼体位于帧高的 40%–61%，宿主裁切到统一绘制范围。可参照 `apps/aquarium/package/wallpapers/` 的素材。
- 水族馆清单省略视频与雨滴前景字段。场景选择、亮暗主题、上传底图沿用个人壁纸背景规则。
- 宿主按账号维护 `fishSpecies`、`fishCount`、`bubbleSize`、`bubbleDensity`。至少选择一种包内鱼类，数量为整数 1–48、默认 18。气泡半径为原始大小的整数 50%–200%、默认 100%。密度为整数 0–100、默认 55，0 关闭上升气泡和点击气泡。
- 动画继续遵循壁纸动态开关、减少动态效果和页面可见性。切换场景或主题保留鱼群，改变种类或数量时重新布置。安装后通过外观设置应用，宿主负责桌面交互、授权及设置保存。

### 每日图片轮换

在 `wallpaper` 内声明 `rotation: { "provider": "bing" }`，并为 `light` 和 `dark` 提供包内 `poster`。生成的兼容能力为 `provides.wallpaper.rotation`。包内图片用于离线回退，路径、存在性、文件头与大小沿用封面规则。清单仅允许固定的 `bing` 图片源，此模式的主题资源仅含图片，`backgrounds` 适用于其他效果。

```json
{
  "wallpaper": {
    "light": { "poster": "wallpapers/day.webp" },
    "dark": { "poster": "wallpapers/night.webp" },
    "rotation": { "provider": "bing" }
  }
}
```

宿主读取必应首页近期图片和版权信息，提供每日定时、间隔轮换、顺序 / 随机与手动更换设置。地区、时间、时区、间隔和当前图片按账号保存。清单中的 bing 是默认来源和宿主轮换能力声明。支持扩展设置的宿主可让账号选择必应或自建公网 HTTPS JSON 图片清单；旧宿主保留原设置。来源和定时策略由宿主保存，应用包继续使用原声明。图片请求在连接时验证公网 DNS，拒绝重定向，限制时间、大小及解码尺寸。

桌面打开时检查到期计划，重新打开、解锁或恢复标签页后补做一次到期轮换。成功取得新图片后替换当前背景，网络失败时沿用已缓存图片。锁屏展示本会话缓存。宿主负责图片来源与版权展示，运行时取得的照片适用原权利声明。支持图库的宿主按账号保留最近获取或选用的 10 张不同图片，超出时覆盖最早项。幻灯片从保存图片顺序或随机播放，播放保持最近使用排序，可设 15 / 30 秒或 1 / 5 / 15 分钟。

自定义清单包含 1–100 张图片，至多 256 KiB；图片 url 必填，title、copyright、link、date 可选，link 缺省时使用图片地址。例如下列结构。

```json
{"images":[{"url":"https://images.example.com/photo.jpg","title":"Mountain scenery","copyright":"Example photographer","link":"https://example.com/photo","date":"20261203"}]}
```

清单及图片使用无用户名口令和片段的公网 HTTPS 地址。单图下载至多 4 MiB，JPEG / PNG 解码尺寸单边至多 4096、总像素至多 8 Mi，保存为至多 3 MiB 的 JPEG。新来源图片以 IMG. 加来源和图片地址的 SHA-256 标识，同图去重。必应 OHR. 标识保持兼容。

完整的目录准备、清单字段、静态网站 / 对象存储发布和设置步骤见[自建图片源](../site/06-wallpaper-sources.md)。应用示例见[每日风景](../../apps/daily-scenery/README.md)。


### 自然场景壁纸

使用 backgrounds.effect = landscape，在同一个应用内切换森林、草原与星空。landscape.kind 指定默认场景（forest / grassland / galaxy），assets 包含完整的 25 个包内图片槽位。其他场景复用 scenes，ID 使用对应渲染类型名称，并提供昼夜预览图。以下为完整的 wallpaper 声明，放入 platform.provides。

```json
{
  "light": {
    "poster": "wallpapers/forest.webp"
  },
  "dark": {
    "poster": "wallpapers/forest.webp"
  },
  "backgrounds": {
    "effect": "landscape",
    "landscape": {
      "kind": "forest",
      "assets": {
        "forest": "wallpapers/forest.webp",
        "galaxy-day": "wallpapers/galaxy-day.webp",
        "galaxy-night": "wallpapers/galaxy-night.webp",
        "grassland-cow-far-day": "wallpapers/grassland-cow-far-day.webp",
        "grassland-cow-far-night": "wallpapers/grassland-cow-far-night.webp",
        "grassland-cow-main-day": "wallpapers/grassland-cow-main-day.webp",
        "grassland-cow-main-night": "wallpapers/grassland-cow-main-night.webp",
        "grassland-cow-small-day": "wallpapers/grassland-cow-small-day.webp",
        "grassland-cow-small-night": "wallpapers/grassland-cow-small-night.webp",
        "grassland-day": "wallpapers/grassland-day.webp",
        "grassland-grass-0-day": "wallpapers/grassland-grass-0-day.webp",
        "grassland-grass-0-night": "wallpapers/grassland-grass-0-night.webp",
        "grassland-grass-1-day": "wallpapers/grassland-grass-1-day.webp",
        "grassland-grass-1-night": "wallpapers/grassland-grass-1-night.webp",
        "grassland-grass-2-day": "wallpapers/grassland-grass-2-day.webp",
        "grassland-grass-2-night": "wallpapers/grassland-grass-2-night.webp",
        "grassland-grass-3-day": "wallpapers/grassland-grass-3-day.webp",
        "grassland-grass-3-night": "wallpapers/grassland-grass-3-night.webp",
        "grassland-night": "wallpapers/grassland-night.webp",
        "grassland-sheep-center-day": "wallpapers/grassland-sheep-center-day.webp",
        "grassland-sheep-center-night": "wallpapers/grassland-sheep-center-night.webp",
        "grassland-sheep-left-day": "wallpapers/grassland-sheep-left-day.webp",
        "grassland-sheep-left-night": "wallpapers/grassland-sheep-left-night.webp",
        "grassland-sheep-right-day": "wallpapers/grassland-sheep-right-day.webp",
        "grassland-sheep-right-night": "wallpapers/grassland-sheep-right-night.webp"
      }
    },
    "scenes": [
      {
        "id": "grassland",
        "title": "草原",
        "title_en": "Grassland",
        "light": "wallpapers/grassland-day.webp",
        "dark": "wallpapers/grassland-night.webp"
      },
      {
        "id": "galaxy",
        "title": "星空",
        "title_en": "Starry sky",
        "light": "wallpapers/galaxy-day.webp",
        "dark": "wallpapers/galaxy-night.webp"
      }
    ]
  }
}
```

- forest 使用一张画作，叠加雾、落叶、湖面涟漪与指针视差。grassland 提供昼夜底图、4 组草丛和 6 组牛羊图层。galaxy 提供昼夜底图，叠加星云、星尘与流星。图层槽位及布局坐标由受限渲染器定义。
- 生成 provides.wallpaper.landscape 能力。宿主与商店同时检查类型、完整槽位、包内路径、文件存在性及图片内容。
- 场景选择按账号保存。default 使用默认 kind，其他场景使用声明的 ID，主题和动态偏好由宿主管理。
- 场景使用配套画作与图层。此效果的设置展示场景选择，背景上传、custom 场景及其他效果的动画参数会被拒绝。
- 锁屏使用本会话预载的当前场景全部图层。登录页展示应用默认场景，只放行默认场景所需的素材；个人场景偏好通过已解锁会话读取。

应用示例见[自然风景](../../apps/nature-scenes/README.md)。

## 1. 基础字段（格式 1 & 格式 2）


| 字段 | 必需 | 规则 |
| --- | --- | --- |
| `format` | 是 | `1` 或 `2` |
| `slug` | 是 | `^[a-z0-9][a-z0-9-]{1,31}$`，不以 `-` 结尾，与目录名一致且发布后不可修改。禁用保留字（`api` `custom` `brand` `static` `assets` `apps` `sdk` `js` `css` `img` `healthz` `verify` `logout` `account` `settings`）与 `data-app-` 前缀 |
| `name` | 是 | 1–64 个字符，应用显示名 |
| `version` | 是 | SemVer，例如 `1.0.0`、`1.2.0-beta.1` |
| `description` | 否 | 最多 400 个字符 |
| `entry` | 条件 | 包根目录 `.html` 入口，与 `gateway_page` 二选一（格式 2 纯 MCP / 纯技能包可省略） |
| `gateway_page` | 条件 | `{ "proxy": "<key>", "path": "/portal/" }`，由受控代理加载上游网页 |
| `icon` | 是 | 包根目录 SVG / PNG / JPEG / WebP，≤ 64 KB；视觉与画布要求见[图标设计规范](11-icon-design.md) |
| `window` | 否 | `{ "width", "height", "min_width"?, "min_height"? }`；宽 `320–3840`、高 `240–2160`，声明最小尺寸自动生成 `window.min_size` 标记 |
| `gateway_api` | 否 | 最多 8 个以 `/xyzos/api/` 开头的系统接口路径前缀 |
| `permissions` | 否 | 最多 16 项，**仅支持 `proxy.<key>`**，须与 `proxies` 对应（不与应用内权限 `access.permissions` 混用） |
| `proxies` | 否 | 最多 8 个受控代理声明，见第 2 节 |
| `desktop_widget` | 否 | `true` 表示提供桌面卡片（无界面应用不可声明） |
| `widget` | 否 | 声明式数据卡片配置（需 `desktop_widget: true`），见 [桌面卡片](05-widget.md) |

## 2. `proxies`：受控代理

应用不能直接访问外网，需经清单声明的受控代理由服务端转发并注入凭据：

```json
{
  "permissions": ["proxy.service"],
  "proxies": [
    {
      "key": "service",
      "title": "示例接口",
      "upstream": "https://api.example.com/v1",
      "base_url_editable": true,
      "auth_type": "bearer",
      "paths": ["/status", "/items"],
      "methods": ["GET"],
      "pass_query": true,
      "timeout_ms": 5000,
      "max_response_bytes": 262144
    }
  ]
}
```

| 字段 | 规则 |
| --- | --- |
| `key` / `title` | `key` 应用内唯一（规则同 `slug`）；`title` 1–64 字符 |
| `upstream` | `http` / `https` 地址，≤ 2048 字符，不含账号、查询串或片段 |
| `base_url_editable` | 设为 `true` 允许管理员安装时替换为自部署服务地址 |
| `auth_type` / `auth_header` | `none`、`bearer`、`bearer_optional`、`basic`、`header`（选 `header` 时必填合法头名）、`music_account`。`bearer_optional` 可不填令牌；`music_account` 可不填邮箱和密码，由宿主通过同站 `POST /api/auth/login` 登录，应用仅能 GET `/api/tracks`、`/api/library/albums`、`/api/favorites/tracks` 与 `/static` 前缀。两者未配置时拒绝调用，配置后由网关注入 Bearer。保存后留空沿用原值，换站或扩大访问范围需重新填写 |
| `paths` / `methods` | 1–12 个以 `/` 开头的路径前缀（≤ 256 字符，无 `..`）；方法为 `GET HEAD POST PUT DELETE` 子集，默认 `["GET"]` |
| `pass_query` | 是否转发查询串，默认 `false` |
| `timeout_ms` / `max_response_bytes` | 超时 `1000–30000`（默认 `5000`）；响应体 `1024–1048576`（默认 `262144`） |

生产转发时服务端重新解析 DNS，拒绝回环、链路本地、多播与保留地址，且不跟随重定向。

## 3. 格式 2 扩展字段

格式 2 应用至少包含界面、`mcp` 或 `skills` 之一：

| 字段 | 作用 | 详细文档 |
| --- | --- | --- |
| `requires` | `{ "platform": 1 }`，声明所需平台接口大版本（省略默认 `1`） | [能力总览](../platform/01-capabilities.md) |
| `access` | 声明应用内子权限与默认授予策略 | 见第 4 节 |
| `surfaces` | 窗口分级页面、独立标签页与公开页面入口 | [入口与公开页](../platform/06-surfaces-and-public.md) |
| `platform` | `uses`（平台能力白名单）与 `provides`（声明式扩展点） | [能力总览](../platform/01-capabilities.md)、[扩展点规范](../platform/04-extensions.md) |
| `backend` | Wasm ABI 1 后端模块、路由审计、三类存储、外联、回调、定时任务、可设置定时的动作与令牌权限点 | [后端开发](07-backend.md) |
| `mcp` | AI 工具、只读资源、提示模板与远程 MCP | [MCP 与技能](../platform/05-mcp-and-skills.md) |
| `skills` | 纯文本技能列表（≤ 20 项） | [MCP 与技能](../platform/05-mcp-and-skills.md) |

## 4. `access`：应用内权限与默认授予

```json
{
  "access": {
    "permissions": [
      { "name": "item.write", "title": "编辑数据", "default": true },
      { "name": "config.manage", "title": "管理配置" }
    ],
    "default_grant": "none"
  }
}
```

- `permissions`：最多 32 项，`name` 匹配 `^[a-z][a-z0-9_.-]{1,47}$`（系统内登记为 `<slug>:<name>`），`title` 1–32 字符；
- `default_grant`：`none`（默认）、`all_accounts`、`all_accounts_and_new`；安装确认时管理员可改为 `none`。

## 5. 自动推导的能力标记

商店与 `appcheck` 自动根据清单生成版本 `capabilities`，用于客户端安装前兼容性校验：

| 标记 | 来源 |
| --- | --- |
| `gateway_page` / `gateway_api` | 上游页面 / 系统接口声明 |
| `desktop_widget` / `widget` / `widget.account_selector` | 桌面卡片 / 数据卡片 / 卡片账号切换器 |
| `window` / `window.min_size` | 窗口尺寸 / 最小尺寸 |
| `format.2` / `platform.<n>` | 格式 2 / `requires.platform` |
| `backend.wasm.abi<n>` / `backend.token_scopes` | Wasm 后端 ABI / 个人令牌接口权限点 |
| `storage.shared` / `storage.public` / `storage.account` | 后端启用的存储范围 |
| `storage.account.rows` / `storage.dialects` | 个人数据按行存放（`backend.storage.account_mode: "rows"`）/ 声明了 `backend.storage.dialects` |
| `access.permissions` / `access.default_grant` | 应用内权限 / 默认授予 |
| `surface.standalone` / `surface.public` / `surface.public.session` | 独立页 / 公开页 / 公开页可选登录态 |
| `surface.desktop` | 桌面模式入口（`surfaces.desktop`） |
| `surface.widgets` | 交互式桌面网格小组件（`surfaces.widgets`），见[小组件入口](../platform/06-surfaces-and-public.md#6-桌面小组件-surfaceswidgets) |
| `backend.schedule_actions` | 可由成员设置定时的动作（`backend.schedule_actions`），须与 `uses.schedules` 同时出现 |
| `backend.http.public` | 后端声明 `"host": "*"`：只读访问任意公网网站 |
| `uses.<能力>` / `provides.<扩展点>` | `platform` 声明 |
| `mcp.tools` / `mcp.declarative` / `mcp.remote` / `mcp.resources` / `mcp.prompts` / `skills` | MCP 与技能组件 |

## Docker 服务

辅助服务通过 `dependsOn` 引用同组服务 ID，允许前向引用，禁止重复、缺失、自引用和循环依赖。可选 `waitHealthy: true` 要求本服务镜像提供 Docker HEALTHCHECK，最多等待 60 秒，失败时中止后续启动。使用任一字段需要 docker.dependencies.1。未声明健康检查等待时只检查进程运行状态。主服务最后启动，停机时先停主服务，再逆序停止辅助服务。

后台服务声明 `deployment.background: true`，使用回环 TCP 连接检查，不允许 healthPath、页面入口或 main.invalid 代理。主容器可通过 `runAs` 指定相同的 UID 和 GID（101–65534，省略或 0 使用 101）。两项分别要求 docker.background.1 和 docker.user.1，同时要求 docker.config.1。 示例见 apps/docker-postgres/package/manifest.json。

格式 2 允许单独声明 deployment，或与现有页面和扩展组合。kind 为 docker，image 为 docker.io/组织/仓库@sha256:加 64 位小写十六进制摘要，port 为 1024 到 65535 的容器 TCP 端口。示例见 apps/docker-nginx/package/manifest.json。使用只读根文件系统和默认用户 101:101。目录组件为 docker，要求 docker.1 能力。禁止额外字段、宿主目录映射和自定义启动命令。

可选的 `deployment.platforms` 数组允许 `linux/amd64` 和 `linux/arm64`，不得重复。多平台应用应使用覆盖声明平台的镜像索引摘要。省略时安装端仍会验证实际镜像平台。

单容器的可选配置要求 docker.config.1。parameters 最多 24 项，每项提供 name（大写英文开头，后接大写字母、数字、下划线，最长 64，排除 PATH 和 LD_ 前缀）、label，可选 required、secret。安装时按名称注入环境变量，敏感值不写入发布包。volumes 最多 8 项，name 为小写英文开头的字母数字连字符名，最长 32。target 限 /data、/var/lib、/var/cache、/app/data、/config 及其非重叠子目录。镜像应为运行用户预备可写目录。healthPath 为 HTTP 探测路径，默认 /。仅在旧版仍能安全读取新版写入数据时设置 rollbackCompatible 为 true。

示例片段（合入 deployment）

    "parameters": [{"name":"REGION","label":"Region","required":true}],
    "volumes": [{"name":"data","target":"/data"}],
    "healthPath": "/health"

格式 2 可选 `deployment.services`，同时要求 `docker.config.1` 和 `docker.services.1`。主服务继续使用顶层 image 和 port。最多三个辅助服务，每项包含唯一 id、固定 SHA-256 摘要的 Docker Hub image 及可选 parameters 数组。id 以小写字母开头，仅含小写字母、数字和连字符，最长 32 位，不能以连字符结尾或使用 main、localhost。仅传递显式引用的已声明参数，名称不能重复。

辅助服务可以声明与主服务同格式的 volumes，每个服务最多 8 个，需 docker.storage.1。服务 id 和卷名共同确定升级时复用的数据，改名会分配新卷。升级前停止旧组，只有确认所有持久数据均向后兼容时才声明 rollbackCompatible。镜像须兼容 101:101、只读根目录和固定资源限制。

容器网页与工具可在 proxies 中声明固定 upstream `https://main.invalid`，auth_type 使用 none，禁止编辑地址，需 docker.proxy.1。该标识在网关内解析到同一应用本次部署的主服务。按原规则声明 proxy.<key>、paths、methods、pass_query 与响应上限。gateway_page 选该代理即可加载网页、脚本、样式及接口。资源和请求使用相对路径，带查询参数要启用 pass_query。写入请求体上限 1 MiB，WebSocket 只支持沙箱页面经已授权 GET 路径建立的普通连接，最长 30 分钟。工作台 Cookie 和登录凭据不转发。需要上游登录 Cookie、同源存储或特殊子协议的页面需单独适配。声明式 MCP 工具、应用后端 proxy_fetch 与页面桥接可引用同一代理。

每个部署修订使用独立桥接网络。辅助服务按清单顺序启动，通过 id 互访，主服务别名为 main。辅助服务不发布端口。进程启动后由主服务的 HTTP 健康检查判断整体可用性，应用应在依赖就绪后才返回成功。升级成功后清理旧组，回退时保留旧组。停用停止整组，卸载清理对应容器和网络。

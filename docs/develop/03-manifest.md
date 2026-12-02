# 清单参考

`package/manifest.json` 是应用包与目标系统之间的核心契约文件（UTF-8 JSON），解析时**拒绝未知字段**。商店展示信息写在 `store.json`，不要写入清单。

> **格式判定**：格式 1 的全部字段在格式 2 中保留；只要使用了 `requires`、`access`、`surfaces`、`platform`、`backend`、`mcp`、`skills` 中的任一字段，`format` 必须为 `2`。

## 动态壁纸

格式 2 的 `platform.provides.wallpaper` 声明一套昼夜壁纸。应用包须包含 HTML 入口。视频壁纸的每种主题提供视频和封面，水族馆提供封面与鱼类图集。两种主题可共用文件。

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
| `icon` | 是 | 包根目录 SVG / PNG / JPEG / WebP，≤ 64 KB |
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
| `auth_type` / `auth_header` | `none`、`bearer`、`basic`、`header`（选 `header` 时必填合法头名）；凭据由管理员安装时填写 |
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
| `backend` | Wasm ABI 1 后端模块、路由审计、三类存储、外联、回调、定时任务与令牌权限点 | [后端开发](07-backend.md) |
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
| `access.permissions` / `access.default_grant` | 应用内权限 / 默认授予 |
| `surface.standalone` / `surface.public` / `surface.public.session` | 独立页 / 公开页 / 公开页可选登录态 |
| `uses.<能力>` / `provides.<扩展点>` | `platform` 声明 |
| `mcp.tools` / `mcp.declarative` / `mcp.remote` / `mcp.resources` / `mcp.prompts` / `skills` | MCP 与技能组件 |

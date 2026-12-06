# 数据与校验

网站另外提供 `skills/desk-store-app-dev.zip` 开发指南下载包，由 `appcheck build` 从仓库的 Skill 源码生成。应用目录与安装包仍使用下文的 `api/v1/` 数据合同和签名流程。Skill 的安装方式见 [开发 Skill](../develop/08-development-skill.md)。

商店对外仅提供纯静态 JSON、资源文件与签名文件，全部位于 `{商店地址}api/v1/` 下，相对路径均以该目录为基准解析。未来不兼容协议变更将使用新路径（如 `api/v2/`）。

格式 2 扩展字段补充定义见 [商店数据格式补充规范](../spec/03-catalog.md)。

## 1. 静态目录结构

```text
{商店地址}api/v1/
├── store.json              # 商店身份、访问模式、支持格式与 Ed25519 公钥
├── index.json              # 全量应用摘要（浏览与本地更新检查）
├── advisories.json         # 可选：安全通告清单
├── advisories.json.sig     # 可选：advisories.json 原始字节签名
├── apps/<slug>.json        # 单应用完整详情、权限摘要、迁移摘要与版本列表
├── assets/                 # 图标与截图资源
└── packages/               # 可选：自托管安装包 ZIP
```

## 2. 核心文件契约

### `store.json`

```json
{
  "schema": 1,
  "id": "desk-store",
  "name": "Desk Store",
  "description": "开源应用商店。",
  "homepage": "https://store.example.com/",
  "scope": "catalog",
  "repository": "https://github.com/alice/weather",
  "access": "public",
  "formats": [1, 2],
  "advisories": "advisories.json",
  "keys": [
    { "id": "3f2a9c01e4b8d721", "algorithm": "ed25519", "key": "<base64 公钥>" }
  ]
}
```

`keys[].id` 为公钥原始字节 SHA-256 的前 16 位小写十六进制字符。客户端添加商店源时须展示指纹供人工核对，并将公钥固定保存。

- `scope`：可选，默认为 `catalog`（普通应用目录）；设为 `app` 表示单应用签名来源，此时 `index.json` 必须恰好包含 1 个应用，且 `repository` 指向对应的源码仓库（如 `https://github.com/<owner>/<repo>`）。
- `access`：当前支持 `public`（公开）与 `token`（固定 Bearer 令牌）；规范同时预留 `license`（许可证密钥）与 `account`（账号登录）供后续付费商店扩展。

### `index.json`

包含每个应用的 `slug`、`name`、`summary`、`category`、`tags`、`icon`、`latestVersion`、`pricing`、`entitlement`、`capabilities`、`components`、`requires`、`withdrawn`、`updatedAt`。客户端检查更新仅读取此文件并在本地比对版本，不向商店上报本机安装清单。

- `entitlement`：可选，`none`（默认，可省略）或 `required`（需要商店单独授权才可下载安装）；仅由协议使用，与面向界面展示的 `pricing`（如免费、赞助、买断说明）相互独立。

下架条目以 `withdrawn: true` 保留在索引。商店删除的条目从索引移除，对应的 `apps/{slug}.json` 返回 HTTP 404。

索引可带 `authors` 数组，沿用详情中的 `{ name, url? }` 作者声明。旧索引缺少该字段时，客户端省略作者展示。

作者名应填写个人或团队，链接指向作者主页。外部来源兼容旧占位值时，仅当作者名与登记仓库名相同、作者链接也指向该仓库，聚合构建才改用仓库所有者和 GitHub 主页。其他作者声明保持原值，多作者顺序保留。此处理仅更新目录展示元数据。

索引和详情可带 `externalSource`，内容为 `{ repository, storeId, dataURL, keys, downloads? }`，分别记录作者仓库、作者来源 ID、数据目录、经审核的公钥和可选下载快照。这些展示与追溯字段随聚合目录发布，安装信任仍以当前商店固定公钥和版本签名为准。

`downloads` 为 `{ count, source: "github-release-assets", updatedAt }`。`count` 统计作者来源声明的各版本安装包在该作者 GitHub Release 附件中的下载次数，按完整附件地址匹配并去重，排除图标、索引、服务程序和其他应用。计数覆盖作者源，综合商店再分发和镜像下载各自独立。`updatedAt` 使用 RFC 3339，表示商店构建时采集的快照时间。此计数可包含重复下载与构建读取，无法推导独立用户安装数。

统计使用公开 GitHub API，读取总时限 10 秒，最多读取 32 个 Release。缺少任一声明附件、API 限流、网络故障或 Pages 文件无法对应 Release 附件时，沿用上次有效快照及原时间；没有历史快照时省略 `downloads`，页面显示「暂未统计」。完整采集得到零次时才显示 `0`。统计失败不阻止安装包校验、签名与发布。网站和桌面读取静态快照，无需新增统计后端。

### `apps/{slug}.json`

包含应用展示字段与 `versions` 数组，每个版本对象包含：

| 字段 | 说明 |
| --- | --- |
| `version` / `format` | 语义化版本号与安装包格式（`1` / `2`） |
| `sha256` / `size` / `url` | ZIP 摘要（64 位小写十六进制）、字节数与下载地址 |
| `publishedAt` / `yanked` / `changelog` | 发布时间、撤回标记与版本说明 |
| `components` / `requires` / `capabilities` | 组件列表、平台大版本要求与能力标记 |
| `entitlement` | 可选：下载授权要求，`none`（默认，省略）或 `required`（需商店授权） |
| `migrations` | 可选：按存储范围列出的历史迁移文件 `{ id, sha256 }` 列表 |
| `permissions` | 结构化权限摘要（页面来源、`gatewayApi`、`proxies`、`desktopWidget`，以及格式 2 的 `access`、`surfaces`、`backend`、`platform`、`mcp`、`skills`） |
| `signature` | `{ "keyId": "<公钥 id>", "value": "<base64 Ed25519 签名>" }` |
| `publisherSignature` | 可选，外部应用的原作者签名，结构同 `signature`，载荷中的商店 ID 使用 `externalSource.storeId` |

外部应用 ZIP 保持作者发布的原始字节。综合商店核验作者签名后，用自己的 ID 与密钥生成 `signature`，并保留原签名为 `publisherSignature`。签名作业再次核对登记与原签名，`verify` 同时检查两层签名。外部登记之前的旧版记录可只保留已有商店签名。以上可选字段兼容 v1 签名合同，详见[登记外部仓库应用](../develop/10-register-external-app.md)。

### `advisories.json` 与 `.sig`

通告记录含 `id`、`slug`、`versions`（SemVer 范围）、`severity`（`low`/`medium`/`high`/`critical`）、`title`、`description`、`fixedIn` 与 `action`（`update` / `disable`）。`advisories.json.sig` 为两行纯文本，对 `advisories.json` 原始字节签名：

```text
keyId:<16 位十六进制公钥 id>
<base64 Ed25519 签名>
```

## 3. 版本签名载荷与客户端校验步骤

每个版本的 `signature.value` 对以下 6 行 UTF-8 文本（**每行以 `\n` 结尾**）使用 Ed25519 私钥签名：

```text
desk-store-signature/v1
<商店 id>
<slug>
<version>
<sha256 小写十六进制>
<format>
```

目标系统安装或更新时须按顺序完成五步核验：

1. 校验 `format`、`requires.platform` 与全部 `capabilities` 均受当前系统支持；
2. 更新时比对 `migrations` 与本机已执行记录，发现历史迁移被改即拒绝；
3. 确认 `signature.keyId` 属于已固定公钥，并使用对应公钥验证签名载荷；
4. 下载安装包并核对字节 SHA-256 与签名记录完全一致；
5. 解压并按本机安全规则完整复检清单、扩展名、Wasm 导入表与迁移文件，再进入安装确认。

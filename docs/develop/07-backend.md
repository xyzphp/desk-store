# 后端开发

格式 2 应用可携带编译为 WebAssembly（WASI preview 1 reactor）的 Go 后端模块（ABI 1）。目标系统按请求实例化执行，按清单白名单提供隔离 SQLite、受限文件目录、安装配置、外部 HTTP、代理、平台能力、个人令牌 API、公开回调与定时任务。

完整底层协议见 [后端模块、存储与数据库迁移规范](../spec/02-backend.md)。

> **无状态执行模型**：每次请求独立实例化、结束后销毁，请求间不共享内存；持久状态必须写入 `db_call`、`kv_call` 或 `/data` 受限目录。

## 1. 目录结构与 `build.json`

后端是位于 `apps/<slug>/backend/` 的独立 Go 模块，根目录配置 `build.json`：

```json
{
  "backend": { "toolchain": "go@1.27", "abi": 1 }
}
```

禁止提交预编译的 `package/backend/app.wasm`。`appcheck` 与 CI 以固定参数编译：

```sh
GOOS=wasip1 GOARCH=wasm CGO_ENABLED=0 GOFLAGS=-mod=readonly \
  go build -buildmode=c-shared -trimpath -buildvcs=false -ldflags=-buildid= -o app.wasm .
```

独立应用在自己的 `backend/` 目录执行 `go mod init example.com/my-app/backend`，再执行 `go get github.com/xyzphp/desk-store/sdk/appkit@main` 和 `go mod tidy`，把 Go 解析后的固定版本与校验文件随源码保存。工具安装与独立目录流程见 [开发 Skill](08-development-skill.md)。

在商店仓库内开发时，可在 `backend/go.mod` 使用相对路径引用内置 SDK：

```text
module example.com/my-app/backend

go 1.27.3

require github.com/xyzphp/desk-store v0.0.0

replace github.com/xyzphp/desk-store => ../../..
```

## 2. 使用 Go SDK（`sdk/appkit`）

支持智能体主人数据委托的宿主可在 `RequestContext.DataAccount` 提供数据主体的 `ID` 和 `ReadOnly`。仅声明按行个人存储、无共享和公开存储的私有后端 MCP 工具可适配，`appkit.Me()` 与 account KV 由宿主限定到已授权的账号行，模块的实际调用者保持智能体。旧宿主和普通调用省略此字段。授权、只读限制、撤销及文件边界见[请求上下文](../spec/02-backend.md#32-请求与响应信封)。

`c.User()` 始终返回实际调用者。私有调用中，普通账号可通过可选的 `OwnedAgentIDs` 获取本人智能体编号，业务应用可据此提供受限的协作读写。具体边界见[请求上下文](../spec/02-backend.md#32-请求与响应信封)。旧宿主省略时按空列表处理，应用权限与平台能力仍以实际账号校验。

协作编辑涉及附件时，使用 `FileReferenceAddForOwner` / `FileReferenceRemoveForOwner` 维护原账号登记的命名引用，避免生成错误归属或留下占用。仅支持主人和本人智能体之间，新增引用必须已有同应用授权，完整约束见[宿主函数](../spec/02-backend.md#33-宿主函数模块名-host)。普通本人引用继续使用 `FileReferenceAdd` / `FileReferenceRemove`。

`github.com/xyzphp/desk-store/sdk/appkit` 按能力拆分宿主绑定，**未调用的函数不会进入 Wasm 导入表**：

```go
package main

import (
	"net/http"

	"github.com/xyzphp/desk-store/sdk/appkit"
)

func buildRouter() *appkit.Router {
	r := appkit.NewRouter()
	r.Get("/items", func(c *appkit.Context) {
		db := appkit.OpenDB("shared")
		rows, err := db.Query(`SELECT id, title FROM items ORDER BY id DESC`)
		if err != nil {
			c.Error(http.StatusInternalServerError, err.Error())
			return
		}
		defer rows.Close()
		var items []map[string]any
		for rows.Next() {
			var id int64
			var title string
			if err := rows.Scan(&id, &title); err == nil {
				items = append(items, map[string]any{"id": id, "title": title})
			}
		}
		c.JSON(http.StatusOK, map[string]any{"ok": true, "items": items})
	})
	return r
}

//go:wasmexport handle
func handle() int32 {
	return appkit.Dispatch(buildRouter())
}

func main() {}
```

单请求默认超时 `5` 秒、内存 `64 MB`、并发 `8`、请求与响应信封各 `1 MB`；可在 `backend.limits` 中将超时最高设至 `30000 ms`、内存最高设至 `256 MB`。

## 3. 路由、审计日志与个人令牌

应用内部加密密钥可声明为 `{ "key": "vault_key", "title": "加密主密钥", "secret": true, "managed": true }`。宿主会在确认安装时自动派生并加密保存，安装与配置表单省略该项。更新保留旧值，生命周期迁移使用同一值，模块通过 `appkit.Config("vault_key")` 读取。该功能要求目标系统支持 `backend.config.managed`。派生与备份合同见[系统托管配置](../spec/02-backend.md#系统托管配置)。本地 `sdk/apphost` 测试通过 `WithConfig` 显式注入测试密钥。

在 `backend.routes` 声明全部接口（≤ 64 条）：

```json
{
  "backend": {
    "runtime": "wasm",
    "abi": 1,
    "module": "backend/app.wasm",
    "token_scopes": [
      { "id": "read", "label": "读取", "description": "读取列表与详情" },
      { "id": "write", "label": "写入", "description": "创建或修改数据" }
    ],
    "routes": [
      { "path": "/items", "methods": ["GET"], "visibility": "app", "token_scope": "read" },
      {
        "path": "/items",
        "methods": ["POST"],
        "visibility": "permission:item.write",
        "token_scope": "write",
        "audit": { "action": "create_item", "label": "新建记录" }
      },
      { "path": "/me/prefs", "methods": ["PUT"], "visibility": "app", "audit": { "mode": "off" } },
      { "path": "/public/items", "methods": ["GET"], "visibility": "public", "rate_limit": "60/min" }
    ]
  }
}
```

- **可见性（`visibility`）**：`public`（匿名只读 `public` 存储）、`signed_in`（任意登录用户）、`app`（获授本应用用户）、`permission:<name>`（需指定应用内子权限）；
- **操作日志（`audit`）**：默认（或 `mode: "write"`）自动记录已认证写操作（建议填写固定 `action` 与 `label`）；`mode: "all"` 全量入账（禁止用于 `public`）；`mode: "off"` 关闭入账且不能写 `action` / `label`；
- **个人令牌（`token_scopes`）**：最多 16 项，非公开路由绑定 `token_scope` 后支持 `Authorization: Bearer` 访问（`c.Entry() == "token"`），仍强制校验账号实时权限并禁用 `api_call`。

## 4. 三类隔离存储与数据库迁移

| 范围 | SQLite 数据库 | 文件目录 | 边界说明 |
| --- | --- | --- | --- |
| `shared` | 共享库 | `/data/shared` | 授权用户经后端访问，由后端按 `c.Permissions()` 鉴权 |
| `public` | 公开库 | `/data/public` | 后端可读写；`public` 路由与入口严格只读 |
| `account` | 个人库（按行存放） | `/data/me` | 所有账号的个人数据在同一个库，宿主在每条语句上限定当前登录账号的行，显式授权的主人数据委托使用独立数据主体的行 |

- 新版本的个人数据必须声明 `backend.storage.account_mode: "rows"`（旧的“每账号一个库”只为已发布版本保留，商店不再接受新版本使用）。个人库每张表第一列为 `_owner_id INTEGER NOT NULL`；主键用 `PRIMARY KEY (_owner_id, id)`（按账号编号）或单列 `id INTEGER PRIMARY KEY`（全局编号）；唯一约束和外键都以 `_owner_id` 开头；不允许视图和触发器。完整规则见[规范第 5 节](../spec/02-backend.md)。
- 个人数据不能用原始 SQL，只能用 `appkit.Me()`：`Me().Table("notes").Select / Aggregate / Insert / InsertWith / Update / Delete`，条件用 `appkit.Eq`、`In`、`Prefix`、`And`、`Or` 等构造；`Me().Begin()` 开启个人库事务。模块看不到也不能设置 `_owner_id`。

```go
notes := appkit.Me().Table("notes")
_, err := notes.Insert([]string{"id", "title"}, []any{1, "第一条"})
where := appkit.Prefix("title", "第")
res, err := notes.Select(appkit.SelectOptions{Columns: []string{"id", "title"}, Where: &where, Limit: 50})
stats, err := notes.Aggregate(appkit.AggregateOptions{Aggregates: []appkit.Agg{{Fn: "count", As: "n"}}})
```

- 已发布的旧模式应用第一次改为按行存放时，可以重新编写 `account` 迁移（重新从 `0001` 编号）；目标系统更新时会把各账号的旧库合并进个人库，所以新表要保留旧表的全部表名与列名（列可以增加，不能删除或改名）。
- 可选 `backend.storage.dialects`（必须包含 `sqlite`）声明另外提供的 MySQL / PostgreSQL 迁移，放在 `backend/migrations-mysql/<scope>/`、`backend/migrations-postgres/<scope>/`，编号与 SQLite 迁移一一对应。`appkit.DB(scope).Info()` 返回当前方言。
- 多方言时 `shared` / `public` 的运行时 SQL 统一用 `?` 占位符，只在方言不同的地方分支，常见的有：
  - 取新行编号：SQLite / MySQL 用 `LastInsertId()`，PostgreSQL 用 `QueryRow(insert + " RETURNING id")`；
  - 冲突忽略：SQLite `INSERT OR IGNORE`，PostgreSQL `INSERT ... ON CONFLICT DO NOTHING`，MySQL `INSERT ... ON DUPLICATE KEY UPDATE <主键列> = <主键列>`；
  - 冲突合并：SQLite / PostgreSQL `ON CONFLICT(<列>) DO UPDATE SET c = excluded.c`，MySQL `ON DUPLICATE KEY UPDATE c = VALUES(c)`（会匹配任一唯一索引，表上只有主键时与前者等价）；
  - 建表：SQLite `INTEGER PRIMARY KEY AUTOINCREMENT` 对应 MySQL `BIGINT AUTO_INCREMENT`、PostgreSQL `BIGINT GENERATED BY DEFAULT AS IDENTITY`；MySQL 的 `TEXT` 列默认值写成表达式 `DEFAULT ('')`，带索引或主键的文本列用 `VARCHAR(n)`，`CREATE INDEX` 不支持 `IF NOT EXISTS`；PostgreSQL 迁移里显式插入编号后用 `ALTER TABLE t ALTER COLUMN id RESTART WITH <下一个编号>` 调整序列。
  - MySQL 的 `UPDATE` 影响行数只计实际变化的行；用影响行数判断乐观锁时，`SET` 里带上 `revision = revision + 1` 之类必变的列。

  `apps/articles/backend/dialect.go`（集中改写）与 `apps/todo-collab/backend/main.go`（`insertReturningID`）是两种写法的示例。
- 表结构变更全部通过 `package/backend/migrations/<scope>/NNNN_<名称>.sql` 完成（四位编号从 `0001` 严格递增）；
- 运行时 `db_call` 禁止 DDL、`ATTACH`、`VACUUM`、`PRAGMA` 及访问保留表 `_app_migrations` / `_app_kv`；
- **已发布迁移不可修改、删除或重编号**，仅可向后追加；如需代码级数据转换，可导出可选入口 `migrate() -> i32` 并调用 `appkit.DispatchMigrate`；
- 迁移脚本固定使用 LF 换行，仓库通过 `.gitattributes` 的 `*.sql text eol=lf` 保持跨平台字节一致。发布前核对迁移摘要，已有脚本恢复为原始发布内容，内容调整另加新迁移。
- 宿主确认更新时先核对已有数据库的迁移账本，脚本摘要不一致或缺失时拒绝切换版本。按行存放的个人库在确认更新时统一迁移；旧模式的账号库新增迁移仍在该账号下次访问时执行。
- 大文件上传通过 `backendUpload` + `c.ParseUpload()`，大文件输出通过 `c.SendFile(...)` / `c.SendUserFile(...)`，详见 [文件与媒体](../platform/02-files-and-media.md)。

## 5. SDK 能力速查

| 能力 | `sdk/appkit` 调用 | 所需清单声明 |
| --- | --- | --- |
| SQLite / 事务 | `appkit.OpenDB(scope)` / `appkit.DB(scope)`（`shared` / `public`） | `backend.storage` |
| 个人数据 | `appkit.Me().Table(name)` / `appkit.Me().Begin()` | `backend.storage.account` + `account_mode: "rows"` |
| 键值存储（KV） | `appkit.KV(scope).Get / Set / Delete / List` | `backend.storage` |
| 受限文件与直传 | `appkit.DataPath`、`appkit.OpenData`、`appkit.RemoveData`、`c.ParseUpload()`、`c.SendFile(...)` | `backend.storage` |
| 安装配置与密钥 | `appkit.Config("key")` | `backend.config` 最多 24 项，超过 16 项要求宿主支持 `backend.config.extended` |
| 应用日志 | `appkit.LogDebug / LogInfo / LogWarn / LogError` | 无 |
| 外部 HTTP | `appkit.HTTPFetch(...)` / `appkit.NewHTTPClient()` | `backend.http.allow` |
| 任意公网只读访问 | `appkit.HTTPFetch(appkit.HTTPRequest{Method: "GET", URL: u, MaxBytes: 1 << 20})`；超出 `MaxBytes` 时 `resp.Truncated` 为 `true` | `backend.http.allow` 中 `{ "host": "*", "methods": ["GET"] }`（仅 GET / HEAD、默认端口、不得带 `Authorization` / `Cookie`，目标系统限流，管理员可关闭） |
| 声明式代理 / 系统 API | `appkit.ProxyFetch(...)` / `appkit.APICall(...)` | `proxies` / `gateway_api` |
| 平台设置 / 身份 / 通知 | `appkit.SettingsGet` / `IdentityMe` / `NotifySend` | `platform.uses` 或 `provides.settings` |
| 站点应用协作 | `appkit.PlatformCall("site.service", params, &result)` | `platform.uses: ["site.service"]`，后台协作还需要 `backend.site.tasks`。见[双向配置](../platform/01-capabilities.md#siteservice站点应用协作) |
| 引用 / 保存用户文件 | `appkit.FileReferenceRead`、`c.SendUserFile`、`appkit.FileSave` | `platform.uses`（`files.*`） |
| AI 文本补全 | `appkit.AIComplete(messages, options)`（`public` / `hook` 禁用） | `platform.uses: ["ai.complete"]` |
| 公开回调 / 定时任务 | `r.HandleHook(...)` / `r.HandleSchedule(...)` | `backend.hooks` / `backend.schedules` |
| 成员设置的定时 | `r.HandleSchedule(...)`、`schedules.Parse(c)`（`sdk/appkit/schedules`），`c.User()` 为设置任务的成员 | `backend.schedule_actions` 与 `platform.uses: ["schedules"]`，见[让成员设置定时](../platform/01-capabilities.md#schedules让成员设置定时) |

## 6. 本地单元测试（`sdk/apphost`）

使用 `github.com/xyzphp/desk-store/sdk/apphost` 可直接在宿主 Go 环境运行迁移并测试路由、权限隔离与能力替身，无需编译 Wasm：

```go
host, err := apphost.NewFromAppDir("..",
	apphost.WithAuthorizedUsers(1, 2),
)
if err != nil {
	t.Fatal(err)
}
defer host.Close()

resp, err := host.Do(appkit.RequestEnvelope{
	Method:  "GET",
	Path:    "/items",
	Context: appkit.RequestContext{User: &appkit.User{ID: 1, DisplayName: "Alice"}},
}, buildRouter())
```

## 7. 动态口令示例

[动态口令应用](../../apps/authenticator/README.md)的使用说明面向最终用户。本节记录其加密存储、恢复与后端接口，配套应用源码位于 `apps/authenticator`。

### 数据与恢复

- 名称、站点地址、账号名、密钥和 TOTP 参数由后端使用账号派生密钥和随机 nonce 的 AES-256-GCM 加密后，写入平台分配给该账号的 SQLite 库。桌面显示开关、记录 ID 和创建时间用于筛选与排序。新字段位于加密 JSON 中，旧条目缺省为空，读取与编辑沿用原表和原密钥。
- 系统按应用标识与配置键，从系统随机会话密钥派生应用专用主密钥，并通过平台的保密安装配置加密保存。每个账号再派生各自的口令加密密钥。安装与配置界面自动省略主密钥输入。
- 从 `1.0.0` 更新时沿用已配置的主密钥，原有口令继续使用原密钥。旧版尚未配置密钥的安装会在确认更新时自动初始化。重启和更新会保留密钥，配置密文损坏时停止更新并提示恢复备份。
- 完整备份须同时保留系统会话密钥、应用保密配置和账号数据。新安装自动派生的密钥，在同一系统与同一应用标识下重装可恢复。由旧版人工密钥升级的安装，卸载会移除该配置，重装恢复时须从完整备份恢复原应用配置。单独导出口令数据库不足以恢复口令。
- 桌面窗口和卡片接收名称、站点地址、账号名、当期口令、有效时间和显示标记。待导入的内容只在窗口内存中保留，刷新后需要重新选择文件或输入。导入不访问外部服务。
- 搜索、窗口隐私状态、逐条显隐选择、添加弹窗、待编辑记录及名称 / 站点 / 账号草稿经 `workspace.state` 保存。站点草稿只保存合法的 HTTP / HTTPS 地址，排除用户凭据、查询参数和片段。恢复时重新读取当前账号记录，编辑对象仍存在才显示编辑框，确认保存后才写入。密钥、验证码和文件内容均从恢复快照中排除，未提交密钥或正在识别文件时触发刷新保护。
- 原生桌面卡片的显隐偏好按账号与条目标识保存在当前浏览器，只保存布尔值。换码、卡片重建和刷新后保留，窗口和桌面可分别选择。
- 所有接口仅授权账号的未锁屏桌面会话可访问。浏览器的剪贴板记录由浏览器或操作系统管理。卡片默认展示所选口令，用户可逐条遮蔽显示。

### 后端合同

应用后端走平台的 `custom-apps/authenticator/backend`，所有路由声明 `visibility: app`，写入由平台校验 CSRF。

| 方法 | 路径 | 请求与响应 |
| --- | --- | --- |
| GET | `/entries` | `{entries: [{id, name, siteUrl, account, code, validForMs, periodMs, onDesktop}]}`，只列出本人记录，时间单位为毫秒 |
| GET | `/widget` | 返回 `{entries, cards}`，只列出本人选为桌面显示的记录。`entries` 保留原结构；`cards` 的每项为 `{id, title, subtitle, detail, value, validForMs, periodMs}`，依次对应 ID、口令名称、账号名、站点地址、当期口令及有效时间、周期。显式空数组表示没有选中项。卡片要求宿主支持 `widget.backend_read`，独立卡片要求新版宿主的原生集合视图 |
| POST | `/entries` | `{id, source, name?, siteUrl?, account?}`，名称允许为空，链接导入保留名称自动提取。ID 是客户端生成的 32 位小写十六进制随机值，成功 204。同 ID、同导入内容的重试成功 |
| PATCH | `/entries/{id}` | `{name?, siteUrl?, account?, onDesktop?}`，至少提供一项。名称去除首尾空白后为 0–100 字且无控制字符，空值清空名称。账号名最多 100 字且无控制字符。站点地址最多 2048 字节，接受绝对 HTTP / HTTPS 地址并排除用户凭据、查询参数和片段，账号和站点允许空值。信息修改重新加密记录，保留密钥、算法、位数、周期及未提供的字段，成功 204。并发修改或删除导致密文比较失败时返回 409 |
| DELETE | `/entries/{id}` | 删除指定记录，成功 204 |

主要异常为输入无效 `400`、未授权或锁屏 `403`、记录不存在 `404`、口令数量／ID 冲突或加密配置与数据不匹配 `409`、系统加密配置不可用 `503`。个人令牌与 MCP 无接口权限。操作日志由平台记录固定写操作。

界面复用宿主托管组件库的列表、搜索、开关、按钮、对话框、上传、CountdownProgress 与 ExpiringValue，独立卡片由 DesktopCard 提供统一样式。`1.3.0` 起要求托管组件库包含 `ExpiringValue.revealable`、`DesktopCard.headerless` 和 `Modal.titlebarPlatform`。应用使用盾牌、钥孔和计时环组合的 PNG 图标。二维码识别使用 Apache-2.0 许可的 jsQR，许可证随包保留。

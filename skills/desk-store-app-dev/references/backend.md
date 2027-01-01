# Go Wasm 后端

## 独立 Go 模块

在应用的 `backend/` 初始化模块并下载公开 SDK。命令中的模块名可按应用调整。

```sh
go mod init example.com/my-app/backend
go get github.com/xyzphp/desk-store/sdk/appkit@main
go mod tidy
```

提交 Go 命令生成的 `go.mod` 和 `go.sum`，保留解析后的固定版本。独立开发使用公开可下载模块地址。当前源码对外尚未发布的 SDK 功能需要配套提交版本。

在应用根目录的 `build.json` 合并后端声明。

```json
{
  "backend": { "toolchain": "go@1.26", "abi": 1 }
}
```

清单加入模块和路由。下面的无存储接口可用于最小打包联调。

```json
{
  "backend": {
    "runtime": "wasm",
    "abi": 1,
    "module": "backend/app.wasm",
    "routes": [{ "path": "/status", "methods": ["GET"], "visibility": "app" }]
  }
}
```

`backend/main.go` 的对应实现如下。

```go
package main

import "github.com/xyzphp/desk-store/sdk/appkit"

func router() *appkit.Router {
    r := appkit.NewRouter()
    r.Get("/status", func(c *appkit.Context) {
        c.JSON(200, map[string]any{"ok": true, "status": "ready"})
    })
    return r
}

//go:wasmexport handle
func handle() int32 { return appkit.Dispatch(router()) }

func main() {}
```

`appcheck` 自动用 `GOOS=wasip1 GOARCH=wasm CGO_ENABLED=0` 和 `-buildmode=c-shared` 构建模块，校验 ABI 1 导出及导入能力。交付可读源码，Wasm 文件由构建生成。

## 路由与数据

- `visibility: app` 要求当前用户有应用权限。更细粒度写操作声明 `access.permissions`，并使用 `permission:<name>`。身份取 `c.User()`，有效权限取 `c.Permissions()`。
- 个人数据声明 `backend.storage.account` 并用 `appkit.OpenDB("account")`，宿主为当前用户隔离存储。共享数据用 `shared`，业务行按拥有者或成员再次鉴权。公开内容使用 `public` 存储，公开路由在宿主默认强制只读。
- **公开表单入库**：需要接受匿名公网提交（如联系咨询、反馈表单）时，在清单对应路由显式声明 `"visibility": "public"`、`"public_intake": true` 与严格的 `"rate_limit"`（如 `"20/min"`）。后端必须校验并截断全部输入字段长度，仅写入目标表，绝不在公开读路由暴露已提交记录。
- **路由设计与批量排序**：常规增删改查保持 RESTful 风格；列表支持拖拽排序时新增如 `PUT /items/reorder` 路由，若清单使用通配路径 `/items/*`，后端需先匹配静态子路径 `/reorder` 再解析数字 ID。实体 `slug` 尽量由后端按名称自动生成并追加序号判重，避免要求用户手工维护。
- 每个请求重新实例化，持久状态写数据库、KV 或受限文件目录。写入使用参数化 SQL、事务和修订冲突，失败后保留原值。
- **多方言迁移与升级数据回填**：表结构放在 `package/backend/migrations/<scope>/0001_init.sql` 等连续编号文件中，**已发布迁移必须保持原始字节不可修改**，后续变更一律追加 `0002_*.sql` 并确保兼容声明的全部方言（`sqlite` / `mysql` / `postgres`）。当新版把原本硬编码的字段（如默认多语言文案）升级为可编辑数据库字段时，在初始化或读取路径增加**幂等回填逻辑**——仅补齐新字段为空的记录，绝不覆盖用户已编辑的内容、自定义上传或业务数据。
- **图片清洗与内置素材**：模板或展示类应用可将压缩后的默认图库（如 WebP）随包内置以实现开箱即用（注意总解压体积 ≤ 16 MiB、文件数 ≤ 500）。用户上传的新图片应声明 `platform.uses: ["image.sanitize"]`，经宿主解码重编码清洗后再落盘到应用私有/公开目录，不直接保存原始上传字节。
- 安装保密配置使用 `backend.config`，例如 `{ "key": "service_key", "title": "服务密钥", "secret": true }`，通过 `appkit.Config("service_key")` 读取。读取返回值为 `(value, configured, error)`，避免把内容写入日志或返回前端。
- 外部 HTTP 使用 `appkit.HTTPFetch` 与 `backend.http.allow`，已声明的服务代理使用 `appkit.ProxyFetch`，凭据由宿主代理配置管理。

默认执行限额为 5 秒、64 MiB、并发 8。包含种子数据初始化、大图处理或批量迁移的后端应在清单中显式调大 `backend.limits`（如 `timeout_ms: 20000`、`memory_mb: 128`），在合法上限内避免冷启动超时或 OOM。入口、存储和外联能力以当前校验工具的权限摘要核对。

## 其他能力

管理员共用且所有应用用户可读的设置用 `platform.provides.settings`，前端通过 settings 平台能力读取，后端用 `appkit.SettingsGet`。文件、媒体、通知、偏好和 AI 按需声明 `platform.uses`（如 `desktop.prefs`、`image.sanitize`、`ai.complete`）。使用 `ai.complete` 时不请求或接触模型密钥，通过 `responseFormat: "json"` 与严格提示词约束结构化输出，并保留容错解析与降级提示。

需要公网访问（如展示官网、公开文档）时配置 `surfaces.public`（可配默认别名如 `alias: "/my-site"`、`session: "none"`），并提供 `/public/ssr`、`/public/sitemap.xml` 与静态资源相对路径，使直达链接、搜索引擎与刷新路由均可正常工作。

时间固定的维护任务或公开回调，在清单登记 schedules / hooks 并使用对应 SDK 路由。

由用户决定时间的功能（到期提醒、定期整理等）声明 `backend.schedule_actions` 和平台能力 `schedules`，页面调用 `XYZOSSDK.platform.schedules.create` 打开系统窗口，由用户确认时间。到点后系统以该用户的身份调用声明的路由，应用不写定时器，也不另存时间和执行结果。用 `local_time` 判断今天是哪一天，响应中用 `summary` 写一句结果，能安全重复时才声明 `repeatable`。`list` 返回 `available: false` 时隐藏入口。见[示例](https://github.com/xyzphp/desk-store/blob/main/docs/platform/01-capabilities.md#schedules让成员设置定时)。

自动化、个人令牌或 MCP 接入需明确方法、权限范围与公开边界。公开任务和回调没有用户会话，按宿主允许的存储和能力执行。

本机单元验证可用公开 `sdk/apphost` 提供替身和隔离存储。测试账号隔离、缺少授权、版本迁移、修订冲突及上游失败，是否执行按当前任务分工。

完整字段与限额见 [后端指南](https://github.com/xyzphp/desk-store/blob/main/docs/develop/07-backend.md) 和 [ABI 1 合同](https://github.com/xyzphp/desk-store/blob/main/docs/spec/02-backend.md)。

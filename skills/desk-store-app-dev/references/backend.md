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
- 个人数据声明 `backend.storage.account` 并用 `appkit.OpenDB("account")`，宿主为当前用户隔离存储。共享数据用 `shared`，业务行按拥有者或成员再次鉴权。公开内容使用 `public` 存储，公开路由在宿主强制只读。
- 每个请求重新实例化，持久状态写数据库、KV 或受限文件目录。写入使用参数化 SQL、事务和修订冲突，失败后保留原值。
- 表结构放在 `package/backend/migrations/<scope>/0001_init.sql` 等连续编号文件中，已发布文件保持原始字节，后续追加迁移。
- 安装保密配置使用 `backend.config`，例如 `{ "key": "service_key", "title": "服务密钥", "secret": true }`，通过 `appkit.Config("service_key")` 读取。读取返回值为 `(value, configured, error)`，避免把内容写入日志或返回前端。
- 外部 HTTP 使用 `appkit.HTTPFetch` 与 `backend.http.allow`，已声明的服务代理使用 `appkit.ProxyFetch`，凭据由宿主代理配置管理。

默认执行限额为 5 秒、64 MiB、并发 8，按需求在合法范围内调整 `backend.limits`。入口、存储和外联能力以当前校验工具的权限摘要核对。

## 其他能力

管理员共用且所有应用用户可读的设置用 `platform.provides.settings`，前端通过 settings 平台能力读取，后端用 `appkit.SettingsGet`。文件、媒体、通知和 AI 按需声明 `platform.uses`。

需要定时任务或公开回调时，在清单登记 schedules / hooks 并使用对应 SDK 路由。自动化、个人令牌或 MCP 接入需明确方法、权限范围与公开边界。公开任务和回调没有用户会话，按宿主允许的存储和能力执行。

本机单元验证可用公开 `sdk/apphost` 提供替身和隔离存储。测试账号隔离、缺少授权、版本迁移、修订冲突及上游失败，是否执行按当前任务分工。

完整字段与限额见 [后端指南](https://github.com/xyzphp/desk-store/blob/main/docs/develop/07-backend.md) 和 [ABI 1 合同](https://github.com/xyzphp/desk-store/blob/main/docs/spec/02-backend.md)。

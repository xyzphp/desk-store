# 独立开发与打包

## 工具

需要 Go 1.26.10 或兼容版本。含前端构建的应用使用商店登记的 Node 22 与 pnpm。Go Wasm 应用构建使用 `go@1.26`，编译工具链会影响模块体积与可复现性。

本机默认 Go 次版本更高时，运行后端构建可将本次进程的 `GOTOOLCHAIN` 设为 `go1.26.10`，与商店发布使用的版本一致。

```sh
go install github.com/xyzphp/desk-store/cmd/appcheck@main
```

Go 把可执行文件写入 `go env GOBIN` 指定的目录，未设置时为 `go env GOPATH` 的 `bin/`。从该目录调用 `appcheck`，或使用已有 PATH。用 `go version -m` 查看该可执行文件记录的模块版本，将后续安装命令的 `@main` 固定为该版本。

也可以直接从任意目录调用工具，下面的显式路径只读取当前应用。

```sh
go run github.com/xyzphp/desk-store/cmd/appcheck@main check ./apps/my-app
```

## 目录

```text
workspace/
  apps/my-app/
    package/
      manifest.json
      index.html
      icon.svg
    store.json
    README.md
    CHANGELOG.md
    LICENSE
    build.json             按需提供
    src/                   前端源码，含 pnpm-lock.yaml
    backend/               Go 模块，含 go.mod 和依赖校验文件
    screenshots/           商店截图
  my-app-1.0.0.zip          交付产物
```

应用根目录的允许项为上图所列内容。构建产物由 `appcheck` 合并到临时包目录，构建输出与 `package/` 文件重名会报错。输出 ZIP 保存在应用根目录之外。

最小格式 2 清单可从下面内容开始，纯静态页面也可把 `format` 改为 `1` 并移除 `requires`。

```json
{
  "format": 2,
  "slug": "my-app",
  "name": "我的应用",
  "version": "1.0.0",
  "description": "用一句话说明应用用途。",
  "entry": "index.html",
  "icon": "icon.svg",
  "requires": { "platform": 1 }
}
```

`store.json` 的最小内容如下，简介面向使用者说明用途。

```json
{
  "summary": "整理和查看自己的资料。",
  "category": "tools",
  "tags": ["工具"],
  "authors": [{ "name": "应用作者" }],
  "license": "MIT"
}
```

`slug` 为 2–32 位小写字母、数字和连字符，首尾为字母或数字。图标放在包根目录且最多 64 KiB，商店截图每张最多 512 KiB。格式 2 解压总大小最多 16 MiB，ZIP 最多 18 MiB，文件最多 500 个。普通单文件和壁纸媒体每个最多 2 MiB，Wasm 模块最多 8 MiB。

## 校验与更新

在 `workspace/` 运行已经安装的工具。

```sh
appcheck check ./apps/my-app
appcheck pack ./apps/my-app -o ./my-app-1.0.0.zip
appcheck summary ./apps/my-app
```

`check` 接受完整应用目录、含 `manifest.json` 的包目录或 ZIP。完整应用目录可以触发 `build.json` 构建。省略路径会读取当前目录的 `apps/`，独立开发优先写明路径。

把 ZIP 上传到自己的测试系统完成安装确认、授权和联调。更新已发布包时**必须严格递增语义版本号**（即便仅修改图标、文案或前端样式，已发布版本也不可同号覆盖），同步更新前端 `src/package.json` 版本与 `CHANGELOG.md`，并保持已发布数据库迁移的原始字节不变。只修改商店简介或 README 时可沿用包版本。

升级时留意权限摘要变化：`ui`、`ui.window-help`、`workspace.state`、`desktop.prefs`、`image.sanitize`、`files.pick`、`files.save`、`schedules` 属于静默能力，新增时宿主可直接平滑升级；而新增 `ai.complete`、外部域名、公开入库路由或配置项会进入更新变更清单，由管理员二次确认后安装。

### 本地签名镜像快速联调

高频迭代 UI 或升级迁移逻辑时，反复手传 ZIP 或等待远端 CI 会明显拖慢节奏，可在独立商店仓库中搭建本地测试镜像：

1. 用 `appcheck keygen` 生成**仅用于本机联调的测试密钥**，存放在 `.gitignore` 排除的本机文件（绝不提交仓库、绝不在日志或终端打印私钥内容），并在本机临时构建目录使用。
2. 编写本地脚本一键执行构建、签名与静态文件服务（响应头设 `Cache-Control: no-store`，避免浏览器或宿主缓存旧索引与旧图标）。
3. 在本机测试系统的「应用商店 → 商店源」添加该本机 HTTP 镜像并核对本地测试公钥指纹；后续每次改完代码只需重跑本地构建脚本，即可在商店内一键点击「更新」完成原地升级验收。
4. 真实发布仍完全交由远端受保护 CI 环境（`store-publish` Secret）签名，本机测试密钥与生产发布密钥严格隔离。

联调完成后，可将完整 `apps/my-app/` 源码交给商店维护者，也可按下文在作者仓库发布签名来源，再只提交仓库登记 PR。

## 在自己的仓库发布

无需提交到官方商店时，可在独立 GitHub 仓库中发布单个或多个应用的签名来源（公开仓库可用 Pages，私有仓库可将签名静态目录发布到独立分发分支如 `store-dist`）：

```sh
appcheck init-app-source -repo https://github.com/<owner>/<repo> -name "<应用名>" -slug <slug>
appcheck keygen
```

1. 把 `keygen` 输出的公钥写入 `store.config.json` 的 `keys`，私钥存入仓库受保护环境 `store-publish` 的 Secret `DESK_STORE_SIGNING_KEY`。
2. **`store.config.json` 中声明的 `repository` 必须与接入时填写的规范 GitHub 仓库地址完全一致**（如 `https://github.com/<owner>/<repo>`），否则宿主在读取商店信息时会因来源校验不一致而拒绝接入。
3. 公开仓库可在 GitHub 仓库设置中将 Pages 来源设为 GitHub Actions；私有仓库直接走 GitHub 分发分支时，在宿主添加商店源时配置具备只读内容权限的访问令牌（需要代理的网络环境按需配置商店源代理），无需额外自建文件服务器。
4. 推送到 `main` 后，安装者在目标系统直接输入 `https://github.com/<owner>/<repo>` 并核对公钥指纹即可安装和接收同源更新。

GPT 监控的 `xyzphp/codexMeter` 仓库采用专用 Release 流程。修改扩展包后递增清单版本和变更日志，推送 `main` 且命中工作流路径过滤时，`Publish App Source` 自动构建、签名并更新 `desk-store-source` Release，更新时最后上传索引。也可手动触发该工作流。安装者在支持该来源的目标系统填写仓库地址并核对指纹。通用初始化命令仍生成 Pages 工作流，Release 地址解析目前仅对 GPT 监控适配，其他应用采用这一方式前需完成宿主地址及资源路径适配。详细发布步骤与排查见下方独立发布文档。

完整目录、构建与独立发布合同见 [目录规范](https://github.com/xyzphp/desk-store/blob/main/docs/develop/02-app-directory.md)、[校验工具](https://github.com/xyzphp/desk-store/blob/main/docs/develop/06-appcheck.md) 和 [在自己的仓库发布](https://github.com/xyzphp/desk-store/blob/main/docs/develop/09-publish-own-repo.md)。

## 登记到综合商店

源码和发布工作流保留在作者的公开 GitHub 仓库。先发布有效的单应用签名来源，再向商店 `store.config.json` 的 `externalApps` 追加登记 PR，提供 `slug`、规范仓库地址 `repository`、作者来源 `storeId`、Pages 或 Release 的 `dataURL`，以及已核对指纹的 Ed25519 公钥 `keys`。

综合商店构建时校验作者身份、签名、SHA-256 和包内清单，原样收录 ZIP，并以综合商店身份签署分发记录，同时保留作者签名。作者发新版后，综合商店下一次 `Publish` 构建核验并同步。首次登记、公钥或渠道调整均由维护者审核。已发布版本不可换包，迁移历史保持不可变。

完整字段、审核材料、更新与退出规则见[登记外部仓库应用](https://github.com/xyzphp/desk-store/blob/main/docs/develop/10-register-external-app.md)。GPT 监控是独立 Release 来源登记到综合商店的示例。

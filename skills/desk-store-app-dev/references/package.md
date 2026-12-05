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

把 ZIP 上传到自己的测试系统完成安装确认、授权和联调。更新已发布包时提升版本号，补充 CHANGELOG，保留已发布数据库迁移的原始内容。只修改商店简介或 README 时可沿用包版本。

联调完成后，将完整 `apps/my-app/` 源码交给商店维护者或提交 PR。由商店 CI 构建、打包和签名，发布所需的签名材料由维护者管理。

## 在自己的仓库发布

无需提交到官方商店时，可在独立 GitHub 仓库中发布单个应用的签名来源（仓库内 `apps/` 仅放 1 个应用）：

```sh
appcheck init-app-source -repo https://github.com/<owner>/<repo> -name "<应用名>" -slug <slug>
appcheck keygen
```

1. 把 `keygen` 输出的公钥写入 `store.config.json` 的 `keys`，私钥存入仓库受保护环境 `store-publish` 的 Secret `DESK_STORE_SIGNING_KEY`。
2. 在 GitHub 仓库设置中将 Pages 来源设为 GitHub Actions；生成的工作流会调用 `xyzphp/desk-store/.github/workflows/publish-single-app.yml@main` 完成无密钥构建、受保护签名与部署。
3. 推送到 `main` 后，安装者在目标系统直接输入 `https://github.com/<owner>/<repo>` 并核对公钥指纹即可安装和接收同源更新。

完整目录、构建与独立发布合同见 [目录规范](https://github.com/xyzphp/desk-store/blob/main/docs/develop/02-app-directory.md)、[校验工具](https://github.com/xyzphp/desk-store/blob/main/docs/develop/06-appcheck.md) 和 [在自己的仓库发布](https://github.com/xyzphp/desk-store/blob/main/docs/develop/09-publish-own-repo.md)。

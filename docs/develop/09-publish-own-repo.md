# 在自己的仓库发布

独立来源发布后，还可以只向综合商店提交仓库登记 PR。综合商店在构建时校验作者签名并原样收录安装包，用户通过综合商店源安装。见[登记外部仓库应用](10-register-external-app.md)。

应用作者可以在自己的 GitHub 仓库中发布单个应用，由 CI 构建并签名，安装者在目标系统添加仓库地址并核对指纹。当前通用工具生成 GitHub Pages 发布流程，第 1–5 节介绍这一方式。GPT 监控使用专用的 GitHub Release 来源，第 6 节说明其接入与维护边界。

要在一个仓库里发布多个应用，或使用私有仓库，改用 `appcheck init-github-store`，见[GitHub 仓库商店](../self-host/01-fork.md#5-github-仓库商店)。

仓库需要先发布可读取的签名目录和安装包，目标系统才可以安装。源码提交后，由配置好的 Actions 自动完成发布。

## 1. 目录准备

仓库中将应用源码放在 `apps/<slug>/` 下（与提交到官方商店的目录结构完全一致），且**单应用仓库的 `apps/` 下只能包含 1 个应用**：

```text
my-app-repo/
├── apps/
│   └── weather/
│       ├── package/
│       ├── store.json
│       ├── README.md
│       ├── CHANGELOG.md
│       └── LICENSE
├── store.config.json                  # 由 init-app-source 生成
└── .github/workflows/publish-app.yml  # 由 init-app-source 生成
```

## 2. 生成配置与发布工作流

在 `apps/<slug>/store.json` 的 `authors` 中填写作者个人或团队名称，`url` 指向作者主页。GitHub 作者可填写 `{ "name": "alice", "url": "https://github.com/alice" }`，应用源码仓库单独填写在 `repository`。

安装 `appcheck` 后，在仓库根目录执行 `init-app-source`：

```sh
go install github.com/xyzphp/desk-store/cmd/appcheck@main
appcheck init-app-source -repo https://github.com/alice/weather -name "天气" -slug weather
```

该命令生成两个文件：

- `store.config.json`：写入 `"scope": "app"`、派生的商店标识（`gh-alice-weather`）、`repository` 以及 GitHub Pages 主页地址 `https://alice.github.io/weather/`。
- `.github/workflows/publish-app.yml`：调用 `xyzphp/desk-store/.github/workflows/publish-single-app.yml@main`，沿用两段式安全边界（无密钥 `build` → 受保护环境 `sign` → `deploy` 到 GitHub Pages），安装包直接放在 `api/v1/packages/` 下与数据同域。

## 3. 配置签名密钥与 GitHub Pages

1. 本地生成 Ed25519 签名密钥对：

```sh
appcheck keygen
```

2. 将输出的公钥对象（含 `id`、`algorithm`、`key`）写入 `store.config.json` 的 `keys` 数组，并把公钥指纹公布在仓库 README，方便安装者在添加来源时人工核对。
3. 在 GitHub 仓库的 **Settings → Environments** 新建受保护环境 `store-publish`（Deployment branches 限制为 `main`），在环境中新增 Secret `DESK_STORE_SIGNING_KEY`，填入 `keygen` 输出的私钥。私钥只存放在该环境中，切勿提交到仓库。
4. 在 **Settings → Pages** 将发布来源（Source）改为 **GitHub Actions**。

## 4. 本地校验与推送发布

推送前先在本地核验应用目录：

```sh
appcheck check
```

当 `store.config.json` 声明了 `"scope": "app"` 时，`appcheck check` 与 `appcheck build` 都会强制校验 `apps/` 恰好包含 1 个应用。推送到 `main` 后，工作流自动构建、签名并部署至 `https://<owner>.github.io/<repo>/api/v1/`。

## 5. 在目标系统中添加并安装

管理员在目标系统打开「应用管理 → 商店源」，输入仓库地址：

```text
https://github.com/alice/weather
```

系统会自动将其转换为 `https://alice.github.io/weather/`，校验 `store.json` 的 `scope: "app"` 与 `index.json` 仅含 1 个应用，并展示 Ed25519 公钥指纹。核对无误后确认添加，系统会直接进入该应用的安装确认流程；后续作者推送新版本后，系统照常检查同源更新。

GitHub 单应用来源与标准自建商店共用 Ed25519 公钥固定、版本签名核验、ZIP SHA-256 校验与本机包复检流程。

## 6. GPT 监控的 Release 来源

[codexMeter](https://github.com/xyzphp/codexMeter) 中的 `apps/chatgpt-monitor/` 独立维护 GPT 监控。支持该来源的目标系统对这个仓库配置了专用的 Release 地址解析，管理员填写以下仓库地址即可接入。

```text
https://github.com/xyzphp/codexMeter
```

作者在该仓库维护以下发布流程。

1. 修改 `apps/chatgpt-monitor/` 内的源码。安装包内容变化时，递增 `package/manifest.json` 的版本并补充 `CHANGELOG.md`。
2. 本地使用工作流固定版本的 `appcheck` 执行校验，再推送到 `main`。变更涉及 `apps/chatgpt-monitor/**`、`store.config.json` 或 `.github/workflows/publish-app.yml` 时，自动触发 **Publish App Source**，也可在 Actions 手动运行。
3. 工作流依次执行无密钥构建、受保护环境 `store-publish` 中的签名与核验、Release 附件上传。签名私钥保存在该环境的 `DESK_STORE_SIGNING_KEY`，公钥及指纹由仓库公开。
4. 工作流自动创建或更新专用的 [`desk-store-source` Release](https://github.com/xyzphp/codexMeter/releases/tag/desk-store-source)，将目录、应用详情、图标和 ZIP 平铺为附件，并在更新时最后上传 `index.json`。
5. 发布成功后，安装者添加仓库地址，核对仓库 README 公布的指纹，再确认安装。已安装用户刷新来源并确认更新。

目标系统从以下地址读取来源元数据。

```text
https://github.com/xyzphp/codexMeter/releases/download/desk-store-source/store.json
```

其余附件包括 `index.json`、`chatgpt-monitor.json`、`icon.svg` 和带版本号的 `chatgpt-monitor-<version>.zip`。版本签名和安装包摘要继续按标准协议校验。

Release 承担当前 GPT 监控来源的目录与安装包分发，安装读取可独立于 Pages 运行。已有来源保留原来源标识和公钥，支持该来源的宿主会将实际读取地址转到 Release。扩展包连接的额度服务仍需单独部署，连接参数在安装时填写。

此 Release 解析目前仅适用于 GPT 监控。`appcheck init-app-source` 与通用 `publish-single-app.yml` 仍生成 Pages 流程，其他仓库需按第 1–5 节发布。为其他应用采用 Release 分发时，需要先完成目标系统的地址解析及相对资源路径适配，并维护对应发布工作流。

## 7. 更新与失败排查

| 情况 | 检查方式 |
| --- | --- |
| 已推送源码，添加来源仍失败 | 确认对应 Actions 已完成，来源元数据、索引、应用详情和 ZIP 均可读取。GPT 监控应检查 `Publish App Source` 和 `desk-store-source` 附件 |
| 推送后没有触发 GPT 监控发布 | 核对分支和路径过滤。仅修改其他服务文件时，可按需要手动运行 `Publish App Source` |
| 提示版本内容已变化 | 安装包内容变化后递增应用版本，保留已发布安装包和数据库迁移的原始内容，再重新发布 |
| 提示签名或公钥不匹配 | 核对 `store.config.json` 的公钥和受保护环境中的签名密钥是否成对，按可信渠道重新核对指纹 |
| 已从其他商店安装同名应用 | 在新来源详情使用「更换来源并安装」，核对权限与配置后确认。后续更新由所选来源负责 |

工作流的触发条件、工具版本和构建参数以作者仓库中的实际配置为准。签名私钥、服务访问密钥和运行时配置应保存在各自的受保护位置。

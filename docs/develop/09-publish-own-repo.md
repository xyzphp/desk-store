# 在自己的仓库发布

如果不准备向官方商店提交 Pull Request，也可以直接在自己的 GitHub 仓库中发布单个应用。仓库通过可复用 GitHub Actions 工作流构建、签名并部署到 GitHub Pages，输出与标准商店相同的 `api/v1/` 静态数据与 Ed25519 签名；目标系统输入仓库地址后，按确定规则转换为 GitHub Pages 地址并核对指纹，全程不依赖 GitHub API。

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

管理员在目标系统打开「应用管理 → 管理 → 商店源」，输入仓库地址：

```text
https://github.com/alice/weather
```

系统会自动将其转换为 `https://alice.github.io/weather/`，校验 `store.json` 的 `scope: "app"` 与 `index.json` 仅含 1 个应用，并展示 Ed25519 公钥指纹。核对无误后确认添加，系统会直接进入该应用的安装确认流程；后续作者推送新版本后，系统照常检查同源更新。

> **安全边界**：GitHub 单应用来源与标准自建商店共用同一套 Ed25519 公钥固定、版本签名核验、ZIP SHA-256 校验与本机包复检流程，不绕过任何安全步骤，也不调用 GitHub API。

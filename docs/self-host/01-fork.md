# 部署与运维

Desk Store 由纯静态站点和签名 CLI 组成。团队 Fork 仓库并配置自有 Ed25519 签名密钥，即可搭建公开或带令牌鉴权的内部应用商店。

> **关键约束**：`store.config.json` 中的 `id` 会写入每个版本的签名内容，**首次发布后不可修改**；签名私钥严禁入库或暴露给无保护的 PR 工作流。

## 1. 修改 `store.config.json`

```json
{
  "id": "team-store",
  "name": "团队应用商店",
  "description": "团队内部应用分发商店。",
  "homepage": "https://store.example.com/",
  "repository": "https://github.com/<owner>/<repo>",
  "access": "public",
  "keys": []
}
```

`access` 设为 `"public"` 表示公开商店，设为 `"token"` 表示访问时需携带 `Authorization: Bearer <令牌>`。

`externalApps` 可登记作者独立发布的公开单应用来源。每项固定应用标识、GitHub 仓库、来源 ID、数据目录和作者公钥。构建时核验并原样收录 ZIP，签名作业再以本商店身份签署分发记录。配置与更新规则见[登记外部仓库应用](../develop/10-register-external-app.md)。来源读取或核验失败时本次构建失败，上次发布继续提供服务。

维护者可以将要从商店删除的应用标识加入可选的 `removedApps` 数组，并移除对应的 `apps/<slug>/` 目录。构建会跳过这些标识的历史记录，发布数据中也会移除详情、资源和站内安装包。请保留数组中的标识，防止从旧索引重新合并。已发布的 GitHub Release 与已安装副本各自由原有渠道管理。

网站头部、页脚和安装说明中的系统官网入口由 `web/.env` 的 `VITE_SYSTEM_SITE` 控制，默认指向 XYZOS 官网。可以换成自己的网址，以 `/` 结尾，留空时不显示。`store.config.json` 的 `homepage` 同时用作搜索引擎收录的规范网址，请改成自己的商店地址。

`homepage` 指向 GitHub Pages 之外的副本时，另加 `"publishURL"`，填写 Pages 地址，以 `/` 结尾。发布和检查流程从这里读取已发布的版本，避免副本同步较慢时漏掉刚发布的版本。省略时使用 `homepage`。系统名称和源码仓库地址在 `web/src/site.ts` 中修改。

## 2. 生成并托管签名密钥

```sh
go run ./cmd/appcheck keygen
```

- 将标准错误输出的公钥对象加入 `store.config.json` 的 `keys` 数组并提交；
- 在 GitHub 仓库 **Settings → Environments** 创建受保护环境 `store-publish`（仅允许 `main` 分支部署），将私钥存为环境 Secret `DESK_STORE_SIGNING_KEY`；
- 将公钥指纹公布在可信文档中，供管理员添加商店源时人工核对。

## 3. 启用自动发布（GitHub Pages）

在 **Settings → Pages** 中将来源设为 **GitHub Actions**。每次推送 `main` 后，`Publish` 工作流按最小权限分阶段执行：

1. **无密钥构建作业**：校验全部应用目录、执行可复现构建、打包新版本并合并线上历史版本元数据；
2. **受保护签名作业（`store-publish`）**：读取签名私钥签署新版本记录与 `advisories.json`，并上传安装包至 GitHub Release（标签 `<slug>@<version>`）；
3. **发布静态站**：构建 `web/` 并部署到 Pages。

安装包上传会核对生成文件的 SHA-256，并检查各应用当前版本的 Release 资源。重新执行工作流时，会补齐缺少的 Release 或安装包，已有同名资源保留。上传错误会使签名作业失败，避免目录上线后下载地址仍不可用。

升级共享 SDK 或 `desk-ui` 子模块后，引用这些源码的应用可能生成不同的安装包。发布前以相同工具链、LF 源码检出执行 `appcheck build -previous <已发布的 api/v1 地址>`，为内容变化的应用更新清单版本及变更日志。具体处理见[校验与打包](../develop/06-appcheck.md#5-常见校验错误速查)。

## 容器部署

`Publish` 的 `image` 作业下载签名完成的 `store-site-signed` 静态产物，使用 `Dockerfile` 构建 Linux/amd64 镜像并推送至 `ghcr.io/<owner>/<repo>`。镜像带提交号和 `latest` 标签，工作流摘要记录 digest，部署时使用该 digest 锁定版本。GitHub Pages 与容器使用同一份签名数据，现有安装包下载地址随该数据一起发布。

运行镜像包含静态站点和 Go 文件服务，以非 root 用户运行，监听 8080，`GET /healthz` 返回 200。`.dockerignore` 仅纳入服务源码和 `dist/site`，签名密钥由受保护的 `store-publish` 作业使用，镜像发布通过作业自带的 `GITHUB_TOKEN` 认证。SSH 主机、私钥、known_hosts 与服务器运行配置在部署环境中维护。

服务器上按已发布 digest 设置镜像，默认只映射回环端口供同机反向代理访问。

```sh
export STORE_IMAGE='ghcr.io/<owner>/<repo>@sha256:<digest>'
export STORE_PORT=18083
docker compose -f deploy/compose.yml up -d
curl -fsS http://127.0.0.1:18083/healthz
```

`STORE_BIND_ADDRESS` 控制宿主机监听地址，默认 `127.0.0.1`。容器静态服务支持 HEAD 与 Range，目录列表关闭，GET / HEAD 之外返回 405。网站使用相对资源地址和 hash 路由，反向代理可将挂载前缀转发到容器根路径。自定义域名后，在系统中登记该站点的 `/api/v1/` 为商店源并核对原签名公钥。

本地构建前先生成网站，使用本地预览产物时镜像仅供本地验证。生产镜像由工作流中的已签名产物构建。

```sh
pnpm build
docker build --platform linux/amd64 -t desk-store:local .
```

## 4. 私有令牌商店部署

需要访问控制时，将 `access` 设为 `"token"`，构建时**不传 `-download-base`**（使安装包输出到 `api/v1/packages/`），并将 `dist/site/` 托管在带 Bearer 校验的静态服务器后：

```sh
go run ./cmd/appcheck build -out dist/public
go run ./cmd/appcheck sign -out dist/public
pnpm --dir web build
```

Nginx 示例配置：

```nginx
server {
  listen 443 ssl;
  server_name store.example.com;
  root /var/www/desk-store;

  location /api/v1/ {
    if ($http_authorization != "Bearer <替换为强随机令牌>") {
      return 401;
    }
    try_files $uri =404;
  }

  location / {
    try_files $uri /index.html;
  }
}
```

## 5. GitHub 仓库商店

不需要商店网站时，可以只用一个 GitHub 仓库发布。公开和私有仓库的做法相同，仓库里放一个或多个应用都可以。

```sh
go install github.com/xyzphp/desk-store/cmd/appcheck@main
appcheck init-github-store -repo https://github.com/<owner>/<repo>            # 公开仓库
appcheck init-github-store -private -repo https://github.com/<owner>/<repo>   # 私有仓库
appcheck keygen
```

1. 在仓库目录运行 `init-github-store`，生成 `store.config.json` 和 `.github/workflows/publish-store.yml`。商店 ID 由仓库地址得出，首次发布后不可修改。已有同名文件时不覆盖，需要时加 `-force`。
2. 每个应用放进 `apps/<slug>/`，目录结构见[应用目录](../develop/02-app-directory.md)。
3. 运行 `keygen`，把公钥对象加入 `store.config.json` 的 `keys`，私钥存为 `DESK_STORE_SIGNING_KEY`。公开仓库以及 Pro、Team、Enterprise 账号的私有仓库，在 **Settings → Environments** 创建 `store-publish` 环境并存为环境 Secret，建议只允许 `main` 分支部署。GitHub Free 的私有仓库没有环境 Secret，改在 **Settings → Secrets and variables → Actions** 保存；此时能写入仓库的人都可能用到这把私钥，请只给可信的人写权限。
4. 推送 `main`。工作流先在没有私钥的作业里校验和构建，再由另一个作业签名，把结果提交到 `store-dist` 分支。没有配置私钥时跳过签名和发布，并给出提示。

安装者在系统的「商店来源」中选择「GitHub 仓库」，填写仓库地址并核对指纹。私有仓库还要填写细粒度令牌，只选这个仓库，`Contents` 设为 `Read-only`。GitHub 会缓存分支文件约 5 分钟，发布后稍等再检查更新。

工作流会核对 `store.config.json` 的 `repository` 与当前仓库一致，`access` 与仓库可见性一致（私有为 `token`，公开为 `public`）。仓库改名或切换可见性后需要同步修改配置。旧版本的安装包留在 `store-dist` 分支，更新不会使已有安装失效。

## 6. 密钥轮换与安全通告

- **平滑轮换密钥**：生成新密钥后，先把新公钥**追加**到 `keys` 并替换环境 Secret（保留旧公钥使历史版本可继续验签）；待全部客户端核对更新指纹后，再移除旧公钥。
- **发布安全通告**：通过 PR 更新 `advisories/` 源文件，合并后发布流水线会自动生成并签署 `api/v1/advisories.json` 与 `advisories.json.sig`，供客户端检查更新时向受影响版本告警。

# Desk Store

[![Check](https://github.com/xyzphp/desk-store/actions/workflows/check.yml/badge.svg)](https://github.com/xyzphp/desk-store/actions/workflows/check.yml)
[![Publish](https://github.com/xyzphp/desk-store/actions/workflows/publish.yml/badge.svg)](https://github.com/xyzphp/desk-store/actions/workflows/publish.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

面向浏览器桌面系统（例如 XYZOS）的开源应用商店。支持提交应用源码或登记作者独立仓库，由 CI 校验安装包并签名分发。商店网站与数据全部是静态文件，可部署在 GitHub Pages 或 Docker 容器中。

An open-source app store for browser desktops. Apps are submitted as source code through pull requests. CI validates, packs them deterministically and signs every release. The static website and its data can run on GitHub Pages or in a Docker container.

**商店网站 / Website：<https://xyzphp.com/store/>**

## 特点

- **源码评审**：应用在本仓库或作者仓库的 `apps/<slug>/` 下维护完整源码，评审可核对源码与版本差异。
- **可复现的安装包**：固定顺序、时间戳与存储方式打包，同一提交在任何机器上打出字节相同的 ZIP。
- **签名发布**：每个版本记录用 Ed25519 签名，系统安装前校验签名与 SHA-256，再完整校验安装包。
- **权限透明**：PR 检查与详情页都会列出应用访问的外部服务与系统接口，更新时列出权限变化。
- **静态、可自建**：没有服务器和数据库。Fork 仓库、配置签名密钥即可搭建团队自己的商店。
- **外部仓库登记**：作者在自己的仓库维护源码与签名来源，向商店提交登记 PR，构建时校验并收录安装包。
- **发布信息**：展示作者、外部仓库和源包下载快照，统计范围见[静态数据格式](docs/self-host/02-data-format.md)。

「雨窗」让雨珠贴着玻璃滑落，提供三组昼夜场景、自定义亮暗背景、水滴开关与三档密度。制作同类应用可参照[壁纸清单](docs/develop/03-manifest.md#动态壁纸)与[应用源码](apps/rain-window/README.md)。

「水族馆」提供鱼群游动与点击气泡，可选择十种鱼、数量、海底场景以及气泡大小和密度，见[应用源码](apps/aquarium/README.md)。

「自然风景」将森林、草原与星空合并为一个应用，通过应用设置切换，支持昼夜主题和动态偏好，见[应用说明](apps/nature-scenes/README.md)。

「每日风景」支持必应和自建 HTTPS 图片清单，提供每日定时、间隔、手动换图及最近 10 张幻灯片轮播，见[应用源码](apps/daily-scenery/README.md)与[自建图片源指南](docs/site/06-wallpaper-sources.md)。

「SSH 终端」支持私有和共享连接、交互终端、常用命令、SFTP 文件上传下载与只读文本预览，见[应用说明](apps/ssh-terminal/README.md)。

## 仓库结构

| 目录 | 内容 |
| --- | --- |
| `apps/` | 应用源码，一个应用一个目录 |
| `pkg/appspec/` | 安装包格式、清单校验、Wasm ABI 1 静态校验、权限摘要、签名与静态数据格式（Go） |
| `sdk/` | 后端开发 Go SDK（`sdk/appkit`）与零依赖本地测试运行器（`sdk/apphost`） |
| `skills/` | 可独立安装的应用开发 Skill 与网站下载包生成代码 |
| `cmd/appcheck/` | 校验、打包、生成数据与签名的命令行工具 |
| `internal/build/` | 构建本地源码应用、校验外部登记来源并生成商店静态数据 |
| `web/` | 商店网站（React + [`@xyzos/desk-ui`](https://github.com/xyzphp/desk-ui)） |
| `desk-ui/` | 组件库 desk-ui 的 git 子模块，网站直接使用其源码 |
| `docs/` | 使用商店、应用开发、平台能力与自建商店文档，网站构建时一并发布 |

## 开发应用

在独立目录开发时，可安装 [开发 Skill](docs/develop/08-development-skill.md)，再通过 `go install github.com/xyzphp/desk-store/cmd/appcheck@main` 获取工具。网站顶部「开发 Skill」提供 ZIP 下载与安装说明。Skill 覆盖前端、Go Wasm 后端、代理、壁纸及打包交付，源码位于 `skills/desk-store-app-dev/`。

按[快速开始](docs/develop/01-quick-start.md)创建 `apps/my-app`，再校验和打包。

```sh
go run ./cmd/appcheck check apps/my-app   # 校验
go run ./cmd/appcheck pack apps/my-app    # 打包后在自己的系统中手动安装测试
```

然后提交 Pull Request，规则见[提交与评审](docs/site/03-submit.md)。

源码保留在作者仓库时，先发布独立签名来源，再按[登记外部仓库应用](docs/develop/10-register-external-app.md)向商店提交 `externalApps` 登记。GPT 监控通过这一方式收录。

[动态口令](apps/authenticator/README.md)演示包内桌面卡片、按账号隔离存储和系统托管加密密钥的组合用法，[开发说明](docs/develop/07-backend.md#7-动态口令示例)记录加密与后端合同。

[魔方墙设计器](apps/cube-wall/README.md)演示系统生图、文件选择和保存、按账号隔离的作品库与拼装进度恢复。

## 本地预览网站

Go 版本以 `go.mod` 为准，应用构建使用 Node 22 与 pnpm。网站的组件来自 git 子模块 `desk-ui/`（按 `workspace:*` 直接使用源码，不经 npm），克隆时带上子模块：

```sh
git clone --recurse-submodules https://github.com/xyzphp/desk-store.git   # 已克隆的执行 git submodule update --init
pnpm install   # 在仓库根目录执行，网站与组件库同属一个工作区
pnpm start     # 生成并用本地联调密钥签名商店数据，再启动网站：http://localhost:5180
# 只改网站代码时可以直接 pnpm dev；改了 apps/ 后重新运行 pnpm data
```

网站首页的壁纸、最近更新和智能体应用取自商店数据，不需要单独维护。官网入口的网址在 `web/.env` 设置，本地预览默认指向 `http://localhost:5190/`。

更新组件库：`git submodule update --remote desk-ui`，运行 `pnpm install && pnpm typecheck && pnpm build` 后提交新的子模块指针。

本机默认 Go 为更高的次版本时，可为本次目录构建指定 `GOTOOLCHAIN=go1.26.10`。PowerShell 中先设置 `$env:GOTOOLCHAIN = 'go1.26.10'`，再运行 `pnpm data`，使后端应用的 Wasm 构建沿用商店声明的工具链。

## 容器部署

`Publish` 工作流从已签名的静态站点构建 `ghcr.io/xyzphp/desk-store`，提供提交号标签、`latest` 与 digest 引用。运行镜像由轻量 Go 静态文件服务和网站组成，容器端口为 8080，健康检查为 `/healthz`。使用 `deploy/compose.yml` 映射端口并交给现有反向代理，默认监听宿主机 `127.0.0.1:18083`。构建与签名边界见[部署与运维](docs/self-host/01-fork.md#容器部署)。

## 在系统中使用

管理员在「应用管理 → 商店源」中添加商店地址或 GitHub 单应用仓库地址，并核对签名公钥指纹；之后即可搜索、安装和更新应用。见[在系统中安装应用](docs/site/02-install-in-xyzos.md)与[在自己的仓库发布](docs/develop/09-publish-own-repo.md)。对接的数据格式见[静态数据格式](docs/self-host/02-data-format.md)。

独立发布教程包含通用 Pages 流程，以及 GPT 监控专用的 Release 自动发布、来源迁移和失败排查。网站中的入口为「文档 → 应用开发 → 在自己的仓库发布」。

## 参与贡献

见 [CONTRIBUTING.md](CONTRIBUTING.md)。安全问题请按 [SECURITY.md](SECURITY.md) 私下报告。

## 许可证

商店代码与文档使用 [MIT](LICENSE)。每个应用在自己的 `store.json` 中声明开源许可证。

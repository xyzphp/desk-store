---
name: desk-store-app-dev
description: 在独立目录开发、校验和打包兼容 Desk Store 的应用，覆盖前端、Go Wasm 后端、受控代理和桌面壁纸。适用于创建应用或更新应用能力时。
license: MIT
---

# Desk Store 应用开发

在用户指定的独立工作目录完成应用源码和 ZIP。使用公开发布的校验工具与 Go SDK，开发过程可以直接下载它们。目标系统的源码仓库和商店网站工程均可按需接入。

## 从需求选择能力

| 需求 | 实现与参考 |
| --- | --- |
| 静态工具、轻量代理页面 | 格式 1 或格式 2，见 [前端与桥接](references/frontend.md) 和 [代理](references/proxy.md) |
| 数据读写、业务权限、服务端调用 | 格式 2，见 [Go Wasm 后端](references/backend.md) |
| 视频、雨窗、水族馆或每日图片 | 格式 2 的 `platform.provides.wallpaper`，见 [壁纸](references/wallpaper.md) |
| 新应用目录、更新与交付 | 见 [独立开发与打包](references/package.md) |

只读取当前需求涉及的参考。先确认目标系统支持的包格式、`requires.platform` 和具体扩展点，再确定清单。尚未发布的能力在交付说明中写明配套宿主版本。

## 开发流程

涉及页面时按[手机窗口规范](references/frontend.md#手机窗口)同步设计手机和宽屏布局，公共交互复用 Desk UI，补齐组件 API 文档与可操作演示。

1. 检查已有文件与用户要求，在工作区创建 `apps/<slug>/`。目录名与清单 `slug` 一致，版本使用严格递增的语义版本。
2. 通过 `go install github.com/xyzphp/desk-store/cmd/appcheck@main` 获取工具，记录解析到的提交或伪版本。后续构建固定这个版本。Go SDK 也固定公开版本，独立应用的 `go.mod` 使用可下载的依赖地址。
3. 有窗口界面的应用提供[使用帮助](references/frontend.md#使用帮助)，中英文步骤与功能一起完成。更新功能时同步修改步骤。
4. 完成 `package/manifest.json`、入口、图标、`store.json`、README、CHANGELOG 与许可证。有前端或后端构建时添加 `build.json` 和对应锁文件。输出 ZIP 放在应用目录之外。
5. 在清单中声明实际使用的路由、代理、存储及平台能力，设置与 UI 复用宿主公开契约。数据归属取经宿主校验的调用者上下文。机密值放在宿主代理凭据或 `backend.config` 的保密字段中。
6. 用显式路径执行 `appcheck check`、`pack` 和 `summary`。按任务要求维护并执行相应检查，如实记录结果。联调时将 ZIP 上传到测试系统的「应用管理 → 安装应用」。
7. 涉及商店上架时，可提交 `apps/<slug>/` 源码，或在作者仓库发布签名的单应用来源后，只向商店提交 `externalApps` 登记 PR。独立发布可用 `appcheck init-app-source` 生成 Pages 配置与工作流，登记需提供仓库、应用标识、来源身份、数据目录和经核对公钥（见 [独立开发与打包](references/package.md#登记到综合商店)）。提交、推送、外部安装和发布动作依用户授权执行。

## 保留运行边界

- 页面运行于不透明源 iframe，通过受控 bridge 使用后端或代理。校验消息的父窗口、来源和协议标记，处理超时、取消与卸载。
- 有状态页面接入 `workspace.state`，仅采集可恢复业务字段，恢复先重新读取和鉴权，保留原修订号。密钥、密码、令牌与待上传文件留在临时内存中。
- 后端按请求实例化，持久数据放在已声明的隔离存储中。表结构通过连续编号的迁移文件维护，已发布迁移保持原始字节。
- 壁纸由宿主的声明式渲染器展示。媒体路径、鱼类图集和图片源以当前清单校验器支持的范围为准。设置中的桌面与锁屏效果都需核对。

## 交付

列出源码位置、生成 ZIP、版本、权限摘要、兼容要求、检查结果与待验收项。区分安装包、商店元数据和外部服务配置。对安装后才能看到的 UI、锁屏与账号隔离行为如实标注验证范围。

完整规范与示例可从公开的 [Desk Store](https://github.com/xyzphp/desk-store) 查阅。先使用本 Skill 内的参考，遇到复杂能力再读取对应公开文档。

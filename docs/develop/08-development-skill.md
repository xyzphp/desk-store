# 开发 Skill

`desk-store-app-dev` 把商店应用的开发约定整理成可安装的 AI 编程指南。可以在自己的独立项目中完成前端、Go Wasm 后端、受控代理或壁纸应用，再生成 ZIP 安装到测试系统。

## 下载与安装

支持格式 2 应用技能的系统可在应用商店搜索「应用开发 Skill」，安装并启用后将 `desk-store-app-dev` 加入 Agent 的工具配置。商店包与独立下载包共用技能正文和五份参考。维护者更新正文或参考时同步提升 `apps/desk-store-app-dev/package/manifest.json` 版本并记录变更。

独立使用时，通过本页的「下载 Skill」取得 `desk-store-app-dev.zip`，压缩包中包含 `SKILL.md`、工具界面元数据、MIT 许可证与五份按需参考。

在独立应用工作区安装到 `.agents/skills/`，Codex 会发现其中的 Skill。下面命令假设下载的 ZIP 已放在当前工作目录。

Windows PowerShell 可执行以下命令。

```powershell
New-Item -ItemType Directory -Force -Path .agents/skills
Expand-Archive -LiteralPath ./desk-store-app-dev.zip -DestinationPath .agents/skills
```

macOS 或 Linux 可执行以下命令。

```sh
mkdir -p .agents/skills
unzip desk-store-app-dev.zip -d .agents/skills
```

最终路径应为 `.agents/skills/desk-store-app-dev/SKILL.md`。重新打开该项目会话后，可显式使用 `$desk-store-app-dev`。需要多个项目共用时，将同一文件夹解压到用户目录的 `.agents/skills/`。其他支持 `SKILL.md` 的编程工具可将整个目录放到各自的技能目录。

也可在支持 `$skill-installer` 的 Codex 会话中发送下面的安装请求，按 GitHub 子目录取得 Skill。

```text
使用 $skill-installer 从 github.com/xyzphp/desk-store 安装 skills/desk-store-app-dev。
```

Skill 源码位于 [skills/desk-store-app-dev](https://github.com/xyzphp/desk-store/tree/main/skills/desk-store-app-dev)。目录发现规则见 [Codex Skills 文档](https://developers.openai.com/codex/skills/)。

## 独立目录开始开发

向编程助手说明应用用途、需要的数据和能力即可。例如下面的请求会创建独立的后端应用工程。

```text
使用 $desk-store-app-dev 在当前目录创建一个资料收藏应用。
使用格式 2、公共 UI 组件和 Go Wasm 后端，每个账号单独保存资料。
完成源码、清单、权限说明和 ZIP，先在本地测试系统安装联调。
```

开发工具可以通过 Go 模块下载，独立应用无需准备商店网站工程。需要 Go 1.27.3 或兼容版本，有前端构建时使用商店登记的 Node 22 与 pnpm。

```sh
go install github.com/xyzphp/desk-store/cmd/appcheck@main
```

`appcheck` 位于 Go 的可执行文件目录，具体路径由 `go env GOBIN` 或 `go env GOPATH` 确定。Skill 会引导记录工具和 SDK 解析到的版本，以便固定依赖和重复构建。Go 的模块下载可能使用本机模块缓存。

应用开发完毕，在工作区用显式路径校验、打包并查看权限摘要。

```sh
appcheck check ./apps/my-app
appcheck pack ./apps/my-app -o ./my-app-1.0.0.zip
appcheck summary ./apps/my-app
```

将 ZIP 上传到兼容系统的「应用管理 → 安装应用」，确认权限和配置后联调。准备上架时，可提交 `apps/<slug>/` 源码，也可在作者仓库发布签名来源后，只向商店提交登记 PR，详见[登记外部仓库应用](10-register-external-app.md)。综合商店发布由维护者的 CI 完成。

独立维护单应用来源时，按[在自己的仓库发布](09-publish-own-repo.md)准备配置、签名和 Actions。教程包含通用 Pages 流程，以及 GPT 监控专用的 Release 自动发布与更新排查，Skill 的打包参考同步说明了适用范围。

## 包含哪些内容

`references/frontend.md` 的「手机窗口」章节涵盖窗口断点、分区导航、触控和草稿保留。创建或更新有界面的应用时同步执行，并在 Desk UI 文档站提供公共组件的交互演示。

| 方向 | Skill 提供的指导 |
| --- | --- |
| 工程与打包 | 目录、格式选择、清单、图标、锁文件、版本与 appcheck |
| 前端 | 托管组件库、自包含构建、主题语言、消息桥与工作区恢复 |
| 后端 | 公开 Go SDK、Wasm ABI、路由权限、账号隔离、迁移与保密配置 |
| 代理 | 声明路径和方法、配置上游认证、页面与后端调用、失败处理 |
| 壁纸 | 视频、雨窗、水族馆、必应每日图片、亮暗主题与设置接入 |

目标系统与工具必须同时支持应用声明的能力。比如每日图片轮换需要 `provides.wallpaper.rotation`，Skill 会要求核对配套版本。

## 更新与维护

Skill 随商店源码维护，`appcheck build` 从同一份 Skill 源码生成下载 ZIP，网站构建时一并发布。更新技能时保留自己的定制内容，再替换已安装目录。工具与 SDK 的更新按应用需要单独固定版本。

继续阅读 [快速开始](01-quick-start.md)、[后端开发](07-backend.md) 和 [提交与评审](../site/03-submit.md)。应用在目标系统内提供给 AI 使用的技能，见 [MCP 与技能](../platform/05-mcp-and-skills.md)。

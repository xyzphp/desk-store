# 协作规范

- 新增和更新应用时同步适配手机与宽屏，遵循[手机窗口规范](skills/desk-store-app-dev/references/frontend.md#手机窗口)。公共交互封装进 Desk UI，并同步组件文档和可操作演示站。更新包版本、CHANGELOG 和对应开发说明。

- 新应用必须提供[使用帮助](skills/desk-store-app-dev/references/frontend.md#使用帮助)，更新功能时同步更新步骤。纯壁纸、纯技能、Docker 服务和打开即用的单一工具可以不提供，在 README 写明原因。

- 公开仓库：不提交任何下游项目的业务文案、业务标识、内部地址、私有路径、密钥或运行配置；示例使用中性内容与 `example.com`。
- 商店内维护的应用以源码形式存在于 `apps/<slug>/`；作者独立维护的应用通过 `store.config.json` 的 `externalApps` 登记仓库、来源身份、数据目录与已核对公钥，规则见 `docs/develop/10-register-external-app.md`。不提交打包好的 ZIP，不手工创建 Release，不在本地签名后提交数据。
- `pkg/appspec` 的规则必须与目标系统安装时的校验一致：只能比目标系统更严格，不能更宽松。改规则时同一改动里更新 `docs/develop/` 与测试。
- 静态数据格式与签名内容是对外合同：修改 `pkg/appspec/catalog.go` 时同步 `web/src/api.ts` 与 `docs/self-host/02-data-format.md`；不兼容的变化使用新的数据目录。
- 网站只使用 `@xyzos/desk-ui` 的组件和设计令牌：组件库是 git 子模块 `desk-ui/`，网站按 `workspace:*` 直接使用源码，不经 npm。卡片、详情布局、截图等通用界面先在 desk-ui 中找；缺少通用能力时先在 desk-ui 仓库补建并推送，再更新本仓库的子模块指针，不在网站里另写一套。配色、头部、页脚和段落标题与系统官网保持一致，对照官网仓库的 `styles.css`；官网网址只在 `web/.env` 设置。站点样式只做外框与页面排版，不覆盖组件内部类名。文字不小于 12px，保留键盘操作、焦点与深浅色。
- 有界面的应用优先使用托管组件库和系统外观，不给页面写死底色、强调色和字体。`appcheck` 会检查，规则见[前端参考](skills/desk-store-app-dev/references/frontend.md#优先使用系统外观)。
- 基础自检：`gofmt -l .`、`go vet ./...`、`go test ./...`、`go run ./cmd/appcheck check`、`pnpm install && pnpm typecheck && pnpm build`（仓库根目录，需要已初始化 `desk-ui` 子模块）。如实报告运行过的命令与结果；未在浏览器中检查的界面要说明。
- `docs/spec/` 是应用包格式 2、后端模块与商店数据格式补充的**接口标准草案**，商店与目标系统两侧都以它为合同：实现时按草案执行，发现需要改动先改草案；某部分两侧都发布后并入 `docs/develop/` / `docs/self-host/` 并从草案中删除。草案不进入网站文档目录。
- 签名私钥只存在于 `store-publish` 环境；任何脚本、日志与文档都不得输出或要求提供私钥内容。

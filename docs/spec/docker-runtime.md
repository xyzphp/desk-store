# Docker 运行配置

辅助服务可选 dependsOn（同组其他服务 ID 数组）和 waitHealthy（要求镜像自带健康检查）。声明时增加 docker.dependencies.1。依赖图不得成环。主容器等待全部服务。

`deployment.background: true` 声明后台 TCP 服务，要求 docker.background.1。不得声明 UI、healthPath 或容器 HTTP 代理。端口仅映射本机回环。主容器可声明非特权 `runAs`（101–65534，同 UID/GID），要求 docker.user.1。管理员资源限制独立于包清单。

格式 2 的 deployment 可声明 parameters、volumes、healthPath 和 rollbackCompatible。使用任一新增字段时需 docker.config.1。参数的值由管理员在安装时提交，不写入发布包。卷由安装端分配，只支持命名卷。升级写入持久数据前应确认数据向后兼容。

格式 2 可选 `deployment.services`，同时要求 `docker.config.1` 和 `docker.services.1`。主服务继续使用顶层 image 和 port。最多三个辅助服务，每项包含唯一 id、固定 SHA-256 摘要的 Docker Hub image 及可选 parameters 数组。id 以小写字母开头，仅含小写字母、数字和连字符，最长 32 位，不能以连字符结尾或使用 main、localhost。仅传递显式引用的已声明参数，名称不能重复。

辅助服务可以声明与主服务同格式的 volumes，每个服务最多 8 个，需 docker.storage.1。服务 id 和卷名共同确定升级时复用的数据，改名会分配新卷。升级前停止旧组，只有确认所有持久数据均向后兼容时才声明 rollbackCompatible。镜像须兼容 101:101、只读根目录和固定资源限制。

容器网页与工具可在 proxies 中声明固定 upstream `https://main.invalid`，auth_type 使用 none，禁止编辑地址，需 docker.proxy.1。该标识在网关内解析到同一应用本次部署的主服务。按原规则声明 proxy.<key>、paths、methods、pass_query 与响应上限。gateway_page 选该代理即可加载网页、脚本、样式及接口。资源和请求使用相对路径，带查询参数要启用 pass_query。写入请求体上限 1 MiB，WebSocket 经已授权 GET 路径建立，最长 30 分钟，支持协商最多 10 个候选子协议，每个最多 128 个字符。页面支持同服务跳转和 srcset 路径改写。网关在内存中按页面访问凭证和部署隔离上游 Cookie，闲置 30 分钟后失效。工作台凭证不转发，MCP 不继承网页登录。依赖浏览器读取 Cookie、同源存储或外部登录跳转的页面仍需适配。声明式 MCP 工具、应用后端 proxy_fetch 与页面桥接可引用同一代理。

每个部署修订使用独立桥接网络。辅助服务按清单顺序启动，通过 id 互访，主服务别名为 main。辅助服务不发布端口。进程启动后由主服务的 HTTP 健康检查判断整体可用性，应用应在依赖就绪后才返回成功。升级成功后清理旧组，回退时保留旧组。停用停止整组，卸载清理对应容器和网络。

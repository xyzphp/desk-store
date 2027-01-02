# Nginx · Docker

在服务器上运行一个 Nginx，并从桌面查看它的欢迎页。

管理员确认安装后，系统自动下载镜像并启动。在应用详情里可以看到本机端口，只有服务器本机能直接访问。停用时停止，卸载时移除容器，不保存数据。

启用 Prettier 和 site-review 插件后，可以让智能体读取首页并检查 HTML，需要单独授权。

## 开发信息

1.1.0 通过页面代理展示 `/index.html`。管理员启用 Prettier 和 site-review 插件后，专家模板可以选用 site-check 技能和 read_home 工具。任务需要单独授权读取首页。格式化使用标准输入，不改写容器文件。

镜像使用固定摘要的 nginxinc/nginx-unprivileged。

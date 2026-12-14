# Nginx · Docker

1.1.0 通过页面代理展示 `/index.html`。管理员启用 Prettier 和 site-review 插件后，专家模板可以选用 site-check 技能和 read_home 工具。任务需要单独授权读取首页。格式化使用标准输入，不改写容器文件。

管理员确认安装后，宿主拉取固定摘要的 nginxinc/nginx-unprivileged 镜像。在管理应用详情查找本机端口，在部署主机用 HTTP 访问该地址可查看欢迎页。仅在服务器本机监听，停用时停止，卸载时移除容器。无持久数据。

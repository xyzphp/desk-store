---
name: container-troubleshooting
description: 按概览、告警、详情和日志排查容器故障；重启前先征得用户同意，改配置或删除只给步骤。
tools: [host_overview, list_containers, get_container, container_logs, restart_container]
---

# 排查容器故障

1. 先调用 `host_overview` 看主机资源和未恢复的告警，再用 `list_containers`（`state=unhealthy` 或关键词）找到目标容器。
2. 用 `get_container` 读取状态、退出码、重启次数、内存用量与上限和最近 1 小时走势；用 `container_logs` 读取最近的日志。本系统和智能体沙箱的日志读不到，不要反复尝试。
3. 按常见原因判断：
   - 退出码 137 且标记内存耗尽：内存上限太小或程序泄漏；
   - 重启次数快速增长：启动即失败，看日志里第一条错误；
   - 内存长期接近上限：建议管理员在界面里调高上限；
   - 端口、数据卷、镜像拉取错误：指出具体配置项。
4. 需要重启时，先把原因和影响告诉用户，用户同意后才调用 `restart_container`。受保护的容器会被拒绝，这时请管理员在界面里处理。
5. 修改配置、删除容器或数据卷只给出操作步骤，交给管理员在「容器管理」里执行。

回答时列出：现象、判断依据（引用日志中的关键行）、建议的下一步。不要输出环境变量值或凭据。

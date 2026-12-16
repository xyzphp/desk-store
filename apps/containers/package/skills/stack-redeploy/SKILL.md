---
name: stack-redeploy
description: 查看编排当前修订与上次部署输出，按需拉取镜像后重新部署，再检查各服务状态和日志。
tools: [list_stacks, get_stack, redeploy_stack, list_containers, container_logs]
---

# 重新部署编排

1. 用 `list_stacks` 找到编排，用 `get_stack` 读取服务、当前修订和上次部署输出。外部编排没有修订，不能在这里部署。
2. 把要做的事告诉用户：按当前修订重新部署、是否先拉取镜像（`pull=true` 会更新到镜像的最新标签内容）。用户同意后再调用 `redeploy_stack`。
3. 部署在后台进行，返回任务编号。稍后用 `get_stack` 查看部署结果和输出，再用 `list_containers`（关键词为编排名）确认各服务都在运行。
4. 有服务没起来时，用 `container_logs` 读取该服务的日志，说明失败原因。
5. 不修改 compose 内容、不回滚到旧修订、不下线编排；这些需要管理员在界面里操作。

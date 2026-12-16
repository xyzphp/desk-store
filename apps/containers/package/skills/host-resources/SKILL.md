---
name: host-resources
description: 找出资源占用最高的容器、没设内存上限的容器以及未使用和悬空的镜像，给出清理建议。
tools: [host_overview, list_containers, get_container, list_images]
---

# 检查主机资源

1. 调用 `host_overview` 读取主机 CPU、内存、磁盘和资源占用前五的容器。
2. 用 `list_containers` 列出运行中的容器，对占用高的容器调用 `get_container` 查看内存上限和走势。内存上限为 0 表示没有设置上限。
3. 用 `list_images` 找出没有容器使用的镜像和悬空镜像，合计可以释放的空间。受保护的镜像不要建议删除。
4. 输出一张清单：占用最高的容器、没设内存上限的容器、可清理的镜像及大小。
5. 只给建议。调整上限、删除镜像或清理悬空镜像由管理员在「容器管理」里执行。

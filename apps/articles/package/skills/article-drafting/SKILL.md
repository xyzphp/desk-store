---
name: article-drafting
description: 整理 Markdown，按修订号保存私有草稿，不发布文章。
tools: [list_articles, get_article, write_draft]
---

# 撰写草稿

用户明确要求保存时才写入。先确认标题、正文和目标。新建调用 `write_draft`，只传 `title` 和 `content`。修改前用 `get_article` 核对同一篇文章的编号和最新修订，写入时带上 `id` 与 `revision`。冲突时展示差异，等待用户确认。不得自动发布、撤回或删除文章。

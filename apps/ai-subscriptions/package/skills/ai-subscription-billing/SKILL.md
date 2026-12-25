---
name: ai-subscription-billing
description: 查询、统计与管理当前登录用户的个人 AI 订阅账单（多币种自动换算人民币、包月/包年折算、起止时间与到期提醒）。当用户询问每月 AI 订阅要交多少钱、即将到期的订阅、新增/修改/续期/删除订阅账单或调整汇率预算时使用。
tools:
  - get_billing_summary
  - list_subscriptions
  - create_subscription
  - update_subscription
  - renew_subscription
  - delete_subscription
  - update_billing_settings
---

# AI 订阅账单管理

使用本技能通过按账号隔离的 MCP 工具查询和维护当前用户的个人 AI 订阅账单，所有外币订阅自动按用户的汇率配置换算为人民币（CNY）进行折算与汇总。

## 常见操作流程

### 1. 查询月度花费与账单汇总（只读）
- 用户询问“我每个月 AI 订阅要交多少钱”“今年大概要花多少”“哪些快到期了”时，直接调用 `get_billing_summary`。
- 需要查看每一项明细或按状态/分类筛选时，调用 `list_subscriptions`。
- 回答时优先给出人民币折算金额（每月折算、本月到期应付、年度预计），并在列出外币条目时同时标注原币种价格与换算后人民币。

### 2. 新增、修改与续期订阅
- 新增订阅调用 `create_subscription`，确认名称、周期（`monthly` 包月 / `quarterly` 包季 / `semiannual` 包半年 / `yearly` 包年）、金额与币种（`CNY`、`USD`、`JPY`、`EUR`、`HKD`、`GBP` 等）。若用户未提供 `endDate`，省略该字段即可由后端按开始时间和周期自动推算。
- 修改或续期前先调用 `list_subscriptions` 核对目标订阅的 `id`，再调用 `update_subscription` 或 `renew_subscription`。

### 3. 删除订阅与调整预算汇率
- 删除是不可逆操作：调用 `delete_subscription` 前先核对订阅名称与 `id`，若用户未明确指明删除，先向用户确认。
- 修改月度人民币预算上限、到期提醒天数或自定义汇率时调用 `update_billing_settings`。

## 注意事项
- 数据按当前调用账号严格隔离，工具只访问本人账单，不涉及任何他人数据。
- 汇率由用户本地配置维护，若用户提到采用新汇率，先调用 `update_billing_settings` 更新后再汇总。

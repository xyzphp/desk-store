// The host allows up to ten minutes for generation. Leave time for the PNG to arrive.
export const generationTimeoutMs = 660_000

// The frame bridge supplies a message only. Show local copy, never the raw response.
const failures = [
  [/超时|timeout|timed out|HTTP 504/i, 'generationTimeout'],
  [/生图连接失败|failed to fetch|network ?error|load failed/i, 'generationConnection'],
  [/生图请求被上游拒绝/, 'generationRejected'],
  [/今日的 AI 用量已达上限|每日.*限额|daily quota/i, 'generationQuota'],
  [/请求较多|过于频繁|等待当前生成完成|rate limit/i, 'generationBusy'],
  [/无权调用所选模型|没有该应用的使用权限/, 'generationDenied'],
  [/尚未开启生图|已停用该应用|没有符合生图规则|所选模型.*不可用|生图的模型前缀|工具调用能力/, 'unavailable'],
  [/图片描述超出/, 'generationTooLong'],
  [/上游未完成生图|上游生图未完成|上游需返回|生图响应|未收到图片|上游图片|图片尺寸无法读取|图片必须是有效 PNG/, 'generationInvalid'],
] as const

export function generationError(reason: unknown) {
  const message = reason instanceof Error ? reason.message : ''
  return failures.find(([pattern]) => pattern.test(message))?.[1] ?? 'generationFailed'
}

import { appTypeLabels, isSpecialType, type AppType } from '../api';

const typeMarks = {
  app: { icon: 'grid-2x2', color: 'blue' },
  mixed: { icon: 'layers', color: 'purple' },
  mcp: { icon: 'workflow', color: 'teal' },
  skills: { icon: 'sparkles', color: 'orange' },
  docker: { icon: 'package', color: 'cyan' },
  cli: { icon: 'code', color: 'graphite' },
  plugins: { icon: 'plug', color: 'pink' },
} as const;

/** 图标右下角的类型角标；普通应用不加，避免每个图标都带同样的标记。 */
export function storeTypeMark(type: AppType) {
  return isSpecialType(type) ? { ...typeMarks[type], label: appTypeLabels[type] } : undefined;
}

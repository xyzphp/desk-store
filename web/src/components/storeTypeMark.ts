import { appTypeLabels, type AppType } from '../api';

const typeMarks = {
  app: { icon: 'grid-2x2', color: 'blue' },
  mixed: { icon: 'layers', color: 'purple' },
  mcp: { icon: 'workflow', color: 'teal' },
  skills: { icon: 'sparkles', color: 'orange' },
  docker: { icon: 'package', color: 'cyan' },
  cli: { icon: 'code', color: 'graphite' },
  plugins: { icon: 'plug', color: 'pink' },
} as const;

export function storeTypeMark(type: AppType) {
  return { ...typeMarks[type], label: appTypeLabels[type] };
}

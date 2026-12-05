import type { SessionState } from '../../host/types';

/** 商店版只有一个应用授权：会话就绪即可使用（越权仍由目标系统拒绝）。 */
export function canUse(session: SessionState, permission?: string) {
  if (session.status !== 'ready' || !session.user) return false;
  return !permission || session.user.apps.includes(permission);
}

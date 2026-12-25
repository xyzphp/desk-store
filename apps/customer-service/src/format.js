export function errorText(error) {
  return error instanceof Error && error.message ? error.message : String(error || '');
}

const two = (value) => String(value).padStart(2, '0');

/** 今天只显示时刻，更早的带日期。 */
export function formatTime(ms) {
  if (!ms) return '';
  const at = new Date(ms);
  const now = new Date();
  const clock = `${two(at.getHours())}:${two(at.getMinutes())}`;
  if (at.toDateString() === now.toDateString()) return clock;
  const day = `${two(at.getMonth() + 1)}-${two(at.getDate())}`;
  return at.getFullYear() === now.getFullYear() ? `${day} ${clock}` : `${at.getFullYear()}-${day} ${clock}`;
}

/** 等待了多少分钟，至少 1 分钟。 */
export function waitedMinutes(since, now) {
  return Math.max(1, Math.floor((now - since) / 60_000));
}

/** 格式化字节数：字节级取整（避免速率出现一长串小数），高单位保留至多 1 位小数并处理进位边界。 */
export function formatBytes(value) {
  const size = Number(value);
  if (!Number.isFinite(size) || size <= 0) return '0 B';
  if (size < 1024) {
    const rounded = Math.round(size);
    if (rounded < 1024) return `${rounded} B`;
    return '1 KiB';
  }
  const units = ['KiB', 'MiB', 'GiB', 'TiB'];
  let amount = size / 1024;
  let unit = 0;
  while (amount >= 1023.95 && unit < units.length - 1) {
    amount /= 1024;
    unit += 1;
  }
  const text = amount >= 99.95 ? String(Math.round(amount)) : amount.toFixed(1).replace(/\.0$/, '');
  return `${text} ${units[unit]}`;
}

/** 数值与单位分开：统计卡片用大字显示数值、小字显示单位，长数值不再折行。 */
export function byteParts(value) {
  const [amount, unit] = formatBytes(value).split(' ');
  return { value: amount, suffix: unit };
}

export function rateParts(value) {
  const parts = byteParts(value);
  return { value: parts.value, suffix: `${parts.suffix}/s` };
}

export function percentParts(value) {
  return { value: formatPercent(value).slice(0, -1), suffix: '%' };
}

/** Docker 的时间字符串转毫秒；零值（0001-01-01）和无法解析的返回 0。 */
export function parseTime(value) {
  const millis = Date.parse(value || '');
  return Number.isFinite(millis) && millis > 0 ? millis : 0;
}

export function formatRate(value) {
  return `${formatBytes(value)}/s`;
}

export function formatPercent(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) return '0%';
  const text = amount >= 9.95 ? String(Math.round(amount)) : amount.toFixed(1).replace(/\.0$/, '');
  return `${text}%`;
}

/** 秒或毫秒时间戳、RFC 3339 时间字符串都接受；数字小于 1e12 视为秒，Docker 的零值时间视为没有。 */
export function toMillis(value) {
  if (typeof value === 'string' && value && !/^\d+(\.\d+)?$/.test(value)) {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }
  const number = Number(value) || 0;
  return number > 0 && number < 1e12 ? number * 1000 : number;
}

export function formatTime(value, locale) {
  const millis = toMillis(value);
  if (!millis) return '—';
  return new Date(millis).toLocaleString(locale || 'zh-CN', { hour12: false });
}

export function formatAgo(value, text) {
  const millis = toMillis(value);
  if (!millis) return '—';
  const seconds = Math.max(0, Math.floor((Date.now() - millis) / 1000));
  if (seconds < 60) return text.justNow;
  if (seconds < 3600) return text.minutesAgo(Math.floor(seconds / 60));
  if (seconds < 86400) return text.hoursAgo(Math.floor(seconds / 3600));
  return text.daysAgo(Math.floor(seconds / 86400));
}

export function errorText(error) {
  return error instanceof Error ? error.message : String(error ?? '');
}

/** 解析 .env 文本里的变量名，用于展示；值不在界面上回显。 */
export function envNames(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#') && line.includes('='))
    .map((line) => line.replace(/^export\s+/, '').split('=')[0].trim())
    .filter(Boolean);
}

export function shortId(id) {
  return String(id || '').replace(/^docker:/, '').slice(0, 12);
}

/**
 * 界面上显示的容器短名。商店应用的容器名形如 local-<站点哈希>-app-<应用>，显示应用标识；
 * 智能体沙箱显示智能体名；其他容器用原名。完整容器名放在悬停提示和详情里。
 */
export function containerLabel(item) {
  if (item.category === 'app' && item.app) return item.app;
  if (item.category === 'sandbox' && item.agent) return item.agent;
  return item.name;
}

/** 镜像引用的短写：去掉 docker.io/ 与 library/，摘要只留前 12 位。 */
export function imageLabel(ref) {
  return String(ref || '')
    .replace(/^docker\.io\//, '')
    .replace(/^library\//, '')
    .replace(/@sha256:([a-f0-9]{12})[a-f0-9]{52}$/, '@sha256:$1')
    .replace(/^sha256:([a-f0-9]{12})[a-f0-9]{52}$/, 'sha256:$1');
}

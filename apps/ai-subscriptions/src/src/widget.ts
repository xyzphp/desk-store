import './widget.css';
import {
  CATEGORY_MAP,
  formatCny,
  formatMoney,
  localToday,
  type OverviewResponse,
  type SubscriptionItem,
} from './types';

interface WidgetGlass {
  text?: string;
  text2?: string;
  chipBg?: string;
  chipBorder?: string;
  textShadow?: string;
  accent?: string;
}

const host = window.parent !== window ? window.parent : null;
const hostOrigin = (() => {
  try {
    const origin = new URL(document.baseURI, window.location.href).origin;
    return origin && origin !== 'null' ? origin : '*';
  } catch {
    return '*';
  }
})();

const urlParams = new URLSearchParams(window.location.search);
if (urlParams.get('size')) document.body.dataset.size = urlParams.get('size')!;
if (urlParams.get('theme') === 'dark' || urlParams.get('theme') === 'light') {
  document.documentElement.dataset.theme = urlParams.get('theme')!;
}

const root = document.getElementById('app')!;
const pending = new Map<string, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
let seq = 0;
let sdkReady = false;
let appId = 'ai-subscriptions';
let locale = 'zh-CN';
let overview: OverviewResponse | null = null;
let loading = true;
let locked = false;
let errorText = '';
let loadSeq = 0;
let refreshTimer = 0;

const SVG = {
  spark:
    '<svg class="aisub-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z"/></svg>',
  plus:
    '<svg class="aisub-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14"/><path d="M5 12h14"/></svg>',
  refresh:
    '<svg class="aisub-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg>',
};

const isEN = () => locale.toLowerCase().startsWith('en');

const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]!));

function setVar(name: string, value?: string) {
  if (typeof value === 'string' && value.trim()) {
    document.documentElement.style.setProperty(name, value);
  } else {
    document.documentElement.style.removeProperty(name);
  }
}

function applyTheme(theme: unknown, glass?: WidgetGlass) {
  const mode = typeof theme === 'string' ? theme : (theme as { theme?: string; appearance?: { theme?: string } })?.appearance?.theme ?? (theme as { theme?: string })?.theme;
  if (mode === 'light' || mode === 'dark') document.documentElement.dataset.theme = mode;
  const accent = (theme as { accent?: string; appearance?: { accent?: string } })?.appearance?.accent ?? (theme as { accent?: string })?.accent;
  if (typeof accent === 'string' && accent) setVar('--accent', accent);
  if (glass && typeof glass === 'object') {
    setVar('--text', glass.text);
    setVar('--text-2', glass.text2);
    setVar('--chip', glass.chipBg);
    setVar('--border', glass.chipBorder);
    setVar('--text-shadow', glass.textShadow);
    if (glass.accent) setVar('--accent', glass.accent);
  }
}

/* 转发悬停（液态玻璃 3D 倾斜）、右键（桌面小组件菜单）与轻触（手机选中） */
let hoverFrame = 0;
let hoverPoint: { x: number; y: number } | null = null;
document.addEventListener(
  'pointermove',
  (event) => {
    if (event.pointerType !== 'mouse' || !host) return;
    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    hoverPoint = {
      x: Math.max(0, Math.min(1, event.clientX / w)),
      y: Math.max(0, Math.min(1, event.clientY / h)),
    };
    if (!hoverFrame) {
      hoverFrame = requestAnimationFrame(() => {
        hoverFrame = 0;
        if (hoverPoint) {
          host.postMessage({ type: 'xyzos:widget:hover', x: hoverPoint.x, y: hoverPoint.y }, hostOrigin);
        }
      });
    }
  },
  { passive: true },
);
document.addEventListener('contextmenu', (event) => {
  if (!host) return;
  event.preventDefault();
  const w = window.innerWidth || 1;
  const h = window.innerHeight || 1;
  host.postMessage(
    {
      type: 'xyzos:widget:menu',
      x: Math.max(0, Math.min(1, event.clientX / w)),
      y: Math.max(0, Math.min(1, event.clientY / h)),
    },
    hostOrigin,
  );
});
document.addEventListener(
  'touchstart',
  (event) => {
    if (!host || (event.target as Element | null)?.closest('button')) return;
    host.postMessage({ type: 'xyzos:widget:tap' }, hostOrigin);
  },
  { passive: true },
);

function callSdk<T = unknown>(method: string, args?: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    if (!host) {
      reject(new Error('Host unavailable'));
      return;
    }
    const id = `aisub-w-${++seq}`;
    const timer = window.setTimeout(() => {
      if (pending.delete(id)) reject(new Error(isEN() ? 'Request timed out' : '请求超时'));
    }, 15000);
    pending.set(id, {
      resolve: (val) => {
        window.clearTimeout(timer);
        resolve(val as T);
      },
      reject: (err) => {
        window.clearTimeout(timer);
        reject(err);
      },
    });
    host.postMessage({ __xyzos: 1, id, method, args }, hostOrigin);
  });
}

async function fetchOverview(): Promise<OverviewResponse> {
  const res = await callSdk<{ ok?: boolean; status?: number; body?: string; bodyEncoding?: string; error?: string }>(
    'backend',
    { path: `/overview?today=${encodeURIComponent(localToday())}`, method: 'GET', headers: {} },
  );
  const status = Number(res?.status ?? 0);
  let text = res?.body ?? '';
  if (res?.bodyEncoding === 'base64' && text) {
    const bin = atob(text);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    text = new TextDecoder().decode(bytes);
  }
  const parsed = text ? (JSON.parse(text) as OverviewResponse & { error?: string }) : null;
  if (!res?.ok || status < 200 || status >= 300 || !parsed) {
    throw new Error(parsed?.error || res?.error || (isEN() ? 'Failed to load billing' : '无法读取订阅账单'));
  }
  return parsed;
}

async function loadData(silent = false) {
  if (!sdkReady || locked) return;
  const token = ++loadSeq;
  if (!silent) {
    loading = true;
    render();
  }
  try {
    const data = await fetchOverview();
    if (token !== loadSeq || locked) return;
    overview = data;
    errorText = '';
  } catch (err) {
    if (token !== loadSeq || locked) return;
    errorText = err instanceof Error ? err.message : isEN() ? 'Failed to load' : '加载失败';
  } finally {
    if (token === loadSeq) {
      loading = false;
      render();
    }
  }
}

function scheduleRefresh() {
  if (locked) return;
  if (refreshTimer) window.clearTimeout(refreshTimer);
  refreshTimer = window.setTimeout(() => {
    refreshTimer = 0;
    void loadData(true);
  }, 140);
}

function openMainApp(params?: { subscriptionId?: string; action?: 'new' | 'settings' }) {
  void callSdk('platform', {
    capability: 'ui',
    action: 'openApp',
    payload: {
      id: appId,
      params: { ...(params ?? {}), requested: Date.now() },
    },
  }).catch(() => undefined);
}

function cycleShort(cycle: string): string {
  if (isEN()) {
    switch (cycle) {
      case 'yearly':
        return 'Yr';
      case 'quarterly':
        return 'Qtr';
      case 'semiannual':
        return '6Mo';
      default:
        return 'Mo';
    }
  }
  switch (cycle) {
    case 'yearly':
      return '包年';
    case 'quarterly':
      return '包季';
    case 'semiannual':
      return '半年';
    default:
      return '包月';
  }
}

function dueBadge(item: SubscriptionItem): { text: string; tone: string } {
  if (item.daysRemaining < 0) {
    const d = Math.abs(item.daysRemaining);
    return { text: isEN() ? `${d}d late` : `过期${d}天`, tone: 'danger' };
  }
  if (item.daysRemaining === 0) {
    return { text: isEN() ? 'Today' : '今天到期', tone: 'danger' };
  }
  if (item.expiringSoon) {
    return { text: isEN() ? `${item.daysRemaining}d` : `${item.daysRemaining}天后`, tone: 'warn' };
  }
  return { text: isEN() ? `${item.daysRemaining}d` : `${item.daysRemaining}天`, tone: 'muted' };
}

function renderBudgetBar(pct: number, over: boolean, budget: number): string {
  if (budget <= 0) return '';
  const clamped = Math.max(0, Math.min(100, pct));
  return `<div class="aisub-budget">
    <div class="aisub-budget-meta">
      <span>${esc(isEN() ? 'Budget' : '月预算')} ${esc(formatCny(budget, true))}</span>
      <span class="${over ? 'is-danger' : ''}">${pct.toFixed(0)}%</span>
    </div>
    <div class="aisub-bar"><span class="aisub-bar-fill${over ? ' is-danger' : ''}" style="width:${clamped}%"></span></div>
  </div>`;
}

function renderSubRow(item: SubscriptionItem, dense = false): string {
  const cat = CATEGORY_MAP[item.category];
  const due = dueBadge(item);
  const dotColor = cat?.color ?? '#4f46e5';
  const orig = item.currency !== 'CNY' ? `${formatMoney(item.amount, item.currency)}` : cycleShort(item.cycle);
  return `<button type="button" class="aisub-row${dense ? ' is-dense' : ''}" data-open-id="${esc(item.id)}">
    <span class="aisub-dot" style="background:${esc(dotColor)}"></span>
    <span class="aisub-row-main">
      <span class="aisub-row-name">${esc(item.name)}</span>
      <span class="aisub-row-sub">${esc(cycleShort(item.cycle))} · ${esc(orig)}</span>
    </span>
    <span class="aisub-row-right">
      <span class="aisub-row-cny">${esc(formatCny(item.monthlyCny, true))}</span>
      <span class="aisub-due is-${due.tone}">${esc(due.text)}</span>
    </span>
  </button>`;
}

function render() {
  const en = isEN();
  const size = document.body.dataset.size || '3x2';
  const [colStr, rowStr] = size.split('x');
  const cols = Number(colStr) || 3;
  const rows = Number(rowStr) || 2;
  const compact = cols <= 2 && rows <= 2;
  const wide2 = cols >= 4 && rows === 2;
  const tall = rows >= 3;

  if (locked) {
    root.innerHTML = `<div class="aisub-empty">${esc(en ? 'Locked' : '桌面已锁定')}</div>`;
    return;
  }

  const head = `<header class="aisub-head">
    <button type="button" class="aisub-title" data-open-app>
      ${SVG.spark}
      <span>${esc(compact ? (en ? 'AI Bills' : 'AI 订阅') : en ? 'AI Subscriptions' : 'AI 订阅账单')}</span>
    </button>
    <div class="aisub-actions">
      ${!compact ? `<button type="button" class="aisub-icon-btn" data-add-sub title="${esc(en ? 'Add subscription' : '新增订阅')}" aria-label="${esc(en ? 'Add subscription' : '新增订阅')}">${SVG.plus}</button>` : ''}
      <button type="button" class="aisub-icon-btn${loading ? ' is-spin' : ''}" data-refresh title="${esc(en ? 'Refresh' : '刷新')}" aria-label="${esc(en ? 'Refresh' : '刷新')}">${SVG.refresh}</button>
    </div>
  </header>`;

  if (!overview) {
    const msg = errorText || (en ? 'Loading…' : '读取账单中…');
    root.innerHTML = `${head}<div class="aisub-empty">${esc(msg)}</div>`;
    return;
  }

  const s = overview.summary;
  const upcoming = s.upcoming ?? [];

  if (s.totalCount === 0) {
    root.innerHTML = `${head}
      <div class="aisub-empty-box">
        <div class="aisub-empty-title">${esc(en ? 'No AI subscriptions' : '暂无 AI 订阅')}</div>
        <button type="button" class="aisub-cta" data-add-sub>${SVG.plus}<span>${esc(en ? 'Add First' : '添加订阅')}</span></button>
      </div>`;
    return;
  }

  if (compact) {
    const next = upcoming[0];
    const nextDue = next ? dueBadge(next) : null;
    root.innerHTML = `${head}
      <button type="button" class="aisub-hero-click" data-open-app>
        <div class="aisub-hero-label">${esc(en ? 'Monthly (CNY)' : '每月折算')}</div>
        <div class="aisub-hero-num${s.overBudget ? ' is-danger' : ''}">${esc(formatCny(s.monthlyCny, true))}</div>
        <div class="aisub-hero-sub">${s.activeCount}${esc(en ? ' active · ' : '项生效 · ')}${esc(en ? 'Yr ' : '年 ')}${esc(formatCny(s.yearlyCny, true))}</div>
      </button>
      ${
        next && nextDue
          ? `<button type="button" class="aisub-next-chip" data-open-id="${esc(next.id)}">
              <span class="aisub-due is-${nextDue.tone}">${esc(nextDue.text)}</span>
              <span class="aisub-next-name">${esc(next.name)}</span>
              <span class="aisub-next-amt">${esc(formatMoney(next.amount, next.currency))}</span>
            </button>`
          : `<button type="button" class="aisub-next-chip" data-add-sub><span>${esc(en ? '+ Add Subscription' : '+ 新增订阅')}</span></button>`
      }`;
    return;
  }

  if (wide2) {
    const rows = upcoming.slice(0, 4).map((item) => renderSubRow(item, true)).join('');
    root.innerHTML = `${head}
      <div class="aisub-metrics">
        <button type="button" class="aisub-metric" data-open-app>
          <span class="aisub-metric-label">${esc(en ? 'Monthly' : '每月折算')}</span>
          <span class="aisub-metric-val${s.overBudget ? ' is-danger' : ''}">${esc(formatCny(s.monthlyCny, true))}</span>
        </button>
        <button type="button" class="aisub-metric" data-open-app>
          <span class="aisub-metric-label">${esc(en ? 'Due Month' : '本月到期')}</span>
          <span class="aisub-metric-val">${esc(formatCny(s.dueThisMonthCny, true))}</span>
        </button>
        <button type="button" class="aisub-metric" data-open-app>
          <span class="aisub-metric-label">${esc(en ? 'Yearly' : '年度预计')}</span>
          <span class="aisub-metric-val">${esc(formatCny(s.yearlyCny, true))}</span>
        </button>
      </div>
      ${renderBudgetBar(s.budgetUsagePercent, s.overBudget, s.monthlyBudget)}
      <div class="aisub-grid-2">${rows || `<div class="aisub-empty">${esc(en ? 'No active plans' : '暂无生效订阅')}</div>`}</div>`;
    return;
  }

  if (tall) {
    const catBar =
      s.byCategory.length > 0
        ? `<div class="aisub-cat-section">
            <div class="aisub-cat-track">${s.byCategory
              .map((c) => {
                const color = CATEGORY_MAP[c.category]?.color ?? '#4f46e5';
                return `<span style="width:${Math.max(4, c.sharePercent)}%;background:${esc(color)}"></span>`;
              })
              .join('')}</div>
            <div class="aisub-cat-legend">${s.byCategory
              .slice(0, cols >= 4 ? 4 : 3)
              .map((c) => {
                const meta = CATEGORY_MAP[c.category];
                const label = en ? meta?.labelEn ?? c.category : meta?.labelZh ?? c.category;
                return `<span class="aisub-cat-tag"><i style="background:${esc(meta?.color ?? '#4f46e5')}"></i>${esc(label)} ${c.sharePercent.toFixed(0)}%</span>`;
              })
              .join('')}</div>
          </div>`
        : '';

    const listRows = (upcoming.length > 0 ? upcoming : overview.subscriptions)
      .slice(0, 40)
      .map((item) => renderSubRow(item, false))
      .join('');

    root.innerHTML = `${head}
      <div class="aisub-metrics">
        <button type="button" class="aisub-metric" data-open-app>
          <span class="aisub-metric-label">${esc(en ? 'Monthly' : '每月折算')}</span>
          <span class="aisub-metric-val${s.overBudget ? ' is-danger' : ''}">${esc(formatCny(s.monthlyCny, true))}</span>
        </button>
        <button type="button" class="aisub-metric" data-open-app>
          <span class="aisub-metric-label">${esc(en ? 'Due Month' : '本月到期')}</span>
          <span class="aisub-metric-val">${esc(formatCny(s.dueThisMonthCny, true))}</span>
        </button>
        <button type="button" class="aisub-metric" data-open-app>
          <span class="aisub-metric-label">${esc(en ? 'Yearly' : '年度预计')}</span>
          <span class="aisub-metric-val">${esc(formatCny(s.yearlyCny, true))}</span>
        </button>
      </div>
      ${renderBudgetBar(s.budgetUsagePercent, s.overBudget, s.monthlyBudget)}
      ${catBar}
      <div class="aisub-list">${listRows}</div>`;
    return;
  }

  // Default 3x2: left summary + right top 3 upcoming
  const rows3x2 = upcoming.slice(0, 3).map((item) => renderSubRow(item, true)).join('');
  root.innerHTML = `${head}
    <div class="aisub-split">
      <div class="aisub-split-left">
        <button type="button" class="aisub-hero-click" data-open-app>
          <div class="aisub-hero-label">${esc(en ? 'Monthly (CNY)' : '每月折算')}</div>
          <div class="aisub-hero-num${s.overBudget ? ' is-danger' : ''}">${esc(formatCny(s.monthlyCny, true))}</div>
          <div class="aisub-hero-sub">${esc(en ? 'Year ' : '年计 ')}${esc(formatCny(s.yearlyCny, true))}</div>
          <div class="aisub-hero-sub">${esc(en ? 'Due ' : '本月到期 ')}${esc(formatCny(s.dueThisMonthCny, true))}</div>
        </button>
        ${renderBudgetBar(s.budgetUsagePercent, s.overBudget, s.monthlyBudget)}
      </div>
      <div class="aisub-split-right">
        ${rows3x2 || `<div class="aisub-empty">${esc(en ? 'No active plans' : '暂无生效订阅')}</div>`}
      </div>
    </div>`;
}

root.addEventListener('click', (event) => {
  const btn = (event.target as Element | null)?.closest('button');
  if (!btn) return;
  if (btn.hasAttribute('data-refresh')) {
    void loadData(false);
    return;
  }
  if (btn.hasAttribute('data-add-sub')) {
    openMainApp({ action: 'new' });
    return;
  }
  if (btn.dataset.openId) {
    openMainApp({ subscriptionId: btn.dataset.openId });
    return;
  }
  if (btn.hasAttribute('data-open-app')) {
    openMainApp();
  }
});

window.addEventListener('message', (event) => {
  const msg = event.data as Record<string, unknown> | null;
  if (!host || event.source !== host || event.origin !== hostOrigin || !msg || typeof msg !== 'object') return;
  if (msg.type === 'xyzos:widget:theme') {
    applyTheme(msg.theme, msg.glass as WidgetGlass | undefined);
    if (typeof msg.size === 'string') document.body.dataset.size = msg.size;
    render();
    return;
  }
  if (msg.type === 'xyzos:widget:size' && typeof msg.size === 'string') {
    document.body.dataset.size = msg.size;
    render();
    return;
  }
  if (msg.type === 'xyzos:widget:sync') {
    scheduleRefresh();
    return;
  }
  if (msg.__xyzos !== 1) return;
  if (typeof msg.id === 'string' && pending.has(msg.id)) {
    const req = pending.get(msg.id)!;
    pending.delete(msg.id);
    if (typeof msg.error === 'string' && msg.error) req.reject(new Error(msg.error));
    else req.resolve(msg.result);
    return;
  }
  if (msg.event === 'init') {
    sdkReady = true;
    const data = (msg.data ?? {}) as { appId?: string; locale?: string; theme?: unknown };
    if (data.appId) appId = data.appId;
    if (data.locale) locale = data.locale;
    applyTheme(data.theme);
    void loadData(false);
  } else if (msg.event === 'locale' && typeof msg.data === 'string') {
    locale = msg.data;
    render();
  } else if (msg.event === 'theme') {
    applyTheme(msg.data);
    render();
  } else if (msg.event === 'backend:changed') {
    scheduleRefresh();
  } else if (msg.event === 'lock') {
    locked = true;
    overview = null;
    render();
  } else if (msg.event === 'unlock') {
    locked = false;
    void loadData(false);
  }
});

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && sdkReady && !locked) scheduleRefresh();
});

window.addEventListener('pagehide', () => {
  if (refreshTimer) window.clearTimeout(refreshTimer);
  pending.clear();
});

render();
if (host) void callSdk('ready', {}).catch(() => undefined);

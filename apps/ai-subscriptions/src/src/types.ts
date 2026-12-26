export type CurrencyCode =
  | 'CNY'
  | 'USD'
  | 'EUR'
  | 'GBP'
  | 'HKD'
  | 'JPY'
  | 'TWD'
  | 'KRW'
  | 'SGD'
  | 'CAD'
  | 'AUD';

export type AICategory =
  | 'ai_chat'
  | 'ai_coding'
  | 'ai_media'
  | 'ai_api'
  | 'ai_search'
  | 'ai_other';

export type BillingCycle = 'monthly' | 'quarterly' | 'semiannual' | 'yearly';

export type SubscriptionStatus = 'active' | 'trial' | 'paused' | 'canceled';

export interface SubscriptionItem {
  id: string;
  name: string;
  provider: string;
  category: AICategory;
  cycle: BillingCycle;
  amountMinor: number;
  amount: number;
  currency: CurrencyCode;
  rateToCny: number;
  cnyAmountMinor: number;
  cnyAmount: number;
  monthlyCnyMinor: number;
  monthlyCny: number;
  yearlyCnyMinor: number;
  yearlyCny: number;
  startDate: string;
  endDate: string;
  daysRemaining: number;
  expiringSoon: boolean;
  expired: boolean;
  status: SubscriptionStatus;
  autoRenew: boolean;
  paymentMethod: string;
  note: string;
  sortOrder: number;
  revision: number;
  createdAt: number;
  updatedAt: number;
}

export interface BillingSettings {
  monthlyBudgetMinor: number;
  monthlyBudget: number;
  remindDays: number;
  rates: Record<string, number>;
  revision: number;
  updatedAt: number;
}

export interface CategorySummary {
  category: AICategory;
  count: number;
  monthlyCnyMinor: number;
  monthlyCny: number;
  yearlyCnyMinor: number;
  yearlyCny: number;
  sharePercent: number;
}

export interface CurrencySummary {
  currency: CurrencyCode;
  count: number;
  originalTotalMinor: number;
  originalTotal: number;
  cnyTotalMinor: number;
  cnyTotal: number;
  monthlyCnyMinor: number;
  monthlyCny: number;
  rateToCny: number;
}

export interface BillingSummary {
  today: string;
  totalCount: number;
  activeCount: number;
  trialCount: number;
  pausedCount: number;
  canceledCount: number;
  expiringSoonCount: number;
  expiredCount: number;
  monthlyCnyMinor: number;
  monthlyCny: number;
  dueThisMonthCount: number;
  dueThisMonthCnyMinor: number;
  dueThisMonthCny: number;
  yearlyCnyMinor: number;
  yearlyCny: number;
  monthlyBudgetMinor: number;
  monthlyBudget: number;
  budgetUsagePercent: number;
  overBudget: boolean;
  remindDays: number;
  byCategory: CategorySummary[];
  byCurrency: CurrencySummary[];
  upcoming: SubscriptionItem[];
}

export interface OverviewResponse {
  ok: boolean;
  today: string;
  summary: BillingSummary;
  settings: BillingSettings;
  defaultRates: Record<string, number>;
  subscriptions: SubscriptionItem[];
}

export interface CurrencyMeta {
  code: CurrencyCode;
  symbol: string;
  nameZh: string;
  nameEn: string;
  zeroDecimal?: boolean;
}

export const CURRENCIES: readonly CurrencyMeta[] = [
  { code: 'CNY', symbol: '¥', nameZh: '人民币', nameEn: 'CNY' },
  { code: 'USD', symbol: '$', nameZh: '美元', nameEn: 'USD' },
  { code: 'JPY', symbol: 'JP¥', nameZh: '日元', nameEn: 'JPY', zeroDecimal: true },
  { code: 'EUR', symbol: '€', nameZh: '欧元', nameEn: 'EUR' },
  { code: 'HKD', symbol: 'HK$', nameZh: '港币', nameEn: 'HKD' },
  { code: 'GBP', symbol: '£', nameZh: '英镑', nameEn: 'GBP' },
  { code: 'TWD', symbol: 'NT$', nameZh: '新台币', nameEn: 'TWD' },
  { code: 'KRW', symbol: '₩', nameZh: '韩元', nameEn: 'KRW', zeroDecimal: true },
  { code: 'SGD', symbol: 'S$', nameZh: '新加坡元', nameEn: 'SGD' },
  { code: 'CAD', symbol: 'C$', nameZh: '加元', nameEn: 'CAD' },
  { code: 'AUD', symbol: 'A$', nameZh: '澳元', nameEn: 'AUD' },
];

export const CURRENCY_MAP: Record<string, CurrencyMeta> = Object.fromEntries(
  CURRENCIES.map((c) => [c.code, c]),
);

export interface CategoryMeta {
  key: AICategory;
  labelZh: string;
  labelEn: string;
  color: string;
}

export const AI_CATEGORIES: readonly CategoryMeta[] = [
  { key: 'ai_chat', labelZh: 'AI 对话', labelEn: 'AI Chat', color: '#4f46e5' },
  { key: 'ai_coding', labelZh: 'AI 编程', labelEn: 'AI Coding', color: '#0ea5e9' },
  { key: 'ai_media', labelZh: 'AI 绘图与视频', labelEn: 'AI Media', color: '#ec4899' },
  { key: 'ai_api', labelZh: 'AI 算力与 API', labelEn: 'AI API & Compute', color: '#f59e0b' },
  { key: 'ai_search', labelZh: 'AI 搜索与效率', labelEn: 'AI Search & Docs', color: '#10b981' },
  { key: 'ai_other', labelZh: '其他 AI', labelEn: 'Other AI', color: '#8b5cf6' },
];

export const CATEGORY_MAP: Record<string, CategoryMeta> = Object.fromEntries(
  AI_CATEGORIES.map((c) => [c.key, c]),
);

export interface ServicePreset {
  key: string;
  name: string;
  provider: string;
  category: AICategory;
  cycle: BillingCycle;
  amount: number;
  currency: CurrencyCode;
}

export const SERVICE_PRESETS: readonly ServicePreset[] = [
  { key: 'chatgpt-plus', name: 'ChatGPT Plus', provider: 'openai', category: 'ai_chat', cycle: 'monthly', amount: 20, currency: 'USD' },
  { key: 'chatgpt-pro', name: 'ChatGPT Pro', provider: 'openai', category: 'ai_chat', cycle: 'monthly', amount: 200, currency: 'USD' },
  { key: 'claude-pro', name: 'Claude Pro', provider: 'anthropic', category: 'ai_chat', cycle: 'monthly', amount: 20, currency: 'USD' },
  { key: 'claude-max', name: 'Claude Max', provider: 'anthropic', category: 'ai_chat', cycle: 'monthly', amount: 100, currency: 'USD' },
  { key: 'cursor-pro', name: 'Cursor Pro', provider: 'cursor', category: 'ai_coding', cycle: 'monthly', amount: 20, currency: 'USD' },
  { key: 'github-copilot', name: 'GitHub Copilot', provider: 'github', category: 'ai_coding', cycle: 'monthly', amount: 10, currency: 'USD' },
  { key: 'gemini-pro', name: 'Gemini AI Pro', provider: 'google', category: 'ai_chat', cycle: 'monthly', amount: 19.99, currency: 'USD' },
  { key: 'midjourney', name: 'Midjourney', provider: 'midjourney', category: 'ai_media', cycle: 'monthly', amount: 10, currency: 'USD' },
  { key: 'perplexity-pro', name: 'Perplexity Pro', provider: 'perplexity', category: 'ai_search', cycle: 'monthly', amount: 20, currency: 'USD' },
  { key: 'kimi-plus', name: 'Kimi 会员', provider: 'moonshot', category: 'ai_chat', cycle: 'monthly', amount: 49, currency: 'CNY' },
];

export function localToday(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function cycleMonths(cycle: BillingCycle): number {
  switch (cycle) {
    case 'quarterly':
      return 3;
    case 'semiannual':
      return 6;
    case 'yearly':
      return 12;
    default:
      return 1;
  }
}

export function addCycleMonths(startDate: string, cycle: BillingCycle): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startDate);
  if (!match) return startDate;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const total = year * 12 + (month - 1) + cycleMonths(cycle);
  const targetYear = Math.floor(total / 12);
  const targetMonth = (total % 12) + 1;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const clamped = Math.min(day, lastDay);
  return `${String(targetYear).padStart(4, '0')}-${String(targetMonth).padStart(2, '0')}-${String(clamped).padStart(2, '0')}`;
}

export function formatMoney(amount: number, currency: string): string {
  const meta = CURRENCY_MAP[currency];
  const sym = meta?.symbol ?? `${currency} `;
  const isWhole = Math.abs(amount - Math.round(amount)) < 0.005;
  const digits = meta?.zeroDecimal && isWhole ? 0 : 2;
  const text = Number.isFinite(amount)
    ? amount.toLocaleString('zh-CN', { minimumFractionDigits: digits, maximumFractionDigits: digits })
    : '0.00';
  return `${sym}${text}`;
}

export function formatCny(amount: number, compact = false): string {
  const val = Number.isFinite(amount) ? amount : 0;
  if (compact && Math.abs(val) >= 10000) {
    return `¥${(val / 10000).toFixed(2)}万`;
  }
  const digits = compact && Math.abs(val - Math.round(val)) < 0.005 ? 0 : 2;
  return `¥${val.toLocaleString('zh-CN', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

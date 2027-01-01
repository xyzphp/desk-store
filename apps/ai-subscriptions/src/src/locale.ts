import type { AICategory, BillingCycle, SubscriptionStatus } from './types';

export interface Messages {
  appName: string;
  navOverview: string;
  navSubscriptions: string;
  navSettings: string;
  loading: string;
  refresh: string;
  addSubscription: string;
  edit: string;
  save: string;
  saving: string;
  cancel: string;
  delete: string;
  renew: string;
  renewing: string;
  pause: string;
  resume: string;
  backToList: string;
  all: string;
  searchPlaceholder: string;
  statMonthly: string;
  statDueMonth: string;
  statYearly: string;
  statActive: string;
  perMonth: string;
  perYear: string;
  budgetUsed: (pct: number, budget: string) => string;
  budgetUnlimited: string;
  overBudgetTag: string;
  dueCountSub: (count: number) => string;
  activeSubMeta: (trial: number, expiring: number) => string;
  sectionCategoryMix: string;
  sectionCurrencyMix: string;
  sectionUpcoming: string;
  noActiveData: string;
  noUpcoming: string;
  emptyTitle: string;
  emptyAction: string;
  emptyFilterTitle: string;
  clearFilter: string;
  selectHintTitle: string;
  detailOriginal: string;
  detailCny: string;
  detailMonthlyCny: string;
  detailYearlyCny: string;
  detailCycle: string;
  detailPeriod: string;
  detailRemaining: string;
  detailRate: string;
  detailStatus: string;
  detailAutoRenew: string;
  detailPayment: string;
  detailNote: string;
  autoRenewYes: string;
  autoRenewNo: string;
  unset: string;
  daysLeft: (d: number) => string;
  dueToday: string;
  overdueDays: (d: number) => string;
  formCreateTitle: string;
  formEditTitle: string;
  quickTemplates: string;
  fieldName: string;
  fieldNamePlaceholder: string;
  fieldCategory: string;
  fieldCycle: string;
  fieldAmount: string;
  fieldCurrency: string;
  fieldStartDate: string;
  fieldEndDate: string;
  fieldStatus: string;
  fieldAutoRenew: string;
  fieldPayment: string;
  fieldPaymentPlaceholder: string;
  fieldNote: string;
  fieldNotePlaceholder: string;
  liveCnyPreview: (rate: number, cny: string, monthly: string) => string;
  settingsBudgetTitle: string;
  settingsBudgetField: string;
  settingsBudgetTip: string;
  settingsRemindField: string;
  settingsRemindTip: string;
  reminderTitle: string;
  reminderTip: string;
  reminderOff: string;
  reminderNext: (when: string, next: string) => string;
  reminderLast: (at: string, summary: string) => string;
  reminderFailed: string;
  reminderPaused: string;
  reminderAttention: string;
  reminderEnded: string;
  reminderSet: string;
  reminderEdit: string;
  reminderPause: string;
  settingsRatesTitle: string;
  settingsRatesTip: string;
  settingsSave: string;
  settingsResetRates: string;
  settingsSaved: string;
  ratesResetDone: string;
  subCreated: string;
  subUpdated: string;
  subDeleted: string;
  subRenewed: string;
  confirmDeleteTitle: (name: string) => string;
  confirmDeleteMsg: (name: string) => string;
  confirmDeleteBtn: string;
  confirmResetTitle: string;
  confirmResetMsg: string;
  confirmResetBtn: string;
  lockedNotice: string;
  categories: Record<AICategory, string>;
  cycles: Record<BillingCycle, string>;
  statuses: Record<SubscriptionStatus, string>;
  tour: {
    overviewNav: { title: string; body: string };
    stats: { title: string; body: string };
    addBtn: { title: string; body: string };
    list: { title: string; body: string };
    settingsNav: { title: string; body: string };
    reminder: { title: string; body: string };
    rates: { title: string; body: string };
  };
}

const zh: Messages = {
  appName: 'AI 订阅账单',
  navOverview: '账单总览',
  navSubscriptions: '全部订阅',
  navSettings: '预算与汇率',
  loading: '正在加载账单数据…',
  refresh: '刷新',
  addSubscription: '新增订阅',
  edit: '编辑',
  save: '保存修改',
  saving: '保存中…',
  cancel: '取消',
  delete: '删除',
  renew: '续期一周期',
  renewing: '续期中…',
  pause: '暂停订阅',
  resume: '恢复生效',
  backToList: '返回列表',
  all: '全部',
  searchPlaceholder: '搜索订阅名称、分类或备注…',
  statMonthly: '每月折算',
  statDueMonth: '本月到期应付',
  statYearly: '年度预计',
  statActive: '生效订阅',
  perMonth: '/ 月',
  perYear: '/ 年',
  budgetUsed: (pct, budget) => `占月预算 ${budget} 的 ${pct}%`,
  budgetUnlimited: '未设月度预算上限',
  overBudgetTag: '超预算',
  dueCountSub: (count) => (count > 0 ? `本月有 ${count} 笔到期` : '本月无到期账单'),
  activeSubMeta: (trial, expiring) => {
    const parts: string[] = [];
    if (trial > 0) parts.push(`${trial} 项试用`);
    if (expiring > 0) parts.push(`${expiring} 项即将到期`);
    return parts.length > 0 ? parts.join(' · ') : '按当前账号隔离存储';
  },
  sectionCategoryMix: 'AI 分类月度占比',
  sectionCurrencyMix: '币种折算汇总',
  sectionUpcoming: '近期到期与续费',
  noActiveData: '暂无生效中的 AI 订阅',
  noUpcoming: '暂无生效或试用中的订阅',
  emptyTitle: '还没有记录 AI 订阅账单',
  emptyAction: '新增第一笔订阅',
  emptyFilterTitle: '没有符合筛选条件的订阅',
  clearFilter: '清除筛选',
  selectHintTitle: '在左侧选择一条订阅查看详情，或点击新增订阅',
  detailOriginal: '原币种订阅费',
  detailCny: '折合人民币（每期）',
  detailMonthlyCny: '折合每月（人民币）',
  detailYearlyCny: '折合全年（人民币）',
  detailCycle: '计费周期',
  detailPeriod: '起止时间',
  detailRemaining: '到期倒计时',
  detailRate: '换算汇率',
  detailStatus: '当前状态',
  detailAutoRenew: '自动续费',
  detailPayment: '付款方式',
  detailNote: '备注',
  autoRenewYes: '已开启',
  autoRenewNo: '未开启',
  unset: '未填写',
  daysLeft: (d) => `${d} 天后到期`,
  dueToday: '今天到期',
  overdueDays: (d) => `已过期 ${Math.abs(d)} 天`,
  formCreateTitle: '新增 AI 订阅',
  formEditTitle: '编辑订阅',
  quickTemplates: '常用 AI 快捷填入',
  fieldName: '订阅名称',
  fieldNamePlaceholder: '例如 ChatGPT Plus、Cursor Pro',
  fieldCategory: 'AI 分类',
  fieldCycle: '计费周期',
  fieldAmount: '订阅费（原币种）',
  fieldCurrency: '币种',
  fieldStartDate: '开始时间',
  fieldEndDate: '结束时间',
  fieldStatus: '订阅状态',
  fieldAutoRenew: '自动续费',
  fieldPayment: '付款方式',
  fieldPaymentPlaceholder: '例如 Visa 尾号 4242、支付宝、Apple Pay',
  fieldNote: '备注',
  fieldNotePlaceholder: '套餐说明、绑定账号后缀或取消提醒',
  liveCnyPreview: (rate, cny, monthly) => `按汇率 ${rate} 折合 ${cny} / 期（约 ${monthly} / 月）`,
  settingsBudgetTitle: '预算与提醒',
  settingsBudgetField: '月度预算上限（人民币元）',
  settingsBudgetTip: '填 0 表示不限制；超预算时总览卡片与桌面小组件将标红提示。',
  settingsRemindField: '到期提前提醒天数',
  settingsRemindTip: '距离结束时间在设定天数内的生效/试用订阅会标记为即将到期。',
  reminderTitle: '到期提醒',
  reminderTip:
    '按你选的时间检查，有订阅进入提前天数时发通知，最后一天再提醒一次。关掉应用也会执行，也可以在「系统设置 → 定时任务」里管理。',
  reminderOff: '未设置检查时间',
  reminderNext: (when, next) => `${when}，下次 ${next}`,
  reminderLast: (at, summary) => `${at} ${summary}`,
  reminderFailed: '上次没有完成',
  reminderPaused: '已暂停',
  reminderAttention: '已停止，请重新设置',
  reminderEnded: '已结束',
  reminderSet: '设置时间',
  reminderEdit: '修改时间',
  reminderPause: '暂停',
  settingsRatesTitle: '外币兑人民币汇率',
  settingsRatesTip: '修改后立即按当前账号保存，并重新折算所有外币订阅与桌面小组件金额。',
  settingsSave: '保存设置',
  settingsResetRates: '恢复默认汇率',
  settingsSaved: '预算与汇率已保存',
  ratesResetDone: '已恢复默认参考汇率',
  subCreated: '已新增 AI 订阅',
  subUpdated: '订阅信息已更新',
  subDeleted: '已删除该订阅',
  subRenewed: '已按周期顺延续期',
  confirmDeleteTitle: (name) => `删除「${name}」？`,
  confirmDeleteMsg: (name) => `删除后「${name}」将从你的个人账单中永久移除，月度与年度汇总会立即重新计算。`,
  confirmDeleteBtn: '删除订阅',
  confirmResetTitle: '恢复默认参考汇率？',
  confirmResetMsg: '所有自定义外币汇率将重置为内置参考值，你的订阅记录不会被改动。',
  confirmResetBtn: '恢复默认汇率',
  lockedNotice: '桌面已锁定，解锁后自动恢复你的账单数据。',
  categories: {
    ai_chat: 'AI 对话',
    ai_coding: 'AI 编程',
    ai_media: 'AI 绘图与视频',
    ai_api: 'AI 算力与 API',
    ai_search: 'AI 搜索与效率',
    ai_other: '其他 AI',
  },
  cycles: {
    monthly: '包月',
    quarterly: '包季',
    semiannual: '包半年',
    yearly: '包年',
  },
  statuses: {
    active: '生效中',
    trial: '试用中',
    paused: '已暂停',
    canceled: '已取消',
  },
  tour: {
    overviewNav: {
      title: '账单总览与桌面小组件同步',
      body: '这里按当前登录账号统计你的 AI 订阅总花费，所有数据与他人隔离，并实时同步到桌面小组件。',
    },
    stats: {
      title: '自动折算人民币汇总',
      body: '美元、日元、欧元等外币账单会自动按你的汇率折算成人民币，展示每月折算、本月到期与年度预计。',
    },
    addBtn: {
      title: '快速记一笔 AI 订阅',
      body: '点「新增订阅」可用常用 AI 模板一键填入，也支持自定义开始时间、结束时间、包月/包年和币种。',
    },
    list: {
      title: '查看详情、续期与编辑',
      body: '点选左侧任意订阅可查看原价与人民币对照，支持一键续期一周期、修改或删除。',
    },
    settingsNav: {
      title: '自定义汇率与月度预算',
      body: '在「预算与汇率」中可设置月度人民币预算上限、到期提醒天数，并随时微调各外币汇率。',
    },
    reminder: {
      title: '到期前收到通知',
      body: '点「设置时间」选择每天几点检查，在系统窗口里确认后启用。之后关掉应用也会按时提醒你。',
    },
    rates: {
      title: '调整参考汇率',
      body: '内置常用货币参考汇率，修改后点「保存设置」即可重新折算全部账单。',
    },
  },
};

const en: Messages = {
  appName: 'AI Subscriptions',
  navOverview: 'Overview',
  navSubscriptions: 'Subscriptions',
  navSettings: 'Budget & Rates',
  loading: 'Loading billing data…',
  refresh: 'Refresh',
  addSubscription: 'Add Subscription',
  edit: 'Edit',
  save: 'Save Changes',
  saving: 'Saving…',
  cancel: 'Cancel',
  delete: 'Delete',
  renew: 'Renew Cycle',
  renewing: 'Renewing…',
  pause: 'Pause',
  resume: 'Activate',
  backToList: 'Back to List',
  all: 'All',
  searchPlaceholder: 'Search name, category, or note…',
  statMonthly: 'Monthly (CNY)',
  statDueMonth: 'Due This Month',
  statYearly: 'Yearly Total',
  statActive: 'Active Plans',
  perMonth: '/ mo',
  perYear: '/ yr',
  budgetUsed: (pct, budget) => `${pct}% of ${budget} monthly budget`,
  budgetUnlimited: 'No monthly budget cap',
  overBudgetTag: 'Over budget',
  dueCountSub: (count) => (count > 0 ? `${count} due this month` : 'Nothing due this month'),
  activeSubMeta: (trial, expiring) => {
    const parts: string[] = [];
    if (trial > 0) parts.push(`${trial} trial`);
    if (expiring > 0) parts.push(`${expiring} expiring`);
    return parts.length > 0 ? parts.join(' · ') : 'Isolated per account';
  },
  sectionCategoryMix: 'Monthly Spend by AI Category',
  sectionCurrencyMix: 'Currency Breakdown',
  sectionUpcoming: 'Upcoming Renewals',
  noActiveData: 'No active AI subscriptions yet',
  noUpcoming: 'No active or trial plans',
  emptyTitle: 'No AI subscriptions recorded yet',
  emptyAction: 'Add First Subscription',
  emptyFilterTitle: 'No matching subscriptions',
  clearFilter: 'Clear Filters',
  selectHintTitle: 'Select a subscription on the left or add a new one',
  detailOriginal: 'Original Price',
  detailCny: 'CNY Equivalent (Per Cycle)',
  detailMonthlyCny: 'Monthly Amortized (CNY)',
  detailYearlyCny: 'Yearly Total (CNY)',
  detailCycle: 'Billing Cycle',
  detailPeriod: 'Billing Period',
  detailRemaining: 'Time Remaining',
  detailRate: 'Exchange Rate',
  detailStatus: 'Status',
  detailAutoRenew: 'Auto-Renew',
  detailPayment: 'Payment Method',
  detailNote: 'Note',
  autoRenewYes: 'Enabled',
  autoRenewNo: 'Disabled',
  unset: 'Not set',
  daysLeft: (d) => `Due in ${d}d`,
  dueToday: 'Due today',
  overdueDays: (d) => `Overdue ${Math.abs(d)}d`,
  formCreateTitle: 'New AI Subscription',
  formEditTitle: 'Edit Subscription',
  quickTemplates: 'Quick AI Presets',
  fieldName: 'Service Name',
  fieldNamePlaceholder: 'e.g. ChatGPT Plus, Cursor Pro',
  fieldCategory: 'AI Category',
  fieldCycle: 'Billing Cycle',
  fieldAmount: 'Price (Original)',
  fieldCurrency: 'Currency',
  fieldStartDate: 'Start Date',
  fieldEndDate: 'End Date',
  fieldStatus: 'Status',
  fieldAutoRenew: 'Auto-Renew',
  fieldPayment: 'Payment Method',
  fieldPaymentPlaceholder: 'e.g. Visa 4242, Alipay, Apple Pay',
  fieldNote: 'Note',
  fieldNotePlaceholder: 'Plan tier, account hint, or renewal notes',
  liveCnyPreview: (rate, cny, monthly) => `At rate ${rate}: ${cny} / cycle (~${monthly} / mo)`,
  settingsBudgetTitle: 'Budget & Reminders',
  settingsBudgetField: 'Monthly Budget Cap (CNY)',
  settingsBudgetTip: 'Set 0 for no cap. Exceeding budget highlights totals in the app and widget.',
  settingsRemindField: 'Expiry Reminder Lead Time (Days)',
  settingsRemindTip: 'Active or trial plans ending within this window are highlighted as expiring soon.',
  reminderTitle: 'Expiry Reminder',
  reminderTip:
    'Checks at the time you choose. You get a notification when a plan enters the lead time and again on its last day. Runs even when the app is closed. Also listed in System Settings → Scheduled Tasks.',
  reminderOff: 'No time set',
  reminderNext: (when, next) => `${when}, next ${next}`,
  reminderLast: (at, summary) => `${at} ${summary}`,
  reminderFailed: 'The last check did not finish',
  reminderPaused: 'Paused',
  reminderAttention: 'Stopped. Set it again.',
  reminderEnded: 'Ended',
  reminderSet: 'Set Time',
  reminderEdit: 'Change Time',
  reminderPause: 'Pause',
  settingsRatesTitle: 'Exchange Rates to CNY',
  settingsRatesTip: 'Saved per account and applied immediately to all foreign-currency plans and widgets.',
  settingsSave: 'Save Settings',
  settingsResetRates: 'Reset Defaults',
  settingsSaved: 'Settings saved',
  ratesResetDone: 'Default reference rates restored',
  subCreated: 'Subscription added',
  subUpdated: 'Subscription updated',
  subDeleted: 'Subscription deleted',
  subRenewed: 'Subscription renewed for next cycle',
  confirmDeleteTitle: (name) => `Delete "${name}"?`,
  confirmDeleteMsg: (name) => `"${name}" will be permanently removed from your account and totals will recalculate immediately.`,
  confirmDeleteBtn: 'Delete Subscription',
  confirmResetTitle: 'Reset default exchange rates?',
  confirmResetMsg: 'All custom foreign-currency rates will return to built-in reference values.',
  confirmResetBtn: 'Reset Defaults',
  lockedNotice: 'Desktop is locked. Data will reload once unlocked.',
  categories: {
    ai_chat: 'AI Chat',
    ai_coding: 'AI Coding',
    ai_media: 'AI Media',
    ai_api: 'AI API & Compute',
    ai_search: 'AI Search & Docs',
    ai_other: 'Other AI',
  },
  cycles: {
    monthly: 'Monthly',
    quarterly: 'Quarterly',
    semiannual: 'Semiannual',
    yearly: 'Yearly',
  },
  statuses: {
    active: 'Active',
    trial: 'Trial',
    paused: 'Paused',
    canceled: 'Canceled',
  },
  tour: {
    overviewNav: {
      title: 'Overview & Desktop Widget Sync',
      body: 'Track your personal AI subscription spend isolated per account, synced live to the desktop widget.',
    },
    stats: {
      title: 'Automatic CNY Conversion',
      body: 'Foreign currencies like USD, JPY, and EUR automatically convert to CNY for monthly, due-this-month, and yearly totals.',
    },
    addBtn: {
      title: 'Add an AI Subscription',
      body: 'Use quick presets or enter custom start/end dates, monthly or yearly cycles, and original currency.',
    },
    list: {
      title: 'Inspect, Renew & Edit',
      body: 'Select any plan to inspect CNY breakdown, renew by one cycle, edit details, or remove it.',
    },
    settingsNav: {
      title: 'Custom Budget & Rates',
      body: 'Configure a monthly CNY budget, expiry lead days, and custom exchange rates per account.',
    },
    reminder: {
      title: 'Get Notified Before a Plan Ends',
      body: 'Select Set Time, choose when to check and confirm in the system window. Reminders arrive even when the app is closed.',
    },
    rates: {
      title: 'Adjust Exchange Rates',
      body: 'Built-in reference rates work offline. Edit any rate and click Save Settings to recalculate immediately.',
    },
  },
};

export function getMessages(locale: string): Messages {
  return locale.toLowerCase().startsWith('en') ? en : zh;
}

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AppLayout,
  AppMain,
  BackButton,
  Badge,
  Button,
  ConfigProvider,
  ConfirmDialog,
  DocumentPane,
  EmptyState,
  Field,
  HelpTip,
  Input,
  NavGroupLabel,
  NavItem,
  NavSidebar,
  Notice,
  Panel,
  Progress,
  Property,
  PropertySheet,
  SearchField,
  SegmentedControl,
  Select,
  SettingsRow,
  Spinner,
  StatCard,
  Switch,
  Tag,
  Textarea,
  ToastProvider,
  Toolbar,
  ToolbarActions,
  Tour,
  Workspace,
  enUS,
  useToast,
  zhCN,
  type TagTone,
  type TourStep,
} from '@xyzos/desk-ui';
import {
  backendRequest,
  getAppPrefs,
  getInitContext,
  onHostEvent,
  publishWidgetSync,
  reportActivity,
  saveWorkspaceState,
  signalReady,
  updateAppPrefs,
  type InitContext,
  type LaunchParams,
} from './bridge';
import { ExpiryReminder } from './ExpiryReminder';
import { getMessages, type Messages } from './locale';
import {
  AI_CATEGORIES,
  CATEGORY_MAP,
  CURRENCIES,
  SERVICE_PRESETS,
  addCycleMonths,
  cycleMonths,
  formatCny,
  formatMoney,
  localToday,
  type AICategory,
  type BillingCycle,
  type CurrencyCode,
  type OverviewResponse,
  type ServicePreset,
  type SubscriptionItem,
  type SubscriptionStatus,
} from './types';

type Section = 'overview' | 'subscriptions' | 'settings';

interface SubFormState {
  id: string | null;
  revision: number | null;
  name: string;
  provider: string;
  category: AICategory;
  cycle: BillingCycle;
  amount: string;
  currency: CurrencyCode;
  startDate: string;
  endDate: string;
  endTouched: boolean;
  status: SubscriptionStatus;
  autoRenew: boolean;
  paymentMethod: string;
  note: string;
}

interface SettingsFormState {
  monthlyBudget: string;
  remindDays: string;
  rates: Record<string, string>;
}

const GUIDE_SEEN_KEY = 'guideSeen';

function createEmptyForm(): SubFormState {
  const start = localToday();
  return {
    id: null,
    revision: null,
    name: '',
    provider: '',
    category: 'ai_chat',
    cycle: 'monthly',
    amount: '',
    currency: 'USD',
    startDate: start,
    endDate: addCycleMonths(start, 'monthly'),
    endTouched: false,
    status: 'active',
    autoRenew: true,
    paymentMethod: '',
    note: '',
  };
}

function formFromItem(item: SubscriptionItem): SubFormState {
  return {
    id: item.id,
    revision: item.revision,
    name: item.name,
    provider: item.provider,
    category: item.category,
    cycle: item.cycle,
    amount: String(item.amount),
    currency: item.currency,
    startDate: item.startDate,
    endDate: item.endDate,
    endTouched: true,
    status: item.status,
    autoRenew: item.autoRenew,
    paymentMethod: item.paymentMethod,
    note: item.note,
  };
}

function formFromSettings(data: OverviewResponse): SettingsFormState {
  const rates: Record<string, string> = {};
  for (const cur of CURRENCIES) {
    if (cur.code === 'CNY') continue;
    const val = data.settings.rates[cur.code] ?? data.defaultRates[cur.code] ?? 1;
    rates[cur.code] = String(val);
  }
  return {
    monthlyBudget: data.settings.monthlyBudget > 0 ? String(data.settings.monthlyBudget) : '0',
    remindDays: String(data.settings.remindDays),
    rates,
  };
}

function visibleTarget(selector: string): HTMLElement | null {
  return (
    [...document.querySelectorAll<HTMLElement>(selector)].find(
      (el) => el.getClientRects().length > 0 && !el.closest('[hidden], [inert]'),
    ) ?? null
  );
}

function statusTone(status: SubscriptionStatus): TagTone {
  switch (status) {
    case 'active':
      return 'success';
    case 'trial':
      return 'info';
    case 'paused':
      return 'warning';
    default:
      return 'muted';
  }
}

function remainingLabel(item: SubscriptionItem, t: Messages): { text: string; tone: TagTone } {
  if (item.daysRemaining < 0) return { text: t.overdueDays(item.daysRemaining), tone: 'danger' };
  if (item.daysRemaining === 0) return { text: t.dueToday, tone: 'danger' };
  if (item.expiringSoon) return { text: t.daysLeft(item.daysRemaining), tone: 'warning' };
  return { text: t.daysLeft(item.daysRemaining), tone: 'muted' };
}

function buildTourSteps(section: Section, t: Messages): TourStep[] {
  const items: Array<[string, { title: string; body: string }]> =
    section === 'settings'
      ? [
          ['[data-guide="settings-budget"]', t.tour.settingsNav],
          ['[data-guide="settings-reminder"]', t.tour.reminder],
          ['[data-guide="settings-rates"]', t.tour.rates],
        ]
      : section === 'subscriptions'
        ? [
            ['[data-guide="add-btn"]', t.tour.addBtn],
            ['[data-guide="sub-list"]', t.tour.list],
            ['[data-guide="nav-settings"]', t.tour.settingsNav],
          ]
        : [
            ['[data-guide="stats"]', t.tour.stats],
            ['[data-guide="add-btn"]', t.tour.addBtn],
            ['[data-guide="nav-settings"]', t.tour.settingsNav],
          ];

  const steps: TourStep[] = [
    {
      id: 'intro',
      title: t.tour.overviewNav.title,
      description: t.tour.overviewNav.body,
    },
  ];
  for (const [selector, copy] of items) {
    if (visibleTarget(selector)) {
      steps.push({
        id: selector,
        title: copy.title,
        description: copy.body,
        target: () => visibleTarget(selector),
      });
    }
  }
  return steps;
}

function BillingWorkspace({
  locale,
  ready,
  locked,
  appId,
  initialWorkspace,
  initialParams,
}: {
  locale: string;
  ready: boolean;
  locked: boolean;
  appId: string;
  initialWorkspace: Record<string, unknown> | null;
  initialParams: LaunchParams | null;
}) {
  const t = useMemo(() => getMessages(locale), [locale]);
  const isEn = locale.toLowerCase().startsWith('en');
  const toast = useToast();

  const [section, setSection] = useState<Section>('overview');
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | SubscriptionStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | AICategory>('all');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<SubFormState>(() => createEmptyForm());
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [renewingId, setRenewingId] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<'list' | 'detail'>('list');

  const [settingsForm, setSettingsForm] = useState<SettingsFormState | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsError, setSettingsError] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<SubscriptionItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [resetRatesOpen, setResetRatesOpen] = useState(false);

  const [tourSteps, setTourSteps] = useState<TourStep[] | null>(null);
  const guideCheckedRef = useRef(false);
  const manualGuideRef = useRef(false);
  const restoredWorkspaceRef = useRef(false);
  const loadSeqRef = useRef(0);
  const pendingLaunchRef = useRef<LaunchParams | null>(initialParams);

  const loadOverview = useCallback(async (silent = false) => {
    if (!ready || locked) return;
    const seq = ++loadSeqRef.current;
    if (!silent) setLoading(true);
    try {
      const data = await backendRequest<OverviewResponse>(`/overview?today=${encodeURIComponent(localToday())}`);
      if (seq !== loadSeqRef.current) return;
      setOverview(data);
      setSettingsForm(formFromSettings(data));
      setError('');
    } catch (err) {
      if (seq !== loadSeqRef.current) return;
      setError(err instanceof Error ? err.message : t.loading);
    } finally {
      if (seq === loadSeqRef.current) setLoading(false);
    }
  }, [ready, locked, t.loading]);

  useEffect(() => {
    if (ready && !locked) {
      void loadOverview(false);
    } else if (locked) {
      setOverview(null);
      setTourSteps(null);
    }
  }, [ready, locked, loadOverview]);

  // Restore lightweight workspace view state once on first ready
  useEffect(() => {
    if (!ready || restoredWorkspaceRef.current) return;
    restoredWorkspaceRef.current = true;
    if (!initialWorkspace) return;
    if (
      initialWorkspace.section === 'overview' ||
      initialWorkspace.section === 'subscriptions' ||
      initialWorkspace.section === 'settings'
    ) {
      setSection(initialWorkspace.section);
    }
    if (typeof initialWorkspace.selectedId === 'string') setSelectedId(initialWorkspace.selectedId);
    if (typeof initialWorkspace.search === 'string') setSearch(initialWorkspace.search);
  }, [ready, initialWorkspace]);

  // Apply launch params from desktop widget (open specific subscription or create new)
  const applyLaunchParams = useCallback((params: LaunchParams | null | undefined) => {
    if (!params) return;
    if (params.action === 'new') {
      setSection('subscriptions');
      setSelectedId(null);
      setForm(createEmptyForm());
      setFormError('');
      setFormOpen(true);
      setMobilePane('detail');
      return;
    }
    if (params.action === 'settings') {
      setSection('settings');
      return;
    }
    if (typeof params.subscriptionId === 'string' && params.subscriptionId) {
      setSection('subscriptions');
      setSelectedId(params.subscriptionId);
      setFormOpen(false);
      setMobilePane('detail');
    }
  }, []);

  useEffect(() => {
    if (!ready || !pendingLaunchRef.current) return;
    applyLaunchParams(pendingLaunchRef.current);
    pendingLaunchRef.current = null;
  }, [ready, applyLaunchParams]);

  useEffect(() => {
    if (!appId) return;
    return onHostEvent(`app:params:${appId}`, (data) => {
      applyLaunchParams((data ?? null) as LaunchParams | null);
    });
  }, [appId, applyLaunchParams]);

  // Persist workspace view state (debounced)
  useEffect(() => {
    if (!ready || locked) return;
    const timer = window.setTimeout(() => {
      saveWorkspaceState({ section, selectedId, search });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [ready, locked, section, selectedId, search]);

  // Help tour trigger + first-open auto-show via desktop.prefs
  useEffect(() => {
    return onHostEvent('help:open', () => {
      manualGuideRef.current = true;
      setTourSteps(buildTourSteps(section, t));
    });
  }, [section, t]);

  useEffect(() => {
    setTourSteps(null);
  }, [section]);

  useEffect(() => {
    if (!ready || locked || loading || guideCheckedRef.current) return;
    guideCheckedRef.current = true;
    let cancelled = false;
    let timer = 0;
    void getAppPrefs().then((prefs) => {
      if (cancelled || manualGuideRef.current || prefs[GUIDE_SEEN_KEY] === true) return;
      timer = window.setTimeout(() => {
        if (cancelled || manualGuideRef.current) return;
        setTourSteps(buildTourSteps(section, t));
        void updateAppPrefs({ [GUIDE_SEEN_KEY]: true });
      }, 650);
    });
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [ready, locked, loading, section, t]);

  const subscriptions = overview?.subscriptions ?? [];
  const summary = overview?.summary ?? null;

  const filteredSubs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return subscriptions.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (q) {
        const catLabel = t.categories[item.category].toLowerCase();
        const hay = `${item.name} ${item.provider} ${catLabel} ${item.currency} ${item.paymentMethod} ${item.note}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [subscriptions, statusFilter, categoryFilter, search, t]);

  const selectedItem = useMemo(
    () => subscriptions.find((item) => item.id === selectedId) ?? null,
    [subscriptions, selectedId],
  );

  // Live CNY preview inside create/edit form
  const livePreview = useMemo(() => {
    const amountNum = Number(form.amount);
    if (!Number.isFinite(amountNum) || amountNum < 0 || form.amount.trim() === '') return null;
    const rate =
      form.currency === 'CNY'
        ? 1
        : overview?.settings.rates[form.currency] ?? overview?.defaultRates[form.currency] ?? 1;
    const cny = Math.round(amountNum * rate * 100) / 100;
    const months = cycleMonths(form.cycle);
    const monthly = Math.round((cny / months) * 100) / 100;
    return { rate, cny, monthly };
  }, [form.amount, form.currency, form.cycle, overview]);

  function openNewForm() {
    reportActivity();
    setSection('subscriptions');
    setSelectedId(null);
    setForm(createEmptyForm());
    setFormError('');
    setFormOpen(true);
    setMobilePane('detail');
  }

  function openEditForm(item: SubscriptionItem) {
    reportActivity();
    setSection('subscriptions');
    setSelectedId(item.id);
    setForm(formFromItem(item));
    setFormError('');
    setFormOpen(true);
    setMobilePane('detail');
  }

  function selectSubscription(item: SubscriptionItem) {
    reportActivity();
    setSection('subscriptions');
    setSelectedId(item.id);
    setFormOpen(false);
    setFormError('');
    setMobilePane('detail');
  }

  function applyPreset(preset: ServicePreset) {
    reportActivity();
    const start = form.startDate || localToday();
    setForm((prev) => ({
      ...prev,
      name: preset.name,
      provider: preset.provider,
      category: preset.category,
      cycle: preset.cycle,
      amount: String(preset.amount),
      currency: preset.currency,
      startDate: start,
      endDate: addCycleMonths(start, preset.cycle),
      endTouched: false,
    }));
  }

  async function handleSubmitForm(e: FormEvent) {
    e.preventDefault();
    reportActivity();
    setFormError('');
    const name = form.name.trim();
    const amountNum = Number(form.amount);
    if (!name) {
      setFormError(isEn ? 'Please enter a subscription name' : '请填写订阅名称');
      return;
    }
    if (!Number.isFinite(amountNum) || amountNum < 0 || form.amount.trim() === '') {
      setFormError(isEn ? 'Please enter a valid price' : '请填写有效的订阅费金额');
      return;
    }
    if (!form.startDate || !form.endDate || form.endDate < form.startDate) {
      setFormError(isEn ? 'End date cannot be earlier than start date' : '结束时间不能早于开始时间');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name,
        provider: form.provider.trim(),
        category: form.category,
        cycle: form.cycle,
        amount: amountNum,
        currency: form.currency,
        startDate: form.startDate,
        endDate: form.endDate,
        status: form.status,
        autoRenew: form.autoRenew,
        paymentMethod: form.paymentMethod.trim(),
        note: form.note.trim(),
        ...(form.revision != null ? { revision: form.revision } : {}),
      };
      const isEdit = Boolean(form.id);
      const res = await backendRequest<{ ok: boolean; subscription: SubscriptionItem }>(
        isEdit
          ? `/subscriptions/${encodeURIComponent(form.id!)}?today=${encodeURIComponent(localToday())}`
          : `/subscriptions?today=${encodeURIComponent(localToday())}`,
        { method: isEdit ? 'PUT' : 'POST', body: payload },
      );
      setFormOpen(false);
      setSelectedId(res.subscription.id);
      setMobilePane('detail');
      toast.notify({ tone: 'success', title: isEdit ? t.subUpdated : t.subCreated });
      publishWidgetSync({ reason: isEdit ? 'updated' : 'created', ts: Date.now() });
      await loadOverview(true);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : t.saving);
    } finally {
      setSaving(false);
    }
  }

  async function handleRenew(item: SubscriptionItem) {
    reportActivity();
    setRenewingId(item.id);
    try {
      await backendRequest(`/subscriptions/${encodeURIComponent(item.id)}/renew?today=${encodeURIComponent(localToday())}`, {
        method: 'POST',
        body: { revision: item.revision },
      });
      toast.notify({ tone: 'success', title: t.subRenewed });
      publishWidgetSync({ reason: 'renewed', ts: Date.now() });
      await loadOverview(true);
    } catch (err) {
      toast.notify({ tone: 'error', title: err instanceof Error ? err.message : t.renew });
    } finally {
      setRenewingId(null);
    }
  }

  async function handleTogglePause(item: SubscriptionItem) {
    reportActivity();
    const nextStatus: SubscriptionStatus = item.status === 'paused' ? 'active' : 'paused';
    try {
      await backendRequest(`/subscriptions/${encodeURIComponent(item.id)}?today=${encodeURIComponent(localToday())}`, {
        method: 'PUT',
        body: { status: nextStatus, revision: item.revision },
      });
      toast.notify({ tone: 'success', title: t.subUpdated });
      publishWidgetSync({ reason: 'status', ts: Date.now() });
      await loadOverview(true);
    } catch (err) {
      toast.notify({ tone: 'error', title: err instanceof Error ? err.message : t.save });
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    reportActivity();
    setDeleting(true);
    try {
      await backendRequest(`/subscriptions/${encodeURIComponent(deleteTarget.id)}`, { method: 'DELETE' });
      const removedId = deleteTarget.id;
      setDeleteTarget(null);
      if (selectedId === removedId) {
        setSelectedId(null);
        setFormOpen(false);
        setMobilePane('list');
      }
      toast.notify({ tone: 'success', title: t.subDeleted });
      publishWidgetSync({ reason: 'deleted', ts: Date.now() });
      await loadOverview(true);
    } catch (err) {
      toast.notify({ tone: 'error', title: err instanceof Error ? err.message : t.delete });
    } finally {
      setDeleting(false);
    }
  }

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    if (!settingsForm || !overview) return;
    reportActivity();
    setSettingsError('');
    const budget = Number(settingsForm.monthlyBudget || '0');
    const remind = Number(settingsForm.remindDays);
    if (!Number.isFinite(budget) || budget < 0) {
      setSettingsError(isEn ? 'Monthly budget must be >= 0' : '月度预算不能小于 0');
      return;
    }
    if (!Number.isInteger(remind) || remind < 0 || remind > 90) {
      setSettingsError(isEn ? 'Reminder days must be 0-90' : '提前提醒天数须为 0–90 的整数');
      return;
    }
    const rates: Record<string, number> = {};
    for (const cur of CURRENCIES) {
      if (cur.code === 'CNY') continue;
      const val = Number(settingsForm.rates[cur.code]);
      if (!Number.isFinite(val) || val <= 0 || val > 1000) {
        setSettingsError(isEn ? `Invalid rate for ${cur.code}` : `${cur.code} 汇率须大于 0 且不超过 1000`);
        return;
      }
      rates[cur.code] = val;
    }
    setSavingSettings(true);
    try {
      await backendRequest('/settings', {
        method: 'PUT',
        body: {
          monthlyBudget: budget,
          remindDays: remind,
          rates,
          revision: overview.settings.revision,
        },
      });
      toast.notify({ tone: 'success', title: t.settingsSaved });
      publishWidgetSync({ reason: 'settings', ts: Date.now() });
      await loadOverview(true);
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : t.settingsSave);
    } finally {
      setSavingSettings(false);
    }
  }

  async function confirmResetRates() {
    if (!overview) return;
    reportActivity();
    setSavingSettings(true);
    try {
      await backendRequest('/settings', {
        method: 'PUT',
        body: { resetRates: true, revision: overview.settings.revision },
      });
      setResetRatesOpen(false);
      toast.notify({ tone: 'success', title: t.ratesResetDone });
      publishWidgetSync({ reason: 'rates-reset', ts: Date.now() });
      await loadOverview(true);
    } catch (err) {
      toast.notify({ tone: 'error', title: err instanceof Error ? err.message : t.settingsResetRates });
    } finally {
      setSavingSettings(false);
    }
  }

  const expiringBadge = summary ? summary.expiringSoonCount + summary.expiredCount : 0;

  return (
    <AppLayout className="ab-layout">
      <NavSidebar aria-label={t.appName}>
        <NavGroupLabel>{t.appName}</NavGroupLabel>
        <NavItem
          icon="chart-pie"
          current={section === 'overview'}
          onClick={() => {
            setSection('overview');
            setMobilePane('list');
          }}
        >
          {t.navOverview}
        </NavItem>
        <NavItem
          icon="list"
          current={section === 'subscriptions'}
          onClick={() => {
            setSection('subscriptions');
            setMobilePane('list');
          }}
        >
          <span>{t.navSubscriptions}</span>
          {summary && summary.totalCount > 0 && (
            <Badge
              className="ab-nav-count"
              tone={expiringBadge > 0 ? 'warning' : 'muted'}
              label={String(summary.totalCount)}
            />
          )}
        </NavItem>
        <NavItem
          data-guide="nav-settings"
          icon="sliders-horizontal"
          current={section === 'settings'}
          onClick={() => {
            setSection('settings');
            setMobilePane('list');
          }}
        >
          {t.navSettings}
        </NavItem>
      </NavSidebar>

      <AppMain surface="ambient" className="ab-main">
        <Workspace surface="ambient">
          <div className="ab-mobile-nav">
            <SegmentedControl
              variant="navigation"
              aria-label={t.appName}
              value={section}
              onChange={(next: Section) => {
                setSection(next);
                setMobilePane('list');
              }}
              options={[
                { value: 'overview', label: t.navOverview },
                { value: 'subscriptions', label: t.navSubscriptions },
                { value: 'settings', label: t.navSettings },
              ]}
            />
          </div>

          <Toolbar
            title={
              section === 'overview'
                ? t.navOverview
                : section === 'subscriptions'
                  ? t.navSubscriptions
                  : t.navSettings
            }
          >
            <ToolbarActions>
              <Button
                variant="quiet"
                size="sm"
                icon="refresh-cw"
                loading={loading}
                onClick={() => void loadOverview(false)}
              >
                {t.refresh}
              </Button>
              {section !== 'settings' && (
                <Button
                  data-guide="add-btn"
                  variant="primary"
                  size="sm"
                  icon="plus"
                  onClick={openNewForm}
                >
                  {t.addSubscription}
                </Button>
              )}
            </ToolbarActions>
          </Toolbar>

          <DocumentPane surface="ambient" className="ab-content">
            {locked ? (
              <Notice tone="info">{t.lockedNotice}</Notice>
            ) : error ? (
              <Notice tone="error">{error}</Notice>
            ) : loading && !overview ? (
              <div className="ab-center-loading">
                <Spinner />
                <span>{t.loading}</span>
              </div>
            ) : section === 'overview' && overview && summary ? (
              <>
                <div className="ab-stats" data-guide="stats">
                  <StatCard
                    label={t.statMonthly}
                    value={formatCny(summary.monthlyCny)}
                    description={
                      summary.monthlyBudget > 0
                        ? t.budgetUsed(summary.budgetUsagePercent, formatCny(summary.monthlyBudget))
                        : t.budgetUnlimited
                    }
                  />
                  <StatCard
                    label={t.statDueMonth}
                    value={formatCny(summary.dueThisMonthCny)}
                    description={t.dueCountSub(summary.dueThisMonthCount)}
                  />
                  <StatCard
                    label={t.statYearly}
                    value={formatCny(summary.yearlyCny)}
                    description={`${summary.activeCount} ${isEn ? 'active' : '项生效中'}`}
                  />
                  <StatCard
                    label={t.statActive}
                    value={String(summary.activeCount)}
                    description={t.activeSubMeta(summary.trialCount, expiringBadge)}
                  />
                </div>

                {summary.monthlyBudget > 0 && (
                  <Panel>
                    <div className="ab-budget-box">
                      <div className="ab-budget-row">
                        <span>{t.budgetUsed(summary.budgetUsagePercent, formatCny(summary.monthlyBudget))}</span>
                        {summary.overBudget && (
                          <Tag tone="danger" shape="pill">
                            {t.overBudgetTag}
                          </Tag>
                        )}
                      </div>
                      <Progress
                        label={t.budgetUsed(summary.budgetUsagePercent, formatCny(summary.monthlyBudget))}
                        value={Math.min(100, summary.budgetUsagePercent)}
                        tone={summary.overBudget ? 'danger' : summary.budgetUsagePercent >= 85 ? 'warning' : 'accent'}
                      />
                    </div>
                  </Panel>
                )}

                {summary.totalCount === 0 ? (
                  <Panel>
                    <div className="ab-empty-block">
                      <EmptyState>{t.emptyTitle}</EmptyState>
                      <Button variant="primary" icon="plus" onClick={openNewForm}>
                        {t.emptyAction}
                      </Button>
                    </div>
                  </Panel>
                ) : (
                  <div className="ab-overview-grid">
                    <div className="ab-stack">
                      <Panel title={t.sectionCategoryMix}>
                        {summary.byCategory.length === 0 ? (
                          <EmptyState>{t.noActiveData}</EmptyState>
                        ) : (
                          <div className="ab-cat-list">
                            {summary.byCategory.map((cat) => {
                              const meta = CATEGORY_MAP[cat.category];
                              const color = meta?.color ?? '#4f46e5';
                              return (
                                <div key={cat.category} className="ab-cat-item">
                                  <div className="ab-cat-head">
                                    <span className="ab-cat-name">
                                      <span className="ab-cat-dot" style={{ background: color }} />
                                      <span>{t.categories[cat.category]}</span>
                                      <Tag tone="muted" shape="pill">
                                        {cat.count}
                                      </Tag>
                                    </span>
                                    <span className="ab-cat-nums">
                                      <strong>{formatCny(cat.monthlyCny)}</strong>
                                      <span>{t.perMonth}</span>
                                      <span>{cat.sharePercent.toFixed(1)}%</span>
                                    </span>
                                  </div>
                                  <div className="ab-cat-track">
                                    <div
                                      className="ab-cat-fill"
                                      style={{ width: `${Math.max(3, cat.sharePercent)}%`, background: color }}
                                    />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </Panel>

                      <Panel title={t.sectionCurrencyMix}>
                        {summary.byCurrency.length === 0 ? (
                          <EmptyState>{t.noActiveData}</EmptyState>
                        ) : (
                          <div className="ab-cur-grid">
                            {summary.byCurrency.map((cur) => (
                              <div key={cur.currency} className="ab-cur-card">
                                <div className="ab-cur-top">
                                  <span>{cur.currency}</span>
                                  <Tag tone="muted" shape="pill">
                                    {cur.count}
                                  </Tag>
                                </div>
                                <div className="ab-cur-cny">
                                  {formatCny(cur.monthlyCny)} {t.perMonth}
                                </div>
                                <div className="ab-cur-sub">
                                  {formatMoney(cur.originalTotal, cur.currency)} · ×{cur.rateToCny}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </Panel>
                    </div>

                    <Panel title={t.sectionUpcoming}>
                      {summary.upcoming.length === 0 ? (
                        <EmptyState>{t.noUpcoming}</EmptyState>
                      ) : (
                        <div className="ab-sub-list">
                          {summary.upcoming.map((item) => {
                            const rem = remainingLabel(item, t);
                            const catColor = CATEGORY_MAP[item.category]?.color ?? '#4f46e5';
                            return (
                              <button
                                key={item.id}
                                type="button"
                                className="ab-sub-card"
                                onClick={() => selectSubscription(item)}
                              >
                                <span className="ab-cat-dot" style={{ background: catColor }} />
                                <span className="ab-sub-main">
                                  <span className="ab-sub-title-row">
                                    <span className="ab-sub-name">{item.name}</span>
                                    <Tag tone={rem.tone} shape="pill">
                                      {rem.text}
                                    </Tag>
                                  </span>
                                  <span className="ab-sub-meta">
                                    <span>{t.categories[item.category]}</span>
                                    <span>·</span>
                                    <span>{t.cycles[item.cycle]}</span>
                                    <span>·</span>
                                    <span className="ab-mono">{item.endDate}</span>
                                  </span>
                                </span>
                                <span className="ab-sub-right">
                                  <span className="ab-sub-cny">
                                    {formatCny(item.monthlyCny)} {t.perMonth}
                                  </span>
                                  <span className="ab-sub-orig">
                                    {formatMoney(item.amount, item.currency)}
                                    {item.currency !== 'CNY' ? ` ≈ ${formatCny(item.cnyAmount)}` : ''}
                                  </span>
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </Panel>
                  </div>
                )}
              </>
            ) : section === 'subscriptions' && overview ? (
              <>
                <div className="ab-filters">
                  <SearchField
                    className="ab-search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={t.searchPlaceholder}
                  />
                  <Select
                    className="ab-filter-select"
                    aria-label={t.fieldCategory}
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value as 'all' | AICategory)}
                  >
                    <option value="all">{`${t.fieldCategory}：${t.all}`}</option>
                    {AI_CATEGORIES.map((cat) => (
                      <option key={cat.key} value={cat.key}>
                        {t.categories[cat.key]}
                      </option>
                    ))}
                  </Select>
                  <Select
                    className="ab-filter-select"
                    aria-label={t.fieldStatus}
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as 'all' | SubscriptionStatus)}
                  >
                    <option value="all">{`${t.fieldStatus}：${t.all}`}</option>
                    {(['active', 'trial', 'paused', 'canceled'] as SubscriptionStatus[]).map((st) => (
                      <option key={st} value={st}>
                        {t.statuses[st]}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className={`ab-master-detail is-${mobilePane}`}>
                  <div className="ab-pane-list" data-guide="sub-list">
                    {subscriptions.length === 0 ? (
                      <Panel>
                        <div className="ab-empty-block">
                          <EmptyState>{t.emptyTitle}</EmptyState>
                          <Button variant="primary" icon="plus" onClick={openNewForm}>
                            {t.emptyAction}
                          </Button>
                        </div>
                      </Panel>
                    ) : filteredSubs.length === 0 ? (
                      <Panel>
                        <div className="ab-empty-block">
                          <EmptyState>{t.emptyFilterTitle}</EmptyState>
                          <Button
                            onClick={() => {
                              setSearch('');
                              setStatusFilter('all');
                              setCategoryFilter('all');
                            }}
                          >
                            {t.clearFilter}
                          </Button>
                        </div>
                      </Panel>
                    ) : (
                      <div className="ab-sub-list">
                        {filteredSubs.map((item) => {
                          const rem = remainingLabel(item, t);
                          const catColor = CATEGORY_MAP[item.category]?.color ?? '#4f46e5';
                          const activeCard = !formOpen && selectedId === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              className={`ab-sub-card${activeCard ? ' is-active' : ''}`}
                              onClick={() => selectSubscription(item)}
                            >
                              <span className="ab-cat-dot" style={{ background: catColor }} />
                              <span className="ab-sub-main">
                                <span className="ab-sub-title-row">
                                  <span className="ab-sub-name">{item.name}</span>
                                  <Tag tone={statusTone(item.status)} shape="pill">
                                    {t.statuses[item.status]}
                                  </Tag>
                                  {(item.expiringSoon || item.expired) && (
                                    <Tag tone={rem.tone} shape="pill">
                                      {rem.text}
                                    </Tag>
                                  )}
                                </span>
                                <span className="ab-sub-meta">
                                  <span>{t.categories[item.category]}</span>
                                  <span>·</span>
                                  <span>{t.cycles[item.cycle]}</span>
                                  <span>·</span>
                                  <span className="ab-mono">
                                    {item.startDate} ~ {item.endDate}
                                  </span>
                                </span>
                              </span>
                              <span className="ab-sub-right">
                                <span className="ab-sub-cny">
                                  {formatCny(item.monthlyCny)} {t.perMonth}
                                </span>
                                <span className="ab-sub-orig">{formatMoney(item.amount, item.currency)}</span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="ab-pane-detail">
                    <div className="ab-mobile-back">
                      <BackButton
                        label={t.backToList}
                        onClick={() => {
                          setMobilePane('list');
                          setFormOpen(false);
                        }}
                      />
                    </div>

                    {formOpen ? (
                      <Panel title={form.id ? t.formEditTitle : t.formCreateTitle}>
                        {!form.id && (
                          <div className="ab-presets" aria-label={t.quickTemplates}>
                            {SERVICE_PRESETS.map((preset) => (
                              <button
                                key={preset.key}
                                type="button"
                                className="ab-preset-btn"
                                onClick={() => applyPreset(preset)}
                              >
                                {preset.name}
                              </button>
                            ))}
                          </div>
                        )}

                        {formError && <Notice tone="error">{formError}</Notice>}

                        <form onSubmit={(e) => void handleSubmitForm(e)} className="ab-stack">
                          <div className="ab-form-grid">
                            <Field label={t.fieldName} required className="ab-form-span">
                              <Input
                                value={form.name}
                                placeholder={t.fieldNamePlaceholder}
                                maxLength={80}
                                onChange={(e) => setForm({ ...form, name: e.target.value })}
                              />
                            </Field>

                            <Field label={t.fieldCategory} required>
                              <Select
                                value={form.category}
                                onChange={(e) => setForm({ ...form, category: e.target.value as AICategory })}
                              >
                                {AI_CATEGORIES.map((cat) => (
                                  <option key={cat.key} value={cat.key}>
                                    {t.categories[cat.key]}
                                  </option>
                                ))}
                              </Select>
                            </Field>

                            <Field label={t.fieldStatus} required>
                              <Select
                                value={form.status}
                                onChange={(e) => setForm({ ...form, status: e.target.value as SubscriptionStatus })}
                              >
                                {(['active', 'trial', 'paused', 'canceled'] as SubscriptionStatus[]).map((st) => (
                                  <option key={st} value={st}>
                                    {t.statuses[st]}
                                  </option>
                                ))}
                              </Select>
                            </Field>

                            <Field label={t.fieldCycle} required className="ab-form-span">
                              <SegmentedControl
                                variant="settings"
                                aria-label={t.fieldCycle}
                                value={form.cycle}
                                onChange={(cycle: BillingCycle) => {
                                  setForm((prev) => ({
                                    ...prev,
                                    cycle,
                                    endDate: prev.endTouched ? prev.endDate : addCycleMonths(prev.startDate, cycle),
                                  }));
                                }}
                                options={[
                                  { value: 'monthly', label: t.cycles.monthly },
                                  { value: 'yearly', label: t.cycles.yearly },
                                  { value: 'quarterly', label: t.cycles.quarterly },
                                  { value: 'semiannual', label: t.cycles.semiannual },
                                ]}
                              />
                            </Field>

                            <Field label={t.fieldAmount} required>
                              <Input
                                type="number"
                                min="0"
                                step="any"
                                inputMode="decimal"
                                placeholder="20"
                                value={form.amount}
                                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                              />
                            </Field>

                            <Field label={t.fieldCurrency} required>
                              <Select
                                value={form.currency}
                                onChange={(e) => setForm({ ...form, currency: e.target.value as CurrencyCode })}
                              >
                                {CURRENCIES.map((cur) => (
                                  <option key={cur.code} value={cur.code}>
                                    {isEn ? `${cur.code} (${cur.symbol})` : `${cur.nameZh} ${cur.code} (${cur.symbol})`}
                                  </option>
                                ))}
                              </Select>
                            </Field>

                            {livePreview && (
                              <div className="ab-live-preview ab-form-span">
                                <span>
                                  {t.liveCnyPreview(
                                    livePreview.rate,
                                    formatCny(livePreview.cny),
                                    formatCny(livePreview.monthly),
                                  )}
                                </span>
                              </div>
                            )}

                            <Field label={t.fieldStartDate} required>
                              <Input
                                type="date"
                                value={form.startDate}
                                onChange={(e) => {
                                  const start = e.target.value;
                                  setForm((prev) => ({
                                    ...prev,
                                    startDate: start,
                                    endDate: prev.endTouched ? prev.endDate : addCycleMonths(start, prev.cycle),
                                  }));
                                }}
                              />
                            </Field>

                            <Field label={t.fieldEndDate} required>
                              <Input
                                type="date"
                                value={form.endDate}
                                onChange={(e) => setForm({ ...form, endDate: e.target.value, endTouched: true })}
                              />
                            </Field>

                            <Field label={t.fieldPayment} className="ab-form-span">
                              <Input
                                value={form.paymentMethod}
                                maxLength={64}
                                placeholder={t.fieldPaymentPlaceholder}
                                onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })}
                              />
                            </Field>

                            <div className="ab-form-span">
                              <SettingsRow label={t.fieldAutoRenew}>
                                <Switch
                                  aria-label={t.fieldAutoRenew}
                                  checked={form.autoRenew}
                                  onCheckedChange={(autoRenew) => setForm({ ...form, autoRenew })}
                                />
                              </SettingsRow>
                            </div>

                            <Field label={t.fieldNote} className="ab-form-span">
                              <Textarea
                                rows={3}
                                maxLength={300}
                                value={form.note}
                                placeholder={t.fieldNotePlaceholder}
                                onChange={(e) => setForm({ ...form, note: e.target.value })}
                              />
                            </Field>
                          </div>

                          <div className="ab-form-actions">
                            <Button
                              disabled={saving}
                              onClick={() => {
                                setFormOpen(false);
                                if (!selectedId) setMobilePane('list');
                              }}
                            >
                              {t.cancel}
                            </Button>
                            <Button type="submit" variant="primary" icon="save" loading={saving}>
                              {saving ? t.saving : t.save}
                            </Button>
                          </div>
                        </form>
                      </Panel>
                    ) : selectedItem ? (
                      <Panel>
                        <div className="ab-detail-head">
                          <div className="ab-detail-title-wrap">
                            <h2 className="ab-detail-title">{selectedItem.name}</h2>
                            <div className="ab-detail-tags">
                              <Tag tone={statusTone(selectedItem.status)} shape="pill">
                                {t.statuses[selectedItem.status]}
                              </Tag>
                              <Tag tone="muted" shape="pill">
                                {t.categories[selectedItem.category]}
                              </Tag>
                              <Tag tone="muted" shape="pill">
                                {t.cycles[selectedItem.cycle]}
                              </Tag>
                              {(selectedItem.status === 'active' || selectedItem.status === 'trial') && (
                                <Tag tone={remainingLabel(selectedItem, t).tone} shape="pill">
                                  {remainingLabel(selectedItem, t).text}
                                </Tag>
                              )}
                            </div>
                          </div>
                          <div className="ab-detail-actions">
                            <Button
                              variant="primary"
                              size="sm"
                              icon="refresh-cw"
                              loading={renewingId === selectedItem.id}
                              onClick={() => void handleRenew(selectedItem)}
                            >
                              {renewingId === selectedItem.id ? t.renewing : t.renew}
                            </Button>
                            <Button size="sm" icon="file-pen-line" onClick={() => openEditForm(selectedItem)}>
                              {t.edit}
                            </Button>
                            <Button
                              variant="quiet"
                              size="sm"
                              onClick={() => void handleTogglePause(selectedItem)}
                            >
                              {selectedItem.status === 'paused' ? t.resume : t.pause}
                            </Button>
                            <Button
                              variant="danger"
                              size="sm"
                              icon="trash-2"
                              onClick={() => setDeleteTarget(selectedItem)}
                            >
                              {t.delete}
                            </Button>
                          </div>
                        </div>

                        <div className="ab-price-cards">
                          <div className="ab-price-box">
                            <span className="ab-price-label">{t.detailOriginal}</span>
                            <span className="ab-price-val">
                              {formatMoney(selectedItem.amount, selectedItem.currency)}
                            </span>
                          </div>
                          <div className="ab-price-box">
                            <span className="ab-price-label">{t.detailMonthlyCny}</span>
                            <span className="ab-price-val">{formatCny(selectedItem.monthlyCny)}</span>
                          </div>
                          <div className="ab-price-box">
                            <span className="ab-price-label">{t.detailYearlyCny}</span>
                            <span className="ab-price-val">{formatCny(selectedItem.yearlyCny)}</span>
                          </div>
                        </div>

                        <PropertySheet>
                          <Property label={t.detailCny}>
                            <span className="ab-mono">{formatCny(selectedItem.cnyAmount)}</span>
                          </Property>
                          <Property label={t.detailRate}>
                            <span className="ab-mono">
                              1 {selectedItem.currency} = {selectedItem.rateToCny} CNY
                            </span>
                          </Property>
                          <Property label={t.detailPeriod}>
                            <span className="ab-mono">
                              {selectedItem.startDate} ~ {selectedItem.endDate}
                            </span>
                          </Property>
                          <Property label={t.detailRemaining}>
                            <span className={selectedItem.expired ? 'ab-danger-text' : undefined}>
                              {remainingLabel(selectedItem, t).text}
                            </span>
                          </Property>
                          <Property label={t.detailAutoRenew}>
                            {selectedItem.autoRenew ? t.autoRenewYes : t.autoRenewNo}
                          </Property>
                          <Property label={t.detailPayment}>
                            {selectedItem.paymentMethod || t.unset}
                          </Property>
                          <Property label={t.detailNote}>
                            {selectedItem.note ? (
                              <span className="ab-note-text">{selectedItem.note}</span>
                            ) : (
                              t.unset
                            )}
                          </Property>
                        </PropertySheet>
                      </Panel>
                    ) : (
                      <Panel>
                        <div className="ab-empty-block">
                          <EmptyState>{t.selectHintTitle}</EmptyState>
                          <Button variant="primary" icon="plus" onClick={openNewForm}>
                            {t.addSubscription}
                          </Button>
                        </div>
                      </Panel>
                    )}
                  </div>
                </div>
              </>
            ) : section === 'settings' && overview && settingsForm ? (
              <form onSubmit={(e) => void handleSaveSettings(e)} className="ab-stack">
                {settingsError && <Notice tone="error">{settingsError}</Notice>}

                <Panel title={t.settingsBudgetTitle} data-guide="settings-budget">
                  <div className="ab-form-grid">
                    <Field label={t.settingsBudgetField} tip={t.settingsBudgetTip}>
                      <Input
                        type="number"
                        min="0"
                        step="any"
                        inputMode="decimal"
                        value={settingsForm.monthlyBudget}
                        onChange={(e) => setSettingsForm({ ...settingsForm, monthlyBudget: e.target.value })}
                      />
                    </Field>
                    <Field label={t.settingsRemindField} tip={t.settingsRemindTip}>
                      <Input
                        type="number"
                        min="0"
                        max="90"
                        step="1"
                        inputMode="numeric"
                        value={settingsForm.remindDays}
                        onChange={(e) => setSettingsForm({ ...settingsForm, remindDays: e.target.value })}
                      />
                    </Field>
                  </div>
                </Panel>

                <ExpiryReminder t={t} locale={locale} />

                <Panel
                  data-guide="settings-rates"
                  title={
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <span>{t.settingsRatesTitle}</span>
                      <HelpTip text={t.settingsRatesTip} />
                    </span>
                  }
                >
                  <div className="ab-rates-grid">
                    {CURRENCIES.filter((cur) => cur.code !== 'CNY').map((cur) => {
                      const defRate = overview.defaultRates[cur.code] ?? 1;
                      return (
                        <div key={cur.code} className="ab-rate-row">
                          <div className="ab-rate-head">
                            <span>
                              {isEn ? cur.code : `${cur.nameZh} ${cur.code}`}
                            </span>
                            <span className="ab-rate-default">
                              {isEn ? `Ref ${defRate}` : `参考 ${defRate}`}
                            </span>
                          </div>
                          <Input
                            type="number"
                            min="0.0001"
                            max="1000"
                            step="any"
                            inputMode="decimal"
                            aria-label={`${cur.code} to CNY`}
                            value={settingsForm.rates[cur.code] ?? ''}
                            onChange={(e) =>
                              setSettingsForm({
                                ...settingsForm,
                                rates: { ...settingsForm.rates, [cur.code]: e.target.value },
                              })
                            }
                          />
                        </div>
                      );
                    })}
                  </div>
                  <div className="ab-form-actions">
                    <Button
                      type="button"
                      variant="quiet"
                      disabled={savingSettings}
                      onClick={() => setResetRatesOpen(true)}
                    >
                      {t.settingsResetRates}
                    </Button>
                    <Button type="submit" variant="primary" icon="save" loading={savingSettings}>
                      {savingSettings ? t.saving : t.settingsSave}
                    </Button>
                  </div>
                </Panel>
              </form>
            ) : null}
          </DocumentPane>
        </Workspace>
      </AppMain>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={deleteTarget ? t.confirmDeleteTitle(deleteTarget.name) : ''}
        message={deleteTarget ? t.confirmDeleteMsg(deleteTarget.name) : ''}
        confirmLabel={t.confirmDeleteBtn}
        cancelLabel={t.cancel}
        danger
        busy={deleting}
        onCancel={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        onConfirm={() => void confirmDelete()}
      />

      <ConfirmDialog
        open={resetRatesOpen}
        title={t.confirmResetTitle}
        message={t.confirmResetMsg}
        confirmLabel={t.confirmResetBtn}
        cancelLabel={t.cancel}
        danger
        busy={savingSettings}
        onCancel={() => {
          if (!savingSettings) setResetRatesOpen(false);
        }}
        onConfirm={() => void confirmResetRates()}
      />

      {tourSteps && (
        <Tour
          open
          steps={tourSteps}
          onClose={() => {
            setTourSteps(null);
            void updateAppPrefs({ [GUIDE_SEEN_KEY]: true });
          }}
        />
      )}
    </AppLayout>
  );
}

export function App() {
  const [init, setInit] = useState<InitContext | null>(() => getInitContext());
  const [locale, setLocale] = useState<string>(() => getInitContext()?.locale || 'zh-CN');
  const [ready, setReady] = useState<boolean>(() => Boolean(getInitContext()));
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    const offInit = onHostEvent('init', (data) => {
      const ctx = (data ?? {}) as InitContext;
      setInit(ctx);
      if (ctx.locale) setLocale(ctx.locale);
      setLocked(false);
      setReady(true);
    });
    const offLocale = onHostEvent('locale', (data) => {
      if (typeof data === 'string' && data) setLocale(data);
    });
    const offLock = onHostEvent('lock', () => setLocked(true));
    const offUnlock = onHostEvent('unlock', () => setLocked(false));

    void signalReady().catch(() => {
      // Standalone browser preview fallback
      setReady(true);
    });

    return () => {
      offInit();
      offLocale();
      offLock();
      offUnlock();
    };
  }, []);

  const isEn = locale.toLowerCase().startsWith('en');

  return (
    <ConfigProvider locale={locale} labels={isEn ? enUS : zhCN}>
      <ToastProvider>
        <BillingWorkspace
          locale={locale}
          ready={ready}
          locked={locked}
          appId={init?.appId || 'ai-subscriptions'}
          initialWorkspace={init?.workspaceState ?? null}
          initialParams={init?.params ?? null}
        />
      </ToastProvider>
    </ConfigProvider>
  );
}

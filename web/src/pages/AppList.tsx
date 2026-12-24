import { useMemo, useState } from 'react';
import { AppCardGrid, Button, Icon, SearchField, Select } from '@xyzos/desk-ui';
import {
  appType,
  appTypeLabels,
  categoryLabels,
  fetchIndex,
  listedApps,
  worksWithAgents,
  type AppType,
} from '../api';
import { StoreAppCard } from '../components/StoreAppCard';
import { navigate } from '../router';
import { useData } from '../useData';

type ViewMode = 'grid' | 'list';
type SortMode = 'updated' | 'name';
type TypeFilter = 'all' | 'agents' | AppType;

export function AppList({ category = 'all', search = '' }: { category?: string; search?: string }) {
  const index = useData(fetchIndex, 'index');
  const [query, setQuery] = useState(search);
  const [sort, setSort] = useState<SortMode>('updated');
  const [type, setType] = useState<TypeFilter>('all');
  const [layout, setLayout] = useState<ViewMode>('grid');

  const apps = useMemo(
    () => (index.status === 'ready' ? listedApps(index.data) : []),
    [index],
  );

  const categoryOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const app of apps) counts.set(app.category, (counts.get(app.category) ?? 0) + 1);
    return [
      { value: 'all', label: '全部', count: apps.length },
      ...[...counts]
        .sort((a, b) => b[1] - a[1])
        .map(([value, count]) => ({ value, label: categoryLabels[value] ?? value, count })),
    ];
  }, [apps]);
  const currentCategory = categoryOptions.some((option) => option.value === category)
    ? category
    : 'all';

  const types = useMemo(
    () => [...new Set(apps.map((app) => appType(app.components)))],
    [apps],
  );
  const typeOptions = [
    { value: 'all', label: '全部类型' },
    ...(apps.some(worksWithAgents) ? [{ value: 'agents', label: '智能体可用' }] : []),
    ...(['mcp', 'skills', 'cli', 'plugins', 'docker'] as const)
      .filter((value) => types.includes(value))
      .map((value) => ({ value, label: appTypeLabels[value] })),
  ];

  const keyword = query.trim().toLowerCase();
  const matched = apps.filter((app) => {
    if (currentCategory !== 'all' && app.category !== currentCategory) return false;
    if (type === 'agents' && !worksWithAgents(app)) return false;
    if (type !== 'all' && type !== 'agents' && appType(app.components) !== type) return false;
    if (!keyword) return true;
    return [app.name, app.slug, app.summary, categoryLabels[app.category] ?? '', ...app.tags].some((text) =>
      text.toLowerCase().includes(keyword),
    );
  });

  const visible = sort === 'name' ? [...matched].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN')) : matched;

  const hasFilter = currentCategory !== 'all' || type !== 'all' || keyword.length > 0;
  const resetFilters = () => {
    setQuery('');
    setType('all');
    if (currentCategory !== 'all' || search) navigate({ name: 'apps' });
  };

  return (
    <section className="store-section store-section--first store-shell">
      <div className="store-page-title">
        <h1>找应用</h1>
        <div className="store-page-title-actions">
          <Button
            icon="plus"
            onClick={() => navigate({ name: 'docs', section: 'site', page: 'submit' })}
          >
            提交应用
          </Button>
        </div>
      </div>

      <div className="store-toolbar" role="search" aria-label="筛选应用">
        <SearchField
          className="store-search"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
          placeholder="搜索名称、简介或标签"
          aria-label="搜索应用"
        />

        {categoryOptions.length > 2 && (
          <div className="store-filter-pills" role="group" aria-label="应用分类">
            {categoryOptions.map((option) => {
              const active = option.value === currentCategory;
              return (
                <button
                  key={option.value}
                  type="button"
                  className={active ? 'is-active' : undefined}
                  aria-pressed={active}
                  onClick={() =>
                    navigate({
                      name: 'apps',
                      category: option.value === 'all' ? undefined : option.value,
                      query: search || undefined,
                    })
                  }
                >
                  {option.label} <span>{option.count}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {index.status === 'ready' && (
        <div className="store-resultbar">
          <span aria-live="polite">
            {hasFilter ? `找到 ${visible.length} 个应用` : `共 ${apps.length} 个应用`}
          </span>
          {hasFilter && (
            <button type="button" className="store-reset-btn" onClick={resetFilters}>
              清空筛选
            </button>
          )}
          <div className="store-result-tools">
            {typeOptions.length > 2 && (
              <Select
                className="store-type-select"
                aria-label="应用类型"
                value={type}
                onChange={(event) => setType(event.currentTarget.value as TypeFilter)}
              >
                {typeOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            )}
            <Select
              className="store-type-select"
              aria-label="排序"
              value={sort}
              onChange={(event) => setSort(event.currentTarget.value as SortMode)}
            >
              <option value="updated">最近更新</option>
              <option value="name">按名称</option>
            </Select>
            <div className="store-view-toggle" role="group" aria-label="切换展示方式">
              <button
                type="button"
                className={layout === 'grid' ? 'is-active' : undefined}
                aria-pressed={layout === 'grid'}
                onClick={() => setLayout('grid')}
              >
                <Icon name="layout-grid" size={14} />
                <span>卡片</span>
              </button>
              <button
                type="button"
                className={layout === 'list' ? 'is-active' : undefined}
                aria-pressed={layout === 'list'}
                onClick={() => setLayout('list')}
              >
                <Icon name="list" size={14} />
                <span>列表</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {index.status === 'loading' && <p className="store-muted">正在读取应用列表…</p>}
      {index.status === 'error' && <p className="store-muted">应用列表读取失败：{index.message}</p>}

      {index.status === 'ready' && visible.length === 0 ? (
        <div className="store-empty">
          <p>没有找到，换个关键词试试。</p>
          {hasFilter && (
            <Button size="sm" onClick={resetFilters}>
              清空筛选
            </Button>
          )}
        </div>
      ) : (
        <AppCardGrid
          aria-label="应用列表"
          className={layout === 'list' ? 'store-card-grid store-card-grid--list' : 'store-card-grid'}
        >
          {visible.map((app) => (
            <StoreAppCard key={app.slug} app={app} headingLevel={2} layout={layout} />
          ))}
        </AppCardGrid>
      )}
    </section>
  );
}

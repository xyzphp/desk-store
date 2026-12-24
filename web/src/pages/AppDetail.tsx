import { useMemo, useState } from 'react';
import { storeTypeMark } from '../components/storeTypeMark';
import {
  AppCardGrid,
  AppIcon,
  Button,
  DetailLayout,
  HelpTip,
  ImageGallery,
  Inline,
  MarkdownView,
  Notice,
  Panel,
  Property,
  PropertySheet,
  Stack,
  Tag,
  Text,
  Timeline,
  useLocale,
  type TabItem,
} from '@xyzos/desk-ui';
import {
  appType,
  appTypeLabels,
  categoryLabels,
  fetchAdvisories,
  fetchApp,
  fetchIndex,
  formatBytes,
  formatDate,
  isSpecialType,
  listedApps,
  pricingLabels,
  resolveAsset,
  severityLabels,
  usesContainers,
  worksWithAgents,
  type AppDetail,
} from '../api';
import { InstallDialog } from '../components/InstallDialog';
import { StoreAppCard } from '../components/StoreAppCard';
import { href } from '../router';
import { useData } from '../useData';
import {
  ApiIntegrationTab,
  CapabilitySummaryPanel,
  hasApiIntegration,
  hasMcpComponents,
  hasSkillComponents,
  McpTab,
  PermissionsSecurityTab,
} from './AppDetailSections';
import { SkillDetailTab } from './SkillDetailView';

function safeHost(value: string): string {
  try {
    return new URL(value).host || value;
  } catch {
    return value;
  }
}

function migrationCount(version: AppDetail['versions'][number]) {
  return Object.values(version.migrations ?? {}).reduce((total, list) => total + list.length, 0);
}

function versionItems(app: AppDetail) {
  return app.versions.map((version) => ({
    id: version.version,
    title: `v${version.version}`,
    time: `${formatDate(version.publishedAt)} · ${formatBytes(version.size)}`,
    dateTime: version.publishedAt,
    content: (
      <Stack gap="xs">
        {(version.version === app.latestVersion || version.yanked) && (
          <Inline gap="xs">
            {version.version === app.latestVersion && <Tag tone="success">最新</Tag>}
            {version.yanked && <Tag tone="danger">已撤回</Tag>}
          </Inline>
        )}
        {version.changelog && <MarkdownView className="store-markdown" value={version.changelog} />}
        {migrationCount(version) > 0 && (
          <Text tone="muted" size="sm">
            包含 {migrationCount(version)} 个数据库迁移文件，更新时由系统按顺序执行
          </Text>
        )}
        <Text tone="muted" size="sm" code title="安装包 SHA-256">
          sha256 {version.sha256}
        </Text>
      </Stack>
    ),
  }));
}

function Facts({ app }: { app: AppDetail }) {
  const locale = useLocale();
  const downloads = app.externalSource?.downloads;
  return (
    <PropertySheet density="compact">
      <Property label="标识">
        <Text code>{app.slug}</Text>
      </Property>
      <Property label="作者">
        {app.authors.map((author, index) => (
          <span key={author.name}>
            {index > 0 && '、'}
            {author.url ? (
              <a href={author.url} target="_blank" rel="noopener noreferrer">
                {author.name}
              </a>
            ) : (
              author.name
            )}
          </span>
        ))}
      </Property>
      {app.externalSource && (
        <Property
          label={
            <Inline gap="xs">
              源包下载量
              <HelpTip
                text={[
                  'GitHub Release 中该应用安装包的累计下载次数，在商店构建时更新。',
                  downloads &&
                    `统计时间 ${new Intl.DateTimeFormat(locale, {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    }).format(new Date(downloads.updatedAt))}`,
                ]
                  .filter(Boolean)
                  .join(' ')}
              />
            </Inline>
          }
        >
          {downloads ? new Intl.NumberFormat(locale).format(downloads.count) : '暂未统计'}
        </Property>
      )}
      <Property label="许可证">{app.license}</Property>
      {app.source && (
        <Property label="源码">
          <a href={app.source} target="_blank" rel="noopener noreferrer">
            查看应用源码
          </a>
        </Property>
      )}
      {app.externalSource && (
        <Property label="发布来源">
          <a href={app.externalSource.repository} target="_blank" rel="noopener noreferrer">
            {safeHost(app.externalSource.repository)}/{app.externalSource.repository.split('/').slice(-2).join('/')}
          </a>
        </Property>
      )}
      {app.homepage && (
        <Property label="主页">
          <a href={app.homepage} target="_blank" rel="noopener noreferrer">
            {safeHost(app.homepage)}
          </a>
        </Property>
      )}
    </PropertySheet>
  );
}

/** 其他应用：同分类的在前，不够三个时用最近更新的补齐。 */
function RelatedApps({ app }: { app: AppDetail }) {
  const index = useData(fetchIndex, 'index');
  const related = useMemo(
    () =>
      index.status === 'ready'
        ? listedApps(index.data)
            .filter((item) => item.slug !== app.slug)
            .sort((a, b) => Number(b.category === app.category) - Number(a.category === app.category))
            .slice(0, 3)
        : [],
    [app.category, app.slug, index],
  );
  if (related.length === 0) return null;
  return (
    <section className="store-related" aria-labelledby="store-related">
      <h2 id="store-related">还可以看看</h2>
      <AppCardGrid aria-labelledby="store-related" className="store-card-grid">
        {related.map((item) => (
          <StoreAppCard key={item.slug} app={item} headingLevel={3} />
        ))}
      </AppCardGrid>
    </section>
  );
}

export function AppDetailPage({ slug }: { slug: string }) {
  const state = useData(() => fetchApp(slug), slug);
  const advisoryState = useData(fetchAdvisories, 'advisories');
  const [installing, setInstalling] = useState(false);

  if (state.status === 'loading') return <p className="store-section store-shell store-muted">正在读取应用…</p>;
  if (state.status === 'error') {
    return (
      <section className="store-section store-section--first store-shell">
        <h1>没有找到这个应用</h1>
        <p className="store-muted">
          读取 {slug} 失败：{state.message}
        </p>
        <a href={href({ name: 'apps' })}>返回应用列表</a>
      </section>
    );
  }
  const app = state.data;
  const latest = app.versions.find((version) => version.version === app.latestVersion) ?? app.versions[0];
  const type = appType(latest?.components);
  const advisories =
    advisoryState.status === 'ready' ? advisoryState.data.filter((item) => item.slug === app.slug) : [];
  const showApiTab = hasApiIntegration(latest?.permissions);
  const showMcpTab = hasMcpComponents(latest?.permissions);
  const showSkillsTab = hasSkillComponents(latest?.permissions);

  const tabs: TabItem[] = [
    {
      value: 'overview',
      label: '应用介绍',
      content: (
        <Stack gap="md">
          {app.screenshots.length > 0 && (
            <Panel>
              <ImageGallery
                label={`${app.name} 截图`}
                items={app.screenshots.map((shot, index) => ({
                  src: resolveAsset(shot),
                  alt: `${app.name} 截图 ${index + 1}`,
                }))}
              />
            </Panel>
          )}
          <Panel>
            <MarkdownView className="store-markdown" value={app.description || app.summary} />
          </Panel>
        </Stack>
      ),
    },
  ];
  if (showApiTab && latest) {
    tabs.push({
      value: 'api',
      label: '接口与集成',
      content: <ApiIntegrationTab key={`${app.slug}:${latest.version}`} summary={latest.permissions} />,
    });
  }
  if (showMcpTab && latest) {
    tabs.push({
      value: 'mcp',
      label: 'MCP',
      content: <McpTab slug={app.slug} summary={latest.permissions} />,
    });
  }
  if (showSkillsTab && latest) {
    tabs.push({
      value: 'skills',
      label: '技能',
      content: (
        <SkillDetailTab
          key={`${app.slug}:${latest.version}`}
          slug={app.slug}
          skills={latest.permissions.skills ?? []}
          source={app.source}
        />
      ),
    });
  }
  if (latest) {
    tabs.push({
      value: 'permissions',
      label: '权限与安全',
      content: <PermissionsSecurityTab summary={latest.permissions} />,
    });
  }
  tabs.push({
    value: 'versions',
    label: '版本记录',
    content: (
      <Panel>
        <Timeline label="版本记录" items={versionItems(app)} />
      </Panel>
    ),
  });

  return (
    <div className="store-section store-section--first store-shell store-detail-page">
      <nav className="store-detail-nav" aria-label="面包屑导航">
        <a href={href({ name: 'apps' })}>应用</a>
        <span className="store-detail-nav-sep" aria-hidden="true">
          /
        </span>
        <a href={href({ name: 'apps', category: app.category })}>{categoryLabels[app.category] ?? app.category}</a>
        <span className="store-detail-nav-sep" aria-hidden="true">
          /
        </span>
        <span className="store-detail-nav-current">{app.name}</span>
      </nav>
      <DetailLayout
        key={app.slug}
        headingLevel={1}
        media={
          <AppIcon image={resolveAsset(app.icon) || undefined} glyph={app.name.slice(0, 1)} size={80} cornerMark={storeTypeMark(type)} />
        }
        title={app.name}
        description={app.summary}
        meta={
          <>
            <a href={href({ name: 'apps', category: app.category })}>
              <Tag>{categoryLabels[app.category] ?? app.category}</Tag>
            </a>
            {isSpecialType(type) && <Tag>{appTypeLabels[type]}</Tag>}
            {worksWithAgents({ components: latest?.components }) && type !== 'skills' && (
              <Tag className="store-tag-agent">智能体可用</Tag>
            )}
            {app.pricing !== 'free' && <Tag tone="warning">{pricingLabels[app.pricing]}</Tag>}
            {app.externalSource && <Tag>外部仓库</Tag>}
            {usesContainers(latest) && <Tag tone="danger">需要容器引擎（等同服务器 root 权限）</Tag>}
            {app.tags
              .filter((tag) => tag !== (categoryLabels[app.category] ?? app.category))
              .map((tag) => (
                <Tag key={tag}>{tag}</Tag>
              ))}
          </>
        }
        actions={
          latest &&
          !app.withdrawn && (
            <>
              <Button variant="primary" icon="download" onClick={() => setInstalling(true)}>
                安装到系统
              </Button>
              <Button onClick={() => window.open(resolveAsset(latest.url), '_blank', 'noopener')}>下载安装包</Button>
            </>
          )
        }
        tabs={{ 'aria-label': '应用详情分区', items: tabs }}
        aside={
          <>
            <Panel title="信息">
              <Facts app={app} />
            </Panel>
            {latest && <CapabilitySummaryPanel version={latest} />}
          </>
        }
      >
        {advisories.map((advisory) => (
          <Notice key={advisory.id} tone={advisory.severity === 'low' ? 'info' : 'warning'}>
            <strong>
              安全通告 {advisory.id}（{severityLabels[advisory.severity]}）：
              {advisory.title}
            </strong>
            <br />
            受影响版本 <code>{advisory.versions}</code>
            {advisory.action === 'update' && advisory.fixedIn
              ? `，请更新到 v${advisory.fixedIn} 或更高版本。`
              : '，暂无修复版本，建议停用。'}
          </Notice>
        ))}
        {app.withdrawn && (
          <Notice tone="warning">这个应用已下架，不再提供新安装。已安装的系统会显示提示，可以继续使用或卸载。</Notice>
        )}
        {app.pricing !== 'free' && app.pricingUrl && (
          <Notice tone="info">
            应用本身免费开源，但使用时需要订阅作者提供的外部服务。
            <a href={app.pricingUrl} target="_blank" rel="noopener noreferrer">
              查看服务与价格
            </a>
          </Notice>
        )}
      </DetailLayout>
      <RelatedApps app={app} />
      <InstallDialog app={app} open={installing} onClose={() => setInstalling(false)} />
    </div>
  );
}

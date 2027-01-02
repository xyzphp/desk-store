import { useMemo, useState } from 'react';
import { storeTypeMark } from '../components/storeTypeMark';
import {
  AppCardGrid,
  AppIcon,
  Button,
  DetailLayout,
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
import { splitReadme } from '../readme';
import { href, listHref } from '../router';
import { useData } from '../useData';
import { PermissionsSecurityTab } from './AppDetailSections';
import { DeveloperTab } from './DeveloperTab';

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
    time: formatDate(version.publishedAt),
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
            更新到这一版时，系统会自动升级应用的数据
          </Text>
        )}
      </Stack>
    ),
  }));
}

function Facts({ app, latest }: { app: AppDetail; latest?: AppDetail['versions'][number] }) {
  return (
    <PropertySheet density="compact">
      {latest && <Property label="最新版本">{`v${latest.version}`}</Property>}
      {latest && <Property label="更新时间">{formatDate(latest.publishedAt)}</Property>}
      {latest && <Property label="大小">{formatBytes(latest.size)}</Property>}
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
      <Property label="许可证">{app.license}</Property>
      {app.source && (
        <Property label="源码">
          <a href={app.source} target="_blank" rel="noopener noreferrer">
            查看应用源码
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

/** 几乎每类应用都会写的标签，相同时不算相关。 */
const commonTags = new Set(['小组件', '桌面卡片', '桌面', '工具', 'AI', '示例']);

/** 相关的应用：同分类或有相同标签的，相同越多越靠前。没有相关的就不显示。 */
function RelatedApps({ app }: { app: AppDetail }) {
  const index = useData(fetchIndex, 'index');
  const related = useMemo(() => {
    if (index.status !== 'ready') return [];
    const tags = new Set(app.tags.filter((tag) => !commonTags.has(tag)));
    return listedApps(index.data)
      .filter((item) => item.slug !== app.slug)
      .map((item) => ({
        item,
        score: Number(item.category === app.category) + 2 * item.tags.filter((tag) => tags.has(tag)).length,
      }))
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map(({ item }) => item);
  }, [app.category, app.slug, app.tags, index]);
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
  const readme = splitReadme(app.description || '');

  const tabs: TabItem[] = [
    {
      value: 'overview',
      label: '介绍',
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
            <MarkdownView className="store-markdown" value={readme.intro || app.summary} />
          </Panel>
        </Stack>
      ),
    },
  ];
  if (latest) {
    tabs.push({
      value: 'permissions',
      label: '权限',
      content: <PermissionsSecurityTab summary={latest.permissions} />,
    });
  }
  tabs.push({
    value: 'versions',
    label: '更新记录',
    content: (
      <Panel>
        <Timeline label="更新记录" items={versionItems(app)} />
      </Panel>
    ),
  });
  if (latest) {
    tabs.push({
      value: 'developer',
      label: '开发信息',
      content: (
        <DeveloperTab key={`${app.slug}:${latest.version}`} app={app} latest={latest} notes={readme.developer} />
      ),
    });
  }

  return (
    <div className="store-section store-section--first store-shell store-detail-page">
      <nav className="store-detail-nav" aria-label="面包屑导航">
        <a href={listHref()}>应用</a>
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
              <Button variant="primary" aria-haspopup="dialog" onClick={() => setInstalling(true)}>
                怎么安装
              </Button>
            </>
          )
        }
        tabs={{ 'aria-label': '应用详情分区', items: tabs }}
        aside={
          <Panel title="信息">
            <Facts app={app} latest={latest} />
          </Panel>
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

import { storeTypeMark } from '../components/storeTypeMark';
import { AppCard, Tag, useLocale } from '@xyzos/desk-ui';
import { appType, appTypeLabels, categoryLabels, pricingLabels, resolveAsset, type IndexEntry } from '../api';
import { href } from '../router';

/** 商店索引条目对应的应用卡片：支持卡片视图与紧凑列表视图，整卡点击直达独立详情页。 */
export function StoreAppCard({
  app,
  headingLevel,
  layout = 'grid',
}: {
  app: IndexEntry;
  headingLevel?: 2 | 3;
  layout?: 'grid' | 'list';
}) {
  const type = appType(app.components);
  const locale = useLocale();
  const downloads = app.externalSource?.downloads;
  return (
    <AppCard
      className={layout === 'list' ? 'store-app-card store-app-card--list' : 'store-app-card'}
      tintSeed={app.slug}
      name={app.name}
      summary={app.summary}
      icon={{ image: resolveAsset(app.icon), cornerMark: storeTypeMark(type) }}
      href={href({ name: 'app', slug: app.slug })}
      headingLevel={headingLevel}
      meta={
        [
          layout === 'list' && `v${app.latestVersion}`,
          app.authors?.map((author) => author.name).join('、'),
          downloads && `源包下载 ${new Intl.NumberFormat(locale).format(downloads.count)}`,
        ]
          .filter(Boolean)
          .join(' · ') || undefined
      }
      tags={
        <>
          <Tag shape="pill" color="blue">
            {categoryLabels[app.category] ?? app.category}
          </Tag>
          {app.externalSource && <Tag shape="pill">外部仓库</Tag>}
          {type !== 'app' && (
            <Tag shape="pill" color="purple">
              {appTypeLabels[type]}
            </Tag>
          )}
          {app.pricing !== 'free' && (
            <Tag shape="pill" tone="warning">
              {pricingLabels[app.pricing] ?? app.pricing}
            </Tag>
          )}
        </>
      }
    />
  );
}

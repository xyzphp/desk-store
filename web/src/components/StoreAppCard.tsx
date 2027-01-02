import { AppCard, Tag } from '@xyzos/desk-ui';
import {
  appType,
  appTypeLabels,
  categoryLabels,
  formatDay,
  pricingLabels,
  resolveAsset,
  worksWithAgents,
  isSpecialType,
  type IndexEntry,
} from '../api';
import { href } from '../router';
import { storeTypeMark } from './storeTypeMark';

/** 商店索引条目对应的应用卡片：支持卡片视图与列表视图，整卡点击直达独立详情页。 */
export function StoreAppCard({
  app,
  headingLevel,
  layout = 'grid',
  compact = false,
}: {
  app: IndexEntry;
  headingLevel?: 2 | 3;
  layout?: 'grid' | 'list';
  /** 手机上的列表只放图标、名称和简介，版本和标签到详情里看。 */
  compact?: boolean;
}) {
  const type = appType(app.components);
  return (
    <AppCard
      className={layout === 'list' ? 'store-app-card store-app-card--list' : 'store-app-card'}
      tint="neutral"
      name={app.name}
      summary={app.summary}
      icon={{ image: resolveAsset(app.icon), cornerMark: storeTypeMark(type) }}
      href={href({ name: 'app', slug: app.slug })}
      headingLevel={headingLevel}
      meta={compact ? undefined : [`v${app.latestVersion}`, `${formatDay(app.updatedAt)}更新`, app.externalSource && `来自 ${app.authors?.[0]?.name ?? '外部仓库'}`]
        .filter(Boolean)
        .join(' · ')}
      tags={compact ? undefined : (
        <>
          <Tag shape="pill">{categoryLabels[app.category] ?? app.category}</Tag>
          {isSpecialType(type) && <Tag shape="pill">{appTypeLabels[type]}</Tag>}
          {worksWithAgents(app) && type !== 'skills' && (
            <Tag shape="pill" className="store-tag-agent">
              智能体可用
            </Tag>
          )}
          {app.pricing !== 'free' && (
            <Tag shape="pill" tone="warning">
              {pricingLabels[app.pricing] ?? app.pricing}
            </Tag>
          )}
        </>
      )}
    />
  );
}

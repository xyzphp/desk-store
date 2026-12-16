import {
  Button, EmptyState, HelpTip, List, ListItem, Notice, Panel, Progress, Property, PropertySheet, StatCard, Stack, Tag, Text,
} from '@xyzos/desk-ui';
import { engine } from './bridge.js';
import { byteParts, containerLabel, formatAgo, formatBytes, formatPercent, imageLabel, percentParts } from './format.js';
import { useLoad } from './hooks.js';
import { LoadState, PageHeader } from './shared.jsx';

export function Overview({ text, host, navigate }) {
  const state = useLoad(() => engine('GET', 'overview', { host }), host, 10_000);
  const data = state.data;
  const header = (
    <PageHeader title={text.sections.overview}>
      <Button size="sm" variant="quiet" icon="refresh-cw" loading={state.loading} onClick={state.reload}>{text.refresh}</Button>
    </PageHeader>
  );
  if (!data) return <div className="cm-page">{header}<LoadState state={state} text={text} /></div>;
  if (!data.available) {
    return (
      <div className="cm-page">
        {header}
        <div className="cm-pad"><Notice tone="warning">{data.reason}</Notice></div>
      </div>
    );
  }
  const o = text.overview;
  const counts = data.containers ?? {};
  const resources = data.host ?? {};
  const docker = data.docker ?? {};
  const images = data.images;
  const compose = data.composeImage ?? {};
  // 远程节点只报内存总量、不报用量时，卡片显示总量，不显示百分比。
  const memoryPercent = resources.memoryTotal && Number.isFinite(resources.memoryUsed) ? (resources.memoryUsed / resources.memoryTotal) * 100 : undefined;
  const total = (counts.running ?? 0) + (counts.stopped ?? 0) + (counts.unhealthy ?? 0);
  const openContainer = (id) => navigate('containers', { container: id });
  // 用量卡片：大字百分比、小字单位，下方一条用量条；超过 75% 黄色、90% 红色。
  const usage = (value) => (value === undefined ? { value: '—' } : percentParts(value));
  const meter = (value, label) => (value === undefined ? null : (
    <Progress className="cm-meter" size="sm" label={label} value={Math.min(100, value)} max={100}
      tone={value >= 90 ? 'danger' : value >= 75 ? 'warning' : 'accent'} />
  ));

  return (
    <div className="cm-page">
      {header}
      <div className="cm-scroll cm-pad cm-query">
        <Stack gap="lg">
          {data.stacksDir ? null : <Notice tone="warning">{o.stacksDirMissing}</Notice>}
          {data.sampleOverflow ? <Notice tone="info">{o.overflow}</Notice> : null}
          <div className="cm-cards cm-cards--icons">
            <StatCard className="cm-stat-card" icon="monitor" label={o.cpu} {...usage(resources.cpu)}
              description={
                <span className="cm-stat-meta">
                  {meter(resources.cpu, o.cpu)}
                  <span className="cm-stat-sub cm-num">{o.cores(resources.cpuCores ?? docker.cpus ?? '—')}</span>
                </span>
              } />
            <StatCard className="cm-stat-card" icon="layers" label={o.memory} {...(memoryPercent === undefined && resources.memoryTotal ? byteParts(resources.memoryTotal) : usage(memoryPercent))}
              description={
                <span className="cm-stat-meta">
                  {meter(memoryPercent, o.memory)}
                  {memoryPercent !== undefined ? <span className="cm-stat-sub cm-num">{formatBytes(resources.memoryUsed)} / {formatBytes(resources.memoryTotal)}</span> : null}
                </span>
              } />
            <StatCard className="cm-stat-card" icon="hard-drive" label={o.disk} {...usage(resources.disk)}
              description={resources.disk === undefined ? undefined : <span className="cm-stat-meta">{meter(resources.disk, o.disk)}</span>} />
            <StatCard className="cm-stat-card" icon="boxes" label={o.containers} value={total}
              description={
                <span className="cm-stat-split">
                  <span className="cm-stat-dot is-running cm-num">{o.running(counts.running ?? 0)}</span>
                  <span className="cm-stat-dot is-stopped cm-num">{o.stopped(counts.stopped ?? 0)}</span>
                  {counts.unhealthy ? <span className="cm-stat-dot is-danger cm-num">{o.unhealthy(counts.unhealthy)}</span> : null}
                </span>
              } />
          </div>
          <div className="cm-columns">
            <Panel title={o.alerts}>
              {data.alerts?.length ? (
                <List aria-label={o.alerts}>
                  {data.alerts.slice(0, 8).map((alert) => (
                    <ListItem key={`${alert.id}:${alert.at}`} icon="triangle-alert" title={alert.title} subtitle={alert.body}
                      trailing={<Text tone="muted" size="sm">{formatAgo(alert.at, text)}</Text>}
                      onSelect={alert.id ? () => openContainer(alert.id) : undefined} />
                  ))}
                </List>
              ) : <EmptyState compact>{o.noAlerts}</EmptyState>}
            </Panel>
            <Panel title={o.top}>
              {data.top?.length ? (
                <List aria-label={o.top}>
                  {data.top.map((item) => (
                    <ListItem key={item.id} icon="boxes" title={<span title={item.name}>{containerLabel(item)}</span>} onSelect={() => openContainer(item.id)}
                      subtitle={<Progress label={containerLabel(item)} size="sm" value={Math.min(100, item.cpu)} max={100} />}
                      trailing={<Text tone="muted" size="sm">{formatPercent(item.cpu)} · {formatBytes(item.mem)}</Text>} />
                  ))}
                </List>
              ) : <EmptyState compact>{o.noTop}</EmptyState>}
            </Panel>
          </div>
          <Panel title={o.engine}>
            <PropertySheet density="compact">
              <Property label={o.version}>{docker.version ? `Docker ${docker.version}` : '—'}</Property>
              <Property label={o.system}>{docker.os || '—'}</Property>
              <Property label={o.capacity}>{o.cores(docker.cpus ?? '—')} · {docker.memory ? formatBytes(docker.memory) : '—'}</Property>
              {images ? (
                <Property label={o.images}>
                  <span className="cm-row">
                    {o.imageSummary(images.images, formatBytes(images.imagesSize))}
                    <Button size="sm" variant="quiet" onClick={() => navigate('images')}>{o.manageImages}</Button>
                  </span>
                </Property>
              ) : null}
              <Property label={<span className="cm-title">{o.composeImage}<HelpTip text={o.composeTip} /></span>}>
                <span className="cm-row">
                  <Text code title={compose.image}>{imageLabel(compose.image) || '—'}</Text>
                  <Tag tone={compose.ready ? 'success' : 'muted'}>{compose.ready ? o.composeStates.ready : o.composeStates.missing}</Tag>
                </span>
              </Property>
            </PropertySheet>
          </Panel>
        </Stack>
      </div>
    </div>
  );
}

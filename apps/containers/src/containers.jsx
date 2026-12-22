import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Button, Chart, Checkbox, CodeBlock, Drawer, DropdownMenu, EmptyState, Field, HelpTip, IconButton, Input, InputNumber, List, ListGroup, ListItem,
  MenuItem, MenuSeparator, Notice, Panel, Progress, Property, PropertySheet, SearchField, SegmentedControl, Select, SettingsRow, Stack, StatCard,
  Switch, Tabs, Tag, Text, Textarea, Tooltip,
} from '@xyzos/desk-ui';
import { confirm, engine, openApp, openTerminal, toast } from './bridge.js';
import {
  byteParts, containerLabel, formatAgo, formatBytes, formatPercent, formatRate, formatTime, imageLabel, parseTime, percentParts, rateParts, shortId,
} from './format.js';
import { useAction, useLoad } from './hooks.js';
import { CategoryTip, Fact, Facts, LoadState, PageHeader, StateTag, clampNumber, isUnhealthy } from './shared.jsx';

const categoryOrder = ['other', 'stack', 'external', 'app', 'sandbox', 'site', 'self'];

function matches(item, filter, query) {
  if (filter === 'running' && item.state !== 'running') return false;
  if (filter === 'stopped' && item.state === 'running') return false;
  if (filter === 'unhealthy' && !isUnhealthy(item)) return false;
  if (!query) return true;
  const needle = query.toLowerCase();
  return [item.name, item.image, item.stack, item.app, item.owner, item.agent].some((value) => value && value.toLowerCase().includes(needle));
}

function rank(item) {
  if (isUnhealthy(item)) return 0;
  return item.state === 'running' ? 1 : 2;
}

export function Containers({ text, host, view, update, navigate, onJob, platformName }) {
  const list = useLoad(() => engine('GET', 'items', { host }), host, 5000);
  const [create, setCreate] = useState(null);
  const items = list.data?.items ?? [];
  const visible = useMemo(
    () => items.filter((item) => matches(item, view.filter, view.query.trim())).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name)),
    [items, view.filter, view.query],
  );
  const groups = useMemo(() => {
    if (!view.grouped) return [['', visible]];
    return categoryOrder.map((category) => [category, visible.filter((item) => item.category === category)]).filter(([, rows]) => rows.length);
  }, [visible, view.grouped]);
  const selected = items.find((item) => item.id === view.container);
  const l = text.list;

  const row = (item) => (
    <ListItem key={item.id} icon="boxes" title={<span title={item.name}>{containerLabel(item)}</span>} selected={item.id === view.container} showSelectionMark={false}
      subtitle={item.metrics && item.state === 'running' ? `${formatPercent(item.metrics.cpu)} · ${formatBytes(item.metrics.mem)}` : imageLabel(item.image)}
      trailing={<StateTag item={item} text={text} />} onSelect={() => update({ container: item.id })} />
  );

  return (
    <div className="cm-split" data-detail={!!view.container}>
      <section className="cm-list-pane" aria-label={text.sections.containers}>
        <PageHeader title={text.sections.containers}>
          <IconButton variant="quiet" icon="plus" label={l.newContainer} onClick={() => setCreate({})} />
        </PageHeader>
        <div className="cm-list-tools">
          <div className="cm-search-row">
            <SearchField className="cm-search-input" placeholder={l.search} value={view.query} onChange={(event) => update({ query: event.target.value.slice(0, 80) })} />
            <Tooltip text={l.grouped}>
              {(trigger) => (
                <span className="cm-group-toggle" {...trigger}>
                  <Switch checked={view.grouped} aria-label={l.grouped} onCheckedChange={(grouped) => update({ grouped })}>{l.groupShort}</Switch>
                </span>
              )}
            </Tooltip>
          </div>
          <SegmentedControl aria-label={l.search} value={view.filter} onChange={(filter) => update({ filter })}
            options={['all', 'running', 'stopped', 'unhealthy'].map((value) => ({ value, label: l.filters[value] }))} />
        </div>
        <div className="cm-scroll">
          {!list.data ? <LoadState state={list} text={text} /> : visible.length === 0 ? (
            <EmptyState>{items.length ? l.emptyFiltered : l.empty}</EmptyState>
          ) : (
            <List aria-label={text.sections.containers}>
              {groups.map(([category, rows]) => (category ? (
                <ListGroup key={category} title={<span className="cm-title">{text.categories[category]} · {rows.length}<CategoryTip category={category} text={text} /></span>}>
                  {rows.map(row)}
                </ListGroup>
              ) : rows.map(row)))}
            </List>
          )}
          {list.error && list.data ? <Notice tone="warning">{list.error}</Notice> : null}
        </div>
      </section>
      <section className="cm-detail-pane" aria-label={selected?.name ?? l.select}>
        <Button className="cm-back" variant="quiet" icon="chevron-left" onClick={() => update({ container: '' })}>{text.backToList}</Button>
        {view.container ? (
          <ContainerDetail key={`${host}:${view.container}`} id={view.container} summary={selected} text={text} host={host} view={view}
            update={update} navigate={navigate} platformName={platformName} onChanged={list.reload} onClone={setCreate} />
        ) : <EmptyState>{l.select}</EmptyState>}
      </section>
      <CreateDrawer open={!!create} seed={create} text={text} host={host} platformName={platformName}
        onClose={() => setCreate(null)} onCreated={(result) => {
          setCreate(null);
          if (result.job) onJob();
          else if (result.id) update({ container: result.id });
          list.reload();
        }} />
    </div>
  );
}

function ContainerDetail({ id, summary, text, host, view, update, navigate, platformName, onChanged, onClone }) {
  const d = text.detail;
  const range = view.range;
  const detail = useLoad(() => engine('GET', `items/${id}`, { host, query: { range } }), `${id}:${range}`, range === '1h' ? 5000 : 60_000);
  const [limits, setLimits] = useState(false);
  const [busy, run] = useAction(useCallback((message) => toast(message, 'error'), []));
  const item = detail.data?.item ?? summary;

  if (!item) return <div className="cm-page"><LoadState state={detail} text={text} /></div>;
  const can = (action) => (item.actions ?? []).includes(action);
  const label = containerLabel(item);
  const done = (message) => {
    toast(message);
    detail.reload();
    onChanged();
  };
  const lifecycle = (action) => run(async () => {
    if (action !== 'start') {
      const stop = action === 'stop';
      const ok = await confirm({
        title: stop ? d.stopTitle(label) : d.restartTitle(label),
        message: stop ? (item.category === 'app' ? d.stopAppMessage : d.stopMessage) : d.restartMessage,
        okText: stop ? d.stop : d.restart,
        danger: stop,
      });
      if (!ok) return;
    }
    await engine('POST', `items/${id}/${action}`, { host, body: {} });
    done({ start: d.started, stop: d.stopped, restart: d.restarted }[action]);
  });
  // 连带删除匿名卷时宿主会弹出系统密码确认，这里不再重复确认。
  const remove = (volumes) => run(async () => {
    if (!volumes && !(await confirm({ title: d.removeTitle(label), message: d.removeMessage, okText: text.delete, danger: true }))) return;
    await engine('DELETE', `items/${id}`, { host, query: volumes ? { volumes: '1' } : {} });
    toast(d.removed);
    update({ container: '' });
    onChanged();
  });
  const protect = (on) => run(async () => {
    await engine(on ? 'POST' : 'DELETE', `items/${id}/protect`, { host, body: on ? {} : undefined });
    done(on ? d.protectedOn : d.protectedOff);
  });
  const clone = () => run(async () => {
    const result = await engine('GET', `items/${id}/clone`, { host });
    onClone({ spec: result.spec, from: item.name });
  });
  const terminal = () => run(async () => {
    await openTerminal({ id, host, name: label });
  });

  const running = item.state === 'running';
  const started = running ? parseTime(detail.data?.config?.startedAt) : 0;
  const primary = running
    ? can('stop') && <Button size="sm" icon="pause" disabled={busy} onClick={() => lifecycle('stop')}>{d.stop}</Button>
    : can('start') && <Button size="sm" variant="primary" icon="play" disabled={busy} onClick={() => lifecycle('start')}>{d.start}</Button>;
  const menu = [
    can('limits') && <MenuItem key="limits" icon="sliders-horizontal" onClick={() => setLimits(true)}>{d.limits}</MenuItem>,
    can('clone') && <MenuItem key="clone" icon="copy" onClick={clone}>{d.clone}</MenuItem>,
    item.stackId ? <MenuItem key="stack" icon="layers" onClick={() => navigate('stacks', { stack: item.stackId })}>{d.openStack}</MenuItem> : null,
    item.category === 'app' && <MenuItem key="app" icon="external-link" onClick={() => openApp('app-management', { section: 'installed' })}>{d.openApp}</MenuItem>,
    item.category === 'sandbox' && <MenuItem key="sandbox" icon="external-link" onClick={() => openApp('settings', { section: 'cloud-agents' })}>{d.manageSandbox}</MenuItem>,
    ['stack', 'external', 'other', 'app'].includes(item.category) && (
      <MenuItem key="protect" icon={item.protected ? 'shield-off' : 'shield-check'} onClick={() => protect(!item.protected)}>
        {item.protected ? d.unprotect : d.protect}
      </MenuItem>
    ),
    can('remove') && <MenuSeparator key="sep" />,
    can('remove') && <MenuItem key="remove" icon="trash-2" onClick={() => remove(false)}>{d.remove}</MenuItem>,
    can('remove') && <MenuItem key="remove-volumes" icon="trash-2" onClick={() => remove(true)}>{d.removeVolumes}</MenuItem>,
  ].filter(Boolean);

  const tabs = [
    { value: 'monitor', label: d.tabs.monitor, content: <MonitorTab data={detail.data} item={item} text={text} range={range} update={update} /> },
    can('logs') && { value: 'logs', label: d.tabs.logs, content: <LogsTab id={id} host={host} text={text} /> },
    detail.data?.config && { value: 'config', label: d.tabs.config, content: <ConfigTab config={detail.data.config} text={text} /> },
    detail.data?.alertRule && { value: 'alerts', label: d.tabs.alerts, content: <AlertsTab name={item.name} host={host} rule={detail.data.alertRule} text={text} /> },
  ].filter(Boolean);
  const tab = tabs.some((entry) => entry.value === view.tab) ? view.tab : 'monitor';

  return (
    <div className="cm-page">
      <PageHeader title={<><span className="cm-header-name" title={item.name}>{label}</span> <StateTag item={item} text={text} /></>}>
        {primary}
        {running && can('restart') ? <Button size="sm" icon="rotate-ccw" disabled={busy} onClick={() => lifecycle('restart')}>{d.restart}</Button> : null}
        {running && can('terminal') ? (detail.data?.shell === false ? (
          // 镜像里没有 /bin/sh：按钮置灰，悬停或聚焦外层说明原因（禁用按钮本身收不到指针事件）。
          <Tooltip text={d.noShell}>
            {(trigger) => (
              <span className="cm-disabled-hint" tabIndex={0} aria-label={`${d.terminal}：${d.noShell}`} {...trigger}>
                <Button size="sm" icon="code" disabled>{d.terminal}</Button>
              </span>
            )}
          </Tooltip>
        ) : <Button size="sm" icon="code" disabled={busy} onClick={terminal}>{d.terminal}</Button>) : null}
        {menu.length ? <DropdownMenu size="sm" variant="quiet" icon="ellipsis" label={text.more} align="right">{menu}</DropdownMenu> : null}
      </PageHeader>
      <div className="cm-scroll cm-pad cm-query">
        <Stack gap="md">
          <Facts>
            <Fact label={d.category}>
              <Tag color="gray">{text.categories[item.category] ?? item.category}</Tag>
              <CategoryTip category={item.category} text={text} />
              {item.protected ? <Tag tone="info" icon="shield-check">{text.list.protected}</Tag> : null}
            </Fact>
            {label !== item.name ? <Fact label={d.containerName} title={item.name} wide>{item.name}</Fact> : null}
            <Fact label={d.image} title={item.image} wide>{imageLabel(item.image)}</Fact>
            {started
              ? <Fact label={d.startedAt} title={formatTime(started)}>{formatAgo(started, text)}</Fact>
              : <Fact label={d.uptime} title={item.status}>{item.status || '—'}</Fact>}
            {item.owner ? <Fact label={d.owner}>{item.owner}</Fact> : null}
            {item.agent ? <Fact label={d.agent}>{item.agent}</Fact> : null}
            {item.dockerId ? <Fact label={d.id} title={item.dockerId}><Text code size="sm">{shortId(item.dockerId)}</Text></Fact> : null}
          </Facts>
          {item.category === 'stack' ? <Notice tone="info">{d.stackNotice}</Notice> : null}
          {detail.error ? <Notice tone="warning">{detail.error}</Notice> : null}
          <Tabs aria-label={label} items={tabs} value={tab} onChange={(value) => update({ tab: value })} />
        </Stack>
      </div>
      <LimitsDrawer open={limits} item={item} config={detail.data?.config} text={text} host={host} platformName={platformName}
        onClose={() => setLimits(false)} onSaved={() => { setLimits(false); detail.reload(); }} />
    </div>
  );
}

function downsample(points, limit) {
  if (points.length <= limit) return points;
  const step = points.length / limit;
  return Array.from({ length: limit }, (_, i) => points[Math.floor(i * step)]);
}

function MonitorTab({ data, item, text, range, update }) {
  const d = text.detail;
  const live = data?.live ?? item.metrics;
  const history = downsample(data?.history ?? [], 50);
  const label = (sample) => new Date(sample.t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const series = (pick, format) => history.map((sample, i) => ({ key: String(i), label: label(sample), value: pick(sample), displayValue: format(pick(sample)) }));
  return (
    <Stack gap="md">
      <div className="cm-row">
        <SegmentedControl variant="settings" aria-label={d.tabs.monitor} value={range} onChange={(value) => update({ range: value })}
          options={['1h', '24h', '7d'].map((value) => ({ value, label: d.ranges[value] }))} />
        <HelpTip text={d.trendTip} />
        {data?.stale ? <Tag tone="warning">{d.stale}</Tag> : null}
      </div>
      {live ? (
        <div className="cm-cards cm-cards--monitor">
          <StatCard className="cm-stat-card" icon="monitor" label={d.cpu} {...percentParts(live.cpu)}
            description={
              <span className="cm-stat-meta">
                <Progress className="cm-meter" size="sm" label={d.cpu} value={Math.min(100, live.cpu || 0)} max={100}
                  tone={(live.cpu || 0) >= 90 ? 'danger' : (live.cpu || 0) >= 75 ? 'warning' : 'accent'} />
              </span>
            } />
          <StatCard className="cm-stat-card" icon="layers" label={d.memory} {...byteParts(live.mem)} description={live.memLimit ? (
            <span className="cm-stat-meta">
              <Progress className="cm-meter" size="sm" label={d.memory} value={Math.min(live.mem || 0, live.memLimit)} max={live.memLimit}
                tone={live.memLimit > 0 && (live.mem || 0) / live.memLimit >= 0.9 ? 'danger' : live.memLimit > 0 && (live.mem || 0) / live.memLimit >= 0.75 ? 'warning' : 'accent'} />
              <span className="cm-stat-sub cm-num">{d.memoryLimit(formatBytes(live.memLimit))}</span>
            </span>
          ) : undefined} />
          <StatCard className="cm-stat-card" icon="globe" label={d.network} {...rateParts((live.rx || 0) + (live.tx || 0))}
            description={
              <span className="cm-stat-split">
                <span className="cm-metric-in cm-num">{d.rx(formatRate(live.rx))}</span>
                <span className="cm-metric-out cm-num">{d.tx(formatRate(live.tx))}</span>
              </span>
            } />
          <StatCard className="cm-stat-card" icon="hard-drive" label={d.diskIO} {...rateParts((live.read || 0) + (live.write || 0))}
            description={
              <span className="cm-stat-split">
                <span className="cm-metric-in cm-num">{d.read(formatRate(live.read))}</span>
                <span className="cm-metric-out cm-num">{d.write(formatRate(live.write))}</span>
              </span>
            } />
        </div>
      ) : null}
      {history.length > 1 ? (
        <div className="cm-columns">
          <Panel className="cm-chart-panel" title={d.cpu}>
            <Chart type="line" title={d.cpu} metricLabel="%" palette="blue" legend={false}
              data={series((s) => Math.round(s.cpu * 10) / 10, formatPercent)} formatAxisValue={(v) => `${Number(v.toFixed(2))}%`} />
          </Panel>
          <Panel className="cm-chart-panel" title={d.memory}>
            <Chart type="line" title={d.memory} metricLabel="MiB" palette="green" legend={false}
              data={series((s) => Math.round(s.mem / 1048576), (v) => `${v} MiB`)} />
          </Panel>
        </div>
      ) : null}
    </Stack>
  );
}

function LogsTab({ id, host, text }) {
  const [tail, setTail] = useState('200');
  const logs = useLoad(() => engine('GET', `items/${id}/logs`, { host, query: { tail } }), `${id}:${tail}`);
  const code = (logs.data?.lines ?? []).join('\n');
  return (
    <Stack gap="sm">
      <div className="cm-row">
        <SegmentedControl variant="settings" aria-label={text.detail.tabs.logs} value={tail} onChange={setTail}
          options={['100', '200', '500'].map((value) => ({ value, label: value }))} />
        <HelpTip text={text.detail.logsTip} />
        <Button size="sm" variant="quiet" icon="refresh-cw" loading={logs.loading} onClick={logs.reload}>{text.refresh}</Button>
      </div>
      {!logs.data ? <LoadState state={logs} text={text} /> : code ? (
        <div className="cm-log-output"><CodeBlock code={code} variant="inset" maxHeight={480} label={text.detail.tabs.logs} /></div>
      ) : <EmptyState compact>{text.detail.logsEmpty}</EmptyState>}
    </Stack>
  );
}

function ConfigTab({ config, text }) {
  const d = text.detail;
  const list = (values) => (values?.length ? values.join('\n') : text.none);
  const limit = [
    config.cpuMillis ? `CPU ${config.cpuMillis}m` : '',
    config.memoryBytes ? formatBytes(config.memoryBytes) : '',
    config.pids > 0 ? `pids ${config.pids}` : '',
  ].filter(Boolean).join(' · ') || d.unlimited;
  return (
    <Panel className="cm-detail-panel">
      <PropertySheet>
        <Property label={d.image_}><Text code>{config.image}</Text></Property>
        {config.entrypoint?.length ? <Property label={d.entrypoint}><Text code>{config.entrypoint.join(' ')}</Text></Property> : null}
        {config.command?.length ? <Property label={d.command}><Text code>{config.command.join(' ')}</Text></Property> : null}
        <Property label={d.user}>{config.user || 'root'}</Property>
        {config.workingDir ? <Property label={d.workdir}><Text code>{config.workingDir}</Text></Property> : null}
        <Property label={d.ports}><span className="cm-pre">{list(config.ports)}</span></Property>
        <Property label={d.mounts}>
          <span className="cm-pre">{config.mounts?.length ? config.mounts.map((m) => `${m.Type === 'volume' ? m.Name : m.Source} → ${m.Destination}${m.RW ? '' : ' (ro)'}`).join('\n') : text.none}</span>
        </Property>
        <Property label={d.networks}>{config.networks?.join(', ') || config.networkMode || text.none}</Property>
        <Property label={d.restartPolicy}>{config.restart || 'no'}</Property>
        <Property label={d.restartCount}>{config.restartCount ?? 0}</Property>
        {config.finishedAt && !config.finishedAt.startsWith('0001') ? (
          <Property label={d.exitCode}>{config.exitCode}{config.oomKilled ? ' · OOM' : ''}</Property>
        ) : null}
        <Property label={d.limitsTitle}>{limit}</Property>
        {config.privileged ? <Property label={d.privileged}><Tag tone="danger">{text.yes}</Tag></Property> : null}
        <Property label={<span className="cm-title">{d.env}<HelpTip text={d.envTip} /></span>}>
          {config.envNames?.length ? (
            <span className="cm-chips">{config.envNames.map((name) => <Text key={name} code size="sm">{name}</Text>)}</span>
          ) : text.none}
        </Property>
        {Object.keys(config.labels ?? {}).length ? (
          <Property label={d.labels}>
            <span className="cm-pre">{Object.entries(config.labels).map(([key, value]) => `${key}=${value}`).join('\n')}</span>
          </Property>
        ) : null}
      </PropertySheet>
    </Panel>
  );
}

const muteHours = [0, 1, 24, 168];

function AlertsTab({ name, host, rule, text }) {
  const a = text.alerts;
  const [draft, setDraft] = useState(rule);
  const [mute, setMute] = useState(0);
  const [busy, run] = useAction(useCallback((message) => toast(message, 'error'), []));
  useEffect(() => setDraft(rule), [rule]);
  const muted = draft.mutedUntil > Date.now();
  const save = () => run(async () => {
    const mutedUntil = mute ? Date.now() + mute * 3600_000 : muted ? draft.mutedUntil : 0;
    await engine('PUT', `alert-rules/${name}`, { host, body: { ...draft, mutedUntil } });
    toast(a.saved);
  });
  const reset = () => run(async () => {
    await engine('DELETE', `alert-rules/${name}`, { host });
    toast(a.saved);
  });
  return (
    <Panel className="cm-settings-panel">
      <div className="cm-settings-head">
        <h4 className="cm-section-title cm-title">{a.title}<HelpTip text={a.tip} /></h4>
        <div className="cm-row">
          {muted ? <Tag tone="warning">{a.mutedUntil(formatTime(draft.mutedUntil))}</Tag> : null}
          <Button size="sm" variant="quiet" disabled={busy} onClick={reset}>{a.useDefault}</Button>
          <Button size="sm" variant="primary" loading={busy} onClick={save}>{text.save}</Button>
        </div>
      </div>
      <div className="cm-settings-rows">
        <SettingsRow grouped label={a.exited}>
          <Switch checked={draft.exited} aria-label={a.exited} onCheckedChange={(exited) => setDraft({ ...draft, exited })} />
        </SettingsRow>
        <SettingsRow grouped label={a.memory}>
          <InputNumber className="cm-control-sm" min={50} max={100} unit="%" value={draft.memoryPercent || null}
            onValueChange={(value) => setDraft({ ...draft, memoryPercent: clampNumber(value, 50, 100) })} />
        </SettingsRow>
        <SettingsRow grouped label={a.restarts}>
          <InputNumber className="cm-control-sm" min={2} max={50} value={draft.restartCount || null}
            onValueChange={(value) => setDraft({ ...draft, restartCount: clampNumber(value, 2, 50) })} />
        </SettingsRow>
        <SettingsRow grouped label={a.mute}>
          <Select className="cm-control-md" value={String(mute)} aria-label={a.mute} onChange={(event) => setMute(Number(event.target.value))}>
            {muteHours.map((hours) => <option key={hours} value={hours}>{a.muteFor[hours]}</option>)}
          </Select>
        </SettingsRow>
      </div>
    </Panel>
  );
}

function LimitsDrawer({ open, item, config, text, host, platformName, onClose, onSaved }) {
  const t = text.limits;
  const [draft, setDraft] = useState({ cpuMillis: 1000, memoryMiB: 512, pids: 256 });
  const [error, setError] = useState('');
  const [busy, run] = useAction(setError);
  useEffect(() => {
    if (!open) return;
    setError('');
    setDraft({
      cpuMillis: config?.cpuMillis || 1000,
      memoryMiB: config?.memoryBytes ? Math.round(config.memoryBytes / 1048576) : 512,
      pids: config?.pids > 0 ? config.pids : 256,
    });
  }, [open, config]);
  const save = () => run(async () => {
    await engine('PUT', `items/${item.id}/limits`, { host, body: draft });
    toast(t.saved);
    onSaved();
  });
  return (
    <Drawer open={open} title={t.title(containerLabel(item))} busy={busy} onCancel={onClose} size="sm" titlebarPlatform={platformName}
      footer={<><Button onClick={onClose}>{text.cancel}</Button><Button variant="primary" loading={busy} onClick={save}>{text.save}</Button></>}>
      <Stack gap="md">
        <Text tone="muted" size="sm" className="cm-title">{text.detail.limitsTitle}<HelpTip text={t.tip} /></Text>
        <Field label={t.cpu}><InputNumber min={100} max={8000} value={draft.cpuMillis} onValueChange={(v) => setDraft({ ...draft, cpuMillis: v ?? 0 })} /></Field>
        <Field label={t.memory}><InputNumber min={64} max={16384} value={draft.memoryMiB} onValueChange={(v) => setDraft({ ...draft, memoryMiB: v ?? 0 })} /></Field>
        <Field label={t.pids}><InputNumber min={16} max={1024} value={draft.pids} onValueChange={(v) => setDraft({ ...draft, pids: v ?? 0 })} /></Field>
        {error ? <Notice tone="error">{error}</Notice> : null}
      </Stack>
    </Drawer>
  );
}

const emptySpec = {
  image: '', name: '', command: '', restart: 'unless-stopped', ports: [], mounts: [], env: '', network: '', cpuMillis: null, memoryMiB: null, pids: null,
  user: '', privileged: false, hostNetwork: false, hostPid: false, hostIpc: false, capAdd: '', devices: '', registry: '0',
};

function splitCommand(text) {
  return (text.match(/"[^"]*"|'[^']*'|\S+/g) ?? []).map((part) => part.replace(/^(["'])(.*)\1$/, '$2'));
}

function fromSpec(spec) {
  if (!spec) return { ...emptySpec };
  return {
    ...emptySpec,
    image: spec.image ?? '',
    name: spec.name ?? '',
    command: (spec.command ?? []).map((part) => (/\s/.test(part) ? `"${part}"` : part)).join(' '),
    restart: spec.restart || 'unless-stopped',
    ports: (spec.ports ?? []).map((p) => ({ hostPort: p.hostPort || null, containerPort: p.containerPort || null, public: p.hostIp === '0.0.0.0' || p.hostIp === '', protocol: p.protocol || 'tcp' })),
    mounts: (spec.mounts ?? []).map((m) => ({ source: m.source ?? '', target: m.target ?? '', readOnly: !!m.readOnly, type: m.type || 'volume' })),
    env: (spec.env ?? []).map((e) => `${e.name}=`).join('\n'),
    network: spec.network ?? '',
    cpuMillis: spec.cpuMillis || null,
    memoryMiB: spec.memoryMiB || null,
    pids: spec.pids || null,
    user: spec.user ?? '',
    privileged: !!spec.privileged,
    hostNetwork: !!spec.hostNetwork,
    hostPid: !!spec.hostPid,
    hostIpc: !!spec.hostIpc,
    capAdd: (spec.capAdd ?? []).join(', '),
    devices: (spec.devices ?? []).join(', '),
  };
}

function toSpec(draft) {
  const list = (value) => value.split(',').map((part) => part.trim()).filter(Boolean);
  return {
    image: draft.image.trim(),
    name: draft.name.trim(),
    command: splitCommand(draft.command.trim()),
    restart: draft.restart,
    ports: draft.ports.filter((p) => p.containerPort).map((p) => ({
      hostIp: p.public ? '0.0.0.0' : '127.0.0.1', hostPort: p.hostPort || 0, containerPort: p.containerPort, protocol: p.protocol,
    })),
    mounts: draft.mounts.filter((m) => m.source.trim() && m.target.trim()).map((m) => ({
      type: m.source.trim().startsWith('/') ? 'bind' : 'volume', source: m.source.trim(), target: m.target.trim(), readOnly: m.readOnly,
    })),
    env: draft.env.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith('#') && line.includes('='))
      .map((line) => {
        const [name, ...rest] = line.replace(/^export\s+/, '').split('=');
        return { name: name.trim(), value: rest.join('=') };
      }),
    network: draft.network.trim(),
    cpuMillis: draft.cpuMillis || 0,
    memoryMiB: draft.memoryMiB || 0,
    pids: draft.pids || 0,
    user: draft.user.trim(),
    privileged: draft.privileged,
    hostNetwork: draft.hostNetwork,
    hostPid: draft.hostPid,
    hostIpc: draft.hostIpc,
    capAdd: list(draft.capAdd),
    devices: list(draft.devices),
    registry: Number(draft.registry) || 0,
  };
}

function CreateDrawer({ open, seed, text, host, platformName, onClose, onCreated }) {
  const c = text.createForm;
  const [draft, setDraft] = useState(emptySpec);
  const [error, setError] = useState('');
  const [busy, run] = useAction(setError);
  const registries = useLoad(() => (open ? engine('GET', 'registries') : Promise.resolve({ registries: [] })), open ? 'open' : 'closed');
  useEffect(() => {
    if (!open) return;
    setError('');
    setDraft(fromSpec(seed?.spec));
  }, [open, seed]);
  const set = (patch) => setDraft((current) => ({ ...current, ...patch }));
  const setPort = (index, patch) => set({ ports: draft.ports.map((p, i) => (i === index ? { ...p, ...patch } : p)) });
  const setMount = (index, patch) => set({ mounts: draft.mounts.map((m, i) => (i === index ? { ...m, ...patch } : m)) });
  const submit = () => run(async () => {
    setError('');
    const result = await engine('POST', 'items', { host, body: toSpec(draft) });
    toast(result.job ? c.pulling : c.created);
    onCreated(result);
  });
  return (
    <Drawer open={open} title={seed?.from ? c.cloneTitle(seed.from) : c.title} busy={busy} onCancel={onClose} size="lg" surface="solid" titlebarPlatform={platformName}
      footer={<><Button onClick={onClose}>{text.cancel}</Button><Button variant="primary" loading={busy} disabled={!draft.image.trim()} onClick={submit}>{c.submit}</Button></>}>
      <form className="cm-form" onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <Stack gap="lg">
          <Stack gap="md">
            <Text strong>{c.basic}</Text>
            <Field label={c.image} tip={c.imageTip} required>
              <Input value={draft.image} placeholder={c.imagePlaceholder} maxLength={256} onChange={(e) => set({ image: e.target.value })} />
            </Field>
            <Field label={c.name}><Input value={draft.name} maxLength={64} onChange={(e) => set({ name: e.target.value })} /></Field>
            <Field label={c.command}><Input value={draft.command} placeholder={c.commandPlaceholder} maxLength={2000} onChange={(e) => set({ command: e.target.value })} /></Field>
            <Field label={c.restart}>
              <Select value={draft.restart} onChange={(e) => set({ restart: e.target.value })}>
                {Object.entries(c.restartOptions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </Select>
            </Field>
          </Stack>
          <Stack gap="sm">
            <Text strong className="cm-title">{c.ports}<HelpTip text={c.portsTip} /></Text>
            {draft.ports.map((port, index) => (
              <div className="cm-grid-row" key={index}>
                <InputNumber aria-label={c.hostPort} placeholder={c.hostPort} min={1} max={65535} value={port.hostPort} onValueChange={(v) => setPort(index, { hostPort: v })} />
                <InputNumber aria-label={c.containerPort} placeholder={c.containerPort} min={1} max={65535} value={port.containerPort} onValueChange={(v) => setPort(index, { containerPort: v })} />
                <Select aria-label="protocol" value={port.protocol} onChange={(e) => setPort(index, { protocol: e.target.value })}>
                  <option value="tcp">TCP</option><option value="udp">UDP</option>
                </Select>
                <Checkbox checked={port.public} onChange={(e) => setPort(index, { public: e.target.checked })}>{c.bindPublic}</Checkbox>
                <Button size="sm" variant="quiet" icon="x" aria-label={c.remove} onClick={() => set({ ports: draft.ports.filter((_, i) => i !== index) })} />
              </div>
            ))}
            <span><Button size="sm" icon="plus" onClick={() => set({ ports: [...draft.ports, { hostPort: null, containerPort: null, public: false, protocol: 'tcp' }] })}>{c.addPort}</Button></span>
          </Stack>
          <Stack gap="sm">
            <Text strong>{c.storage}</Text>
            {draft.mounts.map((mount, index) => (
              <div className="cm-grid-row" key={index}>
                <Input aria-label={c.mountSource} placeholder={c.mountSource} value={mount.source} onChange={(e) => setMount(index, { source: e.target.value })} />
                <Input aria-label={c.mountTarget} placeholder={c.mountTarget} value={mount.target} onChange={(e) => setMount(index, { target: e.target.value })} />
                <Checkbox checked={mount.readOnly} onChange={(e) => setMount(index, { readOnly: e.target.checked })}>{c.readOnly}</Checkbox>
                <Button size="sm" variant="quiet" icon="x" aria-label={c.remove} onClick={() => set({ mounts: draft.mounts.filter((_, i) => i !== index) })} />
              </div>
            ))}
            <span><Button size="sm" icon="plus" onClick={() => set({ mounts: [...draft.mounts, { source: '', target: '', readOnly: false }] })}>{c.addMount}</Button></span>
          </Stack>
          <Field label={c.env} tip={seed?.spec ? c.envCloneTip : undefined}>
            <Textarea rows={5} value={draft.env} placeholder={c.envPlaceholder} spellCheck={false} onChange={(e) => set({ env: e.target.value })} />
          </Field>
          <Stack gap="md">
            <Text strong>{c.resources}</Text>
            <div className="cm-grid-row">
              <Field label={text.limits.cpu}><InputNumber min={100} max={8000} value={draft.cpuMillis} onValueChange={(v) => set({ cpuMillis: v })} /></Field>
              <Field label={text.limits.memory}><InputNumber min={64} max={16384} value={draft.memoryMiB} onValueChange={(v) => set({ memoryMiB: v })} /></Field>
              <Field label={text.limits.pids}><InputNumber min={16} max={1024} value={draft.pids} onValueChange={(v) => set({ pids: v })} /></Field>
            </div>
          </Stack>
          <Stack gap="md">
            <Text strong>{c.advanced}</Text>
            <Field label={c.network}><Input value={draft.network} maxLength={64} onChange={(e) => set({ network: e.target.value })} /></Field>
            <Field label={c.user}><Input value={draft.user} maxLength={64} onChange={(e) => set({ user: e.target.value })} /></Field>
            <Field label={c.registry}>
              <Select value={draft.registry} onChange={(e) => set({ registry: e.target.value })}>
                <option value="0">{c.registryAuto}</option>
                {(registries.data?.registries ?? []).map((r) => <option key={r.id} value={String(r.id)}>{r.address}</option>)}
              </Select>
            </Field>
            <Switch checked={draft.privileged} onCheckedChange={(v) => set({ privileged: v })}>{c.privileged}</Switch>
            <Switch checked={draft.hostNetwork} onCheckedChange={(v) => set({ hostNetwork: v })}>{c.hostNetwork}</Switch>
            <Switch checked={draft.hostPid} onCheckedChange={(v) => set({ hostPid: v })}>{c.hostPid}</Switch>
            <Switch checked={draft.hostIpc} onCheckedChange={(v) => set({ hostIpc: v })}>{c.hostIpc}</Switch>
            <Field label={c.capAdd}><Input value={draft.capAdd} maxLength={500} onChange={(e) => set({ capAdd: e.target.value })} /></Field>
            <Field label={c.devices}><Input value={draft.devices} maxLength={500} onChange={(e) => set({ devices: e.target.value })} /></Field>
          </Stack>
          {error ? <Notice tone="error">{error}</Notice> : null}
        </Stack>
      </form>
    </Drawer>
  );
}


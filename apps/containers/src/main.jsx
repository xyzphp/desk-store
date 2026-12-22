import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  AppLayout, AppMain, Badge, Button, ConfigProvider, EmptyState, NavItem, NavSidebar, Notice, Select, SegmentedControl, Stack, Tour, Workspace,
} from '@xyzos/desk-ui';
import { connect, engine, reportActivity, saveWorkspace } from './bridge.js';
import { messages } from './messages.js';
import { useLoad } from './hooks.js';
import { Overview } from './overview.jsx';
import { Containers } from './containers.jsx';
import { Stacks } from './stacks.jsx';
import { Images } from './images.jsx';
import { Registries } from './registries.jsx';
import { Volumes, Networks } from './resources.jsx';
import { Hosts } from './hosts.jsx';
import { JobsDrawer } from './jobs.jsx';
import './style.css';

const sections = [
  { id: 'overview', icon: 'chart-column' },
  { id: 'containers', icon: 'boxes' },
  { id: 'stacks', icon: 'layers' },
  { id: 'images', icon: 'package' },
  { id: 'registries', icon: 'key-round' },
  { id: 'volumes', icon: 'hard-drive' },
  { id: 'networks', icon: 'globe' },
  { id: 'hosts', icon: 'monitor' },
];
const sectionIds = new Set(sections.map((item) => item.id));
const hostPattern = /^(|[0-9]{1,19})$/;

function hostParam(value) {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return String(value);
  return typeof value === 'string' && hostPattern.test(value) && value !== '0' ? value : '';
}

function readWorkspace(value) {
  const state = value && typeof value === 'object' ? value : {};
  return {
    section: sectionIds.has(state.section) ? state.section : 'overview',
    host: hostParam(state.host),
    container: typeof state.container === 'string' ? state.container.slice(0, 80) : '',
    stack: Number.isSafeInteger(state.stack) ? state.stack : 0,
    filter: ['all', 'running', 'stopped', 'unhealthy'].includes(state.filter) ? state.filter : 'all',
    query: typeof state.query === 'string' ? state.query.slice(0, 80) : '',
    grouped: state.grouped !== false,
    collapsed: Array.isArray(state.collapsed) ? state.collapsed.filter((item) => typeof item === 'string').slice(0, 10) : [],
    tab: typeof state.tab === 'string' ? state.tab.slice(0, 16) : 'monitor',
    range: ['1h', '24h', '7d'].includes(state.range) ? state.range : '1h',
    stackTab: typeof state.stackTab === 'string' ? state.stackTab.slice(0, 16) : 'services',
    draft: state.draft && typeof state.draft === 'object' ? state.draft : null,
  };
}

function App({ context }) {
  const text = messages[context.locale] ?? messages['zh-CN'];
  const platformName = context.theme?.windowPlatform;
  const [view, setView] = useState(() => readWorkspace(context.workspaceState));
  const [page, setPage] = useState('menu');
  const [jobsOpen, setJobsOpen] = useState(false);
  const [jobsRevision, setJobsRevision] = useState(0);
  const [tour, setTour] = useState(false);
  const nav = useRef(null);
  const main = useRef(null);
  const update = useCallback((patch) => setView((current) => ({ ...current, ...patch })), []);

  // 告警通知与应用详情的「在容器管理中查看」带着容器标识打开窗口。
  useEffect(() => {
    const params = context.params;
    if (!params || typeof params.container !== 'string') return;
    setPage('main');
    update({ section: 'containers', container: params.container.slice(0, 80), host: hostParam(params.host) });
  }, [context.params, context.paramsRevision, update]);

  useEffect(() => {
    if (context.helpRequest !== undefined) setTour(true);
  }, [context.helpRequest]);

  useEffect(() => {
    const timer = setTimeout(() => saveWorkspace(view), 400);
    return () => clearTimeout(timer);
  }, [view]);

  useEffect(() => {
    const handler = (event) => reportActivity(event);
    for (const name of ['pointerdown', 'keydown']) document.addEventListener(name, handler, { capture: true, passive: true });
    return () => {
      for (const name of ['pointerdown', 'keydown']) document.removeEventListener(name, handler, { capture: true });
    };
  }, []);

  const hosts = useLoad(() => engine('GET', 'hosts'), 'hosts', 30_000);
  const hostList = hosts.data?.hosts ?? [];
  const jobs = useLoad(() => engine('GET', 'jobs', { host: view.host }), `${view.host}:${jobsRevision}`, jobsOpen ? 2000 : 5000);
  const running = (jobs.data?.jobs ?? []).filter((job) => job.state === 'running').length;
  const jobStarted = useCallback(() => {
    setJobsRevision((n) => n + 1);
    setJobsOpen(true);
  }, []);

  const navigate = useCallback((section, extra = {}) => update({ section, ...extra }), [update]);
  const shared = { text, host: view.host, view, update, navigate, onJob: jobStarted, platformName, locale: context.locale };

  const tourSteps = useMemo(() => [
    { title: text.sections.containers, description: text.guide.list, target: () => nav.current },
    { title: text.sections.containers, description: text.guide.actions, target: () => main.current },
    { title: text.sections.stacks, description: text.guide.stacks, target: () => nav.current?.querySelector('[data-section="stacks"]') },
    { title: text.sections.images, description: text.guide.images, target: () => nav.current?.querySelector('[data-section="images"]') },
  ], [text]);

  // 能力不可用（没有授权、被运维禁用、不是管理员）时整窗显示原因，不给任何操作。
  if (hosts.error && !hosts.data) {
    return (
      <Workspace className="cm-app">
        <div className="cm-fatal">
          <Stack gap="md">
            <Notice tone="error">{text.unavailableTitle}：{hosts.error}</Notice>
            <Button onClick={hosts.reload}>{text.retry}</Button>
          </Stack>
        </div>
      </Workspace>
    );
  }

  const content = (() => {
    switch (view.section) {
      case 'containers': return <Containers {...shared} />;
      case 'stacks': return <Stacks {...shared} jobs={jobs.data?.jobs ?? []} />;
      case 'images': return <Images {...shared} />;
      case 'registries': return <Registries {...shared} />;
      case 'volumes': return <Volumes {...shared} />;
      case 'networks': return <Networks {...shared} />;
      case 'hosts': return <Hosts {...shared} hosts={hostList} reloadHosts={hosts.reload} />;
      default: return <Overview {...shared} />;
    }
  })();

  // 左侧导航与系统设置、应用管理、文件管理同一写法：AppLayout + NavSidebar + NavItem，主体放在 AppMain。
  return (
    <Workspace className="cm-app">
      <SegmentedControl variant="panes" className="cm-pages" aria-label={text.title} value={page} onChange={setPage}
        options={[{ value: 'menu', label: text.title }, { value: 'main', label: text.sections[view.section] }]} />
      <AppLayout className="cm-layout" data-pane-layout={page}>
        <NavSidebar ref={nav} className="cm-nav" title={text.title} aria-label={text.title}
          footer={
            <NavItem icon="list-checks" onClick={() => setJobsOpen(true)}>
              {text.jobs}
              <Badge className="cm-nav-count" value={running} tone="accent" label={`${text.jobsPanel.states.running} ${running}`} />
            </NavItem>
          }>
          {hostList.length > 1 ? (
            <div className="cm-nav-host">
              <Select aria-label={text.hostLabel} value={view.host} onChange={(event) => update({ host: hostParam(event.target.value), container: '', stack: 0 })}>
                {hostList.map((item) => (
                  <option key={item.id} value={item.remote ? String(item.id) : ''}>
                    {item.remote ? item.name : text.localHost}{item.remote && !item.connected ? ` · ${text.hostOffline}` : ''}
                  </option>
                ))}
              </Select>
            </div>
          ) : null}
          {sections.map((item) => (
            <NavItem key={item.id} data-section={item.id} icon={item.icon} current={view.section === item.id}
              onClick={() => { update({ section: item.id }); setPage('main'); }}>
              {text.sections[item.id]}
            </NavItem>
          ))}
        </NavSidebar>
        <AppMain ref={main} role="main" className="cm-main">
          {hostList.length === 0 && hosts.loading ? <EmptyState role="status">{text.loading}</EmptyState> : content}
        </AppMain>
      </AppLayout>
      <JobsDrawer open={jobsOpen} text={text} host={view.host} jobs={jobs.data?.jobs ?? []} reload={jobs.reload}
        platformName={platformName} onClose={() => setJobsOpen(false)} />
      <Tour open={tour} steps={tourSteps} onClose={() => setTour(false)} />
    </Workspace>
  );
}

const root = createRoot(document.getElementById('root'));
connect((context) => root.render(<ConfigProvider locale={context.locale || 'zh-CN'}><App context={context} /></ConfigProvider>));

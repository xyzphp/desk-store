import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AppLayout, AppMain, Badge, Button, ConfigProvider, HelpTip, NavItem, NavSidebar, Notice, SegmentedControl, Stack, Tour, Workspace } from '@xyzos/desk-ui';
import { connect, reportActivity, saveWorkspace, support, toast } from './bridge.js';
import { errorText } from './format.js';
import { useLoad } from './hooks.js';
import { messages } from './messages.js';
import { Desk, Records } from './desk.jsx';
import { Agents } from './agents.jsx';
import { Knowledge } from './knowledge.jsx';
import { Entries, Queues, Settings } from './manage.jsx';
import './style.css';

const sections = [
  { id: 'desk', icon: 'messages-square' },
  { id: 'records', icon: 'archive' },
  { id: 'knowledge', icon: 'book-open' },
  { id: 'agents', icon: 'bot' },
  { id: 'queues', icon: 'users', manage: true },
  { id: 'entries', icon: 'message-circle', manage: true },
  { id: 'settings', icon: 'settings', manage: true },
];
const conversationPattern = /^[a-f0-9]{48}$/;

function readWorkspace(value) {
  const state = value && typeof value === 'object' ? value : {};
  const id = (item) => (typeof item === 'string' && conversationPattern.test(item) ? item : '');
  return {
    section: sections.some((item) => item.id === state.section) ? state.section : 'desk',
    filter: ['mine', 'waiting', 'all'].includes(state.filter) ? state.filter : 'mine',
    conversation: id(state.conversation),
    record: id(state.record),
    knowledge: state.knowledge === 'gaps' ? 'gaps' : id(state.knowledge),
  };
}

function App({ context }) {
  const text = messages[context.locale] ?? messages['zh-CN'];
  const platformName = context.theme?.windowPlatform;
  const [view, setView] = useState(() => readWorkspace(context.workspaceState));
  const [page, setPage] = useState('main');
  const [tour, setTour] = useState(false);
  const nav = useRef(null);
  const main = useRef(null);
  const update = useCallback((patch) => setView((current) => ({ ...current, ...patch })), []);

  // 通知和任务详情带着会话编号打开窗口。
  useEffect(() => {
    const id = context.params?.conversation;
    if (typeof id !== 'string' || !conversationPattern.test(id)) return;
    setPage('main');
    update({ section: 'desk', conversation: id });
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

  // 告诉系统正在看哪个会话，看着的时候不再发通知。
  const viewing = view.section === 'desk' ? view.conversation : view.section === 'records' ? view.record : '';
  const desk = useLoad(() => support('GET', 'desk', { query: viewing && !document.hidden ? { viewing } : {} }), 'desk', 4000);
  const me = desk.data?.me;
  const shown = sections.filter((item) => !item.manage || me?.manage);
  const section = shown.some((item) => item.id === view.section) ? view.section : 'desk';
  const managing = !!me?.manage && ['queues', 'entries', 'settings'].includes(section);
  const manage = useLoad(() => (managing ? support('GET', 'manage') : Promise.resolve(undefined)), managing ? section : '');

  const setState = useCallback(async (state) => {
    try {
      await support('PUT', 'state', { body: { state } });
      desk.setData((current) => (current ? { ...current, me: { ...current.me, state } } : current));
      await desk.reload();
    } catch (failure) {
      toast(errorText(failure), 'error');
    }
  }, [desk.reload, desk.setData]);

  const waiting = (desk.data?.conversations ?? []).filter((item) => item.state === 'waiting' || (item.userId === me?.id && item.unread > 0)).length;
  const tourSteps = useMemo(() => {
    const steps = [{ title: text.title, description: text.guide.intro }, { title: text.state.label, description: text.guide.state, target: () => nav.current?.querySelector('[data-guide="state"]') }];
    if (section === 'desk') {
      steps.push({ title: text.sections.desk, description: text.guide.list, target: () => main.current?.querySelector('[data-guide="list"]') });
      if (view.conversation) steps.push({ title: text.chat.reply, description: text.guide.chat, target: () => main.current?.querySelector('[data-guide="reply"]') });
    }
    for (const id of ['records', 'knowledge', 'agents', ...(me?.manage ? ['queues', 'entries'] : [])]) steps.push({ title: text.sections[id], description: text.guide[id], target: () => nav.current?.querySelector(`[data-section="${id}"]`) });
    return steps;
  }, [text, section, view.conversation, me?.manage]);

  if (desk.error && !desk.data) {
    return (
      <Workspace className="cs-app">
        <div className="cs-fatal">
          <Stack gap="md"><Notice tone="error">{text.unavailable}：{desk.error}</Notice><Button onClick={desk.reload}>{text.retry}</Button></Stack>
        </div>
      </Workspace>
    );
  }

  const shared = { text, desk, manage, view, update, platformName };
  return (
    <Workspace className="cs-app">
      <SegmentedControl variant="panes" className="cs-pages" aria-label={text.title} value={page} onChange={setPage}
        options={[{ value: 'menu', label: text.title }, { value: 'main', label: text.sections[section] }]} />
      <AppLayout className="cs-layout" data-pane-layout={page}>
        <NavSidebar ref={nav} className="cs-nav" title={text.title} aria-label={text.title}
          footer={
            <div className="cs-state" data-guide="state">
              <span className="cs-state-label">{text.state.label}{me ? <HelpTip text={text.state.tips[me.state]} /> : null}</span>
              <SegmentedControl aria-label={text.state.label} value={me?.state ?? 'away'} disabled={!me} onChange={setState}
                options={['open', 'busy', 'away'].map((value) => ({ value, label: text.state[value], description: text.state.tips[value] }))} />
            </div>
          }>
          {shown.map((item) => (
            <NavItem key={item.id} data-section={item.id} icon={item.icon} current={section === item.id} onClick={() => { update({ section: item.id }); setPage('main'); }}>
              {text.sections[item.id]}
              {item.id === 'desk' ? <Badge className="cs-nav-count" value={waiting} tone="danger" label={text.desk.unread(waiting)} /> : null}
            </NavItem>
          ))}
        </NavSidebar>
        <AppMain ref={main} role="main" className="cs-main">
          {section === 'records' ? <Records {...shared} /> : section === 'knowledge' ? <Knowledge {...shared} /> : section === 'agents' ? <Agents {...shared} /> : section === 'queues' ? <Queues {...shared} /> : section === 'entries' ? <Entries {...shared} />
            : section === 'settings' ? <Settings {...shared} /> : <Desk {...shared} onState={setState} />}
        </AppMain>
      </AppLayout>
      <Tour open={tour} steps={tourSteps} onClose={() => setTour(false)} />
    </Workspace>
  );
}

const root = createRoot(document.getElementById('root'));
connect((context) => root.render(<ConfigProvider locale={context.locale || 'zh-CN'}><App context={context} /></ConfigProvider>));

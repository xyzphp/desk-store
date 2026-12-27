import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button, ConfigProvider, Notice, Stack, Tour, Workspace } from '@xyzos/desk-ui';
import { connect, reportActivity, saveWorkspace, support, toast } from './bridge.js';
import { errorText } from './format.js';
import { useLoad } from './hooks.js';
import { messages } from './messages.js';
import { Desk } from './desk.jsx';
import { Knowledge } from './knowledge.jsx';
import { SettingsDrawer } from './settings.jsx';
import './style.css';

const conversationPattern = /^[a-f0-9]{48}$/;

function readWorkspace(value) {
  const state = value && typeof value === 'object' ? value : {};
  const id = (item) => (typeof item === 'string' && conversationPattern.test(item) ? item : '');
  return {
    section: state.section === 'knowledge' ? 'knowledge' : 'desk',
    filter: ['mine', 'waiting', 'closed', 'all'].includes(state.filter) ? state.filter : 'mine',
    conversation: id(state.conversation),
    knowledge: state.knowledge === 'gaps' ? 'gaps' : id(state.knowledge),
  };
}

function App({ context }) {
  const text = messages[context.locale] ?? messages['zh-CN'];
  const platformName = context.theme?.windowPlatform;
  const [view, setView] = useState(() => readWorkspace(context.workspaceState));
  const [settings, setSettings] = useState('');
  const [settingsRevision, setSettingsRevision] = useState(0);
  const [tour, setTour] = useState(false);
  const root = useRef(null);
  const update = useCallback((patch) => setView((current) => ({ ...current, ...patch })), []);

  // 通知和任务详情带着会话编号打开窗口。
  useEffect(() => {
    const id = context.params?.conversation;
    if (typeof id !== 'string' || !conversationPattern.test(id)) return;
    setSettings('');
    update({ section: 'desk', conversation: id });
  }, [context.params, context.paramsRevision, update]);

  useEffect(() => {
    if (context.helpRequest === undefined) return;
    setSettings('');
    setTour(true);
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
  const viewing = view.section === 'desk' ? view.conversation : '';
  const desk = useLoad(() => support('GET', 'desk', { query: viewing && !document.hidden ? { viewing } : {} }), 'desk', 4000);
  // 旧版系统只有「客服管理」一项权限，包含主管和访客数据。
  const me = useMemo(() => {
    const raw = desk.data?.me;
    return raw ? { ...raw, supervise: raw.supervise ?? raw.manage, data: raw.data ?? raw.manage } : undefined;
  }, [desk.data]);

  const setState = useCallback(async (state) => {
    try {
      const { away } = await support('PUT', 'state', { body: { state } }) ?? {};
      if (away) toast(text.answering.back(away));
      desk.setData((current) => (current ? { ...current, me: { ...current.me, state } } : current));
      await desk.reload();
    } catch (failure) {
      toast(errorText(failure), 'error');
    }
  }, [desk.reload, desk.setData, text]);

  const tourSteps = useMemo(() => {
    const target = (name) => () => root.current?.querySelector(`[data-guide="${name}"]`);
    const { guide } = text;
    if (view.section === 'knowledge') return [{ title: text.knowledge.label, description: guide.knowledge, target: target('knowledge-list') }];
    return [
      { title: text.title, description: guide.intro },
      { title: text.state.label, description: guide.state, target: target('state') },
      { title: text.desk.filter, description: guide.list, target: target('filter') },
      ...(view.conversation ? [{ title: text.chat.reply, description: guide.chat, target: target('reply') }] : []),
      { title: text.knowledge.label, description: guide.knowledge, target: target('knowledge') },
      ...(me?.answering?.allowed ? [{ title: text.answering.title, description: guide.answering, target: target('answering') }] : []),
      { title: text.settings.title, description: me?.manage ? guide.manage : guide.settings, target: target('settings') },
      { title: text.agents.title, description: guide.model, target: target('settings') },
    ];
  }, [text, view.section, view.conversation, me?.manage, me?.answering?.allowed]);

  if (!me) {
    return (
      <Workspace className="cs-app">
        <div className="cs-fatal">
          {desk.error ? <Stack gap="md"><Notice tone="error">{text.unavailable}：{desk.error}</Notice><Button onClick={desk.reload}>{text.retry}</Button></Stack> : <p role="status">{text.loading}</p>}
        </div>
      </Workspace>
    );
  }

  const shared = { text, view, update, platformName };
  return (
    <Workspace className="cs-app" ref={root} aria-label={text.title}>
      {view.section === 'knowledge' ? <Knowledge {...shared} /> : <Desk {...shared} desk={desk} me={me} onState={setState}
        onSettings={setSettings} settingsRevision={settingsRevision} onGuide={() => setTour(true)} />}
      {settings ? <SettingsDrawer text={text} me={me} tab={settings} platformName={platformName} onTab={setSettings} onClose={() => setSettings('')}
        onChanged={() => { setSettingsRevision((value) => value + 1); void desk.reload(); }} /> : null}
      <Tour open={tour} steps={tourSteps} onClose={() => setTour(false)} />
    </Workspace>
  );
}

const root = createRoot(document.getElementById('root'));
connect((context) => root.render(<ConfigProvider locale={context.locale || 'zh-CN'}><App context={context} /></ConfigProvider>));

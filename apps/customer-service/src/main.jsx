import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { Button, ConfigProvider, Notice, Stack, Tour, Workspace } from '@xyzos/desk-ui';
import { connect, reportActivity, saveWorkspace, support, toast } from './bridge.js';
import { errorText } from './format.js';
import { useLoad } from './hooks.js';
import { messages } from './messages.js';
import { Desk, WorkspaceBar } from './desk.jsx';
import { Knowledge, KnowledgeAIContext } from './knowledge.jsx';
import { Settings } from './settings.jsx';
import './style.css';

const conversationPattern = /^[a-f0-9]{48}$/;

function readWorkspace(value) {
  const state = value && typeof value === 'object' ? value : {};
  const id = (item) => (typeof item === 'string' && conversationPattern.test(item) ? item : '');
  return {
    section: ['knowledge', 'entries', 'settings'].includes(state.section) ? state.section : 'desk',
    tab: ['queues', 'phone', 'other'].includes(state.tab) ? state.tab : 'mine',
    filter: ['mine', 'waiting', 'closed', 'all'].includes(state.filter) ? state.filter : 'mine',
    modifierSend: state.modifierSend === true,
    conversation: id(state.conversation),
    knowledge: state.knowledge === 'gaps' ? 'gaps' : id(state.knowledge),
  };
}

function App({ context }) {
  const text = messages[context.locale] ?? messages['zh-CN'];
  const platformName = context.theme?.windowPlatform;
  const [view, setView] = useState(() => readWorkspace(context.workspaceState));
  // 回复正文和发送编号只留在窗口内存，切换页面时按会话恢复。
  const [replies, setReplies] = useState({});
  const changeReply = useCallback((id, patch) => {
    setReplies((current) => {
      const next = { ...current };
      if (patch === null) delete next[id];
      else next[id] = { ...current[id], ...patch };
      return next;
    });
  }, []);
  const [tour, setTour] = useState(null);
  const root = useRef(null);
  const update = useCallback((patch) => setView((current) => ({ ...current, ...patch })), []);

  // 通知和任务详情带着会话编号打开窗口。
  useEffect(() => {
    const id = context.params?.conversation;
    if (typeof id !== 'string' || !conversationPattern.test(id)) return;
    setTour(null);
    update({ section: 'desk', conversation: id });
  }, [context.params, context.paramsRevision, update]);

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
  const section = !me?.manage && view.section === 'entries' ? 'desk' : view.section;
  const canManageTab = me?.manage && ['queues', 'other'].includes(view.tab);
  const tab = canManageTab || (view.tab === 'phone' && me?.phone?.allowed) ? view.tab : 'mine';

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
    const target = (...names) => () => [...(root.current?.querySelectorAll(names.map((name) => `[data-guide="${name}"]`).join(',')) ?? [])]
      .find((node) => node.getClientRects().length);
    const { guide } = text;
    if (section === 'knowledge') return [
      { title: text.knowledge.label, description: guide.knowledge, target: target('knowledge-list', 'knowledge-content') },
    ];
    if (section === 'entries') return [
      { title: text.settings.tabs.entries, description: guide.entries, target: target('channels') },
      { title: text.entries.queues, description: guide.binding, target: target('entry-list') },
    ];
    if (section === 'settings') return [
      { title: text.settings.title, description: me?.manage ? guide.manage : guide.settings, target: target('settings-nav') },
      { title: text.settings.tabs[tab], description: guide[tab], target: target('settings-body') },
    ];
    return [
      { title: text.title, description: me?.manage ? guide.setup : guide.intro, target: target('pages') },
      { title: text.state.label, description: guide.state, target: target('state') },
      { title: text.desk.filter, description: guide.list, target: target('filter') },
      ...(view.conversation ? [{ title: text.chat.reply, description: guide.chat, target: target('reply') }] : []),
      { title: text.chat.aiAssist, description: guide.replyAi, target: target('reply-ai') },
      ...(me?.answering?.allowed ? [{ title: text.answering.title, description: guide.answering, target: target('answering') }] : []),
      { title: text.agents.title, description: guide.mine, target: target('pages') },
    ];
  }, [text, section, tab, view.conversation, me?.manage, me?.answering?.allowed]);

  const openGuide = useCallback(() => {
    const dialog = [...(root.current?.querySelectorAll('dialog[open]') ?? [])].at(-1);
    const polish = dialog?.querySelector('[data-guide="knowledge-ai"]');
    const capture = dialog?.querySelector('[data-guide="knowledge-capture"]');
    if (polish?.getClientRects().length) {
      setTour({ dialog, steps: [{ title: text.knowledge.polish, description: text.guide.knowledgeAi, target: polish }] });
    } else if (capture?.getClientRects().length) {
      setTour({ dialog, steps: [{ title: text.knowledge.capture, description: text.guide.capture, target: capture }] });
    } else if (!dialog) {
      setTour({ steps: tourSteps.filter((step) => step.target()) });
    }
  }, [text, tourSteps]);
  const lastHelp = useRef();
  useEffect(() => {
    if (!me || context.helpRequest === lastHelp.current) return;
    lastHelp.current = context.helpRequest;
    openGuide();
  }, [context.helpRequest, me, openGuide]);
  useEffect(() => setTour(null), [section, tab, view.conversation, view.knowledge]);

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
  const configure = (tab) => update(tab === 'entries' ? { section: 'entries' } : { section: 'settings', tab });
  const guide = tour?.steps.length ? <Tour open steps={tour.steps} onClose={() => setTour(null)} /> : null;
  return (
    <Workspace className="cs-app" ref={root} aria-label={text.title}>
      <WorkspaceBar text={text} section={section} me={me} onState={setState} onChanged={desk.reload}
        onPage={(section) => update({ section })} onSettings={configure} />
      <KnowledgeAIContext.Provider value={me.aiAssist === true}>
        <Desk {...shared} active={section === 'desk'} desk={desk} me={me} onState={setState} onSettings={configure}
          replies={replies} onReply={changeReply} onGuide={openGuide} />
        {section === 'knowledge' ? <Knowledge {...shared} /> : null}
      </KnowledgeAIContext.Provider>
      {section === 'entries' || section === 'settings' ? (
        <Settings text={text} me={me} tab={section === 'entries' ? 'entries' : tab} platformName={platformName}
          onTab={configure} onChanged={desk.reload} onKnowledge={() => update({ section: 'knowledge', knowledge: '' })} />
      ) : null}
      {tour?.dialog ? createPortal(guide, tour.dialog) : guide}
    </Workspace>
  );
}

const root = createRoot(document.getElementById('root'));
connect((context) => root.render(<ConfigProvider locale={context.locale || 'zh-CN'}><App context={context} /></ConfigProvider>));

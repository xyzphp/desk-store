import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Button, DropdownMenu, Icon, List, ListItem, MenuItem, MessageComposer, MessageThread, Popover, Property, PropertySheet, Drawer, Field, Input, Notice, Stack, Text,
} from '@xyzos/desk-ui';
import { confirm, openApp, requestId, saveFile, support, toast } from './bridge.js';
import { errorText, formatTime } from './format.js';
import { useAction } from './hooks.js';
import { TaskDialog, TransferDialog } from './dialogs.jsx';
import { DraftCard } from './draft.jsx';
import { ConversationKnowledgeDrawer, ItemDrawer, LookupDrawer } from './knowledge.jsx';
import { DetailHeader } from './shared.jsx';

const emoji = ['😊', '🙂', '😄', '😉', '😅', '🥹', '👍', '👌', '🙏', '🤝', '👋', '👏', '❤️', '🌹', '🎉', '✨', '✅', '💡'];
const replyLimit = 2000;

function ReplyTools({ text, onInsert, onLookup, onKnowledge, onAssist, busy, hasText, agent, writing, onWrite }) {
  const labels = text.chat;
  const trigger = useRef(null);
  const [open, setOpen] = useState(false);
  return (
    <div className="cs-reply-tools">
      <Button ref={trigger} variant="quiet" className="cs-emoji" aria-label={labels.emoji} title={labels.emoji}
        aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>☺︎</Button>
      <Popover open={open} anchor={trigger} aria-label={labels.emoji} initialFocus="first" onClose={() => setOpen(false)} className="cs-emoji-menu">
        {emoji.map((item) => <MenuItem key={item} className="cs-emoticon" onClick={() => onInsert(item)}>{item}</MenuItem>)}
      </Popover>
      <DropdownMenu variant="quiet" icon="messages-square" label={labels.quick}>
        {labels.phrases.map((phrase) => <MenuItem className="cs-phrase" key={phrase} onClick={() => onInsert(phrase)}>{phrase}</MenuItem>)}
      </DropdownMenu>
      <Button variant="quiet" icon="book-open" aria-label={text.knowledge.lookup} title={text.knowledge.lookup} onClick={onLookup}>
        <span className="cs-tool-label">{text.knowledge.label}</span>
      </Button>
      {onAssist ? (
        <DropdownMenu data-guide="reply-ai" className="cs-compose-ai" variant="quiet" align="right" icon="sparkles" label={labels.aiAssist} disabled={busy}>
          {agent ? <MenuItem icon="sparkles" disabled={writing} onClick={onWrite}>{labels.aiDraft}</MenuItem> : null}
          <MenuItem icon="wand-sparkles" disabled={!hasText} onClick={() => onAssist('polish')}>{labels.polish}</MenuItem>
          <MenuItem icon="book-open" disabled={!hasText} onClick={() => onAssist('complete')}>{labels.complete}</MenuItem>
          <MenuItem icon="file-plus" onClick={onKnowledge}>{text.knowledge.capture}</MenuItem>
        </DropdownMenu>
      ) : agent ? (
        <Button variant="quiet" icon="sparkles" className="cs-compose-ai" title={text.draft.writeBy(agent.name)}
          aria-label={text.draft.writeBy(agent.name)} disabled={writing} onClick={onWrite}>
          <span className="cs-tool-label">{labels.aiDraft}</span>
        </Button>
      ) : null}
    </div>
  );
}

/** 连续的消息放进同一段，中间夹着只有客服能看到的事件。 */
function segments(messages) {
  const groups = [];
  for (const message of messages) {
    const last = groups[groups.length - 1];
    if (message.event) groups.push({ id: message.id, event: message });
    else if (last?.messages) last.messages.push(message);
    else groups.push({ id: message.id, messages: [message] });
  }
  return groups;
}

export function Chat({ id, item, text, me, platformName, onBack, onChanged, onOpen, reply, onReply, modifierSend, onShortcut }) {
  const t = text.chat;
  const [data, setData] = useState(null);
  const [failure, setFailure] = useState('');
  const editor = useRef(null);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState('');
  const [acting, run] = useAction(setError);
  const [suggestion, setSuggestion] = useState(null);
  const busy = acting || !!reply?.sending;
  const [opened, setOpened] = useState(null);
  const scroll = useRef(null);
  const anchor = useRef({ bottom: true, height: 0 });
  const request = useRef(0);
  const applied = useRef(0);

  const load = useCallback(async () => {
    const currentRequest = ++request.current;
    try {
      const next = await support('GET', `conversations/${id}`);
      if (currentRequest < applied.current) return;
      applied.current = currentRequest;
      setFailure('');
      setData((current) => {
        if (current?.conversation.id !== id) return next;
        // 已经翻出来的更早消息留着。
        const first = next.messages[0]?.seq ?? 0;
        const earlier = current.messages.filter((message) => message.seq < first);
        return { ...next, messages: [...earlier, ...next.messages], more: earlier.length ? current.more : next.more };
      });
    } catch (reason) {
      if (currentRequest === request.current) setFailure(errorText(reason));
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  // 列表每几秒刷新一次：有新消息、会话有变化或还有消息没送出时，重新读取对话。
  const shown = data?.conversation;
  const sending = data?.messages.some((message) => message.state === 'pending') ?? false;
  useEffect(() => {
    if (shown && (sending || item?.revision !== shown.revision || item?.seq !== shown.seq)) void load();
    // 只跟随列表的刷新，不跟随对话自身的变化。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item]);

  // 草稿几秒就能写好，写的时候看得勤一些。
  const writing = data?.draft?.state === 'queued' || data?.draft?.state === 'working';
  useEffect(() => {
    if (!writing) return undefined;
    const timer = setInterval(() => { if (!document.hidden) void load(); }, 1500);
    return () => clearInterval(timer);
  }, [writing, load]);

  const mine = shown?.state === 'active' && shown.userId === me.id;
  const canReply = mine && shown.reachable && !shown.agent;
  useEffect(() => {
    setSuggestion(null);
  }, [canReply, reply?.text, shown?.seq]);
  useEffect(() => {
    if (mine && shown.unread > 0 && !document.hidden) support('POST', `conversations/${id}/read`, { body: {} }).then(onChanged, () => {});
  }, [id, mine, onChanged, shown?.unread]);

  useLayoutEffect(() => {
    const box = scroll.current;
    if (!box) return;
    if (anchor.current.height) box.scrollTop += box.scrollHeight - anchor.current.height;
    else if (anchor.current.bottom) box.scrollTop = box.scrollHeight;
    anchor.current.height = 0;
  }, [data]);

  if (!data) {
    return (
      <>
        <DetailHeader title={item?.visitor ?? t.messages} text={text} onBack={onBack} />
        <div className="cs-pad" role="status">{failure ? <Stack gap="sm" align="start"><Notice tone="error">{failure}</Notice><Button onClick={load}>{text.retry}</Button></Stack> : text.loading}</div>
      </>
    );
  }

  const conversation = shown;
  const draft = reply?.text ?? '';
  const setDraft = (value) => onReply(id, { text: value, sendError: '' });
  const insert = (value) => {
    const input = editor.current;
    if (!input || input.readOnly) return false;
    const { selectionStart, selectionEnd } = input;
    const next = input.value.slice(0, selectionStart) + value + input.value.slice(selectionEnd);
    if (next.length > replyLimit) {
      toast(t.tooLong, 'error');
      return false;
    }
    setDraft(next);
    requestAnimationFrame(() => {
      if (editor.current !== input) return;
      input.focus();
      const cursor = selectionStart + value.length;
      input.setSelectionRange(cursor, cursor);
    });
    return true;
  };
  const act = (action, body, done, failed) => run(async () => {
    setError('');
    try {
      await support('POST', `conversations/${id}/${action}`, { body: { revision: conversation.revision, ...body } });
      done?.();
    } catch (failure) {
      if (!failed) throw failure;
      failed(errorText(failure));
    } finally {
      await load();
      onChanged();
    }
  });
  const send = (value) => {
    if (busy || !value.trim() || value.length > replyLimit) return;
    // 即使切换了页面，同一段文字重试也用同一个编号。
    const clientId = reply?.outgoing?.text === value ? reply.outgoing.clientId : requestId();
    onReply(id, { sending: true, outgoing: { text: value, clientId }, sendError: '' });
    anchor.current.bottom = true;
    void act('messages', { clientId, text: value, draftId: reply?.draftId ?? '' },
      () => onReply(id, null), (sendError) => onReply(id, { sending: false, sendError }));
  };
  const onKeyDown = (event) => {
    if (!modifierSend || event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return;
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) send(draft);
  };
  const claim = async () => {
    if (conversation.state === 'active' && !(await confirm({ title: t.takeOverTitle(conversation.user), message: t.takeOverMessage, okText: t.takeOver }))) return;
    void act('claim', {});
  };
  const close = async () => {
    if (await confirm({ title: t.closeTitle(conversation.visitor), message: t.closeMessage, okText: t.close })) void act('close', {});
  };
  const resend = (message) => run(async () => {
    setError('');
    await support('POST', `messages/${message.id}/retry`, { body: {} });
    await load();
  });
  const answerer = async (agent) => {
    if (agent && !(await confirm({ title: t.handoffTitle(conversation.visitor), message: t.handoffMessage(data.agent.name), okText: t.handoff }))) return;
    void act('agent', { agent }, () => toast(agent ? t.handedToAgent(data.agent.name) : t.handedToMe));
  };
  const written = data.draft && data.draft.id !== reply?.draftId ? data.draft : null;
  const takeWritten = async () => {
    if (written.text.length > replyLimit) return toast(t.tooLong, 'error');
    if (draft.trim() && !(await confirm({ title: text.draft.replaceTitle, message: text.draft.replaceMessage, okText: text.draft.replace }))) return;
    onReply(id, { text: written.text, draftId: written.id, sendError: '' });
    requestAnimationFrame(() => editor.current?.focus());
  };
  const write = () => {
    setSuggestion(null);
    return act('drafts', {}, () => onReply(id, { draftId: undefined }));
  };
  const assist = async (action) => {
    if (busy || !draft.trim() || suggestion?.state === 'working') return;
    if (action === 'complete' && !data.agent) {
      setError(t.configureCompletion);
      return;
    }
    const pending = { state: 'working', action, agent: t.aiAssist };
    setSuggestion(pending);
    setError('');
    try {
      const { reply: result } = await support('POST', `conversations/${id}/assist`, {
        body: { action, text: draft, seq: conversation.seq }, timeoutMs: 130_000,
      });
      if (result.text.length > replyLimit) throw new Error(t.tooLong);
      setSuggestion((current) => current === pending ? { ...result, state: 'ready', action, agent: result.model } : current);
    } catch (reason) {
      setSuggestion((current) => current === pending ? { action, state: 'failed', error: errorText(reason) } : current);
    }
  };
  const useSuggestion = () => {
    setDraft(suggestion.text);
    setSuggestion(null);
    requestAnimationFrame(() => editor.current?.focus());
  };
  const discard = () => run(async () => {
    setError('');
    await support('POST', `drafts/${written.id}/discard`, { body: {} });
    await load();
  });
  const lastQuestion = data.messages.findLast((message) => message.kind === 'visitor')?.text ?? '';
  const earlier = () => run(async () => {
    const older = await support('GET', `conversations/${id}`, { query: { before: String(data.messages[0].seq) } });
    anchor.current.height = scroll.current?.scrollHeight ?? 0;
    setData((current) => (current?.conversation.id === id ? { ...current, messages: [...older.messages, ...current.messages], more: older.more } : current));
  });

  const author = (message) => {
    if (message.kind === 'visitor') return conversation.visitor;
    if (message.kind === 'agent') return message.draftBy || t.agent;
    return message.kind === 'auto' ? t.auto : message.user;
  };
  const row = (message) => ({
    id: message.id,
    text: message.text,
    own: message.kind !== 'visitor',
    author: <span className="cs-author">
      <span className="cs-ellipsis">{author(message)}</span>
      <time className="cs-note" dateTime={new Date(message.at).toISOString()}>{formatTime(message.at)}</time>
    </span>,
    actions: t.states[message.state] || message.draftBy ? (
      <span className="cs-delivery" data-state={message.state}>
        {message.kind === 'agent' ? t.byAgent : message.draftBy ? text.draft.by(message.draftBy) : null}
        {t.states[message.state]}
        {t.states[message.state] && message.state !== 'pending' && (mine || me.supervise) ? <Button size="sm" variant="quiet" disabled={busy} onClick={() => resend(message)}>{t.resend}</Button> : null}
      </span>
    ) : null,
  });

  const waiting = conversation.state === 'waiting';
  const canTake = conversation.state === 'active' && !mine && me.supervise;
  const canPass = waiting || mine || canTake;
  const canReopen = conversation.state === 'closed' && conversation.reachable;
  const canTask = me.tasks && (mine || me.supervise || conversation.state === 'closed' && conversation.userId === me.id);
  return (
    <>
      <DetailHeader title={conversation.visitor} text={text} onBack={onBack} note={conversation.queue ? <span className="cs-note cs-ellipsis">{conversation.queue}</span> : null}>
        {canPass ? <Button variant="quiet" icon="repeat" disabled={busy} onClick={() => setDialog('transfer')}>{t.transfer}</Button> : null}
        <DropdownMenu label={t.more} variant="quiet" align="right">
          <MenuItem icon="contact-round" onClick={() => setDialog('visitor')}>{t.visitor}</MenuItem>
          {canTask ? <MenuItem icon="list-checks" disabled={busy} onClick={() => setDialog('task')}>{t.task}</MenuItem> : null}
          {canReply && data.agent?.answers ? <MenuItem icon="bot" disabled={busy} onClick={() => answerer(true)}>{t.giveToAgent(data.agent.name)}</MenuItem> : null}
          {me.aiAssist ? <MenuItem icon="file-plus" disabled={busy} onClick={() => setDialog('knowledge')}>{text.knowledge.capture}</MenuItem> : null}
          {canPass ? <MenuItem icon="circle-check" disabled={busy} onClick={close}>{t.close}</MenuItem> : null}
        </DropdownMenu>
      </DetailHeader>
      {failure ? <Notice tone="error">{failure} <Button variant="quiet" onClick={load}>{text.retry}</Button></Notice> : null}
      {data.tasks.length > 0 ? (
        <div className="cs-tasks" aria-label={t.tasks}>
          {data.tasks.map((task) => (
            <Button key={task.cardId} size="sm" variant="quiet" icon={task.done ? 'circle-check' : 'list-checks'} disabled={!task.mine || !me.tasks}
              title={[task.project, task.done ? t.taskDone : t.taskOpen].filter(Boolean).join(' · ')}
              onClick={() => openApp('todo:task', { projectId: task.projectId, cardId: task.cardId })}>
              <span className="cs-task-name">{task.title}</span>
            </Button>
          ))}
        </div>
      ) : null}
      <div className="cs-scroll cs-thread" ref={scroll} data-guide="thread" onScroll={(event) => {
        const box = event.currentTarget;
        anchor.current.bottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
      }}>
        {data.more ? <div className="cs-more"><Button size="sm" variant="quiet" disabled={busy} onClick={earlier}>{t.earlier}</Button></div> : null}
        {segments(data.messages).map((group) => (group.event ? (
          <p key={group.id} className="cs-event">{formatTime(group.event.at)}　{text.events[group.event.event.type]?.(group.event.event) ?? group.event.event.type}</p>
        ) : <MessageThread key={group.id} label={t.messages} items={group.messages.map(row)} />))}
      </div>
      <div className="cs-reply" data-guide="reply">
        {canReply && suggestion ? (
          <DraftCard draft={suggestion} text={text} busy={busy} onUse={useSuggestion} onAgain={() => assist(suggestion.action)}
            onDiscard={() => setSuggestion(null)} onOpenItem={(itemId) => setOpened({ id: itemId })} />
        ) : canReply && written ? (
          <DraftCard draft={written} text={text} busy={busy} onUse={takeWritten} onAgain={write} onDiscard={discard} onOpenItem={(itemId) => setOpened({ id: itemId })}
            onAnswer={() => setOpened({ question: written.question || lastQuestion, gapId: written.id })} />
        ) : null}
        {canReply ? (
          <MessageComposer label={t.reply} value={draft} onValueChange={setDraft} onSend={send} busy={busy} error={error || reply?.sendError}
            sendIcon="send" sendOnEnter={!modifierSend}
            attachments={<ReplyTools text={text} onInsert={insert} onLookup={() => setDialog('lookup')} onKnowledge={() => setDialog('knowledge')}
              onAssist={me.aiAssist ? assist : undefined} busy={busy || suggestion?.state === 'working'} hasText={!!draft.trim()}
              agent={data.agent} writing={writing} onWrite={write} />}
            tools={
              <div className="cs-send-options">
                <DropdownMenu variant="quiet" size="sm" label={modifierSend ? t.modifierSend : t.enterSend} aria-label={t.shortcut}>
                  <MenuItem aria-current={!modifierSend} onClick={() => onShortcut(false)}>{t.enterSend}</MenuItem>
                  <MenuItem aria-current={modifierSend} onClick={() => onShortcut(true)}>{t.modifierSend}</MenuItem>
                </DropdownMenu>
                {draft.length >= replyLimit - 200 ? <span className="cs-note">{draft.length} / {replyLimit}</span> : null}
              </div>
            }
            labels={{ send: t.send, sending: t.sending, stop: t.stop }}
            inputProps={{ ref: editor, className: 'cs-reply-input', placeholder: t.placeholder, maxLength: replyLimit, onKeyDown }} />
        ) : (
          <>
            {error ? <Notice tone="error">{error}</Notice> : null}
            {mine && conversation.agent && conversation.reachable ? (
              <div className="cs-serving" role="status">
                <Icon name="bot" /><Text className="cs-serving-text">{t.agentServing(data.agent?.name || t.agent)}</Text>
                <Button variant="primary" disabled={busy} onClick={() => answerer(false)}>{t.takeMyself}</Button>
              </div>
            ) : (
              <div className="cs-serving">
                <Text tone="muted" className="cs-serving-text">
                  {!conversation.reachable ? t.unreachable : waiting ? t.waitingHint : conversation.state === 'choosing' ? text.desk.choosing
                    : conversation.state === 'closed' ? `${text.records.by[conversation.closedBy] ?? text.records.by.staff} · ${formatTime(conversation.closedAt)}` : t.otherHint(conversation.user)}
                </Text>
                {waiting || canTake ? <Button variant="primary" disabled={busy} onClick={claim}>{waiting ? t.claim : t.takeOver}</Button> : null}
                {canReopen ? <Button variant="primary" disabled={busy} onClick={() => act('reopen', {})}>{t.reopen}</Button> : null}
              </div>
            )}
          </>
        )}
      </div>
      {canReply && dialog === 'lookup' ? <LookupDrawer question={lastQuestion.slice(0, 500)} text={text} platformName={platformName} onClose={() => setDialog('')} onOpenItem={(itemId) => { setDialog(''); setOpened({ id: itemId }); }}
        onInsert={(value) => { if (insert(value)) setDialog(''); }} /> : null}
      {dialog === 'knowledge' ? <ConversationKnowledgeDrawer conversationId={id} messages={data.messages} text={text} platformName={platformName}
        onClose={() => setDialog('')} onGenerated={(item) => { setDialog(''); setOpened({ prefill: item }); }} /> : null}
      {opened ? <ItemDrawer id={opened.id} question={opened.question} gapId={opened.gapId} prefill={opened.prefill} text={text} platformName={platformName} onClose={() => setOpened(null)} onSaved={() => setOpened(null)} /> : null}
      <TransferDialog open={dialog === 'transfer'} text={text} conversation={conversation} platformName={platformName} onClose={() => setDialog('')}
        onDone={() => { setDialog(''); toast(text.transfer.done); void load(); onChanged(); }} />
      <TaskDialog open={dialog === 'task'} text={text} conversation={conversation} messages={data.messages} platformName={platformName} onClose={() => setDialog('')}
        onDone={() => { setDialog(''); toast(text.task.done); void load(); }} />
      <VisitorDrawer open={dialog === 'visitor'} text={text} me={me} conversation={conversation} earlier={data.earlier} platformName={platformName}
        onClose={() => setDialog('')} onChanged={() => { void load(); onChanged(); }} onOpen={(next) => { setDialog(''); onOpen(next); }}
        onDeleted={() => { onReply(id, null); setDialog(''); onChanged(); onOpen(''); }} />
    </>
  );
}

function VisitorDrawer({ open, text, me, conversation, earlier, platformName, onClose, onChanged, onOpen, onDeleted }) {
  const t = text.visitor;
  const [remark, setRemark] = useState(conversation.remark);
  const [error, setError] = useState('');
  const [busy, run] = useAction(setError);
  useEffect(() => {
    if (!open) return;
    setRemark(conversation.remark);
    setError('');
    // 打开时读取一次，编辑期间不被刷新覆盖。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const save = () => run(async () => {
    setError('');
    await support('PUT', `visitors/${conversation.visitorId}`, { body: { remark: remark.trim() } });
    toast(text.saved);
    onChanged();
  });
  const download = () => run(async () => {
    setError('');
    const { visitor, conversations } = await support('GET', `visitors/${conversation.visitorId}/export`);
    const name = `${t.exportName}-${conversation.visitorId.slice(0, 8)}.json`;
    const saved = await saveFile(name, JSON.stringify({ visitor, conversations }, null, 2));
    toast(t.exported(saved?.path || saved?.name || name));
  });
  const remove = () => run(async () => {
    setError('');
    if (!(await confirm({ title: t.removeTitle(conversation.visitor), message: t.removeMessage, okText: t.remove, danger: true }))) return;
    await support('DELETE', `visitors/${conversation.visitorId}`);
    toast(t.removed);
    onDeleted();
  });
  return (
    <Drawer open={open} title={t.title} size="sm" busy={busy} titlebarPlatform={platformName} onCancel={onClose}
      footer={me.data ? <><Button variant="danger" disabled={busy} onClick={remove}>{t.remove}</Button><Button disabled={busy} onClick={download}>{t.export}</Button></> : undefined}>
      <Stack gap="lg">
        {error ? <Notice tone="error">{error}</Notice> : null}
        <form onSubmit={(event) => { event.preventDefault(); save(); }}>
          <Field label={t.remark} tip={t.remarkTip}>
            <span className="cs-inline">
              <Input value={remark} maxLength={40} placeholder={conversation.name} disabled={busy} onChange={(event) => setRemark(event.target.value)} />
              <Button type="submit" variant="primary" disabled={busy || remark.trim() === conversation.remark}>{text.save}</Button>
            </span>
          </Field>
        </form>
        <PropertySheet>
          <Property label={t.entry}>{conversation.entry || '—'}</Property>
          <Property label={t.queue}>{conversation.queue || '—'}</Property>
          <Property label={t.owner}>{conversation.user || '—'}</Property>
          <Property label={t.since}>{formatTime(conversation.createdAt)}</Property>
        </PropertySheet>
        <section>
          <h3 className="cs-subtitle">{t.earlier}</h3>
          {earlier.length === 0 ? <Text tone="muted" size="sm">{t.noEarlier}</Text> : (
            <List>
              {earlier.map((past) => <ListItem key={past.id} title={past.last || '—'} subtitle={[formatTime(past.closedAt), past.queue].filter(Boolean).join(' · ')} trailing={<Icon name="chevron-right" />} onSelect={() => onOpen(past.id)} />)}
            </List>
          )}
        </section>
      </Stack>
    </Drawer>
  );
}

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Button, DropdownMenu, EmptyState, Icon, IconButton, List, ListItem, MenuItem, MessageComposer, MessageThread, Popover, Property, PropertySheet, Drawer, Field, Input, Notice, Stack, Text,
} from '@xyzos/desk-ui';
import { confirm, openApp, requestId, saveFile, support, toast } from './bridge.js';
import { errorText, formatTime } from './format.js';
import { useAction } from './hooks.js';
import { TaskDialog, TransferDialog } from './dialogs.jsx';
import { DraftCard } from './draft.jsx';
import { ItemDrawer, LookupDrawer } from './knowledge.jsx';
import { DetailHeader } from './shared.jsx';

const emoji = ['😊', '🙂', '😄', '😉', '😅', '🥹', '👍', '👌', '🙏', '🤝', '👋', '👏', '❤️', '🌹', '🎉', '✨', '✅', '💡'];

function ReplyTools({ editor, labels, onChange }) {
  const trigger = useRef(null);
  const [open, setOpen] = useState(false);
  const insert = (value) => {
    const input = editor.current;
    if (!input || input.readOnly) return;
    const { selectionStart, selectionEnd } = input;
    const next = input.value.slice(0, selectionStart) + value + input.value.slice(selectionEnd);
    if (next.length > input.maxLength) {
      toast(labels.tooLong, 'error');
      return;
    }
    onChange(next);
    requestAnimationFrame(() => {
      if (editor.current !== input) return;
      input.focus();
      const cursor = selectionStart + value.length;
      input.setSelectionRange(cursor, cursor);
    });
  };
  return (
    <>
      <Button ref={trigger} variant="quiet" className="cs-emoji" aria-label={labels.emoji} title={labels.emoji}
        aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>😊</Button>
      <Popover open={open} anchor={trigger} aria-label={labels.emoji} initialFocus="first" onClose={() => setOpen(false)} className="cs-emoji-menu">
        {emoji.map((item) => <MenuItem key={item} onClick={() => insert(item)}>{item}</MenuItem>)}
      </Popover>
      <DropdownMenu variant="quiet" icon="messages-square" label={labels.quick}>
        {labels.phrases.map((phrase) => <MenuItem className="cs-phrase" key={phrase} onClick={() => insert(phrase)}>{phrase}</MenuItem>)}
      </DropdownMenu>
    </>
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

export function Chat({ id, item, text, me, platformName, onBack, onChanged, onOpen, settingsRevision }) {
  const t = text.chat;
  const [data, setData] = useState(null);
  const [failure, setFailure] = useState('');
  const [drafts, setDrafts] = useState({});
  const editor = useRef(null);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState('');
  const [busy, run] = useAction(setError);
  const [opened, setOpened] = useState(null);
  // 已经放进回复框的草稿，发送时一起告诉系统采用了哪一份。
  const [taken, setTaken] = useState({});
  const outgoing = useRef({});
  const scroll = useRef(null);
  const anchor = useRef({ bottom: true, height: 0 });
  const wanted = useRef(id);
  wanted.current = id;

  const load = useCallback(async () => {
    try {
      const next = await support('GET', `conversations/${id}`);
      if (wanted.current !== id) return;
      setFailure('');
      setData((current) => {
        if (current?.conversation.id !== id) return next;
        // 已经翻出来的更早消息留着。
        const first = next.messages[0]?.seq ?? 0;
        const earlier = current.messages.filter((message) => message.seq < first);
        return { ...next, messages: [...earlier, ...next.messages], more: earlier.length ? current.more : next.more };
      });
    } catch (reason) {
      if (wanted.current === id) setFailure(errorText(reason));
    }
  }, [id]);

  useEffect(() => {
    setData(null);
    setFailure('');
    setError('');
    setDialog('');
    setOpened(null);
    anchor.current = { bottom: true, height: 0 };
  }, [id]);

  useEffect(() => {
    void load();
  }, [load, settingsRevision]);

  // 列表每几秒刷新一次：有新消息、会话有变化或还有消息没送出时，重新读取对话。
  const shown = data?.conversation;
  const sending = data?.messages.some((message) => message.state === 'pending') ?? false;
  useEffect(() => {
    if (shown && (sending || item?.revision !== shown.revision || item.seq !== shown.seq)) void load();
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

  if (failure && !data) {
    return (
      <div className="cs-pad"><Stack gap="sm" align="start"><Notice tone="error">{failure}</Notice><Button size="sm" onClick={load}>{text.retry}</Button></Stack></div>
    );
  }
  if (!data) return <EmptyState role="status">{text.loading}</EmptyState>;

  const conversation = shown;
  const draft = drafts[id] ?? '';
  const setDraft = (value) => setDrafts((current) => ({ ...current, [id]: value }));
  const act = (action, body, done) => run(async () => {
    setError('');
    try {
      await support('POST', `conversations/${id}/${action}`, { body: { revision: conversation.revision, ...body } });
      done?.();
    } finally {
      await load();
      onChanged();
    }
  });
  const send = (value) => {
    // 同一段文字重试时用同一个编号，不会发出两次。
    if (outgoing.current.text !== value || outgoing.current.id !== id) outgoing.current = { id, text: value, clientId: requestId() };
    anchor.current.bottom = true;
    void act('messages', { clientId: outgoing.current.clientId, text: value, draftId: taken[id] ?? '' }, () => {
      outgoing.current = {};
      setDraft('');
      setTaken((current) => ({ ...current, [id]: undefined }));
    });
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
  const answerer = (agent) => act('agent', { agent }, () => toast(agent ? t.handedToAgent(data.agent.name) : t.handedToMe));
  const written = data.draft && data.draft.id !== taken[id] ? data.draft : null;
  const takeWritten = async () => {
    if (draft.trim() && !(await confirm({ title: text.draft.replaceTitle, message: text.draft.replaceMessage, okText: text.draft.replace }))) return;
    setDraft(written.text);
    setTaken((current) => ({ ...current, [id]: written.id }));
  };
  const write = () => act('drafts', {}, () => setTaken((current) => ({ ...current, [id]: undefined })));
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

  const row = (message) => ({
    id: message.id,
    text: message.text,
    own: message.kind !== 'visitor',
    author: message.kind === 'visitor' ? conversation.visitor : message.kind === 'auto' ? t.auto : message.kind === 'agent' ? message.draftBy || t.agent : message.user,
    time: formatTime(message.at),
    dateTime: new Date(message.at).toISOString(),
    actions: t.states[message.state] || message.draftBy ? (
      <span className="cs-delivery" data-state={message.state}>
        {message.kind === 'agent' ? t.byAgent : message.draftBy ? text.draft.by(message.draftBy) : null}
        {t.states[message.state]}
        {t.states[message.state] && message.state !== 'pending' && (mine || me.supervise) ? <Button size="sm" variant="quiet" disabled={busy} onClick={() => resend(message)}>{t.resend}</Button> : null}
      </span>
    ) : null,
  });

  const open = conversation.state === 'active' || conversation.state === 'waiting';
  const canPass = conversation.state === 'waiting' || mine || (me.supervise && conversation.state === 'active');
  const canTask = me.tasks && (mine || me.supervise || conversation.state === 'closed' && conversation.userId === me.id);
  return (
    <>
      <DetailHeader title={conversation.visitor} text={text} onBack={onBack} note={conversation.queue ? <span className="cs-note">{conversation.queue}</span> : null}>
        {canPass ? <IconButton icon="repeat" label={t.transfer} disabled={busy} onClick={() => setDialog('transfer')} /> : null}
        {canTask ? <IconButton icon="list-checks" label={t.task} disabled={busy} onClick={() => setDialog('task')} /> : null}
        <IconButton icon="contact-round" label={t.visitor} onClick={() => setDialog('visitor')} />
        {open && (mine || me.supervise || conversation.state === 'waiting') ? <Button disabled={busy} onClick={close}>{t.close}</Button> : null}
        {conversation.state === 'waiting' ? <Button variant="primary" disabled={busy} onClick={claim}>{t.claim}</Button> : null}
        {conversation.state === 'active' && !mine && me.supervise ? <Button variant="primary" disabled={busy} onClick={claim}>{t.takeOver}</Button> : null}
        {conversation.state === 'closed' && conversation.reachable ? <Button variant="primary" disabled={busy} onClick={() => act('reopen', {})}>{t.reopen}</Button> : null}
      </DetailHeader>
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
        {mine && conversation.agent ? (
          <div className="cs-serving" role="status">
            <Icon name="bot" /><Text size="sm" className="cs-serving-text">{t.agentServing(data.agent?.name || t.agent)}</Text>
            <Button size="sm" disabled={busy} onClick={() => answerer(false)}>{t.takeMyself}</Button>
          </div>
        ) : null}
        {mine && conversation.reachable && written ? (
          <DraftCard draft={written} text={text} busy={busy} onUse={takeWritten} onAgain={write} onDiscard={discard} onOpenItem={(itemId) => setOpened({ id: itemId })}
            onAnswer={() => setOpened({ question: written.question || lastQuestion, gapId: written.id })} />
        ) : null}
        {mine && conversation.reachable ? (
          <MessageComposer key={id} label={t.reply} value={draft} onValueChange={setDraft} onSend={send} busy={busy} error={error || undefined}
            sendIcon="send"
            tools={<>
              <ReplyTools editor={editor} labels={t} onChange={setDraft} />
              <IconButton variant="quiet" icon="book-open" label={text.knowledge.lookup} disabled={busy} onClick={() => setDialog('lookup')} />
              {data.agent && !conversation.agent ? <IconButton variant="quiet" icon="sparkles" label={text.draft.writeBy(data.agent.name)} disabled={busy || writing} onClick={write} /> : null}
              {data.agent?.answers && !conversation.agent ? <IconButton variant="quiet" icon="bot" label={t.giveToAgent(data.agent.name)} disabled={busy} onClick={() => answerer(true)} /> : null}
            </>}
            labels={{ send: t.send, sending: t.sending, stop: t.stop }}
            inputProps={{ ref: editor, className: 'cs-reply-input', placeholder: t.placeholder, maxLength: 2000 }} />
        ) : (
          <>
            {error ? <Notice tone="error">{error}</Notice> : null}
            <Text tone="muted" size="sm" className="cs-reply-hint">
              {!conversation.reachable ? t.unreachable : conversation.state === 'waiting' ? t.waitingHint : conversation.state === 'choosing' ? text.desk.choosing
                : conversation.state === 'closed' ? `${text.records.by[conversation.closedBy] ?? text.records.by.staff} · ${formatTime(conversation.closedAt)}` : t.otherHint(conversation.user)}
            </Text>
          </>
        )}
      </div>
      {dialog === 'lookup' ? <LookupDrawer question={lastQuestion.slice(0, 500)} text={text} platformName={platformName} onClose={() => setDialog('')} onOpenItem={(itemId) => { setDialog(''); setOpened({ id: itemId }); }}
        onInsert={(value) => { setDialog(''); setDraft([draft.trimEnd(), value].filter(Boolean).join('\n').slice(0, 2000)); }} /> : null}
      {opened ? <ItemDrawer id={opened.id} question={opened.question} gapId={opened.gapId} text={text} platformName={platformName} onClose={() => setOpened(null)} onSaved={() => setOpened(null)} /> : null}
      <TransferDialog open={dialog === 'transfer'} text={text} conversation={conversation} platformName={platformName} onClose={() => setDialog('')}
        onDone={() => { setDialog(''); toast(text.transfer.done); void load(); onChanged(); }} />
      <TaskDialog open={dialog === 'task'} text={text} conversation={conversation} messages={data.messages} platformName={platformName} onClose={() => setDialog('')}
        onDone={() => { setDialog(''); toast(text.task.done); void load(); }} />
      <VisitorDrawer open={dialog === 'visitor'} text={text} me={me} conversation={conversation} earlier={data.earlier} platformName={platformName}
        onClose={() => setDialog('')} onChanged={() => { void load(); onChanged(); }} onOpen={(next) => { setDialog(''); onOpen(next); }}
        onDeleted={() => { setDialog(''); onChanged(); onOpen(''); }} />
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
              <Button type="submit" disabled={busy || remark.trim() === conversation.remark}>{text.save}</Button>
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

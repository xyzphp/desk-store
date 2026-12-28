import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  Badge, Button, Checkbox, DatePicker, Drawer, EmptyState, Field, IconButton, Input, List, ListGroup, ListItem, Modal, Notice, SearchField, SegmentedControl, Select, SettingsRow, Sidebar, SplitLayout, Stack, Switch, Tag, TagInput, Text, Textarea,
} from '@xyzos/desk-ui';
import { confirm, support, toast } from './bridge.js';
import { errorText, formatTime } from './format.js';
import { useAction, useLoad } from './hooks.js';
import { DetailHeader, EmptyWithActions, LoadState } from './shared.jsx';

const limits = { qa: 5000, article: 50_000 };
const messageLimit = 30;
const selectionLimit = 8000;
export const KnowledgeAIContext = createContext(false);
const fileLimit = 200 * 1024;
const day = 86_400_000;

/** 失效日期按本地日期的结束时刻保存。 */
const dateOf = (ms) => {
  if (!ms) return '';
  const at = new Date(ms);
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
};
const endOf = (value) => (value ? new Date(`${value}T00:00:00`).getTime() + day - 1 : 0);

const baseIcon = (base) => (base.personal ? 'user-round' : 'book-open');

/** 知识库：左边选知识库，右边是内容；「没答上的问题」也在这里处理。 */
export function Knowledge({ text, view, update, platformName }) {
  const t = text.knowledge;
  const state = useLoad(() => support('GET', 'knowledge'), 'knowledge', 30_000);
  const [creating, setCreating] = useState(false);
  const bases = state.data?.bases ?? [];
  const open = useCallback((knowledge) => update({ knowledge }), [update]);
  const { canManage = false, gaps = 0 } = state.data ?? {};
  const base = bases.find((item) => item.id === view.knowledge);
  const row = (item) => (
    <ListItem key={item.id} icon={baseIcon(item)} title={item.name} selected={item.id === view.knowledge} onSelect={() => open(item.id)}
      subtitle={[t.itemCount(item.items), item.expired ? t.expiredCount(item.expired) : ''].filter(Boolean).join(' · ')}
      trailing={item.scope === 'visitor' ? <Tag tone="success">{t.scopeShort.visitor}</Tag> : null} />
  );
  const global = bases.filter((item) => !item.personal);
  const personal = bases.filter((item) => item.personal);
  const detail = view.knowledge === 'gaps' || base;
  return (
    <SplitLayout className="cs-layout" data-detail={detail ? 'true' : 'false'} sidebar={
      <Sidebar className="cs-sidebar" data-guide="knowledge-list" aria-label={t.label}
        title={t.label}
        actions={<IconButton variant="quiet" icon="plus" label={t.add} disabled={!state.data} onClick={() => setCreating(true)} />}>
        <div className="cs-list">
          {!state.data ? <LoadState state={state} text={text} /> : (
            <List aria-label={t.label}>
              <ListItem icon="help-circle" title={t.gaps} selected={view.knowledge === 'gaps'} onSelect={() => open('gaps')} trailing={gaps ? <Badge value={gaps} tone="danger" label={t.gapCount(gaps)} /> : null} />
              {global.length > 0 ? <ListGroup title={t.global}>{global.map(row)}</ListGroup> : null}
              {personal.length > 0 ? <ListGroup title={t.personal}>{personal.map(row)}</ListGroup> : null}
            </List>
          )}
          {state.data && bases.length === 0 ? <EmptyWithActions actions={<Button size="sm" onClick={() => setCreating(true)}>{t.add}</Button>}>{canManage ? t.empty : t.emptyPersonal}</EmptyWithActions> : null}
        </div>
      </Sidebar>
    }>
      <section className="cs-detail" data-guide="knowledge-content" aria-label={t.content}>
        {view.knowledge === 'gaps' ? <Gaps text={text} bases={bases} platformName={platformName} onBack={() => open('')} onChanged={state.reload} onOpenConversation={(conversation) => update({ section: 'desk', conversation })} />
          : base ? <Base key={base.id} base={base} text={text} platformName={platformName} onBack={() => open('')} onChanged={state.reload} />
            : <EmptyState>{t.choose}</EmptyState>}
      </section>
      {creating ? <BaseDialog text={text} canManage={canManage} platformName={platformName} onClose={() => setCreating(false)}
        onSaved={(id) => { setCreating(false); void state.reload().then(() => open(id)); }} /> : null}
    </SplitLayout>
  );
}

function BaseDialog({ base, text, canManage, platformName, onClose, onSaved, onDeleted }) {
  const t = text.knowledge;
  const [form, setForm] = useState({ name: base?.name ?? '', description: base?.description ?? '', scope: base?.scope ?? 'internal', personal: base ? base.personal : !canManage });
  const [error, setError] = useState('');
  const [busy, run] = useAction(setError);
  const set = (patch) => setForm((current) => ({ ...current, ...patch }));
  const save = () => run(async () => {
    setError('');
    if (base && base.scope === 'internal' && form.scope === 'visitor' && !(await confirm({ title: t.openTitle(base.name), message: t.openMessage, okText: t.openOk }))) return;
    const { id } = await support(base ? 'PUT' : 'POST', base ? `knowledge/${base.id}` : 'knowledge', { body: { ...form, name: form.name.trim(), description: form.description.trim(), revision: base?.revision ?? 0 } });
    toast(base ? text.saved : t.created);
    onSaved(id);
  });
  const remove = () => run(async () => {
    setError('');
    if (!(await confirm({ title: t.removeTitle(base.name), message: t.removeMessage(base.items), okText: text.delete, danger: true }))) return;
    await support('DELETE', `knowledge/${base.id}`);
    toast(t.removed);
    onDeleted();
  });
  return (
    <Modal open size="sm" title={base ? t.settings : t.add} busy={busy} closeOnBackdrop={false} titlebarPlatform={platformName} onCancel={onClose}
      footer={<>
        {base ? <Button variant="danger" disabled={busy} onClick={remove}>{text.delete}</Button> : null}
        <Button disabled={busy} onClick={onClose}>{text.cancel}</Button>
        <Button variant="primary" loading={busy} disabled={!form.name.trim()} onClick={save}>{text.save}</Button>
      </>}>
      <Stack gap="md">
        {error ? <Notice tone="error">{error}</Notice> : null}
        {!base && canManage ? (
          <Field label={t.owner} tip={t.ownerTip}>
            <SegmentedControl aria-label={t.owner} value={form.personal ? 'personal' : 'global'} disabled={busy} onChange={(value) => set({ personal: value === 'personal' })}
              options={[{ value: 'global', label: t.global }, { value: 'personal', label: t.personal }]} />
          </Field>
        ) : null}
        <Field label={t.name} required><Input value={form.name} maxLength={40} disabled={busy} onChange={(event) => set({ name: event.target.value })} /></Field>
        <Field label={t.description}><Textarea rows={2} maxLength={200} value={form.description} disabled={busy} onChange={(event) => set({ description: event.target.value })} /></Field>
        <Field label={t.scope} tip={t.scopeTip} hint={t.scopeHints[form.scope]}>
          <SegmentedControl aria-label={t.scope} value={form.scope} disabled={busy} onChange={(scope) => set({ scope })}
            options={[{ value: 'internal', label: t.scopes.internal }, { value: 'visitor', label: t.scopes.visitor }]} />
        </Field>
      </Stack>
    </Modal>
  );
}

function Base({ base, text, platformName, onBack, onChanged }) {
  const t = text.knowledge;
  const [query, setQuery] = useState('');
  const [list, setList] = useState({ items: null, next: '', error: '', now: 0 });
  const [open, setOpen] = useState(null);
  const [dialog, setDialog] = useState('');
  const [importing, setImporting] = useState('');
  const [busy, run] = useAction(useCallback((message) => setList((current) => ({ ...current, error: message })), []));
  const sequence = useRef(0);
  const picker = useRef(null);
  const read = useCallback((cursor) => run(async () => {
    const current = ++sequence.current;
    const result = await support('GET', `knowledge/${base.id}/items`, { query: { ...(query.trim() ? { q: query.trim() } : {}), ...(cursor ? { cursor } : {}) } });
    if (current !== sequence.current) return;
    setList((before) => ({ items: cursor ? [...(before.items ?? []), ...result.items] : result.items, next: result.next, now: result.now, error: '' }));
  }), [base.id, query, run]);
  useEffect(() => {
    const timer = setTimeout(() => void read(''), query ? 300 : 0);
    return () => clearTimeout(timer);
  }, [read, query]);
  const changed = () => { void read(''); void onChanged(); };
  // 每个文件存成一篇文章，按标题自动分段查找。
  const upload = async (files) => {
    const failed = [];
    let done = 0;
    for (const file of files) {
      setImporting(t.importing(done + failed.length + 1, files.length));
      try {
        if (file.size > fileLimit) throw new Error(t.fileTooLarge);
        const body = (await file.text()).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g, '').trim();
        const title = (/^#\s+(.+)$/m.exec(body)?.[1] ?? file.name.replace(/\.[^.]+$/, '')).trim().slice(0, 200);
        await support('POST', `knowledge/${base.id}/items`, { body: { kind: 'article', title, aliases: [], body, enabled: true, expiresAt: 0 } });
        done += 1;
      } catch (reason) {
        failed.push(`${file.name}：${errorText(reason)}`);
      }
    }
    setImporting('');
    if (done) toast(t.imported(done));
    if (failed.length) toast(failed.slice(0, 3).join('\n'), 'error');
    changed();
  };
  return (
    <>
      <DetailHeader title={base.name} tip={base.description || undefined} text={text} onBack={onBack} note={<Tag tone={base.scope === 'visitor' ? 'success' : 'muted'}>{t.scopes[base.scope]}</Tag>}>
        {base.editable ? <IconButton variant="quiet" icon="settings-2" label={t.settings} onClick={() => setDialog('settings')} /> : null}
        <Button onClick={() => setDialog('test')}>{t.test}</Button>
        {base.editable ? (
          <>
            <Button loading={!!importing} onClick={() => picker.current?.click()}>{importing || t.upload}</Button>
            <Button variant="primary" onClick={() => setOpen({})}>{t.addItem}</Button>
          </>
        ) : null}
      </DetailHeader>
      <input ref={picker} type="file" hidden multiple accept=".md,.markdown,.txt,text/plain,text/markdown" aria-label={t.upload}
        onChange={(event) => { const files = [...event.target.files].slice(0, 50); event.target.value = ''; if (files.length) void upload(files); }} />
      <div className="cs-tools">
        <SearchField label={t.search} placeholder={t.search} value={query} maxLength={60} onChange={(event) => setQuery(event.target.value)} />
      </div>
      <div className="cs-scroll cs-pad cs-pad-tight">
        {base.scope === 'visitor' && !base.personal && base.queues.length === 0 ? <Notice tone="warning">{t.unbound}</Notice> : null}
        {!list.items ? <LoadState state={{ data: null, error: list.error, reload: () => read('') }} text={text} />
          : list.items.length === 0 ? <EmptyWithActions actions={!query && base.editable ? <Button size="sm" onClick={() => setOpen({})}>{t.addItem}</Button> : undefined}>{query ? t.noMatch : t.noItems}</EmptyWithActions> : (
            <List>
              {list.items.map((item) => (
                <ListItem key={item.id} icon={item.kind === 'qa' ? 'message-circle' : 'file-text'} title={item.title} subtitle={item.body} onSelect={() => setOpen({ id: item.id })}
                  trailing={!item.enabled ? <Tag tone="muted">{t.disabled}</Tag> : item.expiresAt && item.expiresAt <= list.now ? <Tag tone="warning">{t.expired}</Tag> : null} />
              ))}
            </List>
          )}
        {list.next ? <div className="cs-more"><Button size="sm" variant="quiet" disabled={busy} onClick={() => read(list.next)}>{t.more}</Button></div> : null}
      </div>
      {open ? <ItemDrawer id={open.id} baseId={base.id} text={text} platformName={platformName} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); changed(); }} /> : null}
      {dialog === 'test' ? <TestDrawer base={base} text={text} platformName={platformName} onClose={() => setDialog('')} onOpenItem={(id) => { setDialog(''); setOpen({ id }); }} /> : null}
      {dialog === 'settings' ? <BaseDialog base={base} text={text} platformName={platformName} onClose={() => setDialog('')} onSaved={() => { setDialog(''); void onChanged(); }}
        onDeleted={() => { setDialog(''); onBack(); void onChanged(); }} /> : null}
    </>
  );
}

/**
 * 查看或编辑一条内容。没有编辑权限时只读，可以反馈问题。
 * 新建时用 question、gapId 预填；没有指定知识库时让用户选择。
 */
export function ItemDrawer({ id, ...rest }) {
  const state = useLoad(() => (id ? support('GET', `items/${id}`) : support('GET', 'knowledge')), id ?? 'new');
  const { text, platformName, onClose } = rest;
  if (!state.data) return <Drawer open size="md" title={text.knowledge.content} titlebarPlatform={platformName} onCancel={onClose}><LoadState state={state} text={text} /></Drawer>;
  return <ItemForm {...rest} item={state.data.item} base={state.data.base} canManage={state.data.canManage} reload={state.reload}
    bases={state.data.bases?.filter((base) => base.editable) ?? []} />;
}

function ItemForm({ item, base, bases, baseId, canManage, reload, question = '', answer = '', gapId = '', prefill, text, platformName, onClose, onSaved }) {
  const t = text.knowledge;
  const supportsAI = useContext(KnowledgeAIContext);
  const [creating, setCreating] = useState(false);
  const [target, setTarget] = useState(() => {
    if (prefill) return '';
    return baseId ?? bases.find((each) => each.scope === 'visitor')?.id ?? bases[0]?.id ?? '';
  });
  const destination = base ?? bases.find((each) => each.id === target);
  const initial = prefill ?? {};
  const [form, setForm] = useState({
    kind: item?.kind ?? initial.kind ?? 'qa',
    title: item?.title ?? initial.title ?? question.replace(/\s+/g, ' ').slice(0, 200),
    aliases: item?.aliases ?? initial.aliases ?? [],
    body: item?.body ?? initial.body ?? answer,
    enabled: item?.enabled ?? true,
    expires: dateOf(item?.expiresAt),
  });
  const [suggestion, setSuggestion] = useState(null);
  const [note, setNote] = useState(null);
  const [error, setError] = useState('');
  const [saving, run] = useAction(setError);
  const [polishing, runPolish] = useAction(setError);
  const busy = saving || polishing;
  const set = (patch) => {
    setSuggestion(null);
    setForm((current) => ({ ...current, ...patch }));
  };
  const editable = item ? base.editable : true;
  const qa = form.kind === 'qa';
  const complete = !!(form.title.trim() && form.body.trim() && destination);
  const polish = () => runPolish(async () => {
    setError('');
    const allowInternal = destination.scope === 'internal';
    if (allowInternal && !(await confirm({ title: t.internalTitle, message: t.internalMessage, okText: t.polish }))) return;
    const { item: result } = await support('POST', 'ai', {
      body: { action: 'polish', baseId: destination.id, allowInternal, kind: form.kind, title: form.title, aliases: qa ? form.aliases : [], body: form.body },
      timeoutMs: 130_000,
    });
    setSuggestion(result);
  });
  const applySuggestion = () => {
    if (!suggestion) return;
    setForm((current) => ({ ...current, title: suggestion.title, aliases: suggestion.aliases ?? [], body: suggestion.body }));
    setSuggestion(null);
  };
  const save = () => run(async () => {
    setError('');
    const body = { kind: form.kind, title: form.title.trim(), aliases: qa ? form.aliases : [], body: form.body.trim(), enabled: form.enabled, expiresAt: endOf(form.expires), revision: item?.revision ?? 0, gapId };
    await support(item ? 'PUT' : 'POST', item ? `items/${item.id}` : `knowledge/${target}/items`, { body });
    toast(item ? text.saved : t.added);
    onSaved();
  });
  const remove = () => run(async () => {
    setError('');
    if (!(await confirm({ title: t.removeItemTitle(item.title), message: t.removeItemMessage, okText: text.delete, danger: true }))) return;
    await support('DELETE', `items/${item.id}`);
    toast(t.itemRemoved);
    onSaved();
  });
  const report = () => run(async () => {
    setError('');
    await support('POST', `items/${item.id}/report`, { body: { note: note.trim() } });
    toast(t.reported);
    onClose();
  });
  const footer = editable ? (
    <>
      {item ? <Button variant="danger" disabled={busy} onClick={remove}>{text.delete}</Button> : null}
      <Button disabled={busy} onClick={onClose}>{text.cancel}</Button>
      <Button variant="primary" loading={saving} disabled={busy || !complete || !!suggestion} onClick={save}>{text.save}</Button>
    </>
  ) : note === null ? <Button onClick={() => setNote('')}>{t.report}</Button>
    : <><Button disabled={busy} onClick={() => setNote(null)}>{text.cancel}</Button><Button variant="primary" loading={busy} disabled={!note.trim()} onClick={report}>{t.sendReport}</Button></>;
  return (
    <Drawer open size="md" title={item ? (editable ? t.editItem : item.title) : t.addItem} busy={busy} closeOnBackdrop={!editable} titlebarPlatform={platformName} onCancel={onClose} footer={footer}>
      <Stack gap="md" className="cs-form">
        {error ? <Notice tone="error">{error}</Notice> : null}
        {prefill ? <Notice tone="info">{prefill.model ? t.aiDraftNotice : t.captureNotice}</Notice> : null}
        {!item && !baseId && bases.length === 0 ? (
          <Notice tone="warning">{t.noBase} <Button size="sm" onClick={() => setCreating(true)}>{t.add}</Button></Notice>
        ) : null}
        {!item && !baseId && bases.length > 0 ? (
          <Field label={t.saveTo} required>
            <Select value={target} disabled={busy} onChange={(event) => { setTarget(event.target.value); setSuggestion(null); }}>
              <option value="" disabled>{t.choose}</option>
              {bases.map((each) => <option key={each.id} value={each.id}>{`${each.name}（${each.personal ? t.personal : t.global}，${t.scopes[each.scope]}）`}</option>)}
            </Select>
          </Field>
        ) : null}
        {editable ? (
          <>
            <Field label={t.kind} tip={t.kindTip}>
              <SegmentedControl aria-label={t.kind} value={form.kind} disabled={busy} options={[{ value: 'qa', label: t.qa }, { value: 'article', label: t.article }]} onChange={(kind) => set({ kind })} />
            </Field>
            <Field label={qa ? t.question : t.title} required><Input value={form.title} maxLength={200} disabled={busy} onChange={(event) => set({ title: event.target.value })} /></Field>
            {qa ? (
              <Field label={t.aliases} tip={t.aliasesTip}>
                <TagInput aria-label={t.aliases} placeholder={t.aliasesPlaceholder} value={form.aliases} maxTags={20} disabled={busy} onValueChange={(aliases) => set({ aliases: aliases.map((alias) => alias.slice(0, 100)) })} />
              </Field>
            ) : null}
            <Field label={qa ? t.answer : t.body} tip={qa ? undefined : t.bodyTip} required>
              <Textarea rows={qa ? 8 : 16} maxLength={limits[form.kind]} value={form.body} disabled={busy} onChange={(event) => set({ body: event.target.value })} />
            </Field>
            {supportsAI && !suggestion ? (
              <div className="cs-ai-actions">
                <Button data-guide="knowledge-ai" variant="quiet" size="sm" icon="sparkles" loading={polishing} disabled={busy || !complete} onClick={polish}>{t.polish}</Button>
              </div>
            ) : null}
            {suggestion ? (
              <section className="cs-ai-preview" data-guide="knowledge-ai" aria-label={t.aiPreview}>
                <span className="cs-hit-head">
                  <Tag>{t.aiPreview}</Tag>
                  <Text tone="muted" size="sm">{t.aiModel(suggestion.model)}</Text>
                </span>
                <span className="cs-inline">
                  <Button size="sm" autoFocus onClick={applySuggestion}>{t.useAi}</Button>
                  <Button size="sm" variant="quiet" onClick={() => setSuggestion(null)}>{t.ignoreAi}</Button>
                </span>
                <Field label={qa ? t.question : t.title}><Text className="cs-passage">{suggestion.title}</Text></Field>
                {qa && suggestion.aliases?.length ? <Field label={t.aliases}><Text className="cs-passage">{suggestion.aliases.join('、')}</Text></Field> : null}
                <Field label={qa ? t.answer : t.body}><Text className="cs-passage">{suggestion.body}</Text></Field>
              </section>
            ) : null}
            <SettingsRow label={t.expires} tip={t.expiresTip}><DatePicker aria-label={t.expires} value={form.expires} clearable disabled={busy} onValueChange={(expires) => set({ expires })} /></SettingsRow>
            <SettingsRow label={t.enabled} tip={t.enabledTip}><Switch aria-label={t.enabled} checked={form.enabled} disabled={busy} onCheckedChange={(enabled) => set({ enabled })} /></SettingsRow>
          </>
        ) : (
          <>
            <p className="cs-passage">{item.body}</p>
            {note === null ? null : <Field label={t.reportNote} required><Textarea autoFocus rows={3} maxLength={200} value={note} disabled={busy} onChange={(event) => setNote(event.target.value)} /></Field>}
          </>
        )}
        {item ? <Text tone="muted" size="sm">{t.updated(item.user, formatTime(item.updatedAt))}</Text> : null}
      </Stack>
      {creating ? (
        <BaseDialog text={text} canManage={canManage} platformName={platformName} onClose={() => setCreating(false)}
          onSaved={async (id) => {
            setCreating(false);
            setTarget(id);
            await reload();
          }} />
      ) : null}
    </Drawer>
  );
}

// 默认只选最近一轮问答。新消息到达时保留打开抽屉时的范围和勾选。
function latestExchange(messages) {
  const question = messages.findLastIndex((message) => message.kind === 'visitor');
  const previous = messages.findLastIndex((message, index) => index < question && message.kind === 'staff');
  return messages.slice(previous + 1).slice(-messageLimit).map((message) => message.id);
}

export function ConversationKnowledgeDrawer({ conversationId, messages, text, platformName, onClose, onGenerated }) {
  const t = text.knowledge;
  const [candidates] = useState(() => messages.filter((message) => message.text?.trim() && ['visitor', 'staff'].includes(message.kind)));
  const [kind, setKind] = useState('qa');
  const [selected, setSelected] = useState(() => latestExchange(candidates));
  const [error, setError] = useState('');
  const [busy, run] = useAction(setError);
  const chosen = candidates.filter((message) => selected.includes(message.id));
  const hasReply = chosen.some((message) => message.kind === 'staff');
  const tooLong = chosen.reduce((sum, message) => sum + [...message.text.trim()].length, 0) > selectionLimit;
  const toggle = (id, checked) => {
    setError('');
    setSelected((current) => checked ? [...current, id] : current.filter((item) => item !== id));
  };
  const manual = () => {
    const question = chosen.findLast((message) => message.kind === 'visitor');
    const title = question?.text.replace(/\s+/g, ' ').slice(0, 200) ?? '';
    const body = chosen.filter((message) => message.kind === 'staff').map((message) => message.text).join('\n');
    onGenerated({ kind, title, body });
  };
  const create = () => run(async () => {
    setError('');
    const { item } = await support('POST', `conversations/${conversationId}/assist`, {
      body: { action: 'knowledge', kind, messageIds: selected },
      timeoutMs: 130_000,
    });
    onGenerated(item);
  });
  return (
    <Drawer open size="md" title={t.captureTitle} busy={busy} closeOnBackdrop={false} titlebarPlatform={platformName} onCancel={onClose}
      footer={<>
        <Button disabled={busy} onClick={manual}>{t.captureManual}</Button>
        <Button variant="primary" icon="sparkles" loading={busy} disabled={!hasReply || tooLong} onClick={create}>{t.captureGenerate}</Button>
      </>}>
      <Stack gap="md">
        {error ? <Notice tone="error">{error}</Notice> : null}
        <div data-guide="knowledge-capture">
          <Field label={t.captureKind} tip={t.captureKindTip}>
            <SegmentedControl aria-label={t.captureKind} value={kind} disabled={busy} onChange={setKind}
              options={[{ value: 'qa', label: t.qa }, { value: 'article', label: t.article }]} />
          </Field>
        </div>
        <div className="cs-ai-selection">
          <span className="cs-hit-head">
            <Text>{t.captureMessages}</Text>
            <Text tone="muted" size="sm">{t.captureSelected(selected.length)}</Text>
          </span>
          {tooLong ? <Notice tone="warning">{t.captureTooLong}</Notice> : null}
          {candidates.length === 0 ? <Text tone="muted" size="sm">{t.captureEmpty}</Text> : null}
          {candidates.length > 0 && !hasReply ? <Text tone="muted" size="sm">{t.captureNeedsReply}</Text> : null}
          {candidates.slice().reverse().map((message) => (
            <Checkbox key={message.id} className="cs-ai-message" checked={selected.includes(message.id)}
              disabled={busy || selected.length >= messageLimit && !selected.includes(message.id)}
              onChange={(event) => toggle(message.id, event.currentTarget.checked)}>
              <span className="cs-ai-message-body">
                <span className="cs-ai-message-meta">{message.kind === 'visitor' ? t.captureVisitor : message.user || t.captureStaff} · {formatTime(message.at)}</span>
                <span className="cs-passage">{message.text}</span>
              </span>
            </Checkbox>
          ))}
        </div>
      </Stack>
    </Drawer>
  );
}

function Hit({ hit, text, onOpen, children }) {
  const t = text.knowledge;
  return (
    <li className="cs-hit">
      <span className="cs-hit-head">
        <Button variant="quiet" onClick={() => onOpen(hit.itemId)}><span className="cs-ellipsis">{hit.title}</span></Button>
        <Tag tone="muted">{hit.base}</Tag>
        {hit.visitor ? null : <Tag tone="warning">{t.scopes.internal}</Tag>}
      </span>
      <p className="cs-passage" data-short="">{hit.text}</p>
      {children}
    </li>
  );
}

/** 试一试：查看会找到哪些内容，以及智能体会怎么回答。 */
function TestDrawer({ base, text, platformName, onClose, onOpenItem }) {
  const t = text.knowledge;
  const [question, setQuestion] = useState('');
  const [agentId, setAgentId] = useState('0');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, run] = useAction(setError);
  const reception = useLoad(() => support('GET', 'reception'), 'reception');
  const agents = reception.data?.agents ?? [];
  const teams = reception.data?.replyOptions ? reception.data.queues.filter((item) => item.allowed && (item.agentId || item.useDefaultModel)) : null;
  const selectedTeam = teams?.find((item) => item.id === agentId);
  const ask = (path) => run(async () => {
    setError('');
    setResult(null);
    const source = teams ? { queueId: selectedTeam?.id ?? '' } : { agentId: Number(agentId) };
    setResult(await support('POST', path, {
      body: { question: question.trim(), baseIds: [base.id], ...source }, timeoutMs: 130_000,
    }));
  });
  return (
    <Drawer open size="md" title={t.testTitle(base.name)} titlebarPlatform={platformName} onCancel={onClose}>
      <Stack gap="md" className="cs-form">
        <Field label={t.testQuestion}><Textarea autoFocus rows={3} maxLength={500} value={question} disabled={busy} onChange={(event) => setQuestion(event.target.value)} /></Field>
        {(teams ?? agents).length > 0 ? (
          <Field label={t.testAgent} tip={t.testAgentTip}>
            <Select value={agentId} disabled={busy} onChange={(event) => { setAgentId(event.target.value); setResult(null); }}>
              <option value="0">{t.testNoAgent}</option>
              {(teams ?? agents).map((agent) => <option key={agent.id} value={String(agent.id)}>{agent.name}</option>)}
            </Select>
          </Field>
        ) : null}
        {selectedTeam?.destination?.mode === 'runtime' && <Notice tone="warning">{t.testRun}</Notice>}
        <span className="cs-inline">
          <Button disabled={busy || !question.trim()} onClick={() => ask('search')}>{t.testSearch}</Button>
          <Button variant="primary" loading={busy} disabled={!question.trim()} onClick={() => ask('answer')}>{t.testAnswer}</Button>
        </span>
        {error ? <Notice tone="error">{error}</Notice> : null}
        {result?.kind ? (
          <section className="cs-section">
            <h3 className="cs-subtitle">{t.testReply}{result.kind === 'ask' ? <Tag>{text.draft.ask}</Tag> : null}</h3>
            {result.model && <Text tone="muted" size="sm">{t.testAgent} · {result.model}</Text>}
            {result.kind === 'unknown' ? <Text tone="muted" size="sm">{text.draft.unknown}</Text> : <p className="cs-passage">{result.text}</p>}
          </section>
        ) : null}
        {result ? (
          <section className="cs-section">
            <h3 className="cs-subtitle">{t.testHits}</h3>
            {result.hits.length === 0 ? <Text tone="muted" size="sm">{t.noMatch}</Text> : <ul className="cs-hits">{result.hits.map((hit, index) => <Hit key={`${hit.itemId}-${index}`} hit={hit} text={text} onOpen={onOpenItem} />)}</ul>}
          </section>
        ) : null}
      </Stack>
    </Drawer>
  );
}

/** 回复访客时查资料，可以把内容放进回复框。 */
export function LookupDrawer({ question, text, platformName, onClose, onInsert, onOpenItem }) {
  const t = text.knowledge;
  const [query, setQuery] = useState(question);
  const [hits, setHits] = useState(null);
  const [error, setError] = useState('');
  const sequence = useRef(0);
  useEffect(() => {
    const value = query.trim();
    const current = ++sequence.current;
    if (!value) { setHits(null); setError(''); return undefined; }
    const timer = setTimeout(() => {
      support('POST', 'search', { body: { question: value.slice(0, 500) } }).then(
        (result) => { if (current === sequence.current) { setHits(result.hits); setError(''); } },
        (reason) => { if (current === sequence.current) setError(errorText(reason)); },
      );
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);
  return (
    <Drawer open size="md" title={t.lookup} titlebarPlatform={platformName} onCancel={onClose}>
      <Stack gap="md">
        <SearchField autoFocus label={t.lookupPlaceholder} placeholder={t.lookupPlaceholder} value={query} maxLength={500} onChange={(event) => setQuery(event.target.value)} />
        {error ? <Notice tone="error">{error}</Notice> : null}
        {hits?.length === 0 ? <EmptyState compact>{t.noMatch}</EmptyState> : null}
        {hits?.length ? (
          <ul className="cs-hits">
            {hits.map((hit) => (
              <Hit key={hit.itemId} hit={hit} text={text} onOpen={onOpenItem}>
                {hit.visitor && hit.text ? <span><Button size="sm" onClick={() => onInsert(hit.text)}>{t.insert}</Button></span> : null}
              </Hit>
            ))}
          </ul>
        ) : null}
      </Stack>
    </Drawer>
  );
}

function Gaps({ text, platformName, onBack, onChanged, onOpenConversation }) {
  const t = text.knowledge;
  const [list, setList] = useState({ items: null, next: '', stats: null, error: '' });
  const [open, setOpen] = useState(null);
  const [busy, run] = useAction(useCallback((message) => setList((current) => ({ ...current, error: message })), []));
  const read = useCallback((cursor) => run(async () => {
    const result = await support('GET', 'gaps', { query: cursor ? { cursor } : {} });
    setList((before) => ({ items: cursor ? [...(before.items ?? []), ...result.gaps] : result.gaps, next: result.next, stats: result.stats, error: '' }));
  }), [run]);
  useEffect(() => void read(''), [read]);
  const finish = (gap, action) => run(async () => {
    await support('POST', `gaps/${gap.id}/${action}`, { body: {} });
    setList((current) => ({ ...current, items: current.items.filter((item) => item.id !== gap.id) }));
    void onChanged();
  });
  const stats = list.stats;
  return (
    <>
      <DetailHeader title={t.gaps} text={text} onBack={onBack} />
      <div className="cs-scroll cs-pad">
        <Stack gap="md">
          {stats && stats.used + stats.edited + stats.discarded + stats.unknown > 0 ? <Text tone="muted" size="sm">{t.stats(stats)}</Text> : null}
          {list.error && list.items ? <Notice tone="error">{list.error}</Notice> : null}
          {!list.items ? <LoadState state={{ data: null, error: list.error, reload: () => read('') }} text={text} /> : list.items.length === 0 ? <EmptyState compact>{t.noGaps}</EmptyState> : (
            <ul className="cs-hits">
              {list.items.map((gap) => (
                <li key={gap.id} className="cs-hit">
                  <span className="cs-hit-head">
                    {gap.kind === 'report' ? <Tag tone="warning">{t.reportTag}</Tag> : null}
                    <Text tone="muted" size="sm">{[gap.itemTitle, gap.queue, gap.user, formatTime(gap.at)].filter(Boolean).join(' · ')}</Text>
                  </span>
                  <p className="cs-passage">{gap.question}</p>
                  <span className="cs-inline">
                    {gap.kind === 'report' ? <Button size="sm" disabled={busy} onClick={() => setOpen({ id: gap.itemId, gap })}>{t.openItem}</Button>
                      : <Button size="sm" disabled={busy} onClick={() => setOpen({ gap })}>{t.answerGap}</Button>}
                    {gap.conversationId ? <Button size="sm" variant="quiet" onClick={() => onOpenConversation(gap.conversationId)}>{t.openConversation}</Button> : null}
                    <Button size="sm" variant="quiet" disabled={busy} onClick={() => finish(gap, gap.kind === 'report' ? 'done' : 'ignore')}>{gap.kind === 'report' ? t.handled : t.ignore}</Button>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {list.next ? <div className="cs-more"><Button size="sm" variant="quiet" disabled={busy} onClick={() => read(list.next)}>{t.more}</Button></div> : null}
        </Stack>
      </div>
      {open ? <ItemDrawer id={open.id} question={open.id ? '' : open.gap.question} gapId={open.gap.id} text={text} platformName={platformName} onClose={() => setOpen(null)}
        onSaved={() => { setOpen(null); void read(''); void onChanged(); }} /> : null}
    </>
  );
}

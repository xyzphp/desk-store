import { useEffect, useRef, useState } from 'react';
import { Button, Checkbox, EmptyState, Field, Input, Modal, MultiSelect, Notice, Select, Stack, Textarea } from '@xyzos/desk-ui';
import { requestId, support } from './bridge.js';
import { useAction, useLoad } from './hooks.js';

export function TransferDialog({ open, ...rest }) {
  return open ? <TransferForm {...rest} /> : null;
}

function TransferForm({ text, conversation, platformName, onClose, onDone }) {
  const t = text.transfer;
  const targets = useLoad(() => support('GET', 'queues'), conversation.id);
  const queues = targets.data?.queues ?? [];
  const [queueId, setQueueId] = useState(conversation.queueId);
  const [userId, setUserId] = useState('0');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, run] = useAction(setError);
  const queue = queues.find((item) => item.id === queueId) ?? queues[0];
  // 只列出现在在的人，离开的人不能接手。
  const members = (queue?.members ?? []).filter((member) => member.state !== 'away' && member.id !== conversation.userId);
  const target = members.some((member) => String(member.id) === userId) ? Number(userId) : 0;
  const submit = () => run(async () => {
    setError('');
    await support('POST', `conversations/${conversation.id}/transfer`, { body: { revision: conversation.revision, queueId: queue.id, userId: target, note: note.trim() } });
    onDone();
  });
  return (
    <Modal open size="sm" title={t.title} busy={busy} titlebarPlatform={platformName} onCancel={onClose}
      footer={<><Button disabled={busy} onClick={onClose}>{text.cancel}</Button><Button variant="primary" loading={busy} disabled={!queue} onClick={submit}>{t.submit}</Button></>}>
      <Stack gap="md">
        {targets.error || error ? <Notice tone="error">{error || targets.error}</Notice> : null}
        {targets.data && queues.length === 0 ? <EmptyState compact>{t.empty}</EmptyState> : null}
        <Field label={t.queue} required>
          <Select value={queue?.id ?? ''} disabled={busy || !queue} onChange={(event) => { setQueueId(event.target.value); setUserId('0'); }}>
            {queues.map((item) => <option key={item.id} value={item.id}>{item.open ? item.name : `${item.name}（${t.closedNow}）`}</option>)}
          </Select>
        </Field>
        <Field label={t.user}>
          <Select value={String(target)} disabled={busy || !queue} onChange={(event) => setUserId(event.target.value)}>
            <option value="0">{t.anyone}</option>
            {members.map((member) => <option key={member.id} value={String(member.id)}>{t.member(member.name, text.state[member.state], member.active)}</option>)}
          </Select>
        </Field>
        <Field label={t.note} tip={t.noteTip}>
          <Textarea rows={3} maxLength={200} value={note} disabled={busy} onChange={(event) => setNote(event.target.value)} />
        </Field>
      </Stack>
    </Modal>
  );
}

export function TaskDialog({ open, ...rest }) {
  return open ? <TaskForm {...rest} /> : null;
}

function TaskForm({ text, conversation, messages, platformName, onClose, onDone }) {
  const t = text.task;
  const list = useLoad(() => support('GET', 'projects'), 'projects');
  const projects = list.data?.projects ?? [];
  const [title, setTitle] = useState(() => (messages.findLast((message) => message.kind === 'visitor')?.text ?? '').split('\n')[0].slice(0, 60));
  const [desc, setDesc] = useState('');
  const [quote, setQuote] = useState(true);
  const [chosen, setProject] = useState('');
  const [assignees, setAssignees] = useState([]);
  const [error, setError] = useState('');
  const [busy, run] = useAction(setError);
  const clientId = useRef(requestId());
  const project = projects.find((item) => String(item.id) === chosen) ?? projects[0];
  const people = useLoad(() => (project ? support('GET', `projects/${project.id}`) : Promise.resolve({ members: [] })), String(project?.id ?? ''));
  useEffect(() => setAssignees([]), [project?.id]);
  const submit = () => run(async () => {
    setError('');
    await support('POST', `conversations/${conversation.id}/tasks`, {
      body: { clientId: clientId.current, projectId: project.id, title: title.trim(), desc: desc.trim(), quote, assigneeIds: assignees.map(Number) },
    });
    onDone();
  });
  return (
    <Modal open title={t.title} busy={busy} titlebarPlatform={platformName} onCancel={onClose}
      footer={<><Button disabled={busy} onClick={onClose}>{text.cancel}</Button><Button variant="primary" loading={busy} disabled={!project || !title.trim()} onClick={submit}>{t.submit}</Button></>}>
      <Stack gap="md">
        {list.error || people.error || error ? <Notice tone="error">{error || list.error || people.error}</Notice> : null}
        {list.data && projects.length === 0 ? <EmptyState compact>{t.noProjects}</EmptyState> : null}
        <Field label={t.name} required>
          <Input value={title} maxLength={100} disabled={busy} onChange={(event) => setTitle(event.target.value)} />
        </Field>
        <Field label={t.project} required>
          <Select value={project ? String(project.id) : ''} disabled={busy || !project} onChange={(event) => setProject(event.target.value)}>
            {projects.map((item) => <option key={item.id} value={String(item.id)}>{item.name}</option>)}
          </Select>
        </Field>
        <Field label={t.assignees} tip={t.assigneesTip}>
          <MultiSelect value={assignees} disabled={busy || !people.data} onValueChange={setAssignees}>
            {(people.data?.members ?? []).map((member) => <option key={member.id} value={String(member.id)}>{member.agent ? `${member.name}（${t.agent}）` : member.name}</option>)}
          </MultiSelect>
        </Field>
        <Field label={t.desc} tip={t.descTip}>
          <Textarea rows={4} maxLength={1500} value={desc} disabled={busy} onChange={(event) => setDesc(event.target.value)} />
        </Field>
        <Checkbox checked={quote} disabled={busy} onChange={(event) => setQuote(event.target.checked)}>{t.quote}</Checkbox>
      </Stack>
    </Modal>
  );
}

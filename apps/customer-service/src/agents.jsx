import { useEffect, useState } from 'react';
import { Button, EmptyState, Field, IconButton, Notice, Select, SettingsRow, Spinner, Stack, Switch, Tag, Text, Textarea } from '@xyzos/desk-ui';
import { openApp, support, toast } from './bridge.js';
import { useAction, useLoad } from './hooks.js';
import { LoadState, PageHeader } from './shared.jsx';

/** 智能体：每个队列由哪个智能体写草稿，以及写草稿时要遵守的说明。 */
export function Agents({ text }) {
  const t = text.agents;
  const state = useLoad(() => support('GET', 'reception'), 'reception');
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [busy, run] = useAction(setError);
  useEffect(() => {
    if (state.data) setForm({ queues: state.data.queues, agents: state.data.agents });
  }, [state.data]);
  if (!state.data || !form) return <div className="cs-page"><PageHeader title={text.sections.agents} tip={t.tip} /><LoadState state={state} text={text} /></div>;
  const { allowed } = state.data;
  const setQueue = (id, patch) => setForm((current) => ({ ...current, queues: current.queues.map((queue) => (queue.id === id ? { ...queue, ...patch } : queue)) }));
  const setAgent = (id, instructions) => setForm((current) => ({ ...current, agents: current.agents.map((agent) => (agent.id === id ? { ...agent, instructions } : agent)) }));
  const changed = JSON.stringify(form) !== JSON.stringify({ queues: state.data.queues, agents: state.data.agents });
  const chosen = form.agents.filter((agent) => form.queues.some((queue) => queue.agentId === agent.id));
  const save = () => run(async () => {
    setError('');
    await support('PUT', 'reception', {
      body: {
        queues: form.queues.map(({ id, agentId, auto }) => ({ id, agentId, auto })),
        agents: chosen.map(({ id, instructions }) => ({ id, instructions: instructions.trim() })),
      },
    });
    toast(text.saved);
    await state.reload();
  });
  const empty = !allowed ? t.notAllowed : form.agents.length === 0 ? t.noAgents : form.queues.length === 0 ? text.desk.noQueue : '';
  return (
    <div className="cs-page">
      <PageHeader title={text.sections.agents} tip={t.tip}>
        {empty ? null : <Button size="sm" variant="primary" loading={busy} disabled={!changed} onClick={save}>{text.save}</Button>}
      </PageHeader>
      <div className="cs-scroll cs-pad">
        {empty ? <EmptyState actions={allowed && form.agents.length === 0 ? <Button size="sm" onClick={() => openApp('settings', { section: 'agents' })}>{t.openAgents}</Button> : undefined}>{empty}</EmptyState> : (
          <Stack gap="lg">
            {error ? <Notice tone="error">{error}</Notice> : null}
            <section className="cs-section">
              <h3 className="cs-subtitle">{t.queues}</h3>
              {form.queues.map((queue) => (
                <SettingsRow key={queue.id} label={<span className="cs-title">{queue.name}{queue.allowed ? null : <Tag tone="muted">{t.off}</Tag>}</span>} tip={queue.allowed ? undefined : t.offTip}>
                  <span className="cs-agent-row">
                    <Select aria-label={t.agentFor(queue.name)} value={String(queue.agentId)} disabled={busy || !queue.allowed} onChange={(event) => setQueue(queue.id, { agentId: Number(event.target.value), auto: event.target.value === '0' ? false : queue.auto })}>
                      <option value="0">{t.none}</option>
                      {form.agents.map((agent) => <option key={agent.id} value={String(agent.id)}>{agent.name}</option>)}
                    </Select>
                    <Switch checked={queue.auto} disabled={busy || !queue.allowed || !queue.agentId} onCheckedChange={(auto) => setQueue(queue.id, { auto })}>{t.auto}</Switch>
                  </span>
                </SettingsRow>
              ))}
            </section>
            {chosen.map((agent) => (
              <Field key={agent.id} label={t.instructions(agent.name)} tip={t.instructionsTip} hint={agent.model ? t.model(agent.model) : t.noModel}>
                <Textarea rows={5} maxLength={1000} placeholder={t.placeholder} value={agent.instructions} disabled={busy} onChange={(event) => setAgent(agent.id, event.target.value)} />
              </Field>
            ))}
          </Stack>
        )}
      </div>
    </div>
  );
}

/** 回复框上方的草稿。只有负责会话的客服能看到，不会自动发送。 */
export function DraftCard({ draft, text, busy, onUse, onAgain, onDiscard, onOpenItem, onAnswer }) {
  const t = text.draft;
  if (draft.state === 'queued' || draft.state === 'working') {
    return <div className="cs-draft" role="status"><span className="cs-inline"><Spinner /><Text tone="muted" size="sm">{t.writing(draft.agent)}</Text></span></div>;
  }
  const ready = draft.state === 'ready';
  return (
    <section className="cs-draft" aria-label={t.label}>
      <span className="cs-hit-head">
        <Tag tone={ready ? 'success' : 'muted'}>{t.label}</Tag>
        <Text tone="muted" size="sm">{t.by(draft.agent)}</Text>
        {ready && draft.kind === 'ask' ? <Tag>{t.ask}</Tag> : null}
        <IconButton className="cs-draft-close" icon="x" variant="quiet" size="sm" label={ready ? t.discard : t.close} disabled={busy} onClick={onDiscard} />
      </span>
      {ready ? <p className="cs-passage">{draft.text}</p> : null}
      {draft.state === 'unknown' ? <Text size="sm">{t.unknown}</Text> : null}
      {draft.state === 'failed' ? <Notice tone="error">{draft.error}</Notice> : null}
      {ready && draft.conflict ? <Notice tone="warning">{t.conflict}</Notice> : null}
      {ready && draft.kind === 'answer' && !draft.sources?.length ? <Notice tone="warning">{t.noSources}</Notice> : null}
      {ready && draft.sources?.length ? (
        <span className="cs-sources"><Text tone="muted" size="sm">{t.sources}</Text>
          {draft.sources.map((source) => <Button key={source.itemId} size="sm" variant="quiet" title={source.title} onClick={() => onOpenItem(source.itemId)}><span className="cs-task-name">{source.title}</span></Button>)}
        </span>
      ) : null}
      <span className="cs-inline">
        {ready ? <Button size="sm" variant="primary" disabled={busy} onClick={onUse}>{t.use}</Button> : null}
        {draft.state === 'unknown' ? <Button size="sm" disabled={busy} onClick={onAnswer}>{text.knowledge.answerGap}</Button> : null}
        <Button size="sm" variant={ready ? 'quiet' : undefined} disabled={busy} onClick={onAgain}>{draft.state === 'failed' ? text.retry : t.again}</Button>
      </span>
    </section>
  );
}

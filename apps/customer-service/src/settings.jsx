import { useCallback, useEffect, useState } from 'react';
import { Button, Drawer, Field, HelpTip, Notice, Select, SettingsRow, Stack, Switch, Tabs, Tag, Textarea } from '@xyzos/desk-ui';
import { openApp, support, toast } from './bridge.js';
import { useAction, useLoad } from './hooks.js';
import { Entries, EntryDrawer, Others, Queues, QueueDrawer } from './manage.jsx';
import { EmptyWithActions, LoadState } from './shared.jsx';

/** 客服设置：自己的接待方式，管理员还能管理队列、入口和其他设置。 */
export function SettingsDrawer({ text, me, tab, platformName, onTab, onClose, onChanged }) {
  const t = text.settings;
  const manage = useLoad(() => (me.manage ? support('GET', 'manage') : Promise.resolve(undefined)), me.manage ? 'manage' : '');
  const [editing, setEditing] = useState(null);
  const mine = <Mine text={text} me={me} onChanged={onChanged} onQueues={() => onTab('queues')} />;
  const tabs = [
    { value: 'mine', content: mine },
    { value: 'queues', content: <Queues text={text} manage={manage} onEdit={setEditing} /> },
    { value: 'entries', content: <Entries text={text} manage={manage} onEdit={setEditing} /> },
    { value: 'other', content: <Others text={text} manage={manage} onChanged={onChanged} /> },
  ].map((item) => ({ ...item, label: t.tabs[item.value], content: <div className="cs-tab">{item.content}</div> }));
  const edited = { text, platformName, onClose: () => setEditing(null), onSaved: () => { setEditing(null); void manage.reload(); onChanged(); } };
  return (
    <>
      <Drawer open size="md" title={t.title} titlebarPlatform={platformName} onCancel={onClose}>
        {me.manage ? (
          <Stack gap="md">
            {manage.data && !manage.data.queues.length && tab !== 'queues' ? (
              <Button icon="plus" onClick={() => { onTab('queues'); setEditing({ queue: {} }); }}>{text.queues.add}</Button>
            ) : null}
            {manage.data?.queues.length > 0 && !manage.data.entries.length && tab !== 'entries' ? (
              <Button icon="globe" onClick={() => onTab('entries')}>{t.connectEntry}</Button>
            ) : null}
            <Tabs aria-label={t.title} items={tabs} value={tab} onChange={onTab} />
          </Stack>
        ) : mine}
      </Drawer>
      {editing?.queue ? <QueueDrawer {...edited} queue={editing.queue} accounts={manage.data.accounts} bases={manage.data.knowledge} sharing={manage.data.settings.phone !== undefined} answers={me.answering !== undefined} /> : null}
      {editing?.entry ? <EntryDrawer {...edited} entry={editing.entry} queues={manage.data.queues} model={manage.data.model} /> : null}
    </>
  );
}

function Mine({ text, me, onChanged, onQueues }) {
  return (
    <Stack gap="lg">
      <Agents text={text} onChanged={onChanged} onQueues={me.manage ? onQueues : undefined} />
      {me.phone?.allowed ? <Phone text={text} onChanged={onChanged} /> : null}
    </Stack>
  );
}

/** 在自己的微信、飞书等渠道里接待。渠道在系统设置里绑定。 */
function Phone({ text, onChanged }) {
  const t = text.phone;
  const state = useLoad(() => support('GET', 'phone'), 'phone', 10_000);
  const [chosen, setChosen] = useState('');
  const [busy, run] = useAction(useCallback((message) => toast(message, 'error'), []));
  const { data } = state;
  const bindings = data?.bindings ?? [];
  const usable = bindings.filter((binding) => !binding.problem);
  const current = bindings.find((binding) => binding.id === (data?.active ? data.bindingId : chosen)) ?? usable.find((binding) => binding.id === data?.bindingId) ?? usable[0];
  const name = (binding) => t.platforms[binding.platform] ?? binding.name;
  const save = (patch) => run(async () => {
    await support('PUT', 'phone', { body: { bindingId: current?.id ?? '', active: data.active, drafts: data.drafts, ...patch } });
    toast(text.saved);
    await state.reload();
    onChanged();
  });
  return (
    <section className="cs-section" aria-label={t.title}>
      <h3 className="cs-subtitle">{t.title}<HelpTip text={t.tip} /></h3>
      {!data ? <LoadState state={state} text={text} /> : bindings.length === 0 ? (
        <EmptyWithActions actions={data.canBind ? <Button size="sm" onClick={() => openApp('settings', { section: 'message-channels' })}>{t.bind}</Button> : undefined}>{data.canBind ? t.noBinding : t.cannotBind}</EmptyWithActions>
      ) : (
        <>
          <SettingsRow label={t.active} tip={t.activeTip}>
            <Switch aria-label={t.active} checked={data.active} disabled={busy || !data.active && !current} onCheckedChange={(active) => save({ active })} />
          </SettingsRow>
          <SettingsRow label={t.channel} tip={t.channelTip}>
            <Select aria-label={t.channel} value={current?.id ?? ''} disabled={busy || data.active || usable.length === 0} onChange={(event) => setChosen(event.target.value)}>
              {current ? null : <option value="">{t.none}</option>}
              {bindings.map((binding) => <option key={binding.id} value={binding.id} disabled={!!binding.problem}>{binding.problem ? t.unusable(name(binding)) : name(binding)}</option>)}
            </Select>
          </SettingsRow>
          {data.active ? (
            <SettingsRow label={t.drafts} tip={t.draftsTip}>
              <Switch aria-label={t.drafts} checked={data.drafts} disabled={busy} onCheckedChange={(drafts) => save({ drafts })} />
            </SettingsRow>
          ) : null}
          {data.active && data.stuck ? <Notice tone="warning">{t.stuck(current ? name(current) : t.platforms.other)}</Notice> : null}
          {data.active && !data.stuck && current?.platform === 'weixin' ? <Notice tone="warning">{t.weixin}</Notice> : null}
        </>
      )}
    </section>
  );
}

/** 每个队列独立选择回复来源，旧宿主只支持智能体。 */
function Agents({ text, onChanged, onQueues }) {
  const t = text.agents;
  const state = useLoad(() => support('GET', 'reception'), 'reception');
  const [written, setWritten] = useState({});
  const [busy, run] = useAction(useCallback((message) => toast(message, 'error'), []));
  const { allowed, agents = [], queues = [], answering, defaultModel } = state.data ?? {};
  const supportsModel = defaultModel !== undefined;
  const textOf = (agent) => written[agent.id] ?? agent.instructions;
  useEffect(() => {
    // 已经保存的说明不再当作修改。
    setWritten((current) => Object.fromEntries(Object.entries(current).filter(([id, value]) => agents.some((agent) => String(agent.id) === id && agent.instructions !== value.trim()))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.data]);
  const save = (next, instructions = {}) => run(async () => {
    await support('PUT', 'reception', {
      body: {
        queues: next.map(({ id, agentId, auto, useDefaultModel }) => ({
          id, agentId, auto, ...(supportsModel ? { useDefaultModel: !!useDefaultModel } : {}),
        })),
        agents: agents.filter((agent) => next.some((queue) => queue.agentId === agent.id)).map((agent) => ({ id: agent.id, instructions: (instructions[agent.id] ?? agent.instructions).trim() })),
      },
    });
    toast(text.saved);
    await state.reload();
    onChanged();
  });
  const answer = (patch) => run(async () => {
    await support('PUT', 'answering', { body: patch });
    toast(text.saved);
    await state.reload();
    onChanged();
  });
  const setQueue = (id, patch) => save(queues.map((queue) => (queue.id === id ? { ...queue, ...patch } : queue)));
  const chosen = agents.filter((agent) => queues.some((queue) => queue.agentId === agent.id));
  const needsAgent = allowed && queues.length > 0 && !agents.length && !supportsModel;
  const empty = !queues.length ? text.desk.noQueue : !allowed ? t.notAllowed : needsAgent ? t.noAgents : '';
  const selected = (queue) => queue.useDefaultModel || !!queue.agentId;
  const missingModel = queues.some((queue) => queue.answers && queue.useDefaultModel && !defaultModel);
  return (
    <section className="cs-section" aria-label={t.title}>
      <h3 className="cs-subtitle">{t.title}<HelpTip text={t.tip} /></h3>
      {!state.data ? <LoadState state={state} text={text} />
        : empty ? <EmptyWithActions actions={needsAgent ? <Button size="sm" onClick={() => openApp('settings', { section: 'agents' })}>{t.openAgents}</Button> : undefined}>{empty}</EmptyWithActions> : (
          <>
            {supportsModel && !defaultModel && queues.some((queue) => queue.allowed) ? <Notice tone="warning">{t.noModel}</Notice> : null}
            {queues.map((queue) => (
              <section key={queue.id} className="cs-queue-reply">
                <div className="cs-row-head">
                  <strong title={queue.name}>{queue.name}</strong>
                  <Tag tone={queue.allowed ? 'info' : 'muted'}>{queue.allowed ? text.queues.aiModes[queue.answers ? 'answer' : 'draft'] : t.off}</Tag>
                </div>
                {queue.allowed ? <>
                  <Select aria-label={t.agentFor(queue.name)} value={queue.useDefaultModel ? 'model' : String(queue.agentId)} disabled={busy} onChange={(event) => {
                    const value = event.target.value;
                    setQueue(queue.id, { useDefaultModel: value === 'model', agentId: value === 'model' ? 0 : Number(value), auto: value !== '0' && queue.auto });
                  }}>
                    <option value="0">{t.none}</option>
                    {supportsModel ? <option value="model" disabled={!defaultModel}>{t.defaultModel(defaultModel)}</option> : null}
                    {agents.map((agent) => <option key={agent.id} value={String(agent.id)}>{agent.name}</option>)}
                  </Select>
                  {selected(queue) ? <Switch checked={queue.auto} disabled={busy || queue.useDefaultModel && !defaultModel && !queue.auto} onCheckedChange={(auto) => setQueue(queue.id, { auto })}>{t.auto}</Switch> : null}
                </> : <span className="cs-note">{t.offTip}</span>}
              </section>
            ))}
            {answering && queues.some((queue) => queue.answers) ? (
              <div className="cs-section" data-guide="answering-settings">
                <h4 className="cs-subtitle">{text.answering.title}<HelpTip text={text.answering.tip} /></h4>
                {['open', 'away'].map((shift) => (
                  <SettingsRow key={shift} label={text.answering[`${shift}Label`]} tip={text.answering[`${shift}Tip`]}>
                    <Switch aria-label={text.answering[`${shift}Label`]} checked={answering[shift]} disabled={busy || (!answering.ready || missingModel) && !answering[shift]} onCheckedChange={(on) => answer({ [shift]: on })} />
                  </SettingsRow>
                ))}
                {answering.ready ? null : <Notice tone="warning">{queues.some((queue) => queue.answers && selected(queue)) ? text.answering.noKnowledge : text.answering.noAgent}</Notice>}
              </div>
            ) : null}
            {onQueues ? <Button size="sm" onClick={onQueues}>{t.configure}</Button> : null}
            {chosen.map((agent) => (
              <div key={agent.id} className="cs-section">
                <Field label={t.instructions(agent.name)} tip={t.instructionsTip} hint={agent.model ? t.model(agent.model) : t.noModel}>
                  <Textarea rows={4} maxLength={1000} placeholder={t.placeholder} value={textOf(agent)} disabled={busy} onChange={(event) => setWritten((current) => ({ ...current, [agent.id]: event.target.value }))} />
                </Field>
                <div><Button size="sm" disabled={busy || textOf(agent).trim() === agent.instructions} onClick={() => save(queues, { [agent.id]: textOf(agent) })}>{t.saveInstructions}</Button></div>
              </div>
            ))}
          </>
        )}
    </section>
  );
}

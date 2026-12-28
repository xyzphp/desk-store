import { useCallback, useEffect, useState } from 'react';
import {
  AppLayout, AppMain, Button, Drawer, Field, HelpTip, Input, NavGroupLabel, NavItem, NavSidebar, Notice, Select, SettingsRow, Stack, Switch, Tag, Textarea, Toolbar, ToolbarActions,
} from '@xyzos/desk-ui';
import { hasChannelSetup, openApp, setupChannel, support, toast } from './bridge.js';
import { useAction, useLoad } from './hooks.js';
import { Entries, EntryDrawer, Others, Queues, QueueDrawer } from './manage.jsx';
import { EmptyWithActions, LoadState } from './shared.jsx';

/** 接入和客服设置共用一份队列资料，编辑完成后留在原来的页面。 */
export function Settings({ text, me, tab, platformName, onTab, onChanged, onKnowledge }) {
  const t = text.settings;
  const manage = useLoad(() => me.manage ? support('GET', 'manage') : undefined, me.manage ? 'manage' : '');
  const [editing, setEditing] = useState(null);
  const [revision, setRevision] = useState(0);
  const personal = [{ id: 'mine', icon: 'sparkles' }];
  if (me.phone?.allowed) personal.push({ id: 'phone', icon: 'smartphone' });
  const team = me.manage ? [{ id: 'queues', icon: 'users' }, { id: 'other', icon: 'shield-check' }] : [];
  const navItem = ({ id, icon }) => <NavItem key={id} current={tab === id} icon={icon} onClick={() => onTab(id)}>{t.tabs[id]}</NavItem>;
  const onSaved = () => {
    setEditing(null);
    setRevision((value) => value + 1);
    void manage.reload();
    onChanged();
  };
  const edited = { text, platformName, onClose: () => setEditing(null), onSaved };
  const add = () => setEditing({ queue: {} });
  const hasNav = personal.length + team.length > 1;
  const channels = tab === 'entries';
  const { data } = manage;

  // 旧宿主仍从系统设置接入，回到客服后同步列表。
  useEffect(() => {
    if (!channels || editing || hasChannelSetup()) return undefined;
    const refresh = () => { if (!document.hidden) void manage.reload(); };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [channels, editing, manage.reload]);

  return (
    <AppLayout className="cs-settings">
      {!channels && hasNav ? (
        <NavSidebar className="cs-wide" title={t.personal} aria-label={t.title} data-guide="settings-nav">
          {personal.map(navItem)}
          {team.length ? <NavGroupLabel>{t.team}</NavGroupLabel> : null}
          {team.map(navItem)}
        </NavSidebar>
      ) : null}
      <AppMain className="cs-settings-main">
        {channels ? <Entries text={text} manage={manage} onEdit={setEditing} onChanged={onChanged} /> : (
          <>
            <Toolbar className="cs-settings-title" title={<span className={hasNav ? 'cs-wide' : undefined}>{t.tabs[tab]}</span>}>
              {hasNav ? (
                <div className="cs-compact" data-guide="settings-nav">
                  <Select aria-label={t.title} value={tab} onChange={(event) => onTab(event.target.value)}>
                    {[...personal, ...team].map(({ id }) => <option key={id} value={id}>{t.tabs[id]}</option>)}
                  </Select>
                </div>
              ) : null}
              {tab === 'queues' ? <ToolbarActions><Button variant="primary" icon="plus" disabled={!data} onClick={add}>{text.queues.add}</Button></ToolbarActions> : null}
            </Toolbar>
            <div className="cs-scroll" key={tab}>
              <div className="cs-settings-body cs-pad" data-guide="settings-body">
                {me.manage && manage.error && (data || tab === 'mine') ? <Notice tone="error">{manage.error} <Button onClick={manage.reload}>{text.retry}</Button></Notice> : null}
                {tab === 'mine' ? <Agents text={text} me={me} data={me.manage ? data : undefined} revision={revision} onEdit={setEditing}
                  onQueues={() => onTab('queues')} onKnowledge={onKnowledge} platformName={platformName} onChanged={onChanged} /> : null}
                {tab === 'phone' ? <Phone text={text} onChanged={onChanged} /> : null}
                {tab === 'queues' ? <Queues text={text} manage={manage} onEdit={setEditing} onChanged={onChanged} onConnect={() => onTab('entries')} /> : null}
                {tab === 'other' ? <Others text={text} manage={manage} onChanged={onChanged} /> : null}
              </div>
            </div>
          </>
        )}
      </AppMain>
      {me.manage && data && editing?.queue ? <QueueDrawer {...edited} queue={editing.queue} initialTab={editing.tab} accounts={data.accounts} bases={data.knowledge} sharing={data.settings.phone !== undefined} answers={me.answering !== undefined} /> : null}
      {me.manage && data && editing?.entry ? <EntryDrawer {...edited} entry={editing.entry} queues={data.queues} model={data.model} /> : null}
    </AppLayout>
  );
}

/** 在自己的微信、飞书等渠道里接待。绑定完成后仍由本人开启接待。 */
function Phone({ text, onChanged }) {
  const t = text.phone;
  const state = useLoad(() => support('GET', 'phone'), 'phone', 10_000);
  const [chosen, setChosen] = useState('');
  const [busy, run] = useAction(useCallback((message) => toast(message, 'error'), []));
  const { data } = state;
  const bindings = data?.bindings ?? [];
  const usable = bindings.filter((binding) => !binding.problem);
  const current = bindings.find((binding) => binding.id === (data?.active ? data.bindingId : chosen)) ?? usable.find((binding) => binding.id === data?.bindingId) ?? usable[0];
  const name = (binding) => [...new Set([t.platforms[binding.platform], binding.name].filter(Boolean))].join(' · ');
  const connect = () => run(async () => {
    if (!hasChannelSetup()) {
      if (await openApp('settings', { section: 'message-channels' }) === false) toast(text.entries.failed, 'error');
      return;
    }
    if (await setupChannel('phone')) {
      const next = await state.reload();
      const added = next?.bindings.find((item) => !item.problem && !bindings.some((other) => other.id === item.id));
      if (added) setChosen(added.id);
      onChanged();
    }
  });
  const bind = data?.canBind && !data.active ? <Button size="sm" icon="plus" disabled={busy} onClick={connect}>{t.bind}</Button> : null;
  const save = (patch) => run(async () => {
    await support('PUT', 'phone', { body: { bindingId: current?.id ?? '', active: data.active, drafts: data.drafts, ...patch } });
    toast(text.saved);
    await state.reload();
    onChanged();
  });
  return (
    <section className="cs-section" aria-label={t.title}>
      <h3 className="cs-subtitle">{t.title}<HelpTip text={t.tip} /></h3>
      {data && state.error ? <Notice tone="error">{state.error} <Button onClick={state.reload}>{text.retry}</Button></Notice> : null}
      {!data ? <LoadState state={state} text={text} /> : bindings.length === 0 ? (
        <EmptyWithActions actions={bind}>{data.canBind ? t.noBinding : t.cannotBind}</EmptyWithActions>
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
          {bind && <div>{bind}</div>}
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
function Agents({ text, me, data, revision, onChanged, onQueues, onEdit, onKnowledge, platformName }) {
  const t = text.agents;
  const state = useLoad(() => support('GET', 'reception'), revision);
  const [selectedId, setSelectedId] = useState('');
  const [instructions, setInstructions] = useState(null);
  const [editingReply, setEditingReply] = useState(false);
  const [busy, run] = useAction(useCallback((message) => toast(message, 'error'), []));
  const { allowed, agents = [], queues = [], answering, defaultModel, replyOptions } = state.data ?? {};
  const supportsModel = defaultModel !== undefined;
  const queue = queues.find((item) => item.id === selectedId) ?? queues[0];
  const rule = data?.queues.find((item) => item.id === queue?.id);
  const agent = agents.find((item) => item.id === queue?.agentId);
  const save = (patch, notes) => run(async () => {
    const next = queues.map((item) => item.id === queue.id ? { ...item, ...patch } : item);
    await support('PUT', 'reception', {
      body: {
        ...(replyOptions ? { replyVersion: 1 } : {}),
        queues: next.map(({ id, agentId, auto, useDefaultModel, destination }) => ({
          ...(replyOptions ? { destination } : {}),
          id, agentId, auto, ...(supportsModel ? { useDefaultModel: !!useDefaultModel } : {}),
        })),
        agents: agents.filter((item) => next.some((q) => !q.destination && q.agentId === item.id)).map((item) => ({
          id: item.id, instructions: item.id === agent?.id && notes !== undefined ? notes.trim() : item.instructions,
        })),
      },
    });
    setInstructions(null);
    setEditingReply(false);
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
  if (!state.data) return <LoadState state={state} text={text} />;
  if (!queue) return (
    <EmptyWithActions actions={me.manage ? <Button icon="users" onClick={onQueues}>{text.desk.setUp}</Button> : null}>
      {me.manage ? text.desk.noQueues : text.desk.noQueue}
    </EmptyWithActions>
  );
  const mode = !queue.allowed ? 'off' : queue.answers ? 'answer' : 'draft';
  const hasModel = (item) => item.destination?.modelId ? replyOptions?.models?.some((model) => model.id === item.destination.modelId) : !!defaultModel;
  const missingModel = queue.useDefaultModel && !hasModel(queue);
  const selected = queue.useDefaultModel || !!agent;
  const answerQueues = queues.filter((item) => item.answers);
  const hasSource = answerQueues.some((item) => item.agentId || item.useDefaultModel);
  const unavailable = answerQueues.some((item) => item.useDefaultModel && !hasModel(item));
  const blocked = !answering?.ready || unavailable;
  const reason = unavailable ? t.noModel : hasSource ? text.answering.noKnowledge : text.answering.noAgent;
  const knowledge = data?.knowledge.filter((item) => rule?.knowledge?.includes(item.id)) ?? [];
  const disabled = busy || state.loading || !!state.error;
  return (
    <Stack gap="lg">
      {state.error ? <Notice tone="error">{state.error} <Button onClick={state.reload}>{text.retry}</Button></Notice> : null}
      <section className="cs-section">
        <h3 className="cs-subtitle">{t.title}<HelpTip text={t.tip} /></h3>
        <Field label={text.records.queue}>
          <Select value={queue.id} disabled={busy} onChange={(event) => setSelectedId(event.target.value)}>
            {queues.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </Select>
        </Field>
        <div className="cs-hit-head">
          <Tag tone={queue.allowed ? 'info' : 'muted'}>{t.policy(text.queues.aiModes[mode])}</Tag>
          {queue.allowed && rule ? knowledge.map((base) => <Tag key={base.id}>{base.name}</Tag>) : null}
          {queue.allowed && queue.personalKnowledge ? <Tag>{t.personal}</Tag> : null}
          {rule ? <Button variant="quiet" icon="settings-2" disabled={disabled} onClick={() => onEdit({ queue: rule, tab: 'ai' })}>{t.configure}</Button> : null}
        </div>
        {!queue.allowed && !me.manage ? <Notice tone="warning">{t.offTip}</Notice> : null}
        {!allowed ? <Notice tone="warning">{t.notAllowed}</Notice> : null}
        {allowed && queue.allowed ? (
          <>
            {replyOptions ? <SettingsRow label={t.source} tip={t.sourceTip}>
              <Button disabled={disabled} onClick={() => setEditingReply(true)}>
                {replyLabel(queue, agent, replyOptions, t, defaultModel)}
              </Button>
            </SettingsRow> : (
            <Field label={t.source} tip={t.sourceTip}>
              <Select aria-label={t.agentFor(queue.name)} value={queue.useDefaultModel ? 'model' : String(queue.agentId)} disabled={disabled} onChange={(event) => {
                const value = event.target.value;
                save({ useDefaultModel: value === 'model', agentId: value === 'model' ? 0 : Number(value), auto: value !== '0' && queue.auto });
              }}>
                <option value="0">{t.none}</option>
                {supportsModel ? <option value="model" disabled={!defaultModel}>{t.defaultModel(defaultModel)}</option> : null}
                {agents.map((item) => <option key={item.id} value={String(item.id)}>{item.name}</option>)}
              </Select>
            </Field>
            )}
            {editingReply && <ReplyEditor queue={queue} options={replyOptions} agents={agents} text={text} defaultModel={defaultModel}
              busy={busy} platformName={platformName} onClose={() => setEditingReply(false)} onSave={save} />}
            {!supportsModel && !agents.length ? <EmptyWithActions actions={<Button onClick={() => openApp('settings', { section: 'agents' })}>{t.openAgents}</Button>}>{t.noAgents}</EmptyWithActions> : null}
            {supportsModel && !defaultModel && !queue.destination && !agent && !unavailable ? <Notice tone="warning">{t.noModel}</Notice> : null}
            {selected ? <SettingsRow label={t.auto} tip={t.autoTip}>
              <Switch aria-label={t.auto} checked={queue.auto} disabled={disabled || missingModel && !queue.auto} onCheckedChange={(auto) => save({ auto })} />
            </SettingsRow> : null}
            {agent && !queue.destination ? <SettingsRow label={t.instructions(agent.name)} tip={t.instructionsTip}>
              <Button disabled={disabled} onClick={() => setInstructions(agent.instructions)}>{text.edit}</Button>
            </SettingsRow> : null}
          </>
        ) : null}
      </section>
      {allowed && answering && answerQueues.length > 0 ? (
        <section className="cs-section cs-shifts">
          <h3 className="cs-subtitle">{text.answering.scope}<HelpTip text={text.answering.tip} /></h3>
          {blocked ? <Notice tone="warning">{reason}</Notice> : null}
          {blocked && hasSource && !unavailable ? <div><Button icon="book-open" onClick={onKnowledge}>{text.knowledge.label}</Button></div> : null}
          {['open', 'away'].map((shift) => (
            <SettingsRow key={shift} label={text.answering[`${shift}Label`]} tip={text.answering[`${shift}Tip`]}>
              <Switch aria-label={text.answering[`${shift}Label`]} checked={answering[shift]} disabled={disabled || blocked && !answering[shift]} onCheckedChange={(on) => answer({ [shift]: on })} />
            </SettingsRow>
          ))}
        </section>
      ) : null}
      {agent && instructions !== null ? (
        <Drawer open size="md" title={t.instructions(agent.name)} titlebarPlatform={platformName} busy={busy} closeOnBackdrop={false} onCancel={() => setInstructions(null)}
          footer={<><Button disabled={busy} onClick={() => setInstructions(null)}>{text.cancel}</Button>
            <Button variant="primary" loading={busy} disabled={disabled || instructions.trim() === agent.instructions} onClick={() => save({}, instructions)}>{t.saveInstructions}</Button></>}>
          <Field label={t.instructions(agent.name)} tip={t.instructionsTip} hint={agent.model ? t.model(agent.model) : t.noModel}>
            <Textarea rows={6} maxLength={1000} placeholder={t.placeholder} value={instructions} disabled={busy} onChange={(event) => setInstructions(event.target.value)} />
          </Field>
        </Drawer>
      ) : null}
    </Stack>
  );
}

function replyLabel(queue, agent, options, t, defaultModel) {
  if (queue.useDefaultModel) {
    const source = queue.destination;
    const model = source?.modelId ? options.models?.find((item) => item.id === source.modelId)?.name : defaultModel;
    return [t.modelMode, model || t.unavailable, source?.roleName].filter(Boolean).join(' · ');
  }
  if (queue.agentId && !agent) return t.unavailable;
  if (agent) return [queue.destination ? t.runtime : t.legacy, agent.name].join(' · ');
  return t.setup;
}

function ReplyEditor({ queue, options, agents, text, defaultModel, busy, platformName, onClose, onSave }) {
  const t = text.agents;
  const { models = [], templates = [] } = options;
  const legacy = !queue.destination && queue.agentId;
  const [mode, setMode] = useState(queue.destination?.mode ?? (legacy ? 'legacy' : queue.useDefaultModel ? 'model' : 'off'));
  const [agentId, setAgentId] = useState(queue.destination?.agentId ?? 0);
  const [modelId, setModelId] = useState(queue.destination?.modelId ?? '');
  const [roleName, setRoleName] = useState(queue.destination?.roleName ?? '');
  const [persona, setPersona] = useState(queue.destination?.persona ?? '');
  const [instructions, setInstructions] = useState(queue.destination?.instructions ?? '');
  const [templateId, setTemplateId] = useState('');
  const template = templates.find((item) => item.id === templateId);
  const ready = (agent) => ['online', 'wake'].includes(agent.visitorStatus);
  const valid = mode === 'runtime' ? agents.some((item) => item.id === agentId && ready(item))
    : mode === 'model' ? (modelId ? models.some((item) => item.id === modelId) : !!defaultModel) : mode === 'off';
  function apply() {
    let destination = null;
    if (mode === 'runtime') destination = { mode, agentId, instructions };
    if (mode === 'model') destination = { mode, modelId, roleName, persona };
    onSave({ destination, useDefaultModel: mode === 'model', agentId: destination?.agentId ?? 0, auto: mode !== 'off' && queue.auto });
  }
  return <Drawer open title={t.agentFor(queue.name)} size="md" titlebarPlatform={platformName} busy={busy} closeOnBackdrop={false} onCancel={onClose}
    footer={<><Button disabled={busy} onClick={onClose}>{text.cancel}</Button><Button variant="primary" loading={busy} disabled={!valid || busy} onClick={apply}>{text.save}</Button></>}>
    <Stack gap="md">
      <Field label={t.source} tip={t.tip}>
        <Select value={mode} disabled={busy} onChange={(event) => setMode(event.target.value)}>
          <option value="off">{t.none}</option>
          <option value="model">{t.modelMode}</option>
          <option value="runtime">{t.runtime}</option>
          {legacy ? <option value="legacy">{t.legacy}</option> : null}
        </Select>
      </Field>
      {mode === 'model' && <>
        <Field label={t.replyModel}><Select value={modelId} disabled={busy} onChange={(event) => setModelId(event.target.value)}>
          <option value="">{t.defaultModel(defaultModel)}</option>
          {modelId && !valid && <option value={modelId} disabled>{t.unavailable}</option>}
          {models.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </Select></Field>
        {templates.length > 0 && <Field label={t.template} tip={t.importTip}>
          <Select value={templateId} disabled={busy} onChange={(event) => setTemplateId(event.target.value)}>
            <option value="">{t.chooseTemplate}</option>
            {templates.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </Select>
        </Field>}
        {template && <Button disabled={busy} onClick={() => {
          setRoleName(template.name);
          setPersona(template.persona);
          if (!modelId && models.some((model) => model.id === template.modelId)) setModelId(template.modelId);
          setTemplateId('');
        }}>{t.import}</Button>}
        <Field label={t.roleName}><Input disabled={busy} value={roleName} maxLength={80} onChange={(event) => setRoleName(event.target.value)} /></Field>
        <Field label={t.persona} tip={t.importTip}><Textarea rows={6} disabled={busy} value={persona} onChange={(event) => setPersona(event.target.value)} /></Field>
      </>}
      {mode === 'runtime' && <>
        <Field label={t.runtime} tip={t.runtimeTip}>
          <Select value={agentId} disabled={busy} onChange={(event) => setAgentId(Number(event.target.value))}>
            <option value="0" disabled>{t.chooseAgent}</option>
            {agentId > 0 && !agents.some((item) => item.id === agentId) && <option value={agentId} disabled>{t.unavailable}</option>}
            {agents.map((item) => <option key={item.id} value={item.id} disabled={!ready(item)}>{item.name} · {t.status[item.visitorStatus] ?? t.unavailable}</option>)}
          </Select>
        </Field>
        {!agents.some(ready) && <Notice tone="warning">{t.runtimeTip}</Notice>}
        <Field label={t.notes}><Textarea rows={4} maxLength={2000} disabled={busy} value={instructions} onChange={(event) => setInstructions(event.target.value)} /></Field>
      </>}
    </Stack>
  </Drawer>;
}

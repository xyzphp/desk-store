import { useCallback, useEffect, useState } from 'react';
import {
  Button, CheckboxGroup, Drawer, Field, HelpTip, Icon, IconButton, Inline, Input, InputNumber, List, ListItem, MultiSelect, Notice, SegmentedControl, Select, SettingsRow, SortableList, Stack, Switch, Tag, TagInput, Textarea, Toolbar, ToolbarActions,
} from '@xyzos/desk-ui';
import { canConfigureChannels, confirm, configureChannels, hasChannelSetup, openApp, setupChannel, support, toast } from './bridge.js';
import { useAction } from './hooks.js';
import { EmptyWithActions, LoadState } from './shared.jsx';

const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai';

/** 弹层底部的取消和保存。 */
function Actions({ text, busy, disabled, onClose, onSave }) {
  return <><Button disabled={busy} onClick={onClose}>{text.cancel}</Button><Button variant="primary" loading={busy} disabled={disabled} onClick={onSave}>{text.save}</Button></>;
}

export function Queues({ text, manage, onEdit, onChanged, onConnect }) {
  const t = text.queues;
  const [busy, run] = useAction(useCallback((message) => toast(message, 'error'), []));
  if (!manage.data) return <LoadState state={manage} text={text} />;
  const { queues, entries } = manage.data;
  const remove = (queue) => run(async () => {
    if (!(await confirm({ title: t.removeTitle(queue.name), message: t.removeMessage, okText: text.delete, danger: true }))) return;
    await support('DELETE', `queues/${queue.id}`);
    toast(t.removed);
    await manage.reload();
    onChanged();
  });
  return queues.length === 0 ? <EmptyWithActions>{t.empty}</EmptyWithActions> : (
    <Stack gap="sm">
      <List aria-label={text.settings.tabs.queues}>
        {queues.map((queue) => (
          <ListItem key={queue.id} icon="users" title={queue.name}
            subtitle={[t.memberCount(queue.members.length), queue.mode === 'manual' ? t.manual : t.auto, t.aiModes[queue.aiMode], queue.openConversations ? t.openCount(queue.openConversations) : ''].filter(Boolean).join(' · ')}
            trailing={!queue.members.some((member) => member.allowed !== false) ? <Tag tone="warning">{t.missingStaff}</Tag> : null}
            onSelect={() => onEdit({ queue })}
            actions={<IconButton icon="trash-2" variant="quiet" label={`${text.delete} ${queue.name}`} disabled={busy} onClick={() => remove(queue)} />} />
        ))}
      </List>
      {!entries.some((entry) => entry.queues.length) ? <div><Button icon="plug" onClick={onConnect}>{text.settings.connectEntry}</Button></div> : null}
    </Stack>
  );
}

export function QueueDrawer({ queue, text, accounts, bases, sharing, answers, platformName, onClose, onSaved, initialTab = 'members' }) {
  const t = text.queues;
  const [tab, setTab] = useState(initialTab);
  const [form, setForm] = useState(() => ({
    name: queue.name ?? '', publicName: queue.publicName && queue.publicName !== queue.name ? queue.publicName : '', description: queue.description ?? '', mode: queue.mode ?? 'auto',
    capacity: queue.capacity ?? 5, waitMinutes: queue.waitMinutes ?? 3, hours: queue.hours ?? null,
    members: (queue.members ?? []).map(({ id, name, backup, allowed }) => ({ id, name, backup, allowed })),
    aiMode: queue.aiMode ?? 'off', knowledge: (queue.knowledge ?? []).filter((id) => bases.some((base) => base.id === id)), personalKnowledge: queue.personalKnowledge ?? false, humanTopics: queue.humanTopics ?? [], shared: queue.shared ?? true,
  }));
  const [error, setError] = useState('');
  const [busy, run] = useAction(setError);
  const set = (patch) => setForm((current) => ({ ...current, ...patch }));
  const setHours = (patch) => set({ hours: { ...form.hours, ...patch } });
  // 失去权限的客服仍列出来，方便移除。
  const choices = [...accounts, ...form.members.filter((member) => !accounts.some((account) => account.id === member.id))];
  const choose = (ids) => set({
    members: ids.map((id) => form.members.find((member) => String(member.id) === id) ?? { ...accounts.find((account) => String(account.id) === id), backup: false, allowed: true }),
  });
  const save = () => run(async () => {
    setError('');
    if (form.aiMode === 'answer' && queue.aiMode !== 'answer' && !(await confirm({ title: t.answerTitle(form.name.trim()), message: t.answerMessage, okText: t.answerOk }))) return;
    const body = {
      name: form.name.trim(), publicName: form.publicName.trim(), description: form.description.trim(), mode: form.mode, capacity: form.capacity ?? 5, waitMinutes: form.waitMinutes ?? 0,
      hours: form.hours, members: form.members.map(({ id, backup }) => ({ id, backup })),
      aiMode: form.aiMode, knowledge: form.knowledge, personalKnowledge: form.personalKnowledge, ...(answers ? { humanTopics: form.humanTopics } : {}), ...(sharing ? { shared: form.shared } : {}), revision: queue.revision ?? 0,
    };
    await support(queue.id ? 'PUT' : 'POST', queue.id ? `queues/${queue.id}` : 'queues', { body });
    toast(queue.id ? text.saved : t.created);
    onSaved();
  });
  const unfounded = form.aiMode === 'answer' && form.knowledge.length === 0 && !form.personalKnowledge;
  const badHours = form.hours && (form.hours.days.length === 0 || !form.hours.from || !form.hours.to || form.hours.from === form.hours.to);
  const issue = !form.name.trim() ? 'members' : badHours ? 'routing' : unfounded ? 'ai' : '';
  return (
    <Drawer open size="md" title={queue.id ? t.editTitle(queue.name) : t.add} busy={busy} closeOnBackdrop={false} titlebarPlatform={platformName} onCancel={onClose}
      footer={<Actions text={text} busy={busy} disabled={!!issue} onClose={onClose} onSave={save} />}>
      <Stack gap="md" className="cs-form">
        <SegmentedControl aria-label={text.settings.tabs.queues} variant="settings" value={tab} onChange={setTab}
          options={Object.entries(t.tabs).map(([value, label]) => ({ value, label }))} />
        {error ? <Notice tone="error">{error}</Notice> : null}
        {issue && (issue !== 'members' || tab !== issue) ? (
          <Notice tone="warning">{t.issues[issue]} {tab !== issue ? <Button variant="quiet" onClick={() => setTab(issue)}>{t.tabs[issue]}</Button> : null}</Notice>
        ) : null}
        {tab === 'members' ? (
          <>
            <Field label={t.name} required><Input value={form.name} maxLength={40} disabled={busy} onChange={(event) => set({ name: event.target.value })} /></Field>
            <Field label={t.members} tip={`${t.membersTip} ${t.roleTip}`}>
              <MultiSelect value={form.members.map((member) => String(member.id))} disabled={busy} onValueChange={choose}>
                {choices.map((account) => <option key={account.id} value={String(account.id)}>{account.name}</option>)}
              </MultiSelect>
            </Field>
            {form.members.length > 0 ? (
              <ul className="cs-members" aria-label={t.members}>
                {form.members.map((member) => (
                  <li key={member.id}>
                    <span className="cs-member-name">{member.name}{member.allowed === false ? <Tag tone="warning">{t.noAccess}</Tag> : null}</span>
                    <SegmentedControl aria-label={t.role(member.name)} value={member.backup ? 'backup' : 'first'} disabled={busy}
                      options={[{ value: 'first', label: t.first }, { value: 'backup', label: t.backup }]}
                      onChange={(value) => set({ members: form.members.map((other) => (other.id === member.id ? { ...other, backup: value === 'backup' } : other)) })} />
                  </li>
                ))}
              </ul>
            ) : null}
            <Field label={t.publicName} tip={t.publicNameTip}><Input value={form.publicName} maxLength={20} placeholder={form.name.slice(0, 20)} disabled={busy} onChange={(event) => set({ publicName: event.target.value })} /></Field>
            <Field label={t.description} tip={t.descriptionTip}><Textarea rows={2} maxLength={200} value={form.description} disabled={busy} onChange={(event) => set({ description: event.target.value })} /></Field>
          </>
        ) : null}
        {tab === 'routing' ? (
          <>
            <SettingsRow label={t.mode} tip={t.modeTip}>
              <SegmentedControl aria-label={t.mode} value={form.mode} disabled={busy} options={[{ value: 'auto', label: t.auto }, { value: 'manual', label: t.manual }]} onChange={(mode) => set({ mode })} />
            </SettingsRow>
            <SettingsRow label={t.capacity} tip={t.capacityTip}>
              <InputNumber aria-label={t.capacity} min={1} max={10} precision={0} unit={t.people || undefined} value={form.capacity} disabled={busy} onValueChange={(capacity) => set({ capacity })} />
            </SettingsRow>
            <SettingsRow label={t.wait} tip={t.waitTip}>
              <InputNumber aria-label={t.wait} min={0} max={1440} precision={0} unit={t.minutes} value={form.waitMinutes} disabled={busy} onValueChange={(waitMinutes) => set({ waitMinutes })} />
            </SettingsRow>
            {sharing ? (
              <SettingsRow label={t.shared} tip={t.sharedTip}>
                <Switch aria-label={t.shared} checked={form.shared} disabled={busy} onCheckedChange={(shared) => set({ shared })} />
              </SettingsRow>
            ) : null}
            <SettingsRow label={t.hours} tip={t.zoneTip(form.hours?.zone ?? localZone)}>
              <SegmentedControl aria-label={t.hours} value={form.hours ? 'fixed' : 'always'} disabled={busy} options={[{ value: 'always', label: t.allDay }, { value: 'fixed', label: t.fixed }]}
                onChange={(value) => set({ hours: value === 'fixed' ? (form.hours ?? { days: [1, 2, 3, 4, 5], from: '09:00', to: '18:00', zone: localZone }) : null })} />
            </SettingsRow>
            {form.hours ? (
              <>
                <CheckboxGroup label={t.days} required disabled={busy} direction="horizontal" value={form.hours.days.map(String)}
                  options={t.dayNames.map((label, index) => ({ value: String(index + 1), label }))} onValueChange={(days) => setHours({ days: days.map(Number).sort() })} />
                <div className="cs-pair">
                  <Field label={t.from} required><Input type="time" value={form.hours.from} disabled={busy} onChange={(event) => setHours({ from: event.target.value.slice(0, 5) })} /></Field>
                  <Field label={t.to} required><Input type="time" value={form.hours.to} disabled={busy} onChange={(event) => setHours({ to: event.target.value.slice(0, 5) })} /></Field>
                </div>
              </>
            ) : null}
          </>
        ) : null}
        {tab === 'ai' ? (
          <>
            <Field label={t.ai} tip={t.aiTip}>
              <SegmentedControl variant="settings" aria-label={t.ai} value={form.aiMode} disabled={busy} onChange={(aiMode) => set({ aiMode })}
                options={['off', 'draft', ...(answers ? ['answer'] : [])].map((value) => ({ value, label: t.aiModes[value] }))} />
            </Field>
            {form.aiMode !== 'off' ? (
              <>
                <Field label={t.knowledge} tip={t.knowledgeTip} hint={bases.length === 0 ? t.noKnowledge : undefined}>
                  <MultiSelect value={form.knowledge} disabled={busy || bases.length === 0} onValueChange={(knowledge) => set({ knowledge })}>
                    {bases.map((base) => <option key={base.id} value={base.id}>{base.name}</option>)}
                  </MultiSelect>
                </Field>
                <SettingsRow label={t.personalKnowledge} tip={t.personalKnowledgeTip}>
                  <Switch aria-label={t.personalKnowledge} checked={form.personalKnowledge} disabled={busy} onCheckedChange={(personalKnowledge) => set({ personalKnowledge })} />
                </SettingsRow>
                {form.aiMode === 'answer' ? (
                  <Field label={t.topics} tip={t.topicsTip}>
                    <TagInput aria-label={t.topics} placeholder={t.topicsPlaceholder} value={form.humanTopics} maxTags={20} disabled={busy} onValueChange={(topics) => set({ humanTopics: topics.map((topic) => topic.slice(0, 20)) })} />
                  </Field>
                ) : null}
              </>
            ) : null}
          </>
        ) : null}
      </Stack>
    </Drawer>
  );
}

const entryTones = { ready: 'success', off: 'muted', connecting: 'warning' };

export function Entries({ text, manage, onEdit, onChanged }) {
  const t = text.entries;
  const [busy, run] = useAction(useCallback((message) => toast(message, 'error'), []));
  if (!manage.data) return <LoadState state={manage} text={text} />;
  const { entries, queues, canConnect, canAddSites } = manage.data;
  const staffed = queues.filter((queue) => queue.members.some((member) => member.allowed !== false));
  const setup = hasChannelSetup();
  const choices = [];
  if (canConfigureChannels() && (canAddSites || canConnect)) choices.push({ id: 'existing', icon: 'plug', label: t.existing, description: t.existingTip });
  if (canAddSites) {
    if (setup) choices.push({ id: 'page', icon: 'link', label: t.page, description: t.pageTip });
    choices.push({ id: 'widget', icon: 'globe', label: setup ? t.widget : t.website, description: setup ? t.widgetTip : t.websiteTip });
  }
  if (canConnect) choices.push({ id: 'feishu', icon: 'message-circle', label: t.feishu, description: setup ? t.botTip : t.legacyBot });
  const configure = (kind, entry) => run(async () => {
    if (kind === 'existing') {
      const grant = await configureChannels();
      if (!grant) return;
      const latest = await manage.reload();
      onChanged();
      const connected = latest?.entries.find((item) => item.id === grant.id);
      if (grant.mode === 'receive' && connected) onEdit({ entry: connected });
      return;
    }
    if (!setup) {
      const section = kind === 'feishu' ? 'message-channel-management' : 'connected-sites';
      if (await openApp('settings', { section }) === false) toast(t.failed, 'error');
      return;
    }
    if (await setupChannel(kind, entry?.id)) {
      await manage.reload();
      onChanged();
    }
  });
  const needsTeam = !staffed.length;
  return (
    <>
      <Toolbar title={<span className="cs-title">{text.settings.tabs.entries}<HelpTip text={t.tip} /></span>}>
        <ToolbarActions><IconButton variant="quiet" icon="refresh-cw" label={t.refresh} disabled={manage.loading} onClick={manage.reload} /></ToolbarActions>
      </Toolbar>
      <div className="cs-scroll">
        <div className="cs-settings-body cs-pad">
          {manage.error ? <Notice tone="error">{manage.error}</Notice> : null}
          <section className="cs-section" data-guide="channels">
            {needsTeam ? (
              <div className="cs-setup">
                <strong>{queues.length ? text.queues.missingStaff : text.queues.empty}</strong>
                <Button variant="primary" icon={queues.length ? 'users' : 'plus'} onClick={() => onEdit({ queue: queues[0] ?? {} })}>
                  {queues.length ? text.queues.addMembers : text.queues.add}
                </Button>
              </div>
            ) : null}
            {choices.length ? (
              <>
                <h3 className="cs-subtitle">{t.add}</h3>
                <List aria-label={t.add}>
                  {choices.map((choice) => (
                    <ListItem key={choice.id} icon={choice.icon} title={choice.label} subtitle={choice.description}
                      trailing={<Icon name={setup ? 'plus' : 'external-link'} size={16} />} disabled={busy} onSelect={() => configure(choice.id)} />
                  ))}
                </List>
              </>
            ) : null}
          </section>
          <section className="cs-section" data-guide="entry-list">
            <h3 className="cs-subtitle">{t.list}</h3>
            {!entries.length ? <EmptyWithActions>{canAddSites || canConnect ? t.empty : t.askAdmin}</EmptyWithActions> : (
              <List aria-label={t.list}>
                {entries.map((entry) => {
                  const bound = entry.queues.map((id) => queues.find((queue) => queue.id === id)).filter(Boolean);
                  const missing = !bound.length ? t.unbound : !bound.some((queue) => staffed.includes(queue)) ? text.queues.missingStaff : '';
                  const problem = missing;
                  const web = entry.platform === 'web';
                  const editable = setup && (web ? canAddSites : canConnect && entry.platform === 'feishu');
                  const type = web ? t[entry.kind] ?? t.website : t.feishu;
                  const install = entry.kind === 'page' ? t.link : entry.kind === 'widget' ? t.code : t.install;
                  return (
                    <ListItem key={entry.id} icon={web ? entry.kind === 'page' ? 'link' : 'globe' : 'message-circle'} title={entry.name}
                      disabled={busy} onSelect={() => onEdit({ entry })}
                      subtitle={`${type} · ${bound.length ? bound.map((queue) => queue.name).join(' → ') : t.noQueues}`}
                      actions={editable ? <span className="cs-inline"><Button size="sm" disabled={busy} onClick={() => configure('edit', entry)}>{t.connection}</Button>{web && <Button size="sm" disabled={busy} aria-label={`${entry.name} · ${install}`} onClick={() => configure('install', entry)}>{install}</Button>}</span> : null}
                      trailing={<Tag tone={problem ? 'warning' : entryTones[entry.status] ?? 'danger'} shape="pill" dot>{problem || t.states[entry.status] || t.states.failed}</Tag>} />
                  );
                })}
              </List>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

export function EntryDrawer({ entry, text, queues, model, platformName, onClose, onSaved }) {
  const t = text.entries;
  const [bound, setBound] = useState(entry.queues);
  const [mode, setMode] = useState(entry.mode);
  const [welcome, setWelcome] = useState(entry.welcome);
  const [rules, setRules] = useState(() => entry.rules.map((rule, index) => ({ ...rule, key: index })));
  const [error, setError] = useState('');
  const [busy, run] = useAction(setError);
  const name = (id) => queues.find((queue) => queue.id === id)?.name ?? '';
  const free = queues.filter((queue) => !bound.includes(queue.id));
  const unbind = (id) => {
    setBound(bound.filter((other) => other !== id));
    setRules(rules.filter((rule) => rule.queueId !== id));
  };
  const change = (key, patch) => setRules(rules.map((rule) => (rule.key === key ? { ...rule, ...patch } : rule)));
  const save = () => run(async () => {
    setError('');
    await support('PUT', `entries/${entry.id}`, {
      body: { welcome: welcome.trim(), mode, queues: bound, rules: rules.map(({ words, queueId }) => ({ words, queueId })), revision: entry.revision },
    });
    toast(text.saved);
    onSaved();
  });
  return (
    <Drawer open size="md" title={t.editTitle(entry.name)} busy={busy} closeOnBackdrop={false} titlebarPlatform={platformName} onCancel={onClose}
      footer={<Actions text={text} busy={busy} disabled={rules.some((rule) => rule.words.length === 0)} onClose={onClose} onSave={save} />}>
      <Stack gap="md" className="cs-form">
        {error ? <Notice tone="error">{error}</Notice> : null}
        <section className="cs-section">
          <h3 className="cs-subtitle">{t.queues}<HelpTip text={t.queuesTip} /></h3>
          <SortableList label={t.queueOrder} items={bound.map((id) => ({ id, label: name(id) }))} showMoveButtons disabled={busy} onOrderChange={(ids) => setBound([...ids])}
            renderItem={(item) => <span className="cs-inline"><span className="cs-member-name">{item.label}</span><IconButton icon="x" variant="quiet" label={`${text.remove} ${item.label}`} disabled={busy} onClick={() => unbind(item.id)} /></span>} />
          {free.length > 0 && bound.length < 10 ? (
            <Select aria-label={t.addQueue} value="" disabled={busy} onChange={(event) => event.target.value && setBound([...bound, event.target.value])}>
              <option value="">{t.addQueue}</option>
              {free.map((queue) => <option key={queue.id} value={queue.id}>{queue.name}</option>)}
            </Select>
          ) : null}
        </section>
        <Field label={t.mode} tip={`${t.modeTip} ${t.modeTips[mode]}`}>
          <Select value={mode} disabled={busy} onChange={(event) => setMode(event.target.value)}>
            {Object.entries(t.modes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Select>
        </Field>
        {mode === 'smart' && !model ? <Notice tone="warning">{t.noModel}</Notice> : null}
        <Field label={t.welcome} tip={t.welcomeTip}><Textarea rows={3} maxLength={300} value={welcome} disabled={busy} onChange={(event) => setWelcome(event.target.value)} /></Field>
        <section className="cs-section">
          <h3 className="cs-subtitle">{t.rules}<HelpTip text={t.rulesTip} /></h3>
          {rules.map((rule) => (
            <div key={rule.key} className="cs-rule">
              <TagInput aria-label={t.words} placeholder={t.wordsPlaceholder} value={rule.words} maxTags={20} disabled={busy} onValueChange={(words) => change(rule.key, { words: words.map((word) => word.slice(0, 20)) })} />
              <Select aria-label={t.ruleQueue} value={rule.queueId} disabled={busy} onChange={(event) => change(rule.key, { queueId: event.target.value })}>
                {bound.map((id) => <option key={id} value={id}>{name(id)}</option>)}
              </Select>
              <IconButton icon="x" variant="quiet" label={t.removeRule} disabled={busy} onClick={() => setRules(rules.filter((other) => other.key !== rule.key))} />
            </div>
          ))}
          <div><Button size="sm" icon="plus" disabled={busy || bound.length === 0 || rules.length >= 20}
            onClick={() => setRules([...rules, { key: Math.max(0, ...rules.map((rule) => rule.key + 1)), words: [], queueId: bound[0] }])}>{t.addRule}</Button></div>
        </section>
      </Stack>
    </Drawer>
  );
}

/** 保留时间，以及是否允许在手机上接待。 */
export function Others({ text, manage, onChanged }) {
  const t = text.settings;
  const saved = manage.data?.settings;
  const [days, setDays] = useState(saved?.retentionDays ?? null);
  const [busy, run] = useAction(useCallback((message) => toast(message, 'error'), []));
  useEffect(() => { if (saved) setDays(saved.retentionDays); }, [saved]);
  if (!saved) return <LoadState state={manage} text={text} />;
  const put = async (patch) => {
    await support('PUT', 'settings', { body: { retentionDays: saved.retentionDays, revision: saved.revision, ...patch } });
    toast(text.saved);
    await manage.reload();
    onChanged();
  };
  const save = () => run(async () => {
    if (days < saved.retentionDays && !(await confirm({ title: t.shorterTitle(days), message: t.shorterMessage, okText: t.shorterOk, danger: true }))) return;
    await put({ retentionDays: days });
  });
  const allow = (phone) => run(async () => {
    if (!(await confirm(phone ? { title: t.phoneTitle, message: t.phoneMessage, okText: t.phoneOk } : { title: t.phoneOffTitle, message: t.phoneOffMessage, okText: t.phoneOffOk }))) return;
    await put({ phone });
  });
  return (
    <Stack gap="md">
      {saved.phone === undefined ? null : (
        <SettingsRow label={t.phone} tip={t.phoneTip}>
          <Switch aria-label={t.phone} checked={saved.phone} disabled={busy} onCheckedChange={allow} />
        </SettingsRow>
      )}
      <SettingsRow label={t.retention} tip={t.retentionTip}>
        <Inline gap="sm" wrap={false}>
          <InputNumber aria-label={t.retention} min={7} max={3650} precision={0} unit={t.days} value={days} disabled={busy} onValueChange={setDays} />
          <Button variant="primary" loading={busy} disabled={!days || days === saved.retentionDays} onClick={save}>{text.save}</Button>
        </Inline>
      </SettingsRow>
    </Stack>
  );
}

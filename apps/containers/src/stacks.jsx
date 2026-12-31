import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Button, Checkbox, CodeBlock, Drawer, DropdownMenu, EmptyState, Field, HelpTip, IconButton, Input, List, ListGroup, ListItem, MenuItem, MenuSeparator,
  Modal, Notice, PasswordInput, SearchField, SegmentedControl, Stack, Table, Tabs, Tag, Text, Textarea,
} from '@xyzos/desk-ui';
import { confirm, engine, toast } from './bridge.js';
import { envNames, formatAgo, formatTime } from './format.js';
import { useAction, useLoad } from './hooks.js';
import { Fact, Facts, LoadState, PageHeader, StateTag } from './shared.jsx';

const stateTones = { running: 'success', partial: 'warning', stopped: 'muted', down: 'muted', deploying: 'info', failed: 'danger', new: 'muted' };

function stackState(stack, jobs) {
  if (jobs.some((job) => job.state === 'running' && job.stackId === stack.id)) return 'deploying';
  if (stack.state === 'failed') return 'failed';
  if (stack.state === 'draft') return 'new';
  if (stack.state === 'down') return 'down';
  if (!stack.total || !stack.running) return 'stopped';
  return stack.running < stack.total ? 'partial' : 'running';
}

function StackTag({ stack, jobs, text }) {
  const state = stackState(stack, jobs);
  return <Tag tone={stateTones[state]} shape="pill" dot>{text.stacks.states[state]}</Tag>;
}

export function Stacks({ text, host, view, update, navigate, onJob, platformName, jobs }) {
  const s = text.stacks;
  const running = jobs.filter((job) => job.state === 'running' && job.stackId).length;
  const list = useLoad(() => engine('GET', 'stacks', { host }), `${host}:${running}`, 10_000);
  const [query, setQuery] = useState('');
  const [editor, setEditor] = useState(null);
  const [busy, run] = useAction(useCallback((message) => toast(message, 'error'), []));
  const stacks = (list.data?.stacks ?? []).filter((stack) => !query || stack.project.includes(query.trim().toLowerCase()));
  const external = (list.data?.external ?? []).filter((item) => !query || item.project.includes(query.trim().toLowerCase()));
  const selected = (list.data?.stacks ?? []).find((stack) => stack.id === view.stack);

  const adopt = (item) => run(async () => {
    if (!(await confirm({ title: s.adoptTitle(item.project), message: s.adoptMessage, okText: s.adopt }))) return;
    const result = await engine('POST', 'stacks/adopt', { host, body: { project: item.project } });
    toast(s.adopted);
    await list.reload();
    if (result.stack?.id) update({ stack: result.stack.id });
  });

  return (
    <div className="cm-split" data-detail={!!view.stack}>
      <section className="cm-list-pane" aria-label={text.sections.stacks}>
        <PageHeader title={text.sections.stacks}>
          <IconButton variant="quiet" icon="plus" label={s.newStack} disabled={list.data && !list.data.stacksDir} onClick={() => setEditor({})} />
        </PageHeader>
        <div className="cm-list-tools">
          <SearchField placeholder={s.search} value={query} onChange={(event) => setQuery(event.target.value.slice(0, 48))} />
        </div>
        <div className="cm-scroll">
          {list.data && !list.data.stacksDir ? <Notice tone="warning">{text.overview.stacksDirMissing}</Notice> : null}
          {!list.data ? <LoadState state={list} text={text} /> : stacks.length + external.length === 0 ? <EmptyState>{s.empty}</EmptyState> : (
            <List aria-label={text.sections.stacks}>
              {stacks.map((stack) => (
                <ListItem key={stack.id} icon="layers" title={stack.project} selected={stack.id === view.stack} showSelectionMark={false}
                  subtitle={`${s.revision(stack.deployedRevision || stack.revision)} · ${stack.running}/${stack.total}`}
                  trailing={<StackTag stack={stack} jobs={jobs} text={text} />} onSelect={() => update({ stack: stack.id })} />
              ))}
              {external.length ? (
                <ListGroup title={<span className="cm-title">{s.external}<HelpTip text={text.categoryTips.external} /></span>}>
                  {external.map((item) => (
                    <ListItem key={item.project} icon="layers" title={item.project} subtitle={`${item.running}/${item.total}`}
                      actions={item.adoptable
                        ? <Button size="sm" variant="quiet" disabled={busy} onClick={() => adopt(item)}>{s.adopt}</Button>
                        : <HelpTip text={s.adoptDisabled} />} />
                  ))}
                </ListGroup>
              ) : null}
            </List>
          )}
        </div>
      </section>
      <section className="cm-detail-pane" aria-label={selected?.project ?? s.select}>
        <Button className="cm-back" variant="quiet" icon="chevron-left" onClick={() => update({ stack: 0 })}>{text.backToList}</Button>
        {view.stack ? (
          <StackDetail key={`${host}:${view.stack}`} id={view.stack} text={text} host={host} view={view} update={update} navigate={navigate}
            jobs={jobs} onJob={onJob} onChanged={list.reload} onEdit={setEditor} />
        ) : <EmptyState>{s.select}</EmptyState>}
      </section>
      <StackEditor open={!!editor} seed={editor} text={text} host={host} platformName={platformName} onClose={() => setEditor(null)}
        onSaved={(result) => {
          setEditor(null);
          if (result.job) onJob();
          if (result.stack?.id) update({ stack: result.stack.id });
          list.reload();
        }} />
    </div>
  );
}

function StackDetail({ id, text, host, view, update, navigate, jobs, onJob, onChanged, onEdit }) {
  const s = text.stacks;
  const active = jobs.some((job) => job.state === 'running' && job.stackId === id);
  const detail = useLoad(() => engine('GET', `stacks/${id}`, { host }), `${id}:${active}`, active ? 3000 : 15_000);
  const [output, setOutput] = useState(null);
  const [busy, run] = useAction(useCallback((message) => toast(message, 'error'), []));
  const data = detail.data;
  if (!data) return <div className="cm-page"><LoadState state={detail} text={text} /></div>;
  const stack = { ...data.stack, running: data.services.filter((item) => item.state === 'running').length, total: data.services.length };

  const operate = (op, options = {}) => run(async () => {
    const titles = { stop: s.stopTitle, restart: s.restartTitle, down: s.downTitle, remove: s.removeTitle };
    // 连带删除数据卷时宿主会弹出系统密码确认，这里不再重复确认。
    if (titles[op] && !options.volumes) {
      const messages = { stop: text.detail.stopMessage, restart: text.detail.restartMessage, down: s.downMessage, remove: s.removeMessage };
      const ok = await confirm({
        title: titles[op](stack.project), message: messages[op], danger: op !== 'restart',
        okText: { stop: s.stop, restart: s.restart, down: s.down, remove: s.remove }[op],
      });
      if (!ok) return;
    }
    const result = op === 'remove'
      ? await engine('DELETE', `stacks/${id}`, { host, query: options.volumes ? { volumes: '1' } : {} })
      : await engine('POST', `stacks/${id}/${op}`, { host, body: { pull: !!options.pull, volumes: !!options.volumes } });
    toast(s.jobStarted);
    if (result?.job) onJob();
    if (op === 'remove') update({ stack: 0 });
    detail.reload();
    onChanged();
  });
  const rollback = (revision) => run(async () => {
    if (!(await confirm({ title: s.rollbackTitle(revision), message: s.rollbackMessage, okText: s.rollback }))) return;
    const result = await engine('PUT', `stacks/${id}`, { host, body: { fromRevision: revision } });
    toast(s.jobStarted);
    if (result.job) onJob();
    detail.reload();
    onChanged();
  });
  const showOutput = (revision) => run(async () => {
    const result = await engine('GET', `stacks/${id}/revisions/${revision}`, { host });
    setOutput({ revision, text: result.revision?.deployOutput || '' });
  });
  const edit = () => onEdit({ stack: data.stack, compose: data.current?.compose ?? '', envNames: data.current?.envNames ?? [], git: data.git });

  const deployed = data.stack.state !== 'draft' && data.stack.state !== 'down';
  const tabs = [
    {
      value: 'services', label: s.tabs.services, content: data.services.length ? (
        <div className="cm-table-card">
          <Table caption={s.tabs.services} rows={data.services} rowKey={(item) => item.id} onRowSelect={(item) => navigate('containers', { container: item.id })}
            columns={[
              { key: 'service', header: text.editor.services, render: (item) => item.service || item.name },
              { key: 'image', header: text.detail.image },
              { key: 'state', header: text.detail.uptime, render: (item) => <StateTag item={item} text={text} />, width: '120px' },
            ]} />
        </div>
      ) : <EmptyState compact>{s.noServices}</EmptyState>,
    },
    {
      value: 'compose', label: s.tabs.compose,
      content: data.current?.compose ? <CodeBlock code={data.current.compose} language="yaml" variant="inset" maxHeight={520} label="compose.yaml" /> : <EmptyState compact>—</EmptyState>,
    },
    {
      value: 'env', label: <span className="cm-title">{s.tabs.env}<HelpTip text={s.envTip} /></span>,
      content: data.current?.envNames?.length
        ? <div className="cm-chips">{data.current.envNames.map((name) => <Tag key={name} color="gray">{name}</Tag>)}</div>
        : <EmptyState compact>{s.envEmpty}</EmptyState>,
    },
    {
      value: 'history', label: data.git ? <span className="cm-title">{s.tabs.history}<HelpTip text={s.gitHistoryTip} /></span> : s.tabs.history,
      content: (
        <Stack gap="md">
          <div className="cm-table-card">
            <Table caption={s.tabs.history} rows={data.revisions} rowKey={(r) => String(r.revision)}
              columns={[
                { key: 'revision', header: '#', width: '64px', render: (r) => <>{r.revision}{r.revision === data.deployedRevision ? <Tag tone="success">✓</Tag> : null}</> },
                { key: 'source', header: s.revisionSource, width: '96px', render: (r) => s.source[r.source] ?? r.source },
                { key: 'createdAt', header: text.images.created, render: (r) => formatTime(r.deployedAt || r.createdAt) },
                { key: 'deployActor', header: s.actor, render: (r) => r.deployActor || '—' },
                { key: 'deployResult', header: s.result, width: '96px', render: (r) => (
                  <Tag tone={r.deployResult === 'succeeded' ? 'success' : r.deployResult === 'failed' ? 'danger' : 'muted'}>{s.results[r.deployResult] ?? r.deployResult}</Tag>
                ) },
                { key: 'actions', header: '', align: 'end', width: '200px', render: (r) => (
                  <span className="cm-row cm-row--end">
                    {r.deployedAt ? <Button size="sm" variant="quiet" disabled={busy} onClick={() => showOutput(r.revision)}>{s.viewOutput}</Button> : null}
                    {r.revision !== data.deployedRevision && !data.git ? <Button size="sm" variant="quiet" disabled={busy || active} onClick={() => rollback(r.revision)}>{s.rollback}</Button> : null}
                  </span>
                ) },
              ]} />
          </div>
          {data.lastOutput ? (
            <CodeBlock code={data.lastOutput} variant="inset" maxHeight={320} label={s.lastOutput} />
          ) : null}
        </Stack>
      ),
    },
  ];
  const tab = tabs.some((entry) => entry.value === view.stackTab) ? view.stackTab : 'services';

  return (
    <div className="cm-page">
      <PageHeader title={<>{stack.project} <StackTag stack={stack} jobs={jobs} text={text} /></>}>
        <Button size="sm" variant="primary" icon="play" disabled={busy || active} onClick={() => operate('deploy')}>{s.deploy}</Button>
        {deployed ? <Button size="sm" icon="refresh-cw" disabled={busy || active} title={s.updateTip} onClick={() => operate('pull', { pull: true })}>{s.update}</Button> : null}
        <Button size="sm" icon="pencil" disabled={busy} onClick={edit}>{text.edit}</Button>
        <DropdownMenu size="sm" variant="quiet" label={text.more} align="right" disabled={busy || active}>
          {deployed ? <MenuItem icon="play" onClick={() => operate('start')}>{s.start}</MenuItem> : null}
          {deployed ? <MenuItem icon="pause" onClick={() => operate('stop')}>{s.stop}</MenuItem> : null}
          {deployed ? <MenuItem icon="rotate-ccw" onClick={() => operate('restart')}>{s.restart}</MenuItem> : null}
          <MenuSeparator />
          {deployed ? <MenuItem icon="circle-off" onClick={() => operate('down')}>{s.down}</MenuItem> : null}
          {deployed ? <MenuItem icon="trash-2" onClick={() => operate('down', { volumes: true })}>{s.downVolumes}</MenuItem> : null}
          <MenuItem icon="trash-2" onClick={() => operate('remove')}>{s.remove}</MenuItem>
          <MenuItem icon="trash-2" onClick={() => operate('remove', { volumes: true })}>{s.removeVolumes}</MenuItem>
        </DropdownMenu>
      </PageHeader>
      <div className="cm-scroll cm-pad">
        <Stack gap="md">
          <Facts>
            <Fact label={s.facts.source}><Tag color="gray">{s.kinds[data.stack.source] ?? data.stack.source}</Tag></Fact>
            <Fact label={s.facts.revision}>{String(data.deployedRevision || data.stack.revision || '—')}</Fact>
            <Fact label={s.facts.deployed} title={data.stack.lastDeployedAt ? formatTime(data.stack.lastDeployedAt) : undefined}>
              {data.stack.lastDeployedAt ? formatAgo(data.stack.lastDeployedAt, text) : s.neverDeployed}
            </Fact>
            {data.git ? <Fact label={s.facts.repo} title={`${data.git.url}@${data.git.ref || 'HEAD'}`} wide>{`${data.git.url}@${data.git.ref || 'HEAD'}`}</Fact> : null}
            {data.stack.projectDir ? <Fact label={s.facts.dir} title={data.stack.projectDir} wide>{data.stack.projectDir}</Fact> : null}
          </Facts>
          {data.stack.lastError ? <Notice tone="error">{data.stack.lastError}</Notice> : null}
          {detail.error ? <Notice tone="warning">{detail.error}</Notice> : null}
          <Tabs aria-label={stack.project} items={tabs} value={tab} onChange={(value) => update({ stackTab: value })} />
        </Stack>
      </div>
      <Modal open={!!output} title={output ? s.outputTitle(output.revision) : ''} size="lg" surface="solid" draggable
        titlebarPlatform={platformName} onCancel={() => setOutput(null)}>
        {output?.text ? <CodeBlock code={output.text} variant="inset" maxHeight={480} /> : <EmptyState compact>—</EmptyState>}
      </Modal>
    </div>
  );
}

const emptyGit = { url: '', ref: '', composePath: 'compose.yaml', username: '', token: '' };

function StackEditor({ open, seed, text, host, platformName, onClose, onSaved }) {
  const e = text.editor;
  const editing = !!seed?.stack;
  const [project, setProject] = useState('');
  const [source, setSource] = useState('compose');
  const [compose, setCompose] = useState('');
  const [envMode, setEnvMode] = useState('keep');
  const [env, setEnv] = useState('');
  const [git, setGit] = useState(emptyGit);
  const [deploy, setDeploy] = useState(true);
  const [check, setCheck] = useState(null);
  const [error, setError] = useState('');
  const [busy, run] = useAction(setError);

  useEffect(() => {
    if (!open) return;
    setProject(seed?.stack?.project ?? '');
    setSource(seed?.git ? 'git' : 'compose');
    setCompose(seed?.compose ?? '');
    setEnvMode(editing ? 'keep' : 'replace');
    setEnv('');
    setGit(seed?.git ? { ...emptyGit, ...seed.git, token: '' } : emptyGit);
    setDeploy(true);
    setCheck(null);
    setError('');
  }, [open, seed, editing]);

  const body = () => {
    const payload = { project: project.trim() };
    if (source === 'git') payload.git = { url: git.url.trim(), ref: git.ref.trim(), composePath: git.composePath.trim(), username: git.username.trim(), token: git.token };
    else payload.compose = compose;
    if (envMode === 'replace') payload.env = env;
    return payload;
  };
  const runCheck = () => run(async () => {
    setError('');
    const result = await engine('POST', 'stacks/check', { host, body: body() });
    setCheck(result.check);
  });
  const save = () => run(async () => {
    setError('');
    const payload = { ...body(), deploy };
    const result = editing
      ? await engine('PUT', `stacks/${seed.stack.id}`, { host, body: payload })
      : await engine('POST', 'stacks', { host, body: payload });
    toast(result.job ? text.stacks.jobStarted : e.saved);
    onSaved(result);
  });
  const rejected = useMemo(() => (check?.risks ?? []).some((risk) => risk.level === 'reject'), [check]);
  const newNames = envNames(env);

  return (
    <Drawer open={open} title={editing ? e.editTitle(seed.stack.project) : e.newTitle} busy={busy} onCancel={onClose} size="lg" surface="solid"
      titlebarPlatform={platformName}
      footer={<>
        <Button onClick={onClose}>{text.cancel}</Button>
        <Button disabled={busy} onClick={runCheck}>{busy ? e.checking : e.check}</Button>
        <Button variant="primary" loading={busy} disabled={rejected || !project.trim()} onClick={save}>{deploy ? e.saveDeploy : e.saveOnly}</Button>
      </>}>
      <form className="cm-form" onSubmit={(event) => { event.preventDefault(); save(); }}>
        <Stack gap="lg">
          <Field label={e.project} tip={e.projectTip} required>
            <Input value={project} disabled={editing} maxLength={48} pattern="[a-z0-9][a-z0-9_-]*" onChange={(event) => setProject(event.target.value.toLowerCase())} />
          </Field>
          {seed?.stack?.source === 'adopted' ? null : (
            <Field label={e.sourceLabel}>
              <SegmentedControl variant="settings" aria-label={e.sourceLabel} value={source} onChange={(value) => { setSource(value); setCheck(null); }}
                options={[{ value: 'compose', label: text.stacks.kinds.compose }, { value: 'git', label: text.stacks.kinds.git }]} />
            </Field>
          )}
          {source === 'git' ? (
            <Stack gap="md">
              <Text tone="muted" size="sm" className="cm-title">{text.stacks.gitSource}<HelpTip text={e.gitTip} /></Text>
              <Field label={e.gitUrl} required>
                <Input value={git.url} placeholder={e.gitUrlPlaceholder} maxLength={500} onChange={(event) => setGit({ ...git, url: event.target.value })} />
              </Field>
              <div className="cm-grid-row">
                <Field label={e.gitRef}><Input value={git.ref} placeholder="main" maxLength={200} onChange={(event) => setGit({ ...git, ref: event.target.value })} /></Field>
                <Field label={e.gitPath}><Input value={git.composePath} maxLength={300} onChange={(event) => setGit({ ...git, composePath: event.target.value })} /></Field>
              </div>
              <div className="cm-grid-row">
                <Field label={e.gitUser}><Input value={git.username} autoComplete="off" maxLength={200} onChange={(event) => setGit({ ...git, username: event.target.value })} /></Field>
                <Field label={e.gitToken} hint={editing && seed.git ? e.gitTokenKeep : undefined}>
                  <PasswordInput value={git.token} autoComplete="new-password" maxLength={500} onChange={(event) => setGit({ ...git, token: event.target.value })} />
                </Field>
              </div>
            </Stack>
          ) : (
            <Field label={e.compose} required>
              <Textarea className="cm-code-input" rows={16} value={compose} placeholder={e.composePlaceholder} spellCheck={false}
                onChange={(event) => { setCompose(event.target.value); setCheck(null); }} />
            </Field>
          )}
          <Stack gap="sm">
            <Text strong className="cm-title">{e.env}<HelpTip text={text.stacks.envTip} /></Text>
            {editing ? (
              <SegmentedControl variant="settings" aria-label={e.env} value={envMode} onChange={setEnvMode}
                options={[{ value: 'keep', label: e.envKeep }, { value: 'replace', label: e.envReplace }]} />
            ) : null}
            {envMode === 'keep' ? (
              seed?.envNames?.length ? <div className="cm-chips">{seed.envNames.map((name) => <Tag key={name} color="gray">{name}</Tag>)}</div>
                : <Text tone="muted" size="sm">{text.stacks.envEmpty}</Text>
            ) : (
              <>
                <Textarea className="cm-code-input" rows={6} value={env} placeholder={e.envPlaceholder} spellCheck={false} autoComplete="off"
                  onChange={(event) => setEnv(event.target.value)} />
                {newNames.length ? <div className="cm-chips">{newNames.map((name) => <Tag key={name} color="gray">{name}</Tag>)}</div> : null}
              </>
            )}
          </Stack>
          <Checkbox checked={deploy} onChange={(event) => setDeploy(event.target.checked)}>{e.deployAfterSave}</Checkbox>
          {check ? <CheckResult check={check} text={text} /> : null}
          {error ? <Notice tone="error">{error}</Notice> : null}
        </Stack>
      </form>
    </Drawer>
  );
}

function CheckResult({ check, text }) {
  const e = text.editor;
  const risks = check.risks ?? [];
  return (
    <Stack gap="sm">
      <Text strong>{e.checkResult}</Text>
      <Table caption={e.services} rows={check.services ?? []} rowKey={(row) => row.name}
        columns={[
          { key: 'name', header: e.services },
          { key: 'image', header: text.detail.image, render: (row) => (row.build ? <Tag color="purple">{e.build}</Tag> : row.image) },
          { key: 'ports', header: text.detail.ports, render: (row) => row.ports?.join(', ') || '—' },
          { key: 'volumes', header: text.detail.mounts, render: (row) => row.volumes?.join(', ') || '—' },
        ]} />
      {risks.length ? (
        <Stack gap="xs">
          <Text strong>{e.risks}</Text>
          {risks.some((risk) => risk.level === 'reject') ? <Notice tone="error">{e.rejected}</Notice> : null}
          {risks.map((risk, index) => (
            <Notice key={`${risk.code}:${index}`} tone={risk.level === 'reject' ? 'error' : risk.level === 'high' ? 'warning' : 'info'}>{risk.text}</Notice>
          ))}
        </Stack>
      ) : <Notice tone="success">{e.noRisks}</Notice>}
    </Stack>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { Button, EmptyState, Field, HelpTip, Input, Modal, Notice, SearchField, Stack, Switch, Table, Tag, Text } from '@xyzos/desk-ui';
import { confirm, engine, toast } from './bridge.js';
import { formatBytes } from './format.js';
import { useAction, useLoad } from './hooks.js';
import { LoadState, PageHeader } from './shared.jsx';

function UsedBy({ names, text, empty }) {
  if (!names?.length) return <Text tone="muted" size="sm">{empty}</Text>;
  return <span title={names.join('\n')}>{names.length > 2 ? `${names.slice(0, 2).join(', ')} +${names.length - 2}` : names.join(', ')}</span>;
}

function DeleteCell({ row, busy, text, onDelete }) {
  if (row.protected) return <HelpTip text={row.protected} />;
  if (row.usedBy?.length) return null;
  return <Button size="sm" variant="quiet" icon="trash-2" aria-label={text.delete} disabled={busy} onClick={() => onDelete(row)} />;
}

function CreateModal({ open, title, text, platformName, onClose, onSubmit, children }) {
  const [error, setError] = useState('');
  const [busy, run] = useAction(setError);
  useEffect(() => {
    if (open) setError('');
  }, [open]);
  const submit = () => run(async () => {
    setError('');
    await onSubmit();
  });
  return (
    <Modal open={open} title={title} size="sm" busy={busy} titlebarPlatform={platformName} onCancel={onClose}
      footer={<><Button onClick={onClose}>{text.cancel}</Button><Button variant="primary" loading={busy} onClick={submit}>{text.create}</Button></>}>
      <form onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <Stack gap="md">
          {children}
          {error ? <Notice tone="error">{error}</Notice> : null}
        </Stack>
      </form>
    </Modal>
  );
}

export function Volumes({ text, host, platformName }) {
  const t = text.volumes;
  const list = useLoad(() => engine('GET', 'volumes', { host }), host, 60_000);
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [busy, run] = useAction(useCallback((message) => toast(message, 'error'), []));
  const needle = query.trim().toLowerCase();
  const rows = (list.data?.volumes ?? []).filter((v) => !needle || v.name.toLowerCase().includes(needle) || (v.stack ?? '').includes(needle));

  // 删除数据卷由宿主弹出系统密码确认，应用不再另弹确认框。
  const remove = (volume) => run(async () => {
    await engine('DELETE', `volumes/${volume.name}`, { host });
    toast(t.removed);
    list.reload();
  });

  return (
    <div className="cm-page">
      <PageHeader title={text.sections.volumes} tip={t.backupTip}>
        <Button size="sm" variant="primary" icon="plus" onClick={() => { setName(''); setCreating(true); }}>{t.create}</Button>
      </PageHeader>
      <div className="cm-list-tools"><SearchField placeholder={t.name} value={query} onChange={(event) => setQuery(event.target.value.slice(0, 120))} /></div>
      <div className="cm-scroll cm-pad">
        {!list.data ? <LoadState state={list} text={text} /> : (
          <div className="cm-table-card">
            <Table caption={t.title} rows={rows} rowKey={(v) => v.name} minWidth="640px" empty={<EmptyState compact>{t.empty}</EmptyState>}
              columns={[
                { key: 'name', header: t.name, render: (v) => (
                  <span className="cm-row">
                    <Text code>{v.name}</Text>
                    {v.protected ? <Tag tone="info" icon="shield-check">{text.list.protected}</Tag> : null}
                  </span>
                ) },
                { key: 'stack', header: t.stack, width: '120px', render: (v) => v.stack || '—' },
                { key: 'driver', header: t.driver, width: '80px' },
                { key: 'size', header: t.size, width: '96px', align: 'end', render: (v) => (v.size >= 0 ? formatBytes(v.size) : '—') },
                { key: 'usedBy', header: t.usedBy, render: (v) => <UsedBy names={v.usedBy} text={text} empty={t.unused} /> },
                { key: 'actions', header: '', width: '56px', align: 'end', render: (v) => <DeleteCell row={v} busy={busy} text={text} onDelete={remove} /> },
              ]} />
          </div>
        )}
      </div>
      <CreateModal open={creating} title={t.create} text={text} platformName={platformName} onClose={() => setCreating(false)} onSubmit={async () => {
        await engine('POST', 'volumes', { host, body: { name: name.trim() } });
        toast(t.created);
        setCreating(false);
        list.reload();
      }}>
        <Field label={t.createPrompt} required>
          <Input value={name} autoFocus maxLength={64} onChange={(event) => setName(event.target.value)} />
        </Field>
      </CreateModal>
    </div>
  );
}

export function Networks({ text, host, platformName }) {
  const t = text.networks;
  const list = useLoad(() => engine('GET', 'networks', { host }), host, 60_000);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState({ name: '', internal: false });
  const [busy, run] = useAction(useCallback((message) => toast(message, 'error'), []));

  const remove = (network) => run(async () => {
    if (!(await confirm({ title: t.removeTitle(network.name), message: t.removeMessage, okText: text.delete, danger: true }))) return;
    await engine('DELETE', `networks/${network.name}`, { host });
    toast(t.removed);
    list.reload();
  });

  return (
    <div className="cm-page">
      <PageHeader title={text.sections.networks}>
        <Button size="sm" variant="primary" icon="plus" onClick={() => { setDraft({ name: '', internal: false }); setCreating(true); }}>{t.create}</Button>
      </PageHeader>
      <div className="cm-scroll cm-pad">
        {!list.data ? <LoadState state={list} text={text} /> : (
          <div className="cm-table-card">
            <Table caption={t.title} rows={list.data.networks ?? []} rowKey={(n) => n.id || n.name} minWidth="640px" empty={<EmptyState compact>{t.empty}</EmptyState>}
              columns={[
                { key: 'name', header: t.name, render: (n) => (
                  <span className="cm-row">
                    <Text code>{n.name}</Text>
                    {n.internal ? <Tag color="gray">internal</Tag> : null}
                    {n.protected ? <Tag tone="info" icon="shield-check">{text.list.protected}</Tag> : null}
                  </span>
                ) },
                { key: 'driver', header: t.driver, width: '88px' },
                { key: 'subnets', header: t.subnets, render: (n) => n.subnets?.join(', ') || '—' },
                { key: 'usedBy', header: t.usedBy, render: (n) => <UsedBy names={n.usedBy} text={text} empty="—" /> },
                { key: 'actions', header: '', width: '56px', align: 'end', render: (n) => <DeleteCell row={n} busy={busy} text={text} onDelete={remove} /> },
              ]} />
          </div>
        )}
      </div>
      <CreateModal open={creating} title={t.create} text={text} platformName={platformName} onClose={() => setCreating(false)} onSubmit={async () => {
        await engine('POST', 'networks', { host, body: { name: draft.name.trim(), internal: draft.internal } });
        toast(t.created);
        setCreating(false);
        list.reload();
      }}>
        <Field label={t.name} required>
          <Input value={draft.name} autoFocus maxLength={64} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
        </Field>
        <Switch checked={draft.internal} onCheckedChange={(internal) => setDraft({ ...draft, internal })}>{t.internal}</Switch>
      </CreateModal>
    </div>
  );
}


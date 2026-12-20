import { useCallback, useEffect, useState } from 'react';
import { Button, CodeBlock, Drawer, EmptyState, Field, HelpTip, IconButton, Input, Notice, Stack, Switch, Table, Tag, Text } from '@xyzos/desk-ui';
import { confirm, engine, toast } from './bridge.js';
import { formatAgo, formatBytes, formatTime } from './format.js';
import { useAction } from './hooks.js';
import { PageHeader } from './shared.jsx';

function hostState(item, t) {
  if (!item.remote) return <Tag tone="success" shape="pill" dot>{t.connected}</Tag>;
  if (!item.enabled) return <Tag tone="muted" shape="pill" dot>{t.disabled}</Tag>;
  if (!item.joined) return <Tag tone="warning" shape="pill" dot>{t.waiting}</Tag>;
  return item.connected ? <Tag tone="success" shape="pill" dot>{t.connected}</Tag> : <Tag tone="danger" shape="pill" dot>{t.disconnected}</Tag>;
}

/** 接入命令里的网关地址用当前站点的来源；挂载前缀由 joinPath 带出。 */
function joinCommands(join) {
  const origin = window.location.ancestorOrigins?.[0] || document.referrer.replace(/\/[^/]*$/, '').replace(/^(https?:\/\/[^/]+).*$/, '$1') || 'https://desk.example.com';
  const prefix = join.joinPath.replace(/\/api\/container-engine\/agent\/join$/, '').replace(/^\/xyzos$/, '');
  return `container-agent join -gateway ${origin}${prefix} -token ${join.joinToken}\ncontainer-agent run`;
}

export function Hosts({ text, hosts, reloadHosts, platformName, update }) {
  const t = text.hosts;
  const [adding, setAdding] = useState(false);
  const [join, setJoin] = useState(null);
  const [busy, run] = useAction(useCallback((message) => toast(message, 'error'), []));

  const toggle = (item, enabled) => run(async () => {
    await engine('PUT', `hosts/${item.id}`, { body: { name: item.name, enabled } });
    toast(t.saved);
    reloadHosts();
  });
  const newToken = (item) => run(async () => {
    const result = await engine('POST', `hosts/${item.id}/join-token`, { body: {} });
    setJoin({ ...result, name: item.name });
    reloadHosts();
  });
  const remove = (item) => run(async () => {
    if (!(await confirm({ title: t.removeTitle(item.name), message: t.removeMessage, okText: text.delete, danger: true }))) return;
    await engine('DELETE', `hosts/${item.id}`);
    toast(t.removed);
    update({ host: '' });
    reloadHosts();
  });

  return (
    <div className="cm-page">
      <PageHeader title={text.sections.hosts}>
        <IconButton variant="quiet" icon="plus" label={t.add} onClick={() => setAdding(true)} />
      </PageHeader>
      <div className="cm-scroll cm-pad">
        <Stack gap="md">
          <div className="cm-table-card">
            <Table caption={t.title} rows={hosts} rowKey={(item) => String(item.id)} minWidth="680px" empty={<EmptyState compact>{t.empty}</EmptyState>}
              columns={[
                { key: 'name', header: t.name, render: (item) => (item.remote ? item.name : t.local) },
                { key: 'state', header: text.detail.uptime, width: '110px', render: (item) => hostState(item, t) },
                { key: 'info', header: 'Docker', render: (item) => {
                  const info = item.info ?? {};
                  if (!item.remote) return '—';
                  if (!info.dockerVersion) return <Text tone="muted" size="sm">{info.error || '—'}</Text>;
                  return <span title={`${info.hostname ?? ''} · ${formatBytes(info.memTotal)}`}>{t.info(info.dockerVersion, info.platform, info.cpus)}</span>;
                } },
                { key: 'stacksDir', header: t.stacksDir, width: '96px', render: (item) => (item.stacksDir ? text.yes : text.no) },
                { key: 'lastSeen', header: t.lastSeen, width: '120px', render: (item) => (item.remote && item.lastSeenAt ? formatAgo(item.lastSeenAt, text) : '—') },
                { key: 'actions', header: '', align: 'end', width: '240px', render: (item) => (item.remote ? (
                  <span className="cm-row cm-row--end">
                    <Switch checked={item.enabled} disabled={busy} aria-label={t.enabled} onCheckedChange={(enabled) => toggle(item, enabled)} />
                    {!item.joined || !item.connected ? <Button size="sm" variant="quiet" disabled={busy} onClick={() => newToken(item)}>{t.newToken}</Button> : null}
                    <Button size="sm" variant="quiet" icon="trash-2" aria-label={text.delete} disabled={busy} onClick={() => remove(item)} />
                  </span>
                ) : null) },
              ]} />
          </div>
          {join ? <JoinPanel join={join} text={text} onClose={() => setJoin(null)} /> : null}
        </Stack>
      </div>
      <AddHostDrawer open={adding} text={text} platformName={platformName} onClose={() => setAdding(false)}
        onAdded={(result, name) => { setAdding(false); setJoin({ ...result, name }); reloadHosts(); }} />
    </div>
  );
}

function JoinPanel({ join, text, onClose }) {
  const t = text.hosts;
  return (
    <Stack gap="sm">
      <div className="cm-row">
        <Text strong className="cm-title">{t.joinTitle} · {join.name}<HelpTip text={t.joinTip} /></Text>
        <Button size="sm" variant="quiet" icon="x" aria-label={text.close} onClick={onClose} />
      </div>
      <CodeBlock code={joinCommands(join)} language="sh" variant="inset" wrap />
      <Text tone="muted" size="sm">{t.joinExpires(formatTime(join.expiresAt))}</Text>
    </Stack>
  );
}

function AddHostDrawer({ open, text, platformName, onClose, onAdded }) {
  const t = text.hosts;
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, run] = useAction(setError);
  useEffect(() => {
    if (!open) return;
    setName('');
    setError('');
  }, [open]);
  const submit = () => run(async () => {
    setError('');
    const result = await engine('POST', 'hosts', { body: { name: name.trim() } });
    onAdded(result, name.trim());
  });
  return (
    <Drawer open={open} title={t.addTitle} busy={busy} onCancel={onClose} size="sm" titlebarPlatform={platformName}
      footer={<><Button onClick={onClose}>{text.cancel}</Button><Button variant="primary" loading={busy} disabled={!name.trim()} onClick={submit}>{text.create}</Button></>}>
      <form className="cm-form" onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <Stack gap="md">
          <Field label={t.name} required>
            <Input value={name} placeholder={t.namePlaceholder} autoFocus maxLength={64} onChange={(event) => setName(event.target.value)} />
          </Field>
          {error ? <Notice tone="error">{error}</Notice> : null}
        </Stack>
      </form>
    </Drawer>
  );
}

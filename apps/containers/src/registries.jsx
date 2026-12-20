import { useCallback, useEffect, useState } from 'react';
import { Button, Drawer, EmptyState, Field, HelpTip, IconButton, Input, Notice, PasswordInput, Stack, Table, Tag, Text } from '@xyzos/desk-ui';
import { confirm, engine, toast } from './bridge.js';
import { formatAgo } from './format.js';
import { useAction, useLoad } from './hooks.js';
import { LoadState, PageHeader } from './shared.jsx';

export function Registries({ text, platformName }) {
  const t = text.registries;
  const list = useLoad(() => engine('GET', 'registries'), 'registries');
  const [editing, setEditing] = useState(null);
  const [busy, run] = useAction(useCallback((message) => toast(message, 'error'), []));

  const test = (registry) => run(async () => {
    const result = await engine('POST', `registries/${registry.id}/test`, { body: {} });
    if (result.success) toast(t.testOk);
    else toast(t.testFailed(result.error || ''), 'error');
    list.reload();
  });
  const remove = (registry) => run(async () => {
    if (!(await confirm({ title: t.removeTitle(registry.address), message: t.removeMessage, okText: text.delete, danger: true }))) return;
    await engine('DELETE', `registries/${registry.id}`);
    toast(t.removed);
    list.reload();
  });

  return (
    <div className="cm-page">
      <PageHeader title={text.sections.registries} tip={t.tip}>
        <IconButton variant="quiet" icon="plus" label={t.add} onClick={() => setEditing({})} />
      </PageHeader>
      <div className="cm-scroll cm-pad">
        {!list.data ? <LoadState state={list} text={text} /> : (
          <div className="cm-table-card">
            <Table caption={t.title} rows={list.data.registries ?? []} rowKey={(r) => String(r.id)} minWidth="600px" empty={<EmptyState compact>{t.empty}</EmptyState>}
              columns={[
                { key: 'address', header: t.address, render: (r) => <Text code>{r.address}</Text> },
                { key: 'username', header: t.username },
                { key: 'testedAt', header: t.lastTest, width: '180px', render: (r) => (r.testedAt ? (
                  <span className="cm-row">
                    <Tag tone={r.testOk ? 'success' : 'danger'} title={r.testError || undefined}>{r.testOk ? t.testOk : text.jobsPanel.states.failed}</Tag>
                    <Text tone="muted" size="sm">{formatAgo(r.testedAt, text)}</Text>
                  </span>
                ) : '—') },
                { key: 'actions', header: '', align: 'end', width: '220px', render: (r) => (
                  <span className="cm-row cm-row--end">
                    <Button size="sm" variant="quiet" disabled={busy} onClick={() => test(r)}>{t.test}</Button>
                    <Button size="sm" variant="quiet" icon="pencil" aria-label={text.edit} onClick={() => setEditing(r)} />
                    <Button size="sm" variant="quiet" icon="trash-2" aria-label={text.delete} disabled={busy} onClick={() => remove(r)} />
                  </span>
                ) },
              ]} />
          </div>
        )}
      </div>
      <RegistryDrawer open={!!editing} registry={editing?.id ? editing : null} text={text} platformName={platformName}
        onClose={() => setEditing(null)} onSaved={() => { setEditing(null); list.reload(); }} />
    </div>
  );
}

function RegistryDrawer({ open, registry, text, platformName, onClose, onSaved }) {
  const t = text.registries;
  const [address, setAddress] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, run] = useAction(setError);
  useEffect(() => {
    if (!open) return;
    setAddress(registry?.address ?? '');
    setUsername(registry?.username ?? '');
    setPassword('');
    setError('');
  }, [open, registry]);
  const submit = () => run(async () => {
    setError('');
    if (registry) await engine('PUT', `registries/${registry.id}`, { body: { username: username.trim(), password } });
    else await engine('POST', 'registries', { body: { address: address.trim(), username: username.trim(), password } });
    toast(t.saved);
    onSaved();
  });
  return (
    <Drawer open={open} title={registry ? t.editTitle(registry.address) : t.add} busy={busy} onCancel={onClose} size="sm" titlebarPlatform={platformName}
      footer={<>
        <Button onClick={onClose}>{text.cancel}</Button>
        <Button variant="primary" loading={busy} disabled={!address.trim() || !username.trim() || (!registry && !password)} onClick={submit}>{text.save}</Button>
      </>}>
      <form className="cm-form" onSubmit={(event) => { event.preventDefault(); submit(); }}>
        <Stack gap="md">
          <Text tone="muted" size="sm" className="cm-title">{t.title}<HelpTip text={t.tip} /></Text>
          <Field label={t.address} required>
            <Input value={address} disabled={!!registry} placeholder={t.addressPlaceholder} maxLength={255} onChange={(event) => setAddress(event.target.value)} />
          </Field>
          <Field label={t.username} required>
            <Input value={username} autoComplete="off" maxLength={200} onChange={(event) => setUsername(event.target.value)} />
          </Field>
          <Field label={t.password} required={!registry} hint={registry ? t.passwordKeep : undefined}>
            <PasswordInput value={password} autoComplete="new-password" maxLength={4096} onChange={(event) => setPassword(event.target.value)} />
          </Field>
          {error ? <Notice tone="error">{error}</Notice> : null}
        </Stack>
      </form>
    </Drawer>
  );
}

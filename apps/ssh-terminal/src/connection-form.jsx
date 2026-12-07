import { useState } from 'react';
import { Button, Field, Input, InputGroup, Modal, Notice, PasswordInput, SegmentedControl, Switch, Textarea } from '@xyzos/desk-ui';
import { parseConnectionAddress } from './connection-address.js';

export function ConnectionForm({ connection, draft, text, platform, onSave, onCancel, onDraft }) {
  const [value, setValue] = useState(() => ({
    name: '', host: '', port: 22, username: '', auth: 'password', shared: false,
    ...connection, ...draft, id: connection?.id, secret: '', passphrase: '',
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [address, setAddress] = useState('');
  const [addressError, setAddressError] = useState('');
  const needsCredential = !connection || value.auth !== connection.auth ||
    value.host.trim().toLowerCase().replace(/\.$/, '') !== connection.host ||
    Number(value.port) !== connection.port || value.username.trim() !== connection.username;
  function update(next) {
    setValue(next);
    const { id, revision, name, host, port, username, auth, shared } = next;
    // Commands may include credentials. Keep command text and credential fields out of drafts.
    onDraft({ id, revision, name, host, port, username, auth, shared });
  }
  const set = (key, data) => update({ ...value, [key]: data });
  const change = (key) => (event) => set(key, event.target.value);
  function applyAddress() {
    const parsed = parseConnectionAddress(address.trim());
    if (!parsed) {
      setAddressError(text.invalidAddress);
      return;
    }
    const { host, port, username, password } = parsed;
    const targetChanged = host !== value.host || port !== Number(value.port) || Boolean(username && username !== value.username);
    update({
      ...value, host, port, username: username || value.username, name: value.name || host,
      auth: password ? 'password' : value.auth,
      secret: password || (targetChanged ? '' : value.secret),
      passphrase: password || targetChanged ? '' : value.passphrase,
    });
    setAddress('');
    setAddressError('');
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const { id, revision, name, host, port, username, auth, shared, secret, passphrase } = value;
      await onSave({ id, revision, name, host, port: Number(port), username, auth, shared, secret, passphrase });
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open title={connection ? text.edit : text.newConnection} titlebarPlatform={platform} surface="solid" size="md" busy={busy}
      closeOnBackdrop={false} onCancel={onCancel} footer={<>
        <Button onClick={onCancel} disabled={busy}>{text.cancel}</Button>
        <Button type="submit" form="connection-form" variant="primary" loading={busy}>{text.save}</Button>
      </>}
    >
      <form id="connection-form" className="ssh-fields" onSubmit={submit} autoComplete="off">
        {error && <Notice tone="error">{error}</Notice>}
        <Field label={text.address} tip={text.addressHint} error={addressError}>
          <InputGroup>
            <PasswordInput value={address} placeholder="ssh://user@example.com:22" autoComplete="new-password" maxLength={4096}
              onChange={(event) => { setAddress(event.target.value); setAddressError(''); }}
              onKeyDown={(event) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); applyAddress(); } }} />
            <Button disabled={!address.trim() || busy} onClick={applyAddress}>{text.parseAddress}</Button>
          </InputGroup>
        </Field>
        <Field label={text.name} required><Input value={value.name} onChange={change('name')} maxLength={128} required /></Field>
        <div className="ssh-host-fields">
          <Field label={text.host} required><Input value={value.host} onChange={change('host')} maxLength={253} required spellCheck={false} /></Field>
          <Field label={text.port} required><Input type="number" min={1} max={65535} value={value.port} onChange={change('port')} required /></Field>
        </div>
        <Field label={text.username} required>
          <Input value={value.username} onChange={change('username')} maxLength={128} required spellCheck={false} />
        </Field>
        <div className="ssh-auth-fields">
          <span>{text.auth}</span>
          <SegmentedControl aria-label={text.auth} value={value.auth}
            options={[{ value: 'password', label: text.password }, { value: 'private-key', label: text.key }]}
            onChange={(auth) => {
              if (auth !== value.auth) update({ ...value, auth, secret: '', passphrase: '' });
            }} />
          <Field label={value.auth === 'password' ? text.password : text.key}
            tip={!needsCredential ? text.keepSecret : undefined} required={needsCredential}>
            {value.auth === 'password' ?
              <PasswordInput value={value.secret} onChange={change('secret')} required={needsCredential}
                autoComplete="new-password" maxLength={2048} /> :
              <Textarea value={value.secret} onChange={change('secret')} required={needsCredential || Boolean(value.passphrase)}
                rows={4} maxLength={32768} spellCheck={false} />}
          </Field>
          {value.auth === 'private-key' && <Field label={text.passphrase}>
            <PasswordInput value={value.passphrase} onChange={change('passphrase')} autoComplete="new-password" maxLength={1024} />
          </Field>}
        </div>
        <Field label={text.share} tip={text.shareHint}>
          <Switch checked={value.shared} aria-label={text.share} onCheckedChange={(checked) => set('shared', checked)} />
        </Field>
      </form>
    </Modal>
  );
}

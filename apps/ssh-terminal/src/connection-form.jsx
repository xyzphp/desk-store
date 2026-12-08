import { useEffect, useRef, useState } from 'react';
import { Button, Chip, DocumentPane, Field, Inline, Input, InputGroup, Notice, PasswordInput, SegmentedControl, Tabs, Textarea, Toolbar, useCopyFeedback } from '@xyzos/desk-ui';
import { connectionFromAddress, formatConnectionAddress, parseConnectionAddress } from './connection-address.js';
import { platform as requestPlatform } from './bridge.js';

export function ConnectionForm({ connection, draft, text, navigation, onSave, onCancel, onDraft, onBusyChange }) {
  const [value, setValue] = useState(() => {
    const restored = { ...connection, ...draft };
    return {
      name: '', host: '', port: 22, username: '', auth: 'password',
      ...restored, id: connection?.id, secret: '', passphrase: '',
      shareScope: restored.shareScope ?? (restored.shared ? 'all' : 'private'),
      sharedUsers: restored.sharedUsers ?? [],
    };
  });
  const [editorTab, setEditorTab] = useState(draft?.editorTab === 'sharing' ? 'sharing' : 'connection');
  const pendingFocus = useRef(null);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    onBusyChange(busy || picking);
    return () => onBusyChange(false);
  }, [busy, picking, onBusyChange]);
  const form = useRef(null);
  useEffect(() => {
    form.current?.querySelector(draft?.editorTab === 'sharing' ? '[data-editor-page="sharing"] button' : 'input')?.focus();
  }, []);
  useEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    pendingFocus.current = null;
    target.focus();
    if (target.validity && !target.validity.valid) target.reportValidity();
  }, [editorTab]);
  const [error, setError] = useState('');
  const [address, setAddress] = useState(() => formatConnectionAddress(value));
  const [addressError, setAddressError] = useState('');
  const addressInput = useRef(null);
  const userPicker = useRef(null);
  const parsedAddress = parseConnectionAddress(address.trim());
  const addressToCopy = parsedAddress ? formatConnectionAddress(parsedAddress) : '';
  const { state: copyState, copy } = useCopyFeedback(addressToCopy, copyAddress);
  const needsCredential = !connection || value.auth !== connection.auth ||
    value.host.trim().toLowerCase().replace(/\.$/, '') !== connection.host ||
    Number(value.port) !== connection.port || value.username.trim() !== connection.username;
  function saveDraft(next, tab = editorTab) {
    const { id, revision, name, host, port, username, auth, shareScope, sharedUsers } = next;
    // Credential fields and raw addresses stay out of workspace drafts.
    onDraft({ id, revision, name, host, port, username, auth, shareScope, sharedUsers, editorTab: tab });
  }
  function changeTab(tab, next = value) {
    if (busy || picking) return;
    setEditorTab(tab);
    saveDraft(next, tab);
  }
  function focusPage(tab, target, next = value) {
    if (editorTab === tab) {
      target?.focus();
      if (target?.validity && !target.validity.valid) target.reportValidity();
      return;
    }
    pendingFocus.current = target;
    changeTab(tab, next);
  }
  function update(next) {
    setValue(next);
    if (next.host !== value.host || next.port !== value.port || next.username !== value.username) {
      setAddress(formatConnectionAddress(next));
      setAddressError('');
    }
    saveDraft(next);
  }
  function set(key, data) {
    const next = { ...value, [key]: data };
    if (['host', 'port', 'username'].includes(key) && data !== value[key]) {
      next.secret = '';
      next.passphrase = '';
    }
    update(next);
  }
  const change = (key) => (event) => set(key, event.target.value);
  async function pickUsers() {
    if (picking || busy) return;
    setPicking(true);
    setError('');
    try {
      const people = await requestPlatform('directory.pick', 'pick', { multiple: true });
      if (!mounted.current || !people) return;
      const users = new Map(value.sharedUsers.map((person) => [person.id, person]));
      for (const person of people) users.set(person.id, person);
      if (users.size > 100) {
        setError(text.shareLimit);
        return;
      }
      set('sharedUsers', [...users.values()]);
    } catch (failure) {
      if (mounted.current) setError(failure.message);
    } finally {
      if (mounted.current) setPicking(false);
    }
  }
  function changeAddress(event) {
    const input = event.target.value;
    if (!event.nativeEvent.isComposing) {
      const next = connectionFromAddress(value, input);
      if (next) update(next);
    }
    // Keep incomplete input and the caret position while the user types.
    setAddress(input);
    setAddressError('');
  }

  function normalizeAddress() {
    const next = address.trim() ? connectionFromAddress(value, address) : value;
    if (!next) {
      setAddressError(text.invalidAddress);
      return null;
    }
    const normalized = { ...next, name: next.name || next.host };
    update(normalized);
    setAddress(formatConnectionAddress(normalized));
    setAddressError('');
    return normalized;
  }

  async function copyAddress(snapshot) {
    try {
      await navigator.clipboard.writeText(snapshot);
      return;
    } catch {
      if (!mounted.current) return false;
    }
    const previousFocus = document.activeElement;
    const buffer = document.createElement('textarea');
    buffer.className = 'ssh-clipboard-buffer';
    buffer.value = snapshot;
    buffer.readOnly = true;
    document.body.append(buffer);
    try {
      buffer.select();
      return document.execCommand('copy');
    } finally {
      buffer.remove();
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus({ preventScroll: true });
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (busy || picking) return;
    const submitted = normalizeAddress();
    if (!submitted) {
      focusPage('connection', addressInput.current);
      return;
    }
    const invalid = form.current?.querySelector('input:invalid, textarea:invalid');
    if (invalid) {
      focusPage('connection', invalid, submitted);
      return;
    }
    if (submitted.shareScope === 'users' && submitted.sharedUsers.length === 0) {
      setError(text.selectSharedUsers);
      focusPage('sharing', userPicker.current, submitted);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { id, revision, name, host, port, username, auth, shareScope, sharedUsers, secret, passphrase } = submitted;
      await onSave({
        id, revision, name, host, port: Number(port), username, auth, secret, passphrase, shareScope,
        sharedUserIds: shareScope === 'users' ? sharedUsers.map((person) => person.id) : [],
      });
    } catch (failure) {
      if (mounted.current) setError(failure.message);
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  // Keep both pages mounted so validation also covers fields on the other tab.
  const editorContent = (
    <>
      <fieldset className="ssh-fields" data-editor-page="connection" hidden={editorTab !== 'connection'} disabled={busy || picking}>
        <Field label={text.address} tip={text.addressHint} error={addressError || (copyState === 'error' ? text.copyFailed : undefined)}>
          <InputGroup>
            <Input ref={addressInput} value={address} placeholder="ssh://user@example.com:22" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={4096}
              onChange={changeAddress} onCompositionEnd={changeAddress} onBlur={normalizeAddress}
              onKeyDown={(event) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); normalizeAddress(); } }} />
            <Button icon={copyState === 'copied' ? 'check' : 'copy'} loading={copyState === 'pending'}
              disabled={!addressToCopy || busy || copyState === 'pending'} onClick={() => { void copy(); }}>
              <span role="status" aria-live="polite">{copyState === 'copied' ? text.copied : text.copyAddress}</span>
            </Button>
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
      </fieldset>
      <fieldset className="ssh-fields" data-editor-page="sharing" hidden={editorTab !== 'sharing'} disabled={busy || picking}>
        <Field label={text.share} tip={text.shareHint}>
          <SegmentedControl aria-label={text.share} value={value.shareScope}
            options={[{ value: 'private', label: text.private }, { value: 'users', label: text.specificUsers }, { value: 'all', label: text.allAuthorized }]}
            onChange={(scope) => set('shareScope', scope)} />
        </Field>
        {value.shareScope === 'users' && <Field label={text.sharedUsers} tip={text.sharedUsersHint}>
          <Inline gap="sm">
            {value.sharedUsers.map((person) => <Chip key={person.id} disabled={busy || picking}
              onRemove={() => set('sharedUsers', value.sharedUsers.filter((entry) => entry.id !== person.id))}>
              {person.displayName}
            </Chip>)}
            <Button ref={userPicker} icon="user-plus" loading={picking} disabled={busy} onClick={pickUsers}>{text.chooseUsers}</Button>
          </Inline>
        </Field>}
      </fieldset>
    </>
  );

  return (
    <form ref={form} className="ssh-connection-editor" onSubmit={submit} autoComplete="off" noValidate
      aria-label={connection ? text.editConnection(connection.name) : text.newConnection} aria-busy={busy || picking}>
      <Toolbar title={connection ? text.editConnection(connection.name) : text.newConnection}>
        <Inline>
          {navigation}
          <Button onClick={onCancel} disabled={busy || picking}>{text.cancel}</Button>
          <Button type="submit" variant="primary" loading={busy} disabled={picking}>{text.save}</Button>
        </Inline>
      </Toolbar>
      <DocumentPane>
        {error && <Notice tone="error">{error}</Notice>}
        <Tabs aria-label={text.connectionSettings} value={editorTab} onChange={(tab) => changeTab(tab)}
          items={[
            { value: 'connection', label: text.connectionSettings, disabled: busy || picking, content: editorContent },
            { value: 'sharing', label: text.share, disabled: busy || picking, content: editorContent },
          ]} />
      </DocumentPane>
    </form>
  );
}

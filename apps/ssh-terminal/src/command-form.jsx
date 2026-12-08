import { useEffect, useRef, useState } from 'react';
import { Button, Field, Input, Modal, Notice, PasswordInput, SegmentedControl } from '@xyzos/desk-ui';

export function CommandForm({ command, text, platform, onSave, onCancel }) {
  const [name, setName] = useState(command?.name ?? '');
  const [value, setValue] = useState(command?.command ?? '');
  const [kind, setKind] = useState(command?.kind ?? '');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await onSave(kind === 'password' ? {
        name, kind, id: command?.kind === 'password' ? command.id : undefined, command: '', password,
      } : { name, command: value });
    } catch (failure) {
      if (mounted.current) setError(failure.message);
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  return (
    <Modal open title={command ? text.editCommand : text.addCommand} titlebarPlatform={platform}
      surface="solid" busy={busy} closeOnBackdrop={false} onCancel={onCancel}
      footer={<>
        <Button onClick={onCancel} disabled={busy}>{text.cancel}</Button>
        <Button form="ssh-command-form" type="submit" variant="primary" loading={busy}>{text.save}</Button>
      </>}>
      <form id="ssh-command-form" className="ssh-fields" autoComplete="off" onSubmit={submit}>
        {error && <Notice tone="error">{error}</Notice>}
        <Field label={text.commandName} required>
          <Input value={name} onChange={(event) => setName(event.target.value)} maxLength={128} required disabled={busy} />
        </Field>
        <Field label={text.commandKind}>
          <SegmentedControl value={kind} disabled={busy} aria-label={text.commandKind}
            options={[{ value: '', label: text.commandText }, { value: 'password', label: text.password }]}
            onChange={(next) => { setKind(next); setValue(''); setPassword(''); }} />
        </Field>
        {kind === 'password' ? <Field label={text.password} tip={text.passwordCommandHint}
          required={!command?.hasPassword || command.kind !== kind}>
          <PasswordInput value={password} onChange={(event) => setPassword(event.target.value)} maxLength={2048}
            required={!command?.hasPassword || command.kind !== kind} disabled={busy} autoComplete="new-password"
            placeholder={command?.hasPassword && command.kind === kind ? text.keepCommandPassword : undefined} />
        </Field> : <Field label={text.commandText} tip={text.commandHint} required>
          <Input value={value} onChange={(event) => setValue(event.target.value)} maxLength={2048} spellCheck={false} required disabled={busy} />
        </Field>}
      </form>
    </Modal>
  );
}

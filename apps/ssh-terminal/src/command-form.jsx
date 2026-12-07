import { useState } from 'react';
import { Button, Field, Input, Modal, Notice } from '@xyzos/desk-ui';

export function CommandForm({ command, text, platform, onSave, onCancel }) {
  const [name, setName] = useState(command?.name ?? '');
  const [value, setValue] = useState(command?.command ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await onSave({ name, command: value });
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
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
          <Input value={name} onChange={(event) => setName(event.target.value)} maxLength={128} required />
        </Field>
        <Field label={text.commandText} tip={text.commandHint} required>
          <Input value={value} onChange={(event) => setValue(event.target.value)} maxLength={2048} spellCheck={false} required />
        </Field>
      </form>
    </Modal>
  );
}

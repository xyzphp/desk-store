import { useEffect, useId, useRef, useState } from 'react';
import { Button, Field, Modal, Notice, PasswordInput, UploadZone } from '@xyzos/desk-ui';
import { backendJSON } from './bridge.js';
import { EntryDetailsFields } from './entry-details.jsx';

function newEntryID() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function EnrollmentForm({ details, onDetailsChange, onSaved, onCancel, titlebarPlatform }) {
  const formID = useId();
  const [source, setSource] = useState('');
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const [fileHint, setFileHint] = useState('');
  const id = useRef('');
  const generation = useRef(0);
  const nameInput = useRef(null);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  useEffect(() => {
    if (!source && !reading && !busy) return;
    const guard = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [source, reading, busy]);

  async function acceptFile(files) {
    const [file] = files;
    if (!file) return;
    const version = ++generation.current;
    setSource('');
    id.current = '';
    setReading(true);
    setError('');
    setFileHint('');
    try {
      const { readEnrollmentFile } = await import('./import-file.js');
      const imported = await readEnrollmentFile(file);
      if (version !== generation.current) return;
      if (!imported || new TextEncoder().encode(imported).length > 4096) {
        throw new Error('文件没有有效的密钥内容，或内容超过 4 KB');
      }
      setSource(imported);
      setFileHint('已读取文件，保存后生效');
    } catch (failure) {
      if (version === generation.current) setError(failure.message);
    } finally {
      if (version === generation.current) setReading(false);
    }
  }

  async function save(event) {
    event.preventDefault();
    if (busy || reading || !source.trim()) return;
    setBusy(true);
    setError('');
    const version = generation.current;
    try {
      id.current ||= newEntryID();
      let name = details.name.trim();
      let account = details.account.trim();
      if ((!account || !name) && /^otpauth:\/\//i.test(source.trim())) {
        try {
          const uri = new URL(source.trim());
          const label = decodeURIComponent(uri.pathname.slice(1));
          const separator = label.indexOf(':');
          account ||= label.slice(separator + 1).trim();
          name ||= uri.searchParams.get('issuer')?.trim() || (separator > 0 ? label.slice(0, separator).trim() : label);
        } catch {
          /* The backend reports malformed TOTP links. */
        }
      }
      await backendJSON('/entries', 'POST', { id: id.current, ...details, name, account, source });
      if (version !== generation.current) return;
      setSource('');
      onSaved();
    } catch (failure) {
      if (version === generation.current) setError(failure.message);
    } finally {
      if (version === generation.current) setBusy(false);
    }
  }

  const disabled = busy || reading;
  return (
    <Modal
      open
      title="添加口令"
      size="md"
      titlebarPlatform={titlebarPlatform}
      onCancel={onCancel}
      busy={busy}
      initialFocus={nameInput}
      footer={
        <>
          <Button disabled={busy} onClick={onCancel}>
            取消
          </Button>
          <Button form={formID} type="submit" variant="primary" disabled={disabled || !source.trim()}>
            {busy ? '保存中…' : '添加口令'}
          </Button>
        </>
      }
    >
      <form id={formID} className="enrollment-form" onSubmit={save} autoComplete="off" method="post">
        <div className="enrollment-details">
          <EntryDetailsFields
            value={details}
            nameRef={nameInput}
            disabled={disabled}
            onChange={(changes) => {
              id.current = '';
              onDetailsChange(changes);
            }}
          />
        </div>
        <Field label="密钥或 TOTP 链接" required>
          <PasswordInput
            value={source}
            required
            maxLength={4096}
            autoComplete="off"
            revealable={false}
            disabled={disabled}
            onChange={(event) => {
              id.current = '';
              setFileHint('');
              setSource(event.target.value);
            }}
          />
        </Field>
        <UploadZone
          label="选择或拖入二维码、密钥文件"
          description="TXT · PNG · JPEG · WebP"
          accept=".txt,text/plain,image/png,image/jpeg,image/webp"
          files={[]}
          maxFiles={1}
          maxFileSize={5 * 1024 * 1024}
          busy={reading}
          disabled={busy}
          onFilesChange={acceptFile}
          labels={{
            fileList: '已选择文件',
            remove: () => '移除文件',
            clear: '清除',
            busy: '正在识别…',
            rejected: () => '请选择有效的 TXT 或不超过 5 MB 的二维码图片',
          }}
        />
        {fileHint && (
          <p className="enrollment-hint" role="status">
            {fileHint}
          </p>
        )}
        {error && <Notice tone="error">{error}</Notice>}
      </form>
    </Modal>
  );
}

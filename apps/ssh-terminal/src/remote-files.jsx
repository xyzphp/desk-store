import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Button, EmptyState, HelpTip, Icon, IconButton, Inline, Input, InputGroup, Notice, Progress,
  Table, Toolbar, ToolbarActions, UploadZone,
} from '@xyzos/desk-ui';
import { platform } from './bridge.js';
import { formatFileSize, transferURL } from './file-transfer.js';
import { TextPreview } from './text-preview.jsx';

const maximumSize = 1024 ** 3;
const filesCall = (action, payload) => platform('terminal.files', action, payload);
const join = (directory, name) => `${directory.replace(/\/$/, '')}/${name}`;
const parent = (directory) => directory.replace(/\/[^/]+\/?$/, '') || '/';

export function RemoteFiles({ sessionId, connectionId, initialPath = '', onDirectoryChange, active, text, locale }) {
  const [directory, setDirectory] = useState('');
  const [pathInput, setPathInput] = useState(initialPath);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [unsupported, setUnsupported] = useState(false);
  const [error, setError] = useState('');
  const [truncated, setTruncated] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [transfer, setTransfer] = useState(null);
  const [sort, setSort] = useState({ key: 'name', direction: 'ascending' });
  const [preview, setPreview] = useState(null);
  const previewTrigger = useRef(null);
  const lifecycle = useRef(0);
  const listRequest = useRef(0);
  const loaded = useRef(false);
  const job = useRef(null);
  const downloadFrame = useRef(null);

  const load = useCallback(async (path = initialPath) => {
    const version = lifecycle.current;
    const request = ++listRequest.current;
    setLoading(true);
    setError('');
    try {
      const reply = await filesCall('list', { sessionId, path });
      if (version !== lifecycle.current || request !== listRequest.current) return;
      loaded.current = true;
      setUnsupported(reply.supported === false);
      if (reply.supported === false) { setItems([]); return; }
      setDirectory(reply.path);
      setPathInput(reply.path);
      setItems(reply.items);
      setTruncated(reply.truncated);
      onDirectoryChange(connectionId, reply.path);
    } catch (failure) {
      if (version === lifecycle.current && request === listRequest.current) setError(failure.message);
    } finally {
      if (version === lifecycle.current && request === listRequest.current) setLoading(false);
    }
  }, [sessionId, initialPath, connectionId, onDirectoryChange]);

  useEffect(() => {
    if (active && !loaded.current) void load();
  }, [active, load]);
  useEffect(() => {
    if (!active) setPreview(null);
  }, [active]);
  useEffect(() => {
    if (!preview && active) {
      previewTrigger.current?.focus();
      previewTrigger.current = null;
    }
  }, [preview, active]);
  useEffect(() => () => {
    lifecycle.current++;
    const current = job.current;
    job.current = null;
    clearTimeout(current?.timer);
    current?.xhr?.abort();
    if (current?.id) void filesCall('cancel', { sessionId, transferId: current.id }).catch(() => {});
    downloadFrame.current?.remove();
  }, [sessionId]);

  function finish(current, result) {
    if (job.current !== current) return;
    clearTimeout(current.timer);
    job.current = null;
    setBusy(false);
    setTransfer(result);
    if (result?.code === 'sftp_unavailable') {
      setUnsupported(true);
      setError('');
      return;
    }
    if (result?.state === 'failed') setError(result.error || text.transferFailed);
    if (result?.state === 'expired') setError(text.transferExpired);
    if (result?.state === 'completed' && result.direction === 'upload') {
      setFiles([]);
      setUploadOpen(false);
      void load(directory);
    }
  }

  async function poll(current) {
    if (job.current !== current) return;
    try {
      const reply = await filesCall('status', { sessionId, transferId: current.id });
      if (job.current !== current) return;
      if (!['pending', 'running'].includes(reply.transfer.state)) {
        finish(current, reply.transfer);
        return;
      }
      setTransfer(reply.transfer);
      current.timer = setTimeout(() => void poll(current), 1000);
    } catch (failure) {
      if (job.current !== current) return;
      current.xhr?.abort();
      void filesCall('cancel', { sessionId, transferId: current.id }).catch(() => {});
      finish(current, { ...current.transfer, state: 'failed', error: failure.message });
    }
  }

  async function start(direction, file) {
    if (busy || job.current) return;
    const current = {};
    job.current = current;
    setBusy(true);
    setError('');
    setTransfer({ name: file.name, direction, state: 'preparing', size: file.size, bytes: 0 });
    try {
      const payload = { sessionId, path: join(directory, file.name), direction, size: direction === 'upload' ? file.size : 0 };
      let reply = await filesCall('prepare', payload);
      if (job.current !== current) return;
      if (reply.supported === false) { setUnsupported(true); finish(current, null); return; }
      if (reply.exists) {
        const confirmed = await platform('ui', 'confirm', {
          title: text.overwriteTitle, message: text.overwriteMessage(file.name), defaultCancel: true, danger: true,
        });
        if (job.current !== current) return;
        if (!confirmed) { finish(current, { name: file.name, direction, state: 'cancelled' }); return; }
        reply = await filesCall('prepare', { ...payload, overwrite: true });
        if (job.current !== current) return;
        if (reply.supported === false) { setUnsupported(true); finish(current, null); return; }
      }
      current.id = reply.transfer.id;
      current.transfer = reply.transfer;
      const url = transferURL(reply.url);
      setTransfer(reply.transfer);
      if (direction === 'upload') {
        const xhr = new XMLHttpRequest();
        current.xhr = xhr;
        xhr.open('PUT', url);
        xhr.timeout = 30 * 60 * 1000;
        xhr.setRequestHeader('Content-Type', 'application/octet-stream');
        xhr.onload = () => {
          if (job.current !== current) return;
          if (xhr.status < 200 || xhr.status >= 300) {
            let message = text.fileRequestFailed;
            try { message = JSON.parse(xhr.responseText).error || message; } catch { /* Untrusted non-JSON errors use the fallback. */ }
            finish(current, { ...current.transfer, state: 'failed', error: message });
          }
        };
        xhr.onerror = xhr.ontimeout = () => {
          if (job.current !== current) return;
          void filesCall('cancel', { sessionId, transferId: current.id }).catch(() => {});
          finish(current, { ...current.transfer, state: 'failed', error: text.fileRequestFailed });
        };
        xhr.send(file);
      } else {
        downloadFrame.current?.remove();
        const frame = document.createElement('iframe');
        frame.hidden = true;
        frame.title = text.download;
        frame.referrerPolicy = 'no-referrer';
        frame.src = url;
        document.body.appendChild(frame);
        downloadFrame.current = frame;
      }
      void poll(current);
    } catch (failure) {
      if (job.current !== current) return;
      if (current.id) void filesCall('cancel', { sessionId, transferId: current.id }).catch(() => {});
      finish(current, { name: file.name, direction, state: 'failed', error: failure.message });
    }
  }

  async function cancel() {
    const current = job.current;
    if (!current?.id) return;
    current.xhr?.abort();
    downloadFrame.current?.remove();
    clearTimeout(current.timer);
    setTransfer((value) => ({ ...value, state: 'cancelling' }));
    try {
      const reply = await filesCall('cancel', { sessionId, transferId: current.id });
      finish(current, reply.transfer);
    } catch (failure) {
      finish(current, { ...current.transfer, state: 'failed', error: failure.message });
    }
  }

  if (unsupported) return <div className="ssh-file-state">
    <Notice tone="warning">{text.sftpUnavailable}</Notice>
    <Button icon="refresh-cw" loading={loading} onClick={() => load(directory)}>{text.retryFiles}</Button>
    {error && <Notice tone="error">{error}</Notice>}
  </div>;

  const rows = [...items].sort((left, right) => {
    if (left.directory !== right.directory) return left.directory ? -1 : 1;
    const order = sort.key === 'name' ? left.name.localeCompare(right.name, locale) : left[sort.key] - right[sort.key];
    return sort.direction === 'descending' ? -order : order;
  });
  const progressText = transfer && ({
    preparing: text.preparingTransfer, pending: text.preparingTransfer, running: text.transferring,
    cancelling: text.cancellingTransfer, cancelled: text.transferCancelled,
    completed: transfer.direction === 'upload' ? text.uploaded : text.downloaded,
  }[transfer.state]);

  return <>
    {active && preview && <TextPreview sessionId={sessionId} path={join(directory, preview.name)}
      name={preview.name} text={text} onBack={() => setPreview(null)} />}
    <section className="ssh-files" aria-label={text.files} hidden={!!preview}>
    <Toolbar title={text.files}>
      <ToolbarActions>
        <HelpTip label={text.files}>{text.fileHelp}</HelpTip>
        <IconButton icon="arrow-up" variant="quiet" label={text.parentDirectory}
          disabled={busy || loading || !directory || directory === '/'} onClick={() => load(parent(directory))} />
        <IconButton icon="refresh-cw" variant="quiet" label={text.refresh} disabled={busy || loading}
          onClick={() => load(directory)} />
        <Button icon="upload" disabled={busy || loading || !directory} onClick={() => setUploadOpen((value) => !value)}>
          {text.upload}
        </Button>
      </ToolbarActions>
    </Toolbar>
    <div className="ssh-file-controls">
      <form onSubmit={(event) => { event.preventDefault(); if (!busy && !loading) void load(pathInput); }}>
        <InputGroup>
          <Input aria-label={text.remotePath} value={pathInput} maxLength={4096} disabled={busy || loading}
            onChange={(event) => setPathInput(event.target.value)} placeholder="/" />
          <Button type="submit" icon="folder-open" disabled={busy || loading}>{text.openDirectory}</Button>
        </InputGroup>
      </form>
      {uploadOpen && <>
        <UploadZone label={text.chooseUpload} files={files} onFilesChange={setFiles} maxFiles={1}
          maxFileSize={maximumSize} disabled={busy} onReject={() => setError(text.fileRejected)}
          labels={{ fileList: text.uploadList, remove: text.removeUpload, clear: text.clearUpload,
            busy: text.transferring, rejected: () => text.fileRejected }} />
        <Inline gap="sm"><Button variant="primary" loading={busy} disabled={busy || !files.length}
          onClick={() => start('upload', files[0])}>{text.startUpload}</Button><HelpTip label={text.upload}>{text.fileLimit}</HelpTip></Inline>
      </>}
      {error && <Notice tone="error">{error}</Notice>}
      {truncated && <Notice tone="info">{text.directoryTruncated}</Notice>}
      {transfer && <div className="ssh-file-progress" role="status">
        <Inline gap="sm"><span className="ssh-file-name" title={transfer.name}>{transfer.name}</span>
          {progressText && <span>{progressText}</span>}
          {busy && transfer.id && <Button size="sm" onClick={cancel}>{text.cancel}</Button>}
        </Inline>
        {busy && <Progress label={text.transferring}
          value={transfer.state === 'running' ? transfer.bytes : undefined} max={transfer.size || 1}
          format={() => `${formatFileSize(transfer.bytes || 0)} / ${formatFileSize(transfer.size || 0)}`} />}
      </div>}
    </div>
    {loading ? <EmptyState role="status">{text.loadingFiles}</EmptyState> : <Table className="ssh-file-table"
      caption={text.files} rowKey={(row) => row.name} rows={rows} sort={sort} onSortChange={setSort}
      empty={text.emptyDirectory} minWidth="460px" columns={[
        { key: 'name', header: text.fileName, sortable: true, render: (file) => file.directory ?
          <Button variant="quiet" icon="folder" disabled={busy} onClick={() => load(join(directory, file.name))}>
            {file.name}
          </Button> : file.regular ? <Button variant="quiet" icon="file" disabled={busy}
            title={`${text.preview} ${file.name}`} onClick={(event) => {
              previewTrigger.current = event.currentTarget;
              setPreview(file);
            }}>{file.name}</Button> : <Inline gap="xs"><Icon name="file" /><span title={file.name}>{file.name}</span></Inline> },
        { key: 'size', header: text.fileSize, width: '100px', sortable: true,
          render: (file) => file.directory ? '—' : formatFileSize(file.size) },
        { key: 'modified', header: text.fileModified, width: '150px', sortable: true,
          render: (file) => new Date(file.modified).toLocaleString(locale) },
        { key: 'actions', header: text.fileActions, width: '64px', render: (file) => file.regular &&
          <IconButton icon="download" variant="quiet" label={`${text.download} ${file.name}`}
            disabled={busy || file.size > maximumSize} onClick={() => start('download', file)} /> },
      ]} />}
    </section>
  </>;
}

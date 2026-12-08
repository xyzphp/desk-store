import { useEffect, useState } from 'react';
import { Button, EmptyState, HelpTip, Notice, Text, Textarea, Toolbar, ToolbarActions } from '@xyzos/desk-ui';
import { platform } from './bridge.js';

export function TextPreview({ sessionId, path, name, text, onBack }) {
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setResult(null);
    setError('');
    void platform('terminal.files', 'preview', { sessionId, path }).then((reply) => {
      if (!current) return;
      if (reply.supported === false) setError(text.sftpUnavailable);
      else setResult(reply);
    }).catch((failure) => { if (current) setError(failure.message); });
    return () => { current = false; };
  }, [sessionId, path, attempt, text.sftpUnavailable]);

  return <section className="ssh-text-preview" aria-label={text.preview}>
    <Toolbar title={<Text ellipsis title={name}>{name}</Text>}>
      <ToolbarActions>
        <HelpTip label={text.preview}>{text.previewHelp}</HelpTip>
        <Button icon="arrow-left" autoFocus onClick={onBack}>{text.backToFiles}</Button>
      </ToolbarActions>
    </Toolbar>
    {error ? <div className="ssh-file-state">
      <Notice tone="error">{error}</Notice>
      <Button icon="refresh-cw" onClick={() => setAttempt((value) => value + 1)}>{text.retryFiles}</Button>
    </div> : result ? <Textarea className="ssh-text-content" aria-label={`${text.preview} ${name}`}
      value={result.content} readOnly wrap="off" spellCheck={false} /> :
      <EmptyState role="status">{text.loadingPreview}</EmptyState>}
  </section>;
}

import { Button, IconButton, Notice, Spinner, Tag, Text } from '@xyzos/desk-ui';

/** 回复框上方的草稿。只有负责会话的客服能看到，不会自动发送。 */
export function DraftCard({ draft, text, busy, onUse, onAgain, onDiscard, onOpenItem, onAnswer }) {
  const t = text.draft;
  const label = draft.action ? text.chat[draft.action] : t.label;
  if (draft.state === 'queued' || draft.state === 'working') {
    return <div className="cs-draft" role="status"><span className="cs-inline"><Spinner /><Text tone="muted" size="sm">{draft.action ? text.chat.optimizing : t.writing(draft.agent)}</Text></span></div>;
  }
  const ready = draft.state === 'ready';
  return (
    <section className="cs-draft" aria-label={label}>
      <span className="cs-hit-head">
        <Tag tone={ready ? 'success' : 'muted'}>{label}</Tag>
        {draft.agent ? <Text tone="muted" size="sm">{t.by(draft.agent)}</Text> : null}
        {ready && draft.kind === 'ask' ? <Tag>{t.ask}</Tag> : null}
        <IconButton className="cs-draft-close" icon="x" variant="quiet" size="sm" label={ready ? t.discard : t.close} disabled={busy} onClick={onDiscard} />
      </span>
      {ready ? <p className="cs-passage">{draft.text}</p> : null}
      {draft.state === 'unknown' ? <Text size="sm">{t.unknown}</Text> : null}
      {draft.state === 'failed' ? <Notice tone="error">{draft.error}</Notice> : null}
      {ready && draft.conflict ? <Notice tone="warning">{t.conflict}</Notice> : null}
      {ready && draft.kind === 'answer' && !draft.sources?.length ? <Notice tone="warning">{t.noSources}</Notice> : null}
      {ready && draft.sources?.length ? (
        <span className="cs-sources"><Text tone="muted" size="sm">{t.sources}</Text>
          {draft.sources.map((source) => <Button key={source.itemId} size="sm" variant="quiet" title={source.title} onClick={() => onOpenItem(source.itemId)}><span className="cs-task-name">{source.title}</span></Button>)}
        </span>
      ) : null}
      <span className="cs-inline">
        {ready ? <Button size="sm" disabled={busy} onClick={onUse}>{t.use}</Button> : null}
        {draft.state === 'unknown' ? <Button size="sm" disabled={busy} onClick={onAnswer}>{text.knowledge.answerGap}</Button> : null}
        <Button size="sm" variant={ready ? 'quiet' : undefined} disabled={busy} onClick={onAgain}>{draft.state === 'failed' ? text.retry : t.again}</Button>
      </span>
    </section>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { Button, CodeBlock, Drawer, EmptyState, List, ListItem, Notice, Stack, Tag, Text } from '@xyzos/desk-ui';
import { confirm, engine, toast } from './bridge.js';
import { formatAgo } from './format.js';
import { useAction } from './hooks.js';

const tones = { running: 'info', succeeded: 'success', failed: 'danger', canceled: 'muted' };

export function JobsDrawer({ open, text, host, jobs, reload, platformName, onClose }) {
  const t = text.jobsPanel;
  const [selected, setSelected] = useState('');
  const current = jobs.find((job) => job.id === selected) ?? jobs[0];
  return (
    <Drawer open={open} title={t.title} onCancel={onClose} size="lg" surface="solid" titlebarPlatform={platformName}
      footer={<Button onClick={onClose}>{text.close}</Button>}>
      {jobs.length === 0 ? <EmptyState>{t.empty}</EmptyState> : (
        <div className="cm-jobs">
          <List aria-label={t.title}>
            {jobs.map((job) => (
              <ListItem key={job.id} title={job.title} selected={job.id === current?.id} showSelectionMark={false}
                subtitle={formatAgo(job.startedAt, text)} trailing={<Tag tone={tones[job.state] ?? 'muted'}>{t.states[job.state] ?? job.state}</Tag>}
                onSelect={() => setSelected(job.id)} />
            ))}
          </List>
          {current ? <JobOutput key={current.id} job={current} text={text} host={host} reload={reload} /> : null}
        </div>
      )}
    </Drawer>
  );
}

/** 运行中的任务按偏移量增量读取输出，结束后停止轮询。 */
function JobOutput({ job, text, host, reload }) {
  const t = text.jobsPanel;
  const [lines, setLines] = useState([]);
  const [detail, setDetail] = useState(job);
  const [busy, run] = useAction(useCallback((message) => toast(message, 'error'), []));
  useEffect(() => {
    let offset = 0;
    let stopped = false;
    let timer;
    const poll = async () => {
      try {
        const result = await engine('GET', `jobs/${job.id}`, { host, query: { since: String(offset) } });
        if (stopped) return;
        const next = result.job;
        offset = next.offset + (next.lines?.length ?? 0);
        if (next.lines?.length) setLines((current) => [...current, ...next.lines].slice(-2000));
        setDetail(next);
        if (next.state === 'running') timer = setTimeout(poll, 1500);
        else reload();
      } catch {
        if (!stopped) timer = setTimeout(poll, 5000);
      }
    };
    void poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [job.id, host, reload]);
  const cancel = () => run(async () => {
    if (!(await confirm({ title: t.cancel, message: detail.title, okText: t.cancel, danger: true }))) return;
    await engine('POST', `jobs/${job.id}/cancel`, { host, body: {} });
  });
  return (
    <Stack gap="sm" className="cm-job-output">
      <div className="cm-row">
        <Text strong>{detail.title}</Text>
        <Tag tone={tones[detail.state] ?? 'muted'}>{t.states[detail.state] ?? detail.state}</Tag>
        {detail.actor ? <Text tone="muted" size="sm">{t.actor(detail.actor)}</Text> : null}
        {detail.state === 'running' ? <Button size="sm" variant="quiet" icon="x" disabled={busy} onClick={cancel}>{t.cancel}</Button> : null}
      </div>
      {detail.error ? <Notice tone="error">{detail.error}</Notice> : null}
      <CodeBlock code={lines.join('\n') || '…'} variant="inset" maxHeight={460} />
    </Stack>
  );
}

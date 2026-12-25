import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Badge, Button, EmptyState, List, ListItem, SearchField, SegmentedControl, Select, Tag, Text } from '@xyzos/desk-ui';
import { support } from './bridge.js';
import { formatTime, waitedMinutes } from './format.js';
import { useAction } from './hooks.js';
import { Chat } from './chat.jsx';
import { LoadState } from './shared.jsx';

function Row({ item, text, now, selected, onSelect }) {
  const waiting = item.state === 'waiting' || (item.state === 'active' && !item.answered);
  return (
    <ListItem selected={selected} onSelect={onSelect} title={item.visitor} subtitle={item.last || text.desk.choosing}
      trailing={
        <span className="cs-row-end">
          <Text tone="muted" size="sm">{formatTime(item.lastAt)}</Text>
          {item.unread > 0 ? <Badge value={item.unread} tone="danger" label={text.desk.unread(item.unread)} />
            : waiting && item.waitingAt && item.state === 'waiting' ? <Tag tone="warning">{text.desk.waited(waitedMinutes(item.waitingAt, now))}</Tag> : null}
        </span>
      } />
  );
}

/** 会话：左边是列表，右边是选中的对话；窄窗口一次只显示一边。 */
export function Desk({ text, desk, view, update, platformName, onState }) {
  const t = text.desk;
  const me = desk.data?.me;
  const items = desk.data?.conversations ?? [];
  const mine = items.filter((item) => item.state === 'active' && item.userId === me.id);
  const waiting = items.filter((item) => item.state === 'waiting');
  const filters = [
    { value: 'mine', label: `${t.mine} ${mine.length || ''}`.trim() },
    { value: 'waiting', label: `${t.waiting} ${waiting.length || ''}`.trim() },
    ...(me?.manage ? [{ value: 'all', label: t.all }] : []),
  ];
  const filter = filters.some((item) => item.value === view.filter) ? view.filter : 'mine';
  const rows = filter === 'mine' ? mine : filter === 'waiting' ? [...waiting].sort((a, b) => a.waitingAt - b.waitingAt) : items;
  const open = useCallback((conversation) => update({ conversation }), [update]);
  if (!desk.data) return <LoadState state={desk} text={text} />;
  const idle = filter === 'mine' && mine.length === 0;
  return (
    <div className="cs-split" data-detail={view.conversation ? 'true' : 'false'}>
      <div className="cs-list-pane" data-guide="list">
        <div className="cs-tools">
          <SegmentedControl aria-label={t.filter} value={filter} options={filters} onChange={(value) => update({ filter: value })} />
        </div>
        <div className="cs-scroll">
          {rows.length === 0 ? (
            <EmptyState compact actions={idle && desk.data.queues.length > 0 && me.state !== 'open' ? <Button size="sm" onClick={() => onState('open')}>{t.setOpen}</Button> : undefined}>
              {idle && desk.data.queues.length === 0 && !me.manage ? t.noQueue : idle && desk.data.queues.length > 0 && me.state !== 'open' ? t.notOpen : t.empty[filter]}
            </EmptyState>
          ) : (
            <List>{rows.map((item) => <Row key={item.id} item={item} text={text} now={desk.data.now} selected={item.id === view.conversation} onSelect={() => open(item.id)} />)}</List>
          )}
        </div>
      </div>
      <div className="cs-detail-pane">
        {view.conversation ? (
          <Chat id={view.conversation} item={items.find((item) => item.id === view.conversation)} text={text} me={me} platformName={platformName}
            onBack={() => open('')} onOpen={open} onChanged={desk.reload} />
        ) : <EmptyState>{t.choose}</EmptyState>}
      </div>
    </div>
  );
}

/** 记录：已经结束的会话，可以查找和重新打开。 */
export function Records({ text, desk, view, update, platformName }) {
  const t = text.records;
  const [query, setQuery] = useState('');
  const [queue, setQueue] = useState('');
  const [list, setList] = useState({ items: null, next: '', error: '' });
  const [busy, run] = useAction(useCallback((message) => setList((current) => ({ ...current, error: message })), []));
  const sequence = useRef(0);
  const read = useCallback((cursor) => run(async () => {
    const current = ++sequence.current;
    const result = await support('GET', 'records', { query: { ...(query.trim() ? { q: query.trim() } : {}), ...(queue ? { queue } : {}), ...(cursor ? { cursor } : {}) } });
    if (current !== sequence.current) return;
    setList((before) => ({ items: cursor ? [...(before.items ?? []), ...result.conversations] : result.conversations, next: result.next, error: '' }));
  }), [query, queue, run]);
  useEffect(() => {
    const timer = setTimeout(() => void read(''), 300);
    return () => clearTimeout(timer);
  }, [read]);
  const queues = useMemo(() => desk.data?.queues ?? [], [desk.data]);
  const open = useCallback((record) => update({ record }), [update]);
  const state = { data: list.items, error: list.error, reload: () => read('') };
  return (
    <div className="cs-split" data-detail={view.record ? 'true' : 'false'}>
      <div className="cs-list-pane">
        <div className="cs-tools">
          <SearchField label={t.search} placeholder={t.search} value={query} maxLength={60} onChange={(event) => setQuery(event.target.value)} />
          {queues.length > 1 ? (
            <Select aria-label={t.queue} value={queue} onChange={(event) => setQueue(event.target.value)}>
              <option value="">{t.allQueues}</option>
              {queues.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </Select>
          ) : null}
        </div>
        <div className="cs-scroll">
          {!list.items ? <LoadState state={state} text={text} /> : list.items.length === 0 ? <EmptyState compact>{t.empty}</EmptyState> : (
            <List>
              {list.items.map((item) => (
                <ListItem key={item.id} selected={item.id === view.record} title={item.visitor} subtitle={item.last} onSelect={() => open(item.id)}
                  trailing={<Text tone="muted" size="sm">{formatTime(item.closedAt)}</Text>} />
              ))}
            </List>
          )}
          {list.next ? <div className="cs-more"><Button size="sm" variant="quiet" disabled={busy} onClick={() => read(list.next)}>{t.more}</Button></div> : null}
        </div>
      </div>
      <div className="cs-detail-pane">
        {view.record && desk.data ? (
          <Chat id={view.record} item={desk.data.conversations.find((item) => item.id === view.record)} text={text} me={desk.data.me} platformName={platformName}
            onBack={() => open('')} onOpen={open} onChanged={() => { void desk.reload(); void read(''); }} />
        ) : <EmptyState>{text.desk.choose}</EmptyState>}
      </div>
    </div>
  );
}


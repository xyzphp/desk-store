import { useCallback, useEffect, useRef, useState } from 'react';
import { Avatar, Button, DropdownMenu, IconButton, Inline, List, ListItem, MenuItem, SearchField, SegmentedControl, Select, Sidebar, SplitLayout, Stack, Tag } from '@xyzos/desk-ui';
import { support, toast } from './bridge.js';
import { formatTime, waitedMinutes } from './format.js';
import { useAction } from './hooks.js';
import { Chat } from './chat.jsx';
import { EmptyWithActions, LoadState } from './shared.jsx';

function Availability({ state, labels, onState }) {
  const [saving, setSaving] = useState(false);
  const change = async (value) => {
    if (saving || value === state) return;
    setSaving(true);
    try {
      await onState(value);
    } finally {
      setSaving(false);
    }
  };
  return (
    <DropdownMenu className="cs-availability" data-state={state} data-guide="state" align="right"
      label={labels[state]} aria-label={`${labels.label} · ${labels[state]}`} disabled={saving}>
      {['open', 'busy', 'away'].map((value) => (
        <MenuItem key={value} data-state={value} className="cs-state-choice" aria-current={value === state} onClick={() => change(value)}>
          <span>{labels[value]}</span>
          <span className="cs-note">{labels.tips[value]}</span>
        </MenuItem>
      ))}
    </DropdownMenu>
  );
}

function Row({ item, text, now, me, selected, onSelect }) {
  const t = text.desk;
  const colleague = item.state === 'active' && item.userId !== me.id ? item.user : '';
  const last = item.last || (item.state === 'choosing' ? t.choosing : '');
  return (
    <ListItem selected={selected} onSelect={onSelect}
      leading={<Avatar name={item.visitor} size={40} shape="rounded" decorative />}
      title={<span className="cs-row-head"><span>{item.visitor}</span><span className="cs-note">{formatTime(item.closedAt || item.lastAt)}</span></span>}
      subtitle={colleague ? t.servedBy(colleague, last) : last}
      trailing={item.agent ? <Tag>{t.answering}</Tag> : item.needsPerson && !colleague ? <Tag tone="danger">{t.needsPerson}</Tag>
        : item.unread > 0 && !colleague ? <Tag tone="danger"><span aria-label={t.unread(item.unread)}>{item.unread > 99 ? '99+' : item.unread}</span></Tag>
        : item.state === 'waiting' ? <Tag tone="warning">{t.waited(waitedMinutes(item.waitingAt, now))}</Tag> : undefined} />
  );
}

/** 已结束的会话，在系统里查找，每次读取一页。 */
function useRecords(active, query, queue) {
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
    if (!active) return undefined;
    const timer = setTimeout(() => void read(''), query ? 300 : 0);
    return () => clearTimeout(timer);
  }, [active, query, read]);
  return { ...list, busy, read };
}

/** 让自己的智能体先回答访客。上班和下班分开设置，这里切换的是现在这一项。 */
function AnsweringButton({ text, me, onChanged }) {
  const t = text.answering;
  const [busy, run] = useAction(useCallback((message) => toast(message, 'error'), []));
  const shift = me.state === 'away' ? 'away' : 'open';
  const on = me.answering[shift];
  const toggle = () => run(async () => {
    await support('PUT', 'answering', { body: { [shift]: !on } });
    toast(on ? t.turnedOff[shift] : t.turnedOn[shift]);
    onChanged();
  });
  return <IconButton className="cs-answering" variant="quiet" icon="bot" pressed={on} data-guide="answering" label={on ? t.on[shift] : t.off[shift]} disabled={busy} onClick={toggle} />;
}

/** 会话：左边是列表，右边是选中的对话；窄窗口一次只显示一边。 */
export function Desk({ text, desk, me, view, update, platformName, onState, onSettings, onGuide, settingsRevision }) {
  const t = text.desk;
  const { conversations: items, queues, now } = desk.data;
  const [query, setQuery] = useState('');
  const [queue, setQueue] = useState('');
  const mine = items.filter((item) => item.state === 'active' && item.userId === me.id);
  const waiting = items.filter((item) => item.state === 'waiting').sort((a, b) => a.waitingAt - b.waitingAt);
  const filters = [
    { value: 'mine', label: `${t.mine} ${mine.length || ''}`.trim() },
    { value: 'waiting', label: `${t.waiting} ${waiting.length || ''}`.trim() },
    { value: 'closed', label: t.closed },
    ...(me.supervise ? [{ value: 'all', label: t.all }] : []),
  ];
  const filter = filters.some((item) => item.value === view.filter) ? view.filter : 'mine';
  const closed = filter === 'closed';
  const records = useRecords(closed, query, queue);
  const open = useCallback((conversation) => update({ conversation }), [update]);
  const wanted = query.trim().toLowerCase();
  const rows = closed ? records.items : (filter === 'mine' ? mine : filter === 'waiting' ? waiting : items)
    .filter((item) => !wanted || `${item.visitor}\n${item.last}\n${item.queue}`.toLowerCase().includes(wanted));
  const changed = () => { void desk.reload(); if (closed) void records.read(''); };

  // 空列表告诉用户下一步做什么。
  const start = <Button size="sm" onClick={() => onState('open')}>{t.setOpen}</Button>;
  const blank = wanted ? [t.noMatch]
    : closed ? [text.records.empty]
      : filter !== 'mine' ? [t.empty[filter]]
        : queues.length === 0 ? (me.manage ? [t.noQueues, <Button key="queues" size="sm" onClick={() => onSettings('queues')}>{t.setUp}</Button>] : [t.noQueue])
          : me.state === 'open' ? [t.empty.mine] : [t.notOpen, start];
  const { phone } = me;
  return (
    <SplitLayout className="cs-layout" data-detail={view.conversation ? 'true' : 'false'} sidebar={<>
      <Sidebar className="cs-sidebar" aria-label={t.label}
        search={
          <Stack gap="sm">
            <Inline className="cs-search-row" wrap={false}>
              <SearchField label={text.records.search} placeholder={text.records.search} value={query} maxLength={60} onChange={(event) => setQuery(event.target.value)} />
              <IconButton variant="quiet" icon="book-open" label={text.knowledge.label} data-guide="knowledge" onClick={() => update({ section: 'knowledge' })} />
            </Inline>
            <div data-guide="filter"><SegmentedControl className="cs-filter" aria-label={t.filter} value={filter} options={filters} onChange={(value) => update({ filter: value })} /></div>
            {closed && queues.length > 1 ? (
              <Select aria-label={text.records.queue} value={queue} onChange={(event) => setQueue(event.target.value)}>
                <option value="">{text.records.allQueues}</option>
                {queues.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </Select>
            ) : null}
          </Stack>
        }
        footer={
          <Inline className="cs-footer" wrap={false}>
            <span className="cs-footer-end">
              {me.answering?.allowed ? <AnsweringButton text={text} me={me} onChanged={desk.reload} /> : null}
              {phone?.active ? (
                <IconButton className="cs-phone" data-stuck={phone.stuck ? '' : undefined} variant="quiet" icon="smartphone" onClick={() => onSettings('mine')}
                  label={(phone.stuck ? text.phone.stuckShort : text.phone.on)(text.phone.platforms[phone.platform] ?? text.phone.platforms.other)} />
              ) : null}
              <Button variant="quiet" icon="settings-2" data-guide="settings" onClick={() => onSettings('mine')}>{text.settings.title}</Button>
            </span>
          </Inline>
        }>
        <div className="cs-list">
          {!rows ? <LoadState state={{ data: null, error: records.error, reload: () => records.read('') }} text={text} />
            : rows.length === 0 ? <EmptyWithActions actions={blank[1]}>{blank[0]}</EmptyWithActions>
              : <List aria-label={t.label}>{rows.map((item) => <Row key={item.id} item={item} text={text} now={now} me={me} selected={item.id === view.conversation} onSelect={() => open(item.id)} />)}</List>}
          {closed && records.next ? <div className="cs-more"><Button size="sm" variant="quiet" disabled={records.busy} onClick={() => records.read(records.next)}>{text.records.more}</Button></div> : null}
        </div>
      </Sidebar>
      <Availability state={me.state} labels={text.state} onState={onState} />
    </>}>
      <section className="cs-detail" aria-label={text.chat.messages}>
        {view.conversation ? (
          <Chat id={view.conversation} item={items.find((item) => item.id === view.conversation)} text={text} me={me} platformName={platformName}
            settingsRevision={settingsRevision} onBack={() => open('')} onOpen={open} onChanged={changed} />
        ) : (
          <div className="cs-start">
            <h3>{!queues.length && me.manage ? t.setupTitle : t.choose}</h3>
            {!queues.length && me.manage ? <>
              <p>{t.setupSteps}</p>
              <Button variant="primary" icon="settings-2" onClick={() => onSettings('queues')}>{t.setUp}</Button>
            </> : waiting.length > 0 && filter !== 'waiting' ? (
              <Button onClick={() => update({ filter: 'waiting' })}>{t.viewWaiting(waiting.length)}</Button>
            ) : null}
            <Button variant="quiet" onClick={onGuide}>{t.guide}</Button>
          </div>
        )}
      </section>
    </SplitLayout>
  );
}

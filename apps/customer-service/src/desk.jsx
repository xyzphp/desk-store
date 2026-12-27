import { useCallback, useEffect, useRef, useState } from 'react';
import { Avatar, Button, DropdownMenu, Icon, IconButton, List, ListItem, MenuItem, SearchField, SegmentedControl, Select, Sidebar, SplitLayout, Stack, Tag } from '@xyzos/desk-ui';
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

function Row({ item, text, now, me, selected, onSelect, reply }) {
  const t = text.desk;
  const colleague = item.state === 'active' && item.userId !== me.id ? item.user : '';
  const last = item.last || (item.state === 'choosing' ? t.choosing : '');
  const draft = !selected && item.state === 'active' && item.userId === me.id && !reply?.sending && reply?.text?.trim();
  return (
    <ListItem selected={selected} onSelect={onSelect}
      leading={<Avatar name={item.visitor} size={40} shape="rounded" decorative />}
      title={<span className="cs-row-head"><span>{item.visitor}</span><span className="cs-note">{formatTime(item.closedAt || item.lastAt)}</span></span>}
      subtitle={draft ? t.unsent(draft) : colleague ? t.servedBy(colleague, last) : last}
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

/** 班次开关影响多个队列，和会话里的单次接管分开。 */
function AnsweringButton({ text, me, onChanged, onSettings }) {
  const t = text.answering;
  const [busy, run] = useAction(useCallback((message) => toast(message, 'error'), []));
  const shift = me.state === 'away' ? 'away' : 'open';
  const on = me.answering[shift];
  const toggle = () => run(async () => {
    await support('PUT', 'answering', { body: { [shift]: !on } });
    toast(on ? t.turnedOff[shift] : t.turnedOn[shift]);
    await onChanged();
  });
  return (
    <DropdownMenu variant="quiet" className="cs-answering" align="right" data-guide="answering" data-on={on || undefined}
      label={on ? t.enabled : t.disabled} title={t[`${shift}Label`]} disabled={busy}>
      <MenuItem icon="bot" onClick={toggle}>{on ? t.disable[shift] : t.enable[shift]}</MenuItem>
      <MenuItem icon="settings-2" onClick={() => onSettings('mine')}>{text.agents.title}</MenuItem>
    </DropdownMenu>
  );
}

export function WorkspaceBar({ section, text, me, onState, onPage, onSettings, onChanged }) {
  const { phone } = me;
  const pages = [
    { value: 'desk', label: text.desk.filter, icon: 'messages-square' },
    { value: 'knowledge', label: text.knowledge.label, icon: 'book-open' },
    ...(me.manage ? [{ value: 'entries', label: text.settings.tabs.entries, icon: 'plug' }] : []),
    { value: 'settings', label: text.settings.title, icon: 'settings-2' },
  ];
  return (
    <header className="cs-bar">
      <nav className="cs-pages" aria-label={text.title} data-guide="pages">
        <SegmentedControl variant="navigation" className="cs-wide" aria-label={text.title} options={pages} value={section} onChange={onPage} />
        <div className="cs-compact">
          <Select aria-label={text.title} value={section} onChange={(event) => onPage(event.target.value)}>
            {pages.map((page) => <option key={page.value} value={page.value}>{page.label}</option>)}
          </Select>
        </div>
      </nav>
      {phone?.active ? (
        <IconButton className="cs-phone" data-stuck={phone.stuck ? '' : undefined} variant="quiet" icon="smartphone" onClick={() => onSettings('phone')}
          label={(phone.stuck ? text.phone.stuckShort : text.phone.on)(text.phone.platforms[phone.platform] ?? text.phone.platforms.other)} />
      ) : null}
      {section === 'desk' && me.answering?.allowed ? <AnsweringButton text={text} me={me} onChanged={onChanged} onSettings={onSettings} /> : null}
      <Availability state={me.state} labels={text.state} onState={onState} />
    </header>
  );
}

/** 会话：左边是列表，右边是选中的对话；窄窗口一次只显示一边。 */
export function Desk({ text, desk, me, view, update, platformName, active, onState, onSettings, onGuide, replies, onReply }) {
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
  const records = useRecords(active && closed, query, queue);
  const open = useCallback((conversation) => update({ conversation }), [update]);
  const wanted = query.trim().toLowerCase();
  const rows = closed ? records.items : (filter === 'mine' ? mine : filter === 'waiting' ? waiting : items)
    .filter((item) => !wanted || `${item.visitor}\n${item.last}\n${item.queue}`.toLowerCase().includes(wanted));
  const changed = () => { void desk.reload(); if (closed) void records.read(''); };

  // 空列表告诉用户下一步做什么。
  const start = <Button onClick={() => onState('open')}>{t.setOpen}</Button>;
  const blank = wanted ? [t.noMatch]
    : closed ? [text.records.empty]
      : filter !== 'mine' ? [t.empty[filter]]
        : queues.length === 0 ? (me.manage ? [t.noQueues, <Button key="queues" icon="users" onClick={() => onSettings('queues')}>{t.setUp}</Button>] : [t.noQueue])
          : me.state === 'open' ? [t.empty.mine] : [t.notOpen, start];
  return (
    <SplitLayout className="cs-layout" hidden={!active} data-detail={view.conversation ? 'true' : 'false'} sidebar={
      <Sidebar className="cs-sidebar" aria-label={t.label}
        search={
          <Stack gap="sm">
            <SearchField label={text.records.search} placeholder={text.records.search} value={query} maxLength={60} onChange={(event) => setQuery(event.target.value)} />
            <div data-guide="filter"><SegmentedControl className="cs-filter" aria-label={t.filter} value={filter} options={filters} onChange={(value) => update({ filter: value })} /></div>
            {closed && queues.length > 1 ? (
              <Select aria-label={text.records.queue} value={queue} onChange={(event) => setQueue(event.target.value)}>
                <option value="">{text.records.allQueues}</option>
                {queues.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </Select>
            ) : null}
          </Stack>
        }>
        <div className="cs-list">
          {desk.error ? <LoadState state={{ error: desk.error, reload: desk.reload }} text={text} /> : null}
          {!rows || (closed && records.error) ? <LoadState state={{ error: records.error, reload: () => records.read('') }} text={text} />
            : rows.length === 0 ? <EmptyWithActions actions={blank[1]}>{blank[0]}</EmptyWithActions>
              : <List aria-label={t.label}>{rows.map((item) => <Row key={item.id} item={item} text={text} now={now} me={me} reply={replies[item.id]} selected={item.id === view.conversation} onSelect={() => open(item.id)} />)}</List>}
          {closed && records.next ? <div className="cs-more"><Button size="sm" variant="quiet" disabled={records.busy} onClick={() => records.read(records.next)}>{text.records.more}</Button></div> : null}
        </div>
      </Sidebar>
    }>
      <section className="cs-detail" aria-label={text.chat.messages}>
        {!active ? null : view.conversation ? (
          <Chat key={view.conversation} id={view.conversation} item={items.find((item) => item.id === view.conversation)} text={text} me={me} platformName={platformName}
            reply={replies[view.conversation]} onReply={onReply} modifierSend={view.modifierSend} onShortcut={(modifierSend) => update({ modifierSend })}
            onBack={() => open('')} onOpen={open} onChanged={changed} />
        ) : (
          <div className="cs-start">
            <Icon name="messages-square" aria-hidden="true" />
            <h3>{!queues.length && me.manage ? t.setupTitle : t.choose}</h3>
            {!queues.length && me.manage ? (
              <Button variant="primary" icon="plug" onClick={() => onSettings('entries')}>{text.settings.connectEntry}</Button>
            ) : waiting.length > 0 && filter !== 'waiting' ? (
              <Button variant="primary" onClick={() => update({ filter: 'waiting' })}>{t.viewWaiting(waiting.length)}</Button>
            ) : null}
            <Button variant="quiet" onClick={onGuide}>{t.guide}</Button>
          </div>
        )}
      </section>
    </SplitLayout>
  );
}

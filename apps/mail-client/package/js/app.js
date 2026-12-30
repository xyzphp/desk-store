import { createElement as h, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  AppLayout,
  AppMain,
  Button,
  ConfigProvider,
  Drawer,
  EmptyState,
  Field,
  HelpTip,
  Icon,
  IconButton,
  Input,
  List,
  ListItem,
  NavGroupLabel,
  NavItem,
  NavSidebar,
  Notice,
  Scrollable,
  SearchField,
  SegmentedControl,
  Stack,
  Textarea,
  Toolbar,
  ToolbarActions,
  Tour,
  Workspace,
  defaultMenuClock,
  enUS,
  formatMenuClock,
  zhCN,
} from '@xyzos/desk-ui';
import { on, platform } from './bridge.js';
import { en, zh } from './locale.js';

const mail = (action, payload) => platform('mail', action, payload);
const toast = (title, type = 'success') => platform('ui', 'toast', { title, type }).catch(() => {});
const mailbox = (account) => ({ accountId: account.id, revision: account.revision });
const emptyPage = { folders: ['INBOX'], messages: [], folder: 'INBOX' };

function failureText(error, t) {
  if (error.name === 'TimeoutError') return t.timeout;
  return error.message || t.error;
}

function folderInfo(path, t) {
  switch (path.toUpperCase()) {
    case 'INBOX':
      return [t.inbox, 'mail'];
    case 'SENT':
    case 'SENT ITEMS':
    case '[GMAIL]/SENT MAIL':
      return [t.sent, 'send'];
    case 'DRAFTS':
    case '[GMAIL]/DRAFTS':
      return [t.drafts, 'file-pen-line'];
    case 'TRASH':
    case 'DELETED ITEMS':
    case '[GMAIL]/TRASH':
      return [t.trash, 'trash-2'];
    case 'JUNK':
    case 'SPAM':
    case '[GMAIL]/SPAM':
      return [t.spam, 'triangle-alert'];
    default:
      return [path, 'folder'];
  }
}

function timestamp(value, clock, lang, compact = false) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  let label;
  try {
    label = formatMenuClock({ ...clock, showYear: true, showDate: true }, date, lang);
  } catch {
    label = formatMenuClock(defaultMenuClock, date, lang);
  }
  const text = `${label.date} ${label.time}`;
  return h('time', { dateTime: date.toISOString(), title: text }, compact ? label.date : text);
}

function guideSteps(t) {
  const draft = document.getElementById('compose');
  if (draft) {
    return [
      { id: 'draft', title: t.compose, description: t.composeHelp },
      { id: 'recipient', target: draft.elements.namedItem('to'), title: t.to, description: t.recipientTip },
      { id: 'body', target: draft.elements.namedItem('text'), title: t.text, description: t.textTip },
    ];
  }
  const steps = [{ id: 'intro', title: t.title, description: t.intro }];
  const options = [
    ['add', t.add, t.addHelp],
    ['panes', t.pane, t.paneHelp],
    ['accounts', t.accounts, t.accountHelp],
    ['sync', t.sync, t.syncHelp],
    ['search', t.search, t.searchHelp],
    ['flags', t.detail, t.detailHelp],
    ['format', t.format, t.formatHelp],
    ['compose', t.compose, t.composeHelp],
  ];
  for (const [id, title, description] of options) {
    const target = document.querySelector(`[data-guide="${id}"]`);
    if (target?.getClientRects().length) steps.push({ id, target, title, description });
  }
  return steps;
}

function useGuide(t, ready, page) {
  const [steps, setSteps] = useState(null);
  const [current, setCurrent] = useState(0);
  const shown = useRef(false);
  const saving = useRef(Promise.resolve());
  const remember = useCallback(() => {
    saving.current = saving.current
      .then(() => platform('desktop.prefs', 'get'))
      .then((prefs) => {
        if (prefs && !prefs.guideSeen) return platform('desktop.prefs', 'set', { ...prefs, guideSeen: true });
      })
      .catch(() => {});
  }, []);
  const open = useCallback(() => {
    shown.current = true;
    setCurrent(0);
    setSteps(guideSteps(t));
    remember();
  }, [t, remember]);
  useEffect(() => {
    setSteps(null);
    const close = () => setSteps(null);
    window.addEventListener('resize', close);
    return () => window.removeEventListener('resize', close);
  }, [page, t]);
  useEffect(() => on('help:open', open), [open]);
  useEffect(() => {
    if (!ready || shown.current) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void platform('desktop.prefs', 'get')
        .then((prefs) => {
          if (!cancelled && !shown.current && prefs && !prefs.guideSeen) open();
        })
        .catch(() => {});
    }, 750);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [ready, open]);
  return (
    steps &&
    h(Tour, {
      open: true,
      steps,
      current,
      onCurrentChange: setCurrent,
      onClose: () => {
        setSteps(null);
        remember();
      },
    })
  );
}

function Compose({ account, t, windowPlatform, onClose }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const form = useRef(null);
  const active = useRef(false);
  async function cancel() {
    if (active.current) return;
    if (Array.from(new FormData(form.current).values()).some(Boolean)) {
      active.current = true;
      try {
        const discard = await platform('ui', 'confirm', {
          title: t.discardTitle,
          message: t.discardNote,
          okText: t.discard,
          cancelText: t.cancel,
          danger: true,
          defaultCancel: true,
        });
        if (!discard) return;
      } catch {
        return;
      } finally {
        active.current = false;
      }
    }
    onClose();
  }
  async function send(event) {
    event.preventDefault();
    if (active.current) return;
    const values = new FormData(event.currentTarget);
    const to = values.get('to').trim();
    const subject = values.get('subject').trim();
    const text = values.get('text');
    if (!to || !subject || !text.trim()) return setError(t.missing);
    if (new TextEncoder().encode(text).length > 65536) return setError(t.tooLong);
    active.current = true;
    setBusy(true);
    setError('');
    try {
      await mail('send', { ...mailbox(account), to, subject, text });
      onClose();
      void toast(t.sentDone);
    } catch (failure) {
      setError(failure.name === 'TimeoutError' ? t.unconfirmed : failureText(failure, t));
    } finally {
      active.current = false;
      setBusy(false);
    }
  }
  return h(
    Drawer,
    {
      open: true,
      title: t.compose,
      titlebarPlatform: windowPlatform,
      surface: 'solid',
      size: 'md',
      busy,
      closeOnBackdrop: false,
      onCancel: cancel,
      footer: h(
        ToolbarActions,
        null,
        h(Button, { disabled: busy, onClick: cancel }, t.cancel),
        h(
          Button,
          { variant: 'primary', icon: 'send', form: 'compose', loading: busy, type: 'submit' },
          busy ? t.sending : t.send,
        ),
      ),
    },
    h(
      'form',
      { id: 'compose', ref: form, onSubmit: send },
      h(
        Stack,
        { gap: 'lg' },
        h(Field, { label: t.from }, h(Input, { value: account.email, readOnly: true })),
        h(
          Field,
          { label: t.to, required: true, tip: t.recipientTip },
          h(Input, { name: 'to', type: 'email', autoComplete: 'off', required: true, maxLength: 254, disabled: busy }),
        ),
        h(
          Field,
          { label: t.subject, required: true },
          h(Input, { name: 'subject', required: true, maxLength: 200, disabled: busy }),
        ),
        h(
          Field,
          { label: t.text, required: true, tip: t.textTip },
          h(Textarea, { name: 'text', rows: 12, required: true, disabled: busy }),
        ),
        error && h(Notice, { tone: 'error' }, error),
      ),
    ),
  );
}

// Keep the policy ahead of all mail markup, including the sender's styles.
const mailDocument = `<!doctype html>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">
<style>
  :where(html) { color-scheme: light; background: Canvas; color: CanvasText; overflow-x: auto; }
  :where(div, section, article, center) { box-sizing: border-box; }
  :where(body) { margin: 0; padding: 12px; font: 14px/1.5 system-ui, sans-serif; overflow-wrap: break-word; }
  /* Keep whole words in the intrinsic column widths. Wide tables scroll inside the reader. */
  :where(th, td) { word-break: normal; overflow-wrap: break-word; }
  :where(pre) { max-width: 100%; white-space: pre-wrap; }
</style>
<body dir="auto">`;

function MessageBody({ t, message }) {
  const [format, setFormat] = useState('html');
  const { html, text } = message;
  const plain = h('div', { className: 'mail-body', dir: 'auto' }, text || t.noBody);
  if (!html) return plain;
  return h(
    'div',
    { className: 'mail-content' },
    h(
      'div',
      { className: 'mail-format', 'data-guide': 'format' },
      h(SegmentedControl, {
        variant: 'settings',
        value: format,
        onChange: setFormat,
        'aria-label': t.format,
        options: [
          { value: 'html', label: t.formatted },
          { value: 'text', label: t.plainText },
        ],
      }),
      h(HelpTip, { text: t.formatTip }),
    ),
    format === 'text'
      ? plain
      : h('iframe', {
          className: 'mail-html',
          title: t.formattedBody,
          sandbox: '',
          referrerPolicy: 'no-referrer',
          srcDoc: mailDocument + html + '</body>',
        }),
  );
}

function MessageDetail({ t, message, clock, lang, changeFlag, pending, error, retry }) {
  if (!message) return h(EmptyState, null, t.noDetail);
  const { flagged, seen } = message;
  return h(
    'article',
    { className: 'mail-article' },
    h(
      'header',
      { className: 'mail-heading' },
      h('h2', null, message.subject || t.noSubject),
      h(
        ToolbarActions,
        { 'data-guide': 'flags' },
        h(IconButton, {
          icon: 'star',
          label: flagged ? t.unstar : t.star,
          pressed: flagged,
          variant: 'quiet',
          disabled: pending,
          onClick: () => changeFlag('flagged', !flagged),
        }),
        h(IconButton, {
          icon: seen ? 'mail' : 'circle-check',
          label: seen ? t.markUnread : t.markRead,
          variant: 'quiet',
          disabled: pending,
          onClick: () => changeFlag('seen', !seen),
        }),
      ),
    ),
    h(
      'dl',
      { className: 'mail-meta' },
      h('dt', null, t.from),
      h('dd', null, message.from || t.unknown),
      h('dt', null, t.to),
      h('dd', null, message.to || '—'),
      h('dt', null, t.date, h(HelpTip, { text: t.dateTip })),
      h('dd', null, timestamp(message.date, clock, lang)),
    ),
    message.hasAttachment && h(Notice, { tone: 'info' }, t.attachment),
    error
      ? h(Retry, { error, t, retry })
      : message.text === undefined
        ? h(EmptyState, { role: 'status' }, t.opening)
        : h(MessageBody, { key: message.uid, message, t }),
  );
}

function Retry({ error, t, retry }) {
  return h(
    'div',
    { className: 'mail-empty' },
    h(EmptyState, { role: 'alert', compact: true }, error),
    h(Button, { icon: 'refresh-cw', onClick: retry }, t.retry),
  );
}

function MailWindow({ initial }) {
  const [lang, setLang] = useState(initial.locale ?? 'zh-CN');
  const t = lang.startsWith('en') ? en : zh;
  const [clock, setClock] = useState(initial.clock ?? defaultMenuClock);
  const [windowPlatform, setWindowPlatform] = useState(document.documentElement.dataset.windowPlatform);
  const [accounts, setAccounts] = useState(null);
  const [account, setAccount] = useState(null);
  const [page, setPage] = useState(emptyPage);
  const [pane, setPane] = useState('accounts');
  const [query, setQuery] = useState('');
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState('loading');
  const [error, setError] = useState('');
  const [readError, setReadError] = useState('');
  const [composing, setComposing] = useState(false);
  const epoch = useRef(0);
  const list = useRef(null);
  const detail = useRef(null);
  const guide = useGuide(
    t,
    !!accounts && !busy && !composing,
    `${account?.id}/${pane}/${page.folder}/${composing}/${busy}`,
  );
  const needle = query.trim().toLocaleLowerCase();
  const visible = page.messages.filter(
    (item) => !needle || [item.from, item.to, item.subject].some((value) => value.toLocaleLowerCase().includes(needle)),
  );

  async function sync(selected, folder, { earlier = false, manual = false } = {}) {
    const task = ++epoch.current;
    setBusy(earlier ? 'earlier' : 'sync');
    setError('');
    if (!earlier) {
      setAccount(selected);
      setMessage(null);
      setReadError('');
      if (!manual) setQuery('');
      setPage({ ...emptyPage, folder, folders: selected.id === account?.id ? page.folders : emptyPage.folders });
      if (list.current) list.current.scrollTop = 0;
    }
    try {
      const { data } = await mail('sync', {
        ...mailbox(selected),
        folder,
        ...(earlier ? { before: page.before, uidValidity: page.uidValidity } : {}),
      });
      if (task !== epoch.current) return;
      if (earlier) {
        const ids = new Set(page.messages.map((item) => item.uid));
        setPage({
          ...page,
          before: data.before,
          messages: [...page.messages, ...data.messages.filter((item) => !ids.has(item.uid))],
        });
      } else {
        setPage(data);
      }
      if (manual) void toast(t.synced);
    } catch (failure) {
      if (task !== epoch.current) return;
      if (earlier) void toast(failureText(failure, t), 'error');
      else setError(failureText(failure, t));
    } finally {
      if (task === epoch.current) setBusy('');
    }
  }

  async function refresh(saved = {}, manual = false) {
    const task = ++epoch.current;
    setBusy('loading');
    setError('');
    try {
      const result = await mail('accounts.list');
      if (task !== epoch.current) return;
      const items = result.accounts;
      setAccounts(items);
      const match = items.find((item) => item.id === saved.accountId);
      const selected = match ?? items[0];
      if (!selected) {
        setAccount(null);
        setPage(emptyPage);
        setMessage(null);
        setPane('accounts');
        setBusy('');
        return;
      }
      const folder = match && typeof saved.folder === 'string' && saved.folder ? saved.folder : 'INBOX';
      setPane(match && saved.pane === 'accounts' ? 'accounts' : 'messages');
      await sync(selected, folder, { manual });
    } catch (failure) {
      if (task !== epoch.current) return;
      setAccounts(null);
      setAccount(null);
      setMessage(null);
      setPage(emptyPage);
      setError(failureText(failure, t));
      setBusy('');
    }
  }

  useEffect(() => {
    const stop = [
      on('locale', setLang),
      on('clock', setClock),
      on('theme', () => setWindowPlatform(document.documentElement.dataset.windowPlatform)),
    ];
    void refresh(initial.workspaceState ?? {});
    return () => {
      epoch.current++;
      stop.forEach((unsubscribe) => unsubscribe());
    };
  }, []);

  useEffect(() => {
    if (!accounts) return;
    const state = account
      ? { accountId: account.id, folder: page.folder, pane: pane === 'accounts' ? pane : 'messages' }
      : {};
    void platform('workspace.state', 'save', state).catch(() => {});
  }, [account, accounts, page.folder, pane]);

  async function manage(action) {
    if (busy) return;
    const task = ++epoch.current;
    setBusy('setup');
    try {
      if (action === 'remove') {
        const confirmed = await platform('ui', 'confirm', {
          title: t.removeTitle(account.email),
          message: t.removeNote,
          okText: t.remove,
          cancelText: t.cancel,
          danger: true,
          defaultCancel: true,
        });
        if (!confirmed || task !== epoch.current) return;
        await mail('accounts.delete', mailbox(account));
        if (task !== epoch.current) return;
        setAccount(null);
        setAccounts(null);
        setMessage(null);
        setPage(emptyPage);
        void toast(t.removed);
        await refresh();
      } else {
        const result = await mail('accounts.setup', action === 'edit' ? { accountId: account.id } : {});
        if (!result?.accountId || task !== epoch.current) return;
        void toast(t.saved);
        await refresh(result);
      }
    } catch (failure) {
      if (task === epoch.current) void toast(failureText(failure, t), 'error');
    } finally {
      if (task === epoch.current) setBusy('');
    }
  }

  const messageKey = (uid) => ({ ...mailbox(account), folder: page.folder, uidValidity: page.uidValidity, uid });
  function patchMessage(uid, flags) {
    setMessage((current) => (current?.uid === uid ? { ...current, ...flags } : current));
    setPage((old) => ({
      ...old,
      messages: old.messages.map((item) => (item.uid === uid ? { ...item, ...flags } : item)),
    }));
  }
  async function changeFlag(flag, enabled, uid = message.uid) {
    const task = ++epoch.current;
    setBusy('flag');
    try {
      const { data } = await mail('messages.flags', { ...messageKey(uid), flag, enabled });
      if (task === epoch.current) patchMessage(uid, data);
    } catch (failure) {
      if (task === epoch.current) void toast(failureText(failure, t), 'error');
    } finally {
      if (task === epoch.current) setBusy('');
    }
  }
  async function read(summary) {
    const task = ++epoch.current;
    setPane('read');
    setMessage(summary);
    setReadError('');
    setBusy('read');
    if (detail.current) detail.current.scrollTop = 0;
    try {
      const { data } = await mail('messages.get', messageKey(summary.uid));
      if (task !== epoch.current) return;
      setMessage({ ...summary, ...data });
      if (!data.seen) await changeFlag('seen', true, summary.uid);
      else patchMessage(summary.uid, { seen: data.seen, flagged: data.flagged });
    } catch (failure) {
      if (task === epoch.current) setReadError(failureText(failure, t));
    } finally {
      if (task === epoch.current) setBusy('');
    }
  }

  const add = () => manage('add');
  const reload = () => refresh({ accountId: account?.id, folder: page.folder }, true);
  const loading = busy === 'sync' || busy === 'loading';
  const frozen = !!busy && busy !== 'read';
  const choose = (selected, folder) => {
    setPane('messages');
    if (selected.id !== account?.id || folder !== page.folder || error) void sync(selected, folder);
  };

  function navigation() {
    return h(
      NavSidebar,
      {
        className: 'mail-nav',
        'data-guide': 'accounts',
        'aria-label': t.accounts,
        footer: h(NavItem, { icon: 'trash-2', disabled: !!busy, onClick: () => manage('remove') }, t.remove),
      },
      h(
        'div',
        { className: 'mail-nav-head' },
        h(NavGroupLabel, null, t.accounts),
        h(IconButton, {
          icon: 'plus',
          label: t.add,
          variant: 'quiet',
          'data-guide': 'add',
          disabled: !!busy,
          onClick: add,
        }),
      ),
      h(
        List,
        { density: 'dense' },
        accounts.map((item) =>
          h(ListItem, {
            key: item.id,
            title: item.label || item.email,
            subtitle: item.label ? item.email : null,
            selected: item.id === account.id,
            disabled: frozen,
            onSelect: () => choose(item, 'INBOX'),
            actions:
              item.id === account.id
                ? h(IconButton, {
                    icon: 'settings',
                    variant: 'quiet',
                    label: t.edit,
                    disabled: !!busy,
                    onClick: () => manage('edit'),
                  })
                : null,
          }),
        ),
      ),
      h(NavGroupLabel, null, t.folders),
      page.folders.map((path) => {
        const [name, icon] = folderInfo(path, t);
        return h(
          NavItem,
          {
            key: path,
            icon,
            current: path === page.folder,
            title: name,
            disabled: frozen,
            onClick: () => choose(account, path),
          },
          h('span', { className: 'mail-truncate' }, name),
        );
      }),
    );
  }

  function messages() {
    return h(
      'section',
      { className: 'mail-messages', 'aria-label': t.list },
      h(
        'div',
        { className: 'mail-search', 'data-guide': 'search' },
        h(SearchField, {
          value: query,
          placeholder: t.search,
          label: t.search,
          onChange: (event) => setQuery(event.currentTarget.value),
        }),
      ),
      h(
        Scrollable,
        { className: 'mail-scroll', ref: list },
        loading
          ? h(EmptyState, { role: 'status' }, t.opening)
          : error
            ? h(Retry, { error, t, retry: reload })
            : visible.length
              ? h(
                  List,
                  { density: 'roomy' },
                  visible.map((item) => {
                    const sender = folderInfo(page.folder, t)[1] === 'send' ? item.to : item.from;
                    return h(ListItem, {
                      key: item.uid,
                      selected: message?.uid === item.uid,
                      disabled: frozen,
                      title: h(
                        'span',
                        { className: item.seen ? '' : 'mail-unread' },
                        !item.seen && h('span', { className: 'mail-dot', role: 'img', 'aria-label': t.unread }),
                        sender || t.unknown,
                      ),
                      subtitle: item.subject || t.noSubject,
                      trailing: h(
                        'span',
                        { className: 'mail-date' },
                        timestamp(item.date, clock, lang, true),
                        item.flagged && h(Icon, { name: 'star', size: 14, 'aria-label': t.starred }),
                      ),
                      onSelect: () => read(item),
                    });
                  }),
                )
              : h(EmptyState, null, query ? t.noResults : t.noMessages),
        page.before &&
          h(
            Button,
            {
              block: true,
              variant: 'quiet',
              loading: busy === 'earlier',
              disabled: !!busy,
              onClick: () => sync(account, page.folder, { earlier: true }),
            },
            t.more,
          ),
      ),
    );
  }

  const content = account
    ? h(
        AppLayout,
        { className: 'mail-layout', 'data-pane': pane },
        navigation(),
        h(
          AppMain,
          { className: 'mail-main' },
          messages(),
          h(
            Scrollable,
            { className: 'mail-detail', ref: detail, role: 'main', 'aria-label': t.detail },
            h(MessageDetail, {
              t,
              message,
              clock,
              lang,
              pending: !!busy,
              changeFlag,
              error: readError,
              retry: () => read(message),
            }),
          ),
        ),
      )
    : error
      ? h(Retry, { error, t, retry: () => refresh() })
      : !accounts
        ? h(EmptyState, { role: 'status' }, t.opening)
        : h(
            'div',
            { className: 'mail-empty' },
            h(Icon, { name: 'mail', size: 40 }),
            h(EmptyState, { compact: true }, t.empty),
            h(Button, { variant: 'primary', 'data-guide': 'add', icon: 'plus', onClick: add, disabled: !!busy }, t.add),
          );

  return h(
    ConfigProvider,
    { locale: lang, labels: t === en ? enUS : zhCN },
    h(
      Workspace,
      { className: 'mail-app' },
      account &&
        h(
          Toolbar,
          { className: 'mail-toolbar' },
          h(
            'div',
            { className: 'mail-truncate' },
            h('strong', null, folderInfo(page.folder, t)[0]),
            h('span', { className: 'mail-address' }, account.email),
          ),
          h(
            ToolbarActions,
            null,
            h(IconButton, {
              icon: 'refresh-cw',
              variant: 'quiet',
              label: t.sync,
              disabled: !!busy,
              loading,
              'data-guide': 'sync',
              onClick: reload,
            }),
            h(
              Button,
              {
                icon: 'pencil',
                variant: 'primary',
                disabled: !!busy,
                'data-guide': 'compose',
                onClick: () => setComposing(true),
              },
              t.compose,
            ),
          ),
        ),
      account &&
        h(
          'div',
          { className: 'mail-panes', 'data-guide': 'panes' },
          h(SegmentedControl, {
            variant: 'panes',
            value: pane,
            onChange: setPane,
            'aria-label': t.pane,
            options: [
              { value: 'accounts', label: t.accounts, icon: 'mail' },
              { value: 'messages', label: t.list, icon: 'list' },
              { value: 'read', label: t.detail, icon: 'file-text', disabled: !message },
            ],
          }),
        ),
      content,
      composing && account && h(Compose, { account, t, windowPlatform, onClose: () => setComposing(false) }),
      guide,
    ),
  );
}

const root = createRoot(document.getElementById('root'));
let generation = 0;
let startup;
function mount(context) {
  startup = context;
  root.render(h(MailWindow, { key: ++generation, initial: context }));
}
on('init', mount);
on('lock', () => root.render(null));
on('unlock', () => {
  if (startup) mount(startup);
});

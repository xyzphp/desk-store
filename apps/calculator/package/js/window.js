import { createElement as h, useLayoutEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { Button, ConfirmDialog, EmptyState, IconButton, Scrollable } from '@xyzos/desk-ui';
import { calculator, recall, restore, snapshot } from './calc.js';

const origin = new URL(document.baseURI).origin;
const keys = document.getElementById('app');
const root = createRoot(document.getElementById('history'));
const limit = 100;
let records = [];
let opened = false;
let confirming = false;
let initialized = false;
let sequence = 0;
let scrollTop = 0;

function save() {
  if (!initialized || origin === 'null' || window.parent === window) return;
  window.parent.postMessage({
    __xyzos: 1, id: `calc-${++sequence}`, method: 'platform',
    args: { capability: 'workspace.state', action: 'save', payload: { records, opened, display: snapshot() } },
  }, origin);
}

window.addEventListener('message', event => {
  if (event.source !== window.parent || event.origin !== origin || initialized ||
      event.data?.__xyzos !== 1 || event.data.event !== 'init') return;
  initialized = true;
  const state = event.data.data?.workspaceState;
  if (!state) return;
  restore(state.display);
  if (Array.isArray(state.records)) {
    const previous = state.records.slice(0, limit).filter(item =>
      typeof item?.expr === 'string' && item.expr.length <= 80 &&
      typeof item.result === 'string' && item.result.length <= 24 &&
      (item.result === '错误' || Number.isFinite(Number(item.result))));
    records = records.concat(previous.map(({ expr, result }) => ({ expr, result }))).slice(0, limit);
  }
  opened = state.opened === true;
  render();
});

calculator.addEventListener('result', event => {
  records.unshift(event.detail);
  if (records.length > limit) records.pop();
  scrollTop = 0;
});
calculator.addEventListener('change', save);

function showHistory(value) {
  opened = value;
  render();
  save();
}

window.addEventListener('keydown', event => {
  if (opened && !confirming && !event.defaultPrevented && event.key === 'Escape') {
    event.preventDefault();
    showHistory(false);
  }
});

function History({ visible }) {
  const header = useRef(null);
  const previous = useRef(visible);
  useLayoutEffect(() => {
    const list = header.current?.nextElementSibling;
    if (visible && list) list.scrollTop = scrollTop;
    if (previous.current !== visible) header.current?.querySelector('button')?.focus();
    previous.current = visible;
  }, [visible]);

  if (!visible) return h('div', { className: 'calc-history-entry', ref: header },
    h(Button, { variant: 'quiet', icon: 'clock-3', onClick: () => showHistory(true) }, '历史记录'));
  return h('section', { className: 'calc-history', 'aria-label': '历史记录' },
    h('header', { ref: header },
      h(IconButton, { variant: 'quiet', icon: 'arrow-left', label: '返回计算器', onClick: () => showHistory(false) }),
      h('strong', null, '历史记录'),
      h(Button, { variant: 'quiet', icon: 'trash-2', disabled: !records.length,
        onClick: () => { confirming = true; render(); } }, '清空')),
    records.length ? h(Scrollable, { className: 'calc-records',
      onScroll: event => { scrollTop = event.currentTarget.scrollTop; } },
      records.map((item, index) => h('button', {
          key: index, type: 'button', className: 'calc-history-item', disabled: item.result === '错误',
          onClick: () => { opened = false; recall(item); render(); },
        }, h('span', null, item.expr, ' ='), h('strong', null, item.result)))) :
      h(EmptyState, null, '暂无计算记录'),
    h(ConfirmDialog, { open: confirming, title: '清空计算历史？', message: `将清空全部 ${records.length} 条记录，当前计算不受影响。`,
      danger: true, cancelLabel: '取消', confirmLabel: '清空历史',
      onCancel: () => { confirming = false; render(); },
      onConfirm: () => {
        records = [];
        scrollTop = 0;
        confirming = false;
        render();
        save();
        header.current?.querySelector('button')?.focus();
      },
    }));
}

function render() {
  keys.hidden = opened;
  root.render(h(History, { visible: opened }));
}

render();

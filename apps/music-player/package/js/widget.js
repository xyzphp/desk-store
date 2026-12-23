import { createElement as h, useState, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { applyTheme, on, openPlayer, sync } from './bridge.js';
import { Button, Icon, Range, iconNames } from '@xyzos/desk-ui';
import { Artwork, Timeline, Transport } from './controls.js';

const params = new URLSearchParams(location.search);
document.body.dataset.size = params.get('size') || '2x2';
applyTheme(params.get('theme'));
const root = createRoot(document.getElementById('app'));
let state = null;
let cover = null;
let connected = false;
let loading = false;
let lastReply = 0;
let lastStatus = 0;
let pingSentAt = 0;
let reconnectTimer = 0;
let ready = false;
let problem = '';

function open(view) {
  openPlayer(view).catch(() => {
    problem = '无法打开播放器';
    render();
  });
}

function command(action, position) {
  if (action === 'queue') return open('queue');
  if (action === 'status') lastStatus = Date.now();
  if (action === 'ping') pingSentAt = Date.now();
  sync({ action, position });
}

function Card() {
  const [adjusting, setAdjusting] = useState(false);
  const toggle = useRef(null);
  if (!state) {
    const hint = problem || (loading ? '正在读取收藏…' : !connected ? '正在连接播放器…' : '暂无播放歌曲');
    return h('div', { className: 'mp-card mp-empty' },
      h('span', { className: 'mp-empty-badge', 'aria-hidden': true }, h(Icon, { name: 'music', size: 18 })),
      h('div', { className: 'mp-empty-copy' },
        h('strong', null, '音乐播放器'),
        h('small', { title: hint }, hint)),
      h(Button, {
        className: 'mp-empty-action',
        size: 'sm',
        icon: 'music',
        onClick: () => open('library'),
      }, problem ? '重试打开' : '打开音乐播放器'));
  }
  const title = state.title;
  const volume = Math.round((state.volume ?? 1) * 100);
  const speaker = volume ? 'volume-2' : 'volume-x';
  const subtitle = problem || state?.error || (state?.busy ? `正在加载 ${state.progress}%` : state?.artist);
  return h('div', { className: 'mp-card' },
    h('div', { className: 'mp-card-song', onKeyDown: event => {
      if (adjusting && event.key === 'Escape') {
        event.stopPropagation();
        setAdjusting(false);
        toggle.current?.focus();
      }
    } },
      adjusting ? h('div', { className: 'mp-card-volume' },
        h(Range, { 'aria-label': '音量', min: 0, max: 100, step: 1, value: volume,
          onValueChange: value => command('volume', value / 100) }),
        h('span', null, `${volume}%`)) :
      h(Artwork, { src: cover, paused: state.paused || state.busy, originalCover: state.originalCover,
        onToggle: () => command('artwork') }),
      !adjusting && h('button', { className: 'mp-name', type: 'button', title: '打开播放器', onClick: () => open('lyrics') },
        h('strong', { title }, title),
        subtitle && h('small', { className: 'mp-artist', title: subtitle }, subtitle),
        h('small', { className: 'mp-inline-line' }, state.error || (state.busy ? subtitle : state.line || subtitle))),
      h('button', { type: 'button', ref: toggle, className: 'mp-tool', title: `音量 ${volume}%`,
        'aria-label': adjusting ? '收起音量' : '调节音量', 'aria-expanded': adjusting,
        onClick: () => setAdjusting(!adjusting) },
        h(Icon, { name: iconNames.includes(speaker) ? speaker : 'sliders-horizontal', size: 18 }))),
    h('div', { className: 'mp-card-line', title: state.line }, state.line || state.album),
    h(Timeline, { position: state.position, duration: state.duration, seek: p => command('seek', p) }),
    h(Transport, { ...state, command }));
}

function render() {
  root.render(h(Card));
}

function clearReconnect() {
  if (!reconnectTimer) return;
  clearTimeout(reconnectTimer);
  reconnectTimer = 0;
}

function scheduleReconnect() {
  clearReconnect();
  reconnectTimer = setTimeout(() => {
    reconnectTimer = 0;
    if (ready && !state && !document.hidden) command('status');
  }, 350);
}

on('sync', message => {
  if (message.kind !== 'player') return;
  if (message.disposed) {
    state = null;
    cover = null;
    connected = false;
    loading = false;
    lastReply = 0;
    pingSentAt = 0;
    render();
    scheduleReconnect();
    return;
  }
  clearReconnect();
  const now = Date.now();
  connected = true;
  loading = Boolean(message.loading);
  pingSentAt = 0;
  lastReply = message.state || message.checked || message.loading ? now : 0;
  problem = '';
  if (state?.revision !== message.state?.revision) cover = null;
  if (message.cover !== undefined) cover = message.cover?.startsWith('data:image/jpeg;base64,') ? message.cover : null;
  state = message.state;
  render();
});

function wake() {
  if (!ready || document.hidden) return;
  pingSentAt = 0;
  if (state) {
    command('ping');
  } else if (!connected || !lastReply || Date.now() - lastStatus > 5000) {
    command('status');
  }
}

on('init', () => {
  ready = true;
  command('status');
});

document.addEventListener('visibilitychange', wake);
window.addEventListener('focus', wake);

// Reconnect after moving cards, waking from background throttling, or reloading the player.
const watch = setInterval(() => {
  if (!ready || document.hidden) return;
  const now = Date.now();
  if (!state) {
    if (!connected) {
      command('status');
    } else if (loading) {
      if (now - lastReply > 12000) command('status');
    } else if (!lastReply || now - lastStatus > 60000) {
      command('status');
    }
    return;
  }
  if (pingSentAt > 0) {
    if (now - pingSentAt > 4500) {
      state = null;
      cover = null;
      connected = false;
      loading = false;
      lastReply = 0;
      pingSentAt = 0;
      render();
      command('status');
    }
  } else if (now - lastReply > 3000) {
    command('ping');
  }
}, 2500);
window.addEventListener('pagehide', () => {
  clearInterval(watch);
  clearReconnect();
  document.removeEventListener('visibilitychange', wake);
  window.removeEventListener('focus', wake);
});
render();

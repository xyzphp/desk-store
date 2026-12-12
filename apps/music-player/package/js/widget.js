import { createElement as h, useState, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { applyTheme, on, openPlayer, sync } from './bridge.js';
import { Button, Icon, Range, iconNames } from '@xyzos/desk-ui';
import { Artwork, Timeline, Transport } from './controls.js';

const params = new URLSearchParams(location.search);
document.body.dataset.size = params.get('size') || '2x2';
applyTheme(params.get('theme'));
const root = createRoot(document.getElementById('app'));
let state;
let cover;
let lastReply = 0;
let lastStatus = 0;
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
  sync({ action, position });
}

function Card() {
  const [adjusting, setAdjusting] = useState(false);
  const toggle = useRef(null);
  if (!state) return h('div', { className: 'mp-card mp-empty' },
    h(Button, { size: 'sm', icon: 'music', onClick: () => open('library') }, problem || '打开音乐播放器'));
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

on('sync', message => {
  if (message.kind !== 'player') return;
  lastReply = message.state || message.checked ? Date.now() : 0;
  problem = '';
  if (state?.revision !== message.state?.revision) cover = null;
  if (message.cover !== undefined) cover = message.cover?.startsWith('data:image/jpeg;base64,') ? message.cover : null;
  state = message.state;
  render();
});

on('init', () => {
  ready = true;
  command('status');
});
// Reconnect after moving cards or reloading the player.
const watch = setInterval(() => {
  if (!ready) return;
  if (!state) {
    if (!lastReply || Date.now() - lastStatus > 60000) command('status');
    return;
  }
  if (Date.now() - lastReply > 6500) {
    state = cover = null;
    render();
  } else if (Date.now() - lastReply > 1800) command('ping');
}, 2200);
window.addEventListener('pagehide', () => clearInterval(watch));
render();

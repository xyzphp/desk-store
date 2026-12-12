import { createElement as h } from 'react';
import { Icon, Range, iconNames } from '@xyzos/desk-ui';

const legacyIcons = { 'skip-back': 'chevron-left', 'skip-forward': 'chevron-right', 'list-music': 'list' };

export function clock(seconds) {
  const n = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
}

function tool(icon, label, action, className, disabled = false, pressed) {
  return h('button', {
    type: 'button', className: `mp-tool ${className}`, title: label, 'aria-label': label,
    'aria-pressed': pressed, disabled, onClick: action,
  }, h(Icon, { name: iconNames.includes(icon) ? icon : legacyIcons[icon], size: 20,
    fill: ['skip-back', 'skip-forward', 'play', 'pause'].includes(icon) ? 'currentColor' : 'none' }));
}

export function Artwork({ src, paused, originalCover, onToggle, onError }) {
  const label = originalCover ? '切换到黑胶唱片' : '切换到原封面';
  const picture = src ? h('img', { src, alt: '', onError }) : h(Icon, { name: 'music', size: 22 });
  return h(onToggle ? 'button' : 'span', {
    className: 'mp-deck', 'data-playing': !paused,
    ...(onToggle ? { type: 'button', title: label, 'aria-label': label, onClick: onToggle } : { 'aria-hidden': true }),
  },
  originalCover ? h('span', { className: 'mp-original' }, picture)
    : h('span', { className: 'mp-vinyl' }, h('span', { className: 'mp-label' }, picture)),
  !originalCover && h('span', { className: 'mp-arm' }, h('span', { className: 'mp-needle' })));
}

export function Cover({ src, onError }) {
  return h('div', { className: 'mp-cover' }, src
    ? h('img', { src, alt: '专辑封面', onError })
    : h('span', { className: 'mp-record', 'aria-hidden': true }, h(Icon, { name: 'music', size: 26 })));
}

export function Timeline({ position, duration, seek }) {
  return h('div', { className: 'mp-timeline' },
    h(Range, { 'aria-label': '播放进度', min: 0, max: duration || 1, step: 0.1,
      disabled: !duration, value: Math.min(position, duration), onValueChange: seek }),
    h('div', { className: 'mp-times' }, h('span', null, clock(position)), h('span', null, clock(duration))));
}

export function Transport({ paused, busy, loop, multiple, command }) {
  return h('div', { className: 'mp-controls' },
    tool('repeat', '单曲循环', () => command('loop'), 'mp-loop', false, loop),
    tool('skip-back', '上一首', () => command('previous'), 'mp-step', !multiple),
    tool(busy ? 'x' : paused ? 'play' : 'pause', busy ? '取消加载' : paused ? '播放' : '暂停',
      () => command('toggle'), 'mp-play'),
    tool('skip-forward', '下一首', () => command('next'), 'mp-step', !multiple),
    tool('list-music', '播放队列', () => command('queue'), 'mp-queue'));
}

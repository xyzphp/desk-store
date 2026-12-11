import { applyTheme, on, platform, resolveMediaUrl } from './bridge.js';

const params = new URLSearchParams(window.location.search);
if (params.get('size')) {
  document.body.dataset.size = params.get('size');
}
if (params.get('theme') === 'dark' || params.get('theme') === 'light') {
  applyTheme(params.get('theme'));
}

const state = {
  current: null,
  rate: 1,
  loop: false,
  error: '',
};

const root = document.getElementById('app');

function openVideo(file) {
  if (!file || typeof file.url !== 'string') return;
  state.current = {
    name: file.name || '未命名视频',
    url: resolveMediaUrl(file.url),
  };
  state.error = '';
  render();
}

async function pickVideo() {
  try {
    const picked = await platform('files.pick', 'pick', { accept: 'video/*' });
    if (picked && picked.url) {
      openVideo(picked);
    }
  } catch (err) {
    if (err && err.name !== 'AbortError') {
      state.error = err.message || '打开文件选择器失败';
      render();
    }
  }
}

on('openFile', openVideo);

function render() {
  root.innerHTML = '';

  if (!state.current) {
    const empty = document.createElement('div');
    empty.className = 'vp-empty';
    const badge = document.createElement('div');
    badge.className = 'vp-badge-icon';
    badge.textContent = '▶';
    const hint = document.createElement('span');
    hint.textContent = state.error || '从文件管理选取视频文件播放';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'vp-btn is-primary';
    btn.textContent = '选择视频';
    btn.addEventListener('click', () => void pickVideo());
    empty.append(badge, hint, btn);
    root.appendChild(empty);
    return;
  }

  const bar = document.createElement('div');
  bar.className = 'vp-bar';
  const title = document.createElement('div');
  title.className = 'vp-title';
  title.title = state.current.name;
  title.textContent = state.current.name;

  const actions = document.createElement('div');
  actions.className = 'vp-bar-actions';

  const select = document.createElement('select');
  select.className = 'vp-select';
  select.setAttribute('aria-label', '播放倍速');
  for (const r of [0.75, 1, 1.25, 1.5, 2]) {
    const opt = document.createElement('option');
    opt.value = String(r);
    opt.textContent = `${r}x`;
    opt.selected = r === state.rate;
    select.appendChild(opt);
  }

  const loopBtn = document.createElement('button');
  loopBtn.type = 'button';
  loopBtn.className = `vp-btn vp-btn-loop ${state.loop ? 'is-active' : ''}`;
  loopBtn.textContent = '循环';

  const switchBtn = document.createElement('button');
  switchBtn.type = 'button';
  switchBtn.className = 'vp-btn';
  switchBtn.textContent = '更换';
  switchBtn.addEventListener('click', () => void pickVideo());

  actions.append(select, loopBtn, switchBtn);
  bar.append(title, actions);

  const stage = document.createElement('div');
  stage.className = 'vp-stage';
  const video = document.createElement('video');
  video.className = 'vp-video';
  video.controls = true;
  video.playsInline = true;
  video.preload = 'metadata';
  video.loop = state.loop;
  video.playbackRate = state.rate;
  video.src = state.current.url;
  video.addEventListener('error', () => {
    state.error = '视频加载失败或编码不受支持，请重新选择';
    state.current = null;
    render();
  });

  select.addEventListener('change', () => {
    state.rate = Number(select.value) || 1;
    video.playbackRate = state.rate;
  });
  loopBtn.addEventListener('click', () => {
    state.loop = !state.loop;
    video.loop = state.loop;
    loopBtn.classList.toggle('is-active', state.loop);
  });

  stage.appendChild(video);
  root.append(bar, stage);
}

render();

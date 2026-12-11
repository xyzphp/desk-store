import { applyTheme, on, platform, resolveMediaUrl } from './bridge.js';

const params = new URLSearchParams(window.location.search);
if (params.get('size')) {
  document.body.dataset.size = params.get('size');
}
if (params.get('theme') === 'dark' || params.get('theme') === 'light') {
  applyTheme(params.get('theme'));
}

const audio = new Audio();
audio.preload = 'metadata';

const state = {
  tracks: [],
  currentIndex: -1,
  playing: false,
  loop: false,
  currentTime: 0,
  duration: 0,
  error: '',
};

const root = document.getElementById('app');

function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function addTrack(file, autoPlay = true) {
  if (!file || typeof file.url !== 'string') return;
  const item = {
    id: file.fileId || `${Date.now()}-${Math.random()}`,
    name: file.name || '未知音频',
    url: resolveMediaUrl(file.url),
  };
  const existing = state.tracks.findIndex((t) => t.id === item.id);
  if (existing >= 0) {
    state.tracks[existing] = item;
    loadTrack(existing, autoPlay);
  } else {
    state.tracks.push(item);
    loadTrack(state.tracks.length - 1, autoPlay);
  }
}

function loadTrack(index, autoPlay = false) {
  if (index < 0 || index >= state.tracks.length) return;
  state.currentIndex = index;
  state.error = '';
  state.currentTime = 0;
  state.duration = 0;
  audio.src = state.tracks[index].url;
  audio.loop = state.loop;
  if (autoPlay) {
    audio.play().catch(() => {
      state.playing = false;
      render();
    });
  }
  render();
}

function togglePlay() {
  if (state.currentIndex < 0) {
    void pickAudio();
    return;
  }
  if (audio.paused) {
    audio.play().catch(() => {
      state.error = '播放失败，请重新从文件管理选择音频';
      render();
    });
  } else {
    audio.pause();
  }
}

function stepTrack(delta) {
  if (state.tracks.length === 0) return;
  const next = (state.currentIndex + delta + state.tracks.length) % state.tracks.length;
  loadTrack(next, true);
}

async function pickAudio() {
  try {
    const picked = await platform('files.pick', 'pick', { accept: 'audio/*' });
    if (picked && picked.url) {
      addTrack(picked, true);
    }
  } catch (err) {
    if (err && err.name !== 'AbortError') {
      state.error = err.message || '打开文件选择器失败';
      render();
    }
  }
}

audio.addEventListener('play', () => {
  state.playing = true;
  render();
});
audio.addEventListener('pause', () => {
  state.playing = false;
  render();
});
audio.addEventListener('timeupdate', () => {
  state.currentTime = audio.currentTime || 0;
  const range = root.querySelector('.mp-range');
  const cur = root.querySelector('[data-mp-cur]');
  if (range && state.duration > 0) range.value = String(state.currentTime);
  if (cur) cur.textContent = formatTime(state.currentTime);
});
audio.addEventListener('loadedmetadata', () => {
  state.duration = audio.duration || 0;
  render();
});
audio.addEventListener('ended', () => {
  if (state.loop) return;
  if (state.tracks.length > 1) {
    stepTrack(1);
  } else {
    state.playing = false;
    render();
  }
});
audio.addEventListener('error', () => {
  state.playing = false;
  state.error = '音频加载失败或链接已过期，请重新选择';
  render();
});

on('openFile', (file) => addTrack(file, true));

function render() {
  const current = state.tracks[state.currentIndex];
  root.innerHTML = '';

  if (!current) {
    const empty = document.createElement('div');
    empty.className = 'mp-empty';
    const icon = document.createElement('div');
    icon.className = 'mp-disc';
    icon.textContent = '♪';
    const hint = document.createElement('span');
    hint.className = 'mp-empty-hint';
    hint.textContent = state.error || '从文件管理选取音频文件播放';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mp-btn is-primary';
    btn.textContent = '选择音频';
    btn.addEventListener('click', () => void pickAudio());
    empty.append(icon, hint, btn);
    root.appendChild(empty);
    return;
  }

  const layout = document.createElement('div');
  layout.className = 'mp-layout';

  const main = document.createElement('div');
  main.className = 'mp-main';

  const head = document.createElement('div');
  head.className = 'mp-head';
  const disc = document.createElement('div');
  disc.className = `mp-disc ${state.playing ? 'is-playing' : ''}`;
  disc.textContent = '♪';

  const info = document.createElement('div');
  info.className = 'mp-track-info';
  const title = document.createElement('div');
  title.className = 'mp-track-title';
  title.title = current.name;
  title.textContent = current.name;
  const sub = document.createElement('div');
  sub.className = 'mp-track-sub';
  sub.textContent = state.error || `${formatTime(state.currentTime)} / ${formatTime(state.duration)}`;
  info.append(title, sub);
  head.append(disc, info);

  const progressWrap = document.createElement('div');
  progressWrap.className = 'mp-progress-wrap';
  const range = document.createElement('input');
  range.type = 'range';
  range.className = 'mp-range';
  range.min = '0';
  range.max = String(state.duration || 100);
  range.step = '0.5';
  range.value = String(state.currentTime);
  range.addEventListener('input', () => {
    const next = Number(range.value);
    if (Number.isFinite(next)) audio.currentTime = next;
  });
  const times = document.createElement('div');
  times.className = 'mp-times';
  const curSpan = document.createElement('span');
  curSpan.dataset.mpCur = '1';
  curSpan.textContent = formatTime(state.currentTime);
  const durSpan = document.createElement('span');
  durSpan.textContent = formatTime(state.duration);
  times.append(curSpan, durSpan);
  progressWrap.append(range, times);

  const controls = document.createElement('div');
  controls.className = 'mp-controls';

  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'mp-btn mp-btn-step';
  prevBtn.title = '上一首';
  prevBtn.textContent = '⏮';
  prevBtn.disabled = state.tracks.length < 2;
  prevBtn.addEventListener('click', () => stepTrack(-1));

  const playBtn = document.createElement('button');
  playBtn.type = 'button';
  playBtn.className = 'mp-btn is-primary';
  playBtn.title = state.playing ? '暂停' : '播放';
  playBtn.textContent = state.playing ? '⏸' : '▶';
  playBtn.addEventListener('click', togglePlay);

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'mp-btn mp-btn-step';
  nextBtn.title = '下一首';
  nextBtn.textContent = '⏭';
  nextBtn.disabled = state.tracks.length < 2;
  nextBtn.addEventListener('click', () => stepTrack(1));

  const loopBtn = document.createElement('button');
  loopBtn.type = 'button';
  loopBtn.className = `mp-btn mp-btn-loop ${state.loop ? 'is-active' : ''}`;
  loopBtn.title = '单曲循环';
  loopBtn.textContent = '↻';
  loopBtn.addEventListener('click', () => {
    state.loop = !state.loop;
    audio.loop = state.loop;
    render();
  });

  const addBtn = document.createElement('button');
  addBtn.type = 'button';
  addBtn.className = 'mp-btn';
  addBtn.title = '选择音频';
  addBtn.textContent = '+';
  addBtn.addEventListener('click', () => void pickAudio());

  controls.append(prevBtn, playBtn, nextBtn, loopBtn, addBtn);
  main.append(head, progressWrap, controls);

  const playlist = document.createElement('aside');
  playlist.className = 'mp-playlist';
  const plHead = document.createElement('div');
  plHead.className = 'mp-playlist-head';
  plHead.textContent = `播放列表 (${state.tracks.length})`;
  const plItems = document.createElement('div');
  plItems.className = 'mp-playlist-items';
  state.tracks.forEach((track, idx) => {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = `mp-playlist-item ${idx === state.currentIndex ? 'is-current' : ''}`;
    const name = document.createElement('span');
    name.className = 'mp-playlist-name';
    name.title = track.name;
    name.textContent = track.name;
    row.appendChild(name);
    row.addEventListener('click', () => loadTrack(idx, true));
    plItems.appendChild(row);
  });
  playlist.append(plHead, plItems);

  layout.append(main, playlist);
  root.appendChild(layout);
}

render();

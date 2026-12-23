import { createElement as h, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button, HelpTip, Icon, IconButton, Input, Range, SegmentedControl, Tabs, Tour } from '@xyzos/desk-ui';
import { applyTheme, on, platform, resolveMediaUrl, sync } from './bridge.js';
import { clock, Cover, Timeline, Transport, Artwork } from './controls.js';
import { albumTracks, favorites, readMedia, searchLibrary, trackDetail } from './library.js';
import { activeLine, parseLyrics } from './lyrics.js';
import { localTags } from './id3.js';

const params = new URLSearchParams(location.search);
applyTheme(params.get('theme'));

const root = createRoot(document.getElementById('app'));
const audio = new Audio();
audio.preload = 'metadata';
const queue = [];
let index = -1;
let tab = 'library';
let panelCollapsed = false;
let originalCover = false;
let error = '';
let progress = null;
let playback;
let songUrl;
let coverUrl;
let lines = [];
let query = '';
let category = 'songs';
let album;
let albumPage;
let favoriteRequest;
let lastFavorites = 0;
let favoritesFailedAt = 0;
let results = [];
let next = 0;
let searching = false;
let searchError = '';
let searchRequest;
let disposed = false;
let interacted = false;
let initialized = false;
let revision = 0;
let thumbnail = null;
let lastLaunch;

function remember() {
  interacted = true;
  if (!initialized) return;
  platform('workspace.state', 'save', { tab, query, category, panelCollapsed, originalCover }).catch(() => {});
}

on('init', ({ workspaceState: state }) => {
  if (disposed) return;
  if (initialized && interacted) return remember();
  initialized = true;
  if (typeof state?.query === 'string') query = state.query.slice(0, 100);
  if (['songs', 'albums', 'favorites'].includes(state?.category)) category = state.category;
  if (['lyrics', 'queue', 'library'].includes(state?.tab)) tab = state.tab;
  panelCollapsed = state?.panelCollapsed === true;
  // A pinned card can change the artwork before a window has a workspace.
  if (interacted) remember();
  else originalCover = state?.originalCover === true;
  if (tab === 'library') search();
  render();
});

on('launch', params => {
  if (!params?.requested || params.requested === lastLaunch || Math.abs(Date.now() - params.requested) > 15000) return;
  lastLaunch = params.requested;
  if (params.musicView === 'pick') pick();
  else if (['library', 'lyrics', 'queue'].includes(params.musicView)) changeTab(params.musicView);
});

function render() {
  if (disposed) return;
  root.render(h(Player));
  publish();
}

function publish(withCover = false) {
  const track = queue[index];
  const position = audio.currentTime || 0;
  const state = !disposed && track ? {
    revision, title: track.name.slice(0, 256), artist: track.artist?.slice(0, 256), album: track.album?.slice(0, 256),
    line: lines[activeLine(lines, position)]?.text.slice(0, 512), paused: audio.paused, position,
    duration: Number.isFinite(audio.duration) ? audio.duration : 0, busy: progress !== null, progress,
    loop: audio.loop, volume: audio.volume, multiple: queue.length > 1, originalCover, error: error.slice(0, 256),
  } : null;
  sync({
    kind: 'player',
    state,
    checked: Boolean(lastFavorites),
    loading: Boolean(favoriteRequest),
    ...(disposed ? { disposed: true } : {}),
    ...(withCover ? { cover: thumbnail } : {}),
  });
}

async function previewFavorites() {
  if (index >= 0 || favoriteRequest) return;
  if (lastFavorites && Date.now() - lastFavorites < 60000) return;
  if (favoritesFailedAt && Date.now() - favoritesFailedAt < 10000) return;
  favoriteRequest = new AbortController();
  const { signal } = favoriteRequest;
  publish();
  let ok = false;
  try {
    const tracks = await favorites(signal);
    ok = true;
    if (!signal.aborted && index < 0 && tracks.length) {
      queue.push(...tracks);
      select(tracks[0], false);
    }
  } catch {
    // The library view reports configuration errors; the compact card offers a single entry.
  } finally {
    if (ok) {
      lastFavorites = Date.now();
      favoritesFailedAt = 0;
    } else if (!signal.aborted) {
      favoritesFailedAt = Date.now();
    }
    favoriteRequest = null;
    publish();
  }
}

function command(action, position) {
  if (action === 'status' && index < 0) void previewFavorites();
  if (action === 'status' || action === 'ping') return publish(action === 'status');
  if (action === 'pick') return pick();
  if (action === 'queue') return changeTab('queue');
  if (index < 0) return;
  if (action === 'artwork') {
    originalCover = !originalCover;
    remember();
    return render();
  }
  if (action === 'loop') { audio.loop = !audio.loop; render(); }
  if (action === 'previous' && queue.length > 1) step(-1);
  if (action === 'next' && queue.length > 1) step(1);
  if (action === 'toggle') toggle();
  if (action === 'volume' && Number.isFinite(position)) {
    audio.volume = Math.max(0, Math.min(1, position));
    return render();
  }
  if (action === 'seek' && Number.isFinite(position) && Number.isFinite(audio.duration)) {
    audio.currentTime = Math.max(0, Math.min(position, audio.duration));
    publish();
  }
}

on('sync', msg => command(msg.action, msg.position));
audio.addEventListener('timeupdate', () => publish());

function artwork(blob) {
  if (coverUrl) URL.revokeObjectURL(coverUrl);
  coverUrl = blob ? URL.createObjectURL(blob) : null;
  thumbnail = null;
  const current = ++revision;
  if (coverUrl) {
    const image = new Image();
    image.onload = () => {
      if (current !== revision || disposed) return;
      const canvas = document.createElement('canvas');
      const scale = 144 / Math.max(image.naturalWidth, image.naturalHeight);
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      thumbnail = canvas.toDataURL('image/jpeg', 0.8);
      publish(true);
    };
    image.src = coverUrl;
  }
  render();
}

function lyrics(track) {
  lines = parseLyrics(track.localLyrics ?? track.lyrics);
  if (!lines.length) lines = parseLyrics(track.plain);
  render();
}

async function metadata(track, signal) {
  if (track.remote) {
    try {
      await trackDetail(track, signal);
    } catch {
      // The list may already include artwork and lyrics.
    }
    if (signal.aborted) return;
  } else if (track.mp3) {
    const tag = await localTags(track.url, signal).catch(() => ({}));
    if (signal.aborted) return;
    if (tag.name) track.name = tag.name;
    if (tag.artist) track.artist = tag.artist;
    if (tag.album) track.album = tag.album;
    if (tag.plain) track.plain = tag.plain;
    if (tag.picture && !track.localCover) artwork(tag.picture);
  }
  lyrics(track);
  if (track.artwork && !track.localCover) {
    try {
      const cover = await readMedia(track, signal);
      if (!signal.aborted && !track.localCover) artwork(cover);
    } catch { /* A missing cover should not interrupt playback. */ }
  }
}

async function play() {
  const current = playback;
  try {
    await audio.play();
  } catch (failure) {
    if (current !== playback || failure.name === 'AbortError') return;
    error = failure.name === 'NotAllowedError' ? '点击播放继续' : '音频格式不支持或文件已失效';
    render();
  }
}

function releaseTrack() {
  playback?.abort();
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
  if (songUrl) URL.revokeObjectURL(songUrl);
  songUrl = null;
  artwork(null);
}

async function select(track, autoplay = true) {
  favoriteRequest?.abort();
  releaseTrack();
  playback = new AbortController();
  const { signal } = playback;
  index = queue.findIndex(item => item.id === track.id);
  if (index === -1) index = queue.length;
  queue[index] = track;
  error = '';
  progress = track.remote && autoplay ? 0 : null;
  artwork(track.localCover);
  lyrics(track);
  void metadata(track, signal);
  if (!autoplay) return;
  try {
    if (track.remote) {
      const blob = await readMedia(track, signal, value => {
        if (signal.aborted) return;
        progress = value;
        render();
      });
      if (signal.aborted) return;
      songUrl = URL.createObjectURL(blob);
    }
    audio.src = songUrl || track.url;
    progress = null;
    render();
    await play();
  } catch (failure) {
    if (signal.aborted) return;
    progress = null;
    error = failure.message;
    render();
  }
}

function openFile(file) {
  if (!file?.url) return;
  const id = `local:${file.fileId || file.url}`;
  const existing = queue.find(track => track.id === id);
  if (!panelCollapsed) changeTab('lyrics');
  select({ ...existing, id, name: file.name || '本地音频', mp3: /\.mp3$/i.test(file.name), url: resolveMediaUrl(file.url) });
}

async function pick() {
  try {
    openFile(await platform('files.pick', 'pick', { accept: 'audio/*' }));
  } catch (failure) {
    if (failure.name !== 'AbortError') error = failure.message;
    render();
  }
}

function step(delta) {
  if (queue.length) select(queue[(index + delta + queue.length) % queue.length]);
}

function toggle() {
  if (progress !== null) {
    releaseTrack();
    progress = null;
    render();
  } else if (!audio.paused) audio.pause();
  else if (!audio.src || audio.error) select(queue[index]);
  else play();
}

async function search(more = false) {
  searchRequest?.abort();
  searchRequest = new AbortController();
  const { signal } = searchRequest;
  searching = true;
  searchError = '';
  if (!more) {
    results = [];
    next = 0;
  }
  render();
  try {
    const page = album ? { tracks: await albumTracks(album, signal), next: 0 }
      : category === 'favorites' ? { tracks: await favorites(signal), next: 0 }
        : await searchLibrary(query.trim(), next, signal, category === 'albums');
    if (signal.aborted) return;
    results = [...new Map(results.concat(page.tracks).map(track => [track.id, track])).values()];
    next = page.next;
    if (category === 'favorites' && results.length && index < 0) {
      queue.push(...results);
      select(results[0], false);
    }
  } catch (failure) {
    if (signal.aborted) return;
    searchError = failure instanceof SyntaxError ? '请检查音乐库地址' : failure.message;
  } finally {
    if (!signal.aborted) {
      searching = false;
      render();
    }
  }
}

function changeTab(value) {
  panelCollapsed = false;
  tab = value;
  remember();
  if (tab === 'library' && !results.length && !searching) search();
  render();
}

function togglePanel() {
  panelCollapsed = !panelCollapsed;
  remember();
  render();
}

function browse(value) {
  category = value;
  album = albumPage = null;
  query = '';
  remember();
  search();
}

function viewAlbum(item) {
  if (item) {
    albumPage = { results, next };
    album = item;
    search();
  } else {
    searchRequest?.abort();
    searching = false;
    searchError = '';
    ({ results, next } = albumPage);
    album = albumPage = null;
    render();
  }
}

audio.onplay = () => { error = ''; render(); };
audio.onpause = audio.ondurationchange = audio.onloadedmetadata = render;
audio.onended = () => queue.length > 1 ? step(1) : render();
audio.onerror = () => {
  if (!audio.src || !audio.error) return;
  error = '音频无法播放，请检查格式或重新选择';
  render();
};
window.addEventListener('pagehide', () => {
  disposed = true;
  publish();
  searchRequest?.abort();
  favoriteRequest?.abort();
  releaseTrack();
  root.unmount();
});
on('openFile', openFile);

// 系统「使用帮助」打开的分步引导，每次都从第一步开始。
let help = null;
const findVisible = selector => [...document.querySelectorAll(selector)].find(element => element.getClientRects().length) ?? null;
on('help:open', () => {
  help = [
    { id: 'intro', title: '音乐播放器', description: '播放文件管理中的音频，也可以连接自己的音乐服务。' },
    ...[
      { id: '[data-guide="pick"]', title: '选择音频', description: '从文件管理选择一首或多首歌曲，加入播放队列。' },
      { id: '.mp-category', title: '音乐库', description: '管理员在应用设置中填写音乐服务后，可以在这里搜索歌曲、专辑和收藏。' },
      { id: '.mp-tabs [role="tablist"]', title: '队列与歌词', description: '在「队列」中切换歌曲，在「歌词」中导入歌词和封面。' },
    ].filter(({ id }) => findVisible(id)).map(step => ({ ...step, target: () => findVisible(step.id) })),
    { id: 'widget', title: '桌面卡片', description: '把播放器添加到桌面后，关闭窗口也能继续播放。' },
  ];
  render();
});

function closeHelp() {
  help = null;
  render();
}

async function attach(file, kind) {
  const track = queue[index];
  if (!track || !file) return;
  try {
    if (kind === 'cover') {
      if (!/^image\/(jpeg|png|webp|avif)$/.test(file.type) || file.size > 8 << 20) {
        throw new Error('请选择 8 MiB 以内的 JPG、PNG、WebP 或 AVIF 图片');
      }
      track.localCover = file;
      artwork(file);
    } else {
      if (file.size > 512 << 10) throw new Error('歌词文件不能超过 512 KiB');
      const text = await file.text();
      if (track !== queue[index]) return;
      if (!parseLyrics(text).length) throw new Error('没有找到歌词');
      track.localLyrics = text;
      lyrics(track);
    }
    error = '';
  } catch (failure) {
    error = failure.message;
  }
  render();
}

function attachment(kind, label, accept) {
  return h('label', { className: 'mp-upload' },
    h(Icon, { name: kind === 'cover' ? 'image-plus' : 'file-plus', size: 16 }), label,
    h('input', { type: 'file', accept, onChange: event => {
      attach(event.target.files[0], kind);
      event.target.value = '';
    } }));
}

function usePosition() {
  const [position, setPosition] = useState(audio.currentTime);
  useEffect(() => {
    const update = () => setPosition(audio.currentTime || 0);
    audio.addEventListener('timeupdate', update);
    audio.addEventListener('emptied', update);
    return () => {
      audio.removeEventListener('timeupdate', update);
      audio.removeEventListener('emptied', update);
    };
  }, []);
  return position;
}

function Lyrics({ visible }) {
  const active = activeLine(lines, usePosition());
  const current = useRef(null);
  useEffect(() => {
    if (visible) current.current?.scrollIntoView({ block: 'center' });
  }, [active, lines, visible]);
  if (!lines.length) return h('div', { className: 'mp-message' }, index < 0 ? '还没有选择歌曲' : '暂无歌词');
  const seekable = Number.isFinite(audio.duration) && audio.duration > 0;
  return h('div', { className: 'mp-scroll mp-lyrics', key: index }, lines.map(({ text, time }, i) =>
    h(time === null ? 'p' : 'button', {
      key: i, ref: i === active ? current : null,
      'aria-current': i === active ? 'true' : undefined,
      ...(time === null ? {} : {
        disabled: !seekable, title: clock(time),
        onClick: () => { audio.currentTime = Math.min(time, audio.duration); },
      }),
    }, text)));
}

function PlayerTimeline() {
  const position = usePosition();
  const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
  const line = lines[activeLine(lines, position)]?.text;
  return h('div', { className: 'mp-time-block' },
    h('div', { className: 'mp-current-line', title: line }, line),
    h(Timeline, { position, duration, seek: p => command('seek', p) }));
}

function AlbumCover({ item }) {
  const ref = useRef(null);
  const [src, setSrc] = useState(null);
  useEffect(() => {
    if (!item.artwork) return;
    const request = new AbortController();
    let url;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      readMedia(item, request.signal).then(blob => {
        if (!request.signal.aborted) setSrc(url = URL.createObjectURL(blob));
      }).catch(() => {});
    });
    observer.observe(ref.current);
    return () => {
      observer.disconnect();
      request.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [item]);
  return h('span', { ref }, h(Cover, { src, onError: () => setSrc(null) }));
}

function playCollection(track) {
  const saved = new Map(queue.map(item => [item.id, item]));
  const tracks = results.map(item => saved.get(item.id) || item);
  queue.splice(0, queue.length, ...tracks);
  select(saved.get(track.id) || track);
  changeTab('lyrics');
}

function TrackList({ library }) {
  const tracks = library ? results : queue;
  const albums = library && category === 'albums' && !album;
  const empty = albums ? '没有找到专辑' : category === 'favorites' ? '暂无收藏歌曲' : '没有找到歌曲';
  return h('div', { className: 'mp-scroll', key: library ? album?.id || category : 'queue' },
    albums ? h('div', { className: 'mp-albums' }, tracks.map(item =>
      h('button', { key: item.id, className: 'mp-album', title: item.name, onClick: () => viewAlbum(item) },
        h(AlbumCover, { item }), h('span', { className: 'mp-name' }, h('strong', null, item.name),
          h('small', null, [item.artist, item.year].filter(Boolean).join(' · ')))))) :
    tracks.map((track, i) => {
      const selected = track.id === queue[index]?.id;
      return h('button', { className: 'mp-row', key: track.id, 'aria-current': selected ? 'true' : undefined,
        onClick: () => {
          if (library && (album || category === 'favorites')) return playCollection(track);
          select(queue.find(item => item.id === track.id) || track);
          if (library) changeTab('lyrics');
        } },
        h('span', { className: 'mp-number' }, selected ? h(Icon, { name: 'check', size: 16 }) : i + 1),
        h('span', { className: 'mp-name' }, h('strong', { title: track.name }, track.name),
          track.artist && h('small', null, track.artist)),
        !!track.duration && h('small', null, clock(track.duration)));
    }),
    library && !!next && !searching && h(Button, { onClick: () => search(true) }, '加载更多'),
    library && searching && h('div', { className: 'mp-message', role: 'status' }, '正在读取音乐库…'),
    library && searchError && h('div', { className: 'mp-message', role: 'alert' }, searchError),
    !tracks.length && (!library || (!searching && !searchError)) &&
      h('div', { className: 'mp-message' }, library ? empty : '队列为空'));
}

function Library() {
  const hint = category === 'albums' ? '搜索专辑' : '搜索歌曲或歌手';
  return h('div', { className: 'mp-library' },
    album ? h('div', { className: 'mp-category' },
      h(Button, { size: 'sm', icon: 'chevron-left', onClick: () => viewAlbum(null) }, '专辑'),
      h('span', { className: 'mp-name' }, h('strong', { title: album.name }, album.name)),
      h(Button, { size: 'sm', icon: 'play', disabled: !results.length, onClick: () => playCollection(results[0]) }, '播放全部')) :
    h('div', { className: 'mp-category' },
      h(SegmentedControl, { 'aria-label': '音乐库分类', value: category, onChange: browse,
        options: [{ value: 'songs', label: '歌曲' }, { value: 'albums', label: '专辑' }, { value: 'favorites', label: '收藏' }] }),
      h(HelpTip, { text: '在应用管理的播放器设置中填写道理鱼站点根地址、登录邮箱和密码。授权用户共享音乐库和收藏。固定卡片后，关窗可继续播放。' })),
    !album && category !== 'favorites' && h('form', { key: category, className: 'mp-search', onSubmit: e => {
      e.preventDefault();
      query = e.currentTarget.elements.namedItem('q').value;
      remember();
      search();
    } }, h(Input, { name: 'q', defaultValue: query, maxLength: 100, placeholder: hint, 'aria-label': hint }),
    h(Button, { type: 'submit', icon: 'search', disabled: searching }, '搜索')),
    h(TrackList, { library: true }));
}

function Panel() {
  return h('aside', { id: 'music-panel', className: 'mp-panel', hidden: panelCollapsed },
    h(Tabs, { className: 'mp-tabs', 'aria-label': '音乐视图', value: tab, onChange: changeTab, items: [
      { value: 'library', label: '音乐库', content: h(Library) },
      { value: 'queue', label: h('span', null, '队列', queue.length > 0 && h('small', { className: 'mp-count' }, queue.length)),
        content: h(TrackList, { library: false }) },
      { value: 'lyrics', label: '歌词', content: [h(Lyrics, { key: 'lyrics', visible: !panelCollapsed }),
        index >= 0 && h('div', { key: 'imports', className: 'mp-imports' },
          attachment('lyrics', '导入歌词', '.lrc,.txt'), attachment('cover', '选择封面', 'image/jpeg,image/png,image/webp,image/avif'))] },
    ] }));
}

function Player() {
  const track = queue[index];
  const subtitle = error || (progress !== null ? `正在加载 ${progress}%` : [track?.artist, track?.album].filter(Boolean).join(' · '));
  return h('div', { className: 'mp-layout', 'data-collapsed': panelCollapsed || undefined },
    h(Panel),
    h('main', { className: 'mp-main' },
      coverUrl && h('img', { className: 'mp-backdrop', src: coverUrl, alt: '' }),
      h('div', { className: 'mp-head' },
        h(IconButton, { icon: panelCollapsed ? 'panel-left-open' : 'panel-left-close', variant: 'quiet',
          label: panelCollapsed ? '展开音乐面板' : '收起音乐面板', 'aria-controls': 'music-panel',
          'aria-expanded': !panelCollapsed, onClick: togglePanel }),
        h('div', { className: 'mp-name' },
          h('strong', { title: track?.name }, track?.name || '未在播放'),
          subtitle && h('small', { title: subtitle, role: error ? 'alert' : undefined }, subtitle)),
        track && h(IconButton, { icon: 'folder-open', label: '选择音频', variant: 'quiet', 'data-guide': 'pick', onClick: pick })),
      h(Artwork, { src: coverUrl, paused: audio.paused || progress !== null, originalCover,
        onToggle: track ? () => command('artwork') : undefined, onError: () => artwork(null) }),
      track && h(PlayerTimeline),
      track ? h(Transport, { paused: audio.paused, busy: progress !== null, multiple: queue.length > 1, loop: audio.loop, command }) : h('div', { className: 'mp-controls' },
        h(Button, { variant: 'primary', icon: 'folder-open', 'data-guide': 'pick', onClick: pick }, '选择音频')),
      track && h('label', { className: 'mp-volume' }, '音量',
        h(Range, { min: 0, max: 1, step: 0.01, value: audio.volume,
          onValueChange: value => command('volume', value) }))),
    help && h(Tour, { open: true, steps: help, onClose: closeHelp }));
}

render();

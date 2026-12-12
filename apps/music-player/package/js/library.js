import { libraryRequest } from './bridge.js';

async function request(path, query, signal, offset) {
  const result = await libraryRequest(path, query, signal, offset);
  signal.throwIfAborted();
  if (result.status === 401) throw new Error('音乐库登录失效，请在应用设置检查邮箱和密码');
  if (result.status === 403) throw new Error('当前账号没有访问音乐库的权限');
  if (!result.ok || ![200, 206].includes(result.status)) {
    throw new Error(result.error || `音乐库请求失败（${result.status}）`);
  }
  return result;
}

function text(value) {
  return typeof value === 'string' ? value.trim().slice(0, 512) : '';
}

function coverPath(track) {
  const path = text(track.coverArtPath) || text(track.album?.coverArtPath);
  const url = text(track.coverArtUrl) || text(track.album?.coverArtUrl);
  // Only pass a path to the configured proxy, never an artist-provided origin.
  try {
    const relative = path ? `/static/${path.replace(/^\/?(static\/)?/, '')}` : url;
    if (!relative || /[\\?#]/.test(relative) || relative.startsWith('//')) return '';
    const parsed = new URL(relative, 'https://music.example.com');
    return parsed.origin === 'https://music.example.com' && parsed.pathname.startsWith('/static/') ? parsed.pathname : '';
  } catch {
    return '';
  }
}

function trackInfo(track) {
  const artist = Array.isArray(track.artists) ? track.artists.map(entry =>
    text(entry) || text(entry?.artist?.name) || text(entry?.name)).filter(Boolean).join(' / ') : '';
  return {
    id: `library:${track.id}`, remote: String(track.id),
    name: text(track.title) || '未知曲目', artist: artist || text(track.artist) || text(track.artist?.name),
    album: text(track.album?.title) || text(track.album), duration: Number(track.durationSeconds) || 0,
    artwork: coverPath(track),
    lyrics: track.lyricsSync, plain: track.lyricsRaw || track.lyrics || track.lyricsPlain,
  };
}

function validId(value) {
  return (typeof value === 'string' || Number.isSafeInteger(value)) && /^[\w-]{1,128}$/.test(value);
}

function tracksOf(items) {
  if (!Array.isArray(items)) throw new Error('请检查音乐库地址及接口格式');
  return items.map(item => item?.track ?? (item?.trackId ? { ...item, id: item.trackId } : item))
    .filter(item => validId(item?.id)).map(trackInfo);
}

export async function favorites(signal) {
  const data = JSON.parse((await request('/api/favorites/tracks', '', signal)).body);
  return tracksOf(data?.items ?? data?.tracks ?? data);
}

export async function albumTracks(album, signal) {
  const result = await request(`/api/library/albums/${album.remote}`, '', signal);
  const data = JSON.parse(result.body);
  return tracksOf(data?.tracks).map(track => ({
    ...track, album: album.name, artist: track.artist || album.artist, artwork: track.artwork || album.artwork,
  }));
}

export async function searchLibrary(search, skip, signal, albums = false) {
  const query = new URLSearchParams({ take: '24', skip: String(skip) });
  if (search) query.set('search', search);
  const response = await request(albums ? '/api/library/albums' : '/api/tracks', query.toString(), signal);
  const data = JSON.parse(response.body);
  if (!Array.isArray(data?.items)) throw new Error('请检查音乐库地址及接口格式');
  const tracks = albums ? data.items.filter(item => validId(item?.id)).map(item => {
    const info = trackInfo(item);
    return { ...info, id: `album:${item.id}`, artist: text(item.albumArtist) || info.artist,
      year: Number(item.releaseYear) || null };
  }) : tracksOf(data.items);
  const next = skip + data.items.length;
  return { tracks, next: data.items.length && next < data.total ? next : 0 };
}

export async function trackDetail(track, signal) {
  const result = await request(`/api/tracks/${track.remote}`, '', signal);
  const detail = JSON.parse(result.body);
  if (signal.aborted || String(detail?.id) !== track.remote) return;
  const info = trackInfo(detail);
  for (const field of ['name', 'artist', 'album', 'artwork', 'lyrics', 'plain', 'duration']) {
    if (info[field]) track[field] = info[field];
  }
}

export async function readMedia(track, signal, progress) {
  const cover = !progress;
  const path = cover ? track.artwork : `/api/tracks/${track.remote}/stream`;
  const parts = [];
  let offset = 0;
  let size;
  let type;
  do {
    const result = await request(path, cover ? '' : 'original=1', signal, offset);
    if (result.encoding !== 'base64' || !Number.isSafeInteger(result.mediaSize) ||
        result.mediaSize <= 0 || result.mediaSize > (cover ? 8 : 96) * 1024 * 1024 ||
        (size && (size !== result.mediaSize || type !== result.contentType)) || parts.length >= 512) {
      throw new Error('媒体大小或分段格式不受支持');
    }
    size = result.mediaSize;
    type = result.contentType;
    const binary = atob(result.body);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    if (!bytes.length || offset + bytes.length > size) throw new Error('曲目数据不完整');
    parts.push(bytes);
    offset += bytes.length;
    progress?.(Math.floor(offset * 100 / size));
  } while (offset < size);
  return new Blob(parts, { type });
}

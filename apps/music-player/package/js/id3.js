// Only read the leading ID3v2.3/2.4 tag. Ignore compressed or encrypted frames.
function size(bytes, start, syncSafe) {
  let value = 0;
  for (let i = start; i < start + 4; i++) {
    if (syncSafe && bytes[i] >= 128) return -1;
    value = value * (syncSafe ? 128 : 256) + bytes[i];
  }
  return value;
}

function afterDescription(bytes, start, encoding) {
  const width = encoding === 1 || encoding === 2 ? 2 : 1;
  for (let i = start; i <= bytes.length - width; i += width) {
    if (bytes[i] === 0 && (width === 1 || bytes[i + 1] === 0)) return i + width;
  }
  return bytes.length;
}

function text(frame, start) {
  const codec = ['windows-1252', 'utf-16le', 'utf-16be', 'utf-8'][frame[0]];
  if (!codec) return '';
  const bigEndian = frame[0] === 1 && frame[start] === 254 && frame[start + 1] === 255;
  return new TextDecoder(bigEndian ? 'utf-16be' : codec).decode(frame.subarray(start)).replace(/\0/g, '').trim();
}

function parseTag(data) {
  const tag = {};
  const v4 = data[3] === 4;
  const end = Math.min(data.length, 10 + size(data, 6, true));
  let pos = 10;
  if (data[5] & 64) {
    const extra = size(data, pos, v4);
    if (extra < 4) return tag;
    pos += extra + (v4 ? 0 : 4);
  }
  while (pos + 10 <= end) {
    const name = String.fromCharCode(...data.subarray(pos, pos + 4));
    const length = size(data, pos + 4, v4);
    const flags = data[pos + 9];
    pos += 10;
    if (length <= 0 || pos + length > end) break;
    const frame = data.subarray(pos, pos + length);
    pos += length;
    if (flags || frame[0] > 3) continue;
    if (name === 'TIT2') tag.name = text(frame, 1);
    if (name === 'TPE1') tag.artist = text(frame, 1);
    if (name === 'TALB') tag.album = text(frame, 1);
    if (name === 'USLT') tag.plain = text(frame, afterDescription(frame, 4, frame[0]));
    if (name !== 'APIC') continue;
    const mimeEnd = frame.indexOf(0, 1);
    if (mimeEnd < 2 || mimeEnd > 50 || (tag.picture && frame[mimeEnd + 1] !== 3)) continue;
    const type = new TextDecoder().decode(frame.subarray(1, mimeEnd)).toLowerCase();
    const start = afterDescription(frame, mimeEnd + 2, frame[0]);
    if (start < length && /^image\/(jpeg|png|webp)$/.test(type)) tag.picture = new Blob([frame.subarray(start)], { type });
  }
  return tag;
}

export async function localTags(url, signal) {
  const read = async (end) => {
    const response = await fetch(url, {
      signal, credentials: 'omit', redirect: 'error', headers: { Range: `bytes=0-${end}` },
    });
    if (response.status !== 206) {
      await response.body?.cancel();
      return null;
    }
    return new Uint8Array(await response.arrayBuffer());
  };
  const header = await read(9);
  if (header?.length !== 10 || String.fromCharCode(...header.slice(0, 3)) !== 'ID3' ||
      ![3, 4].includes(header[3]) || (header[5] & 128)) return {};
  const length = size(header, 6, true);
  if (length <= 0 || length > 4 << 20) return {};
  const data = await read(9 + length);
  return data ? parseTag(data) : {};
}

const maxLines = 3000;

function ordered(lines) {
  const result = [];
  for (const line of lines.sort((a, b) => a.time - b.time)) {
    const last = result.at(-1);
    if (last && last.time === line.time) {
      if (last.text.length < 2048 && last.text !== line.text) last.text += `\n${line.text}`;
    } else result.push(line);
  }
  return result;
}

export function parseLyrics(source) {
  if (!source) return [];
  const lines = Array.isArray(source) ? source : source.lines;
  if (Array.isArray(lines) && lines.length) {
    const entries = lines.slice(0, maxLines).filter(line => typeof line?.text === 'string' && line.text.trim())
      .map(line => ({ text: line.text.trim().slice(0, 2048), time: Number.isFinite(line.time) ? Math.max(0, line.time) : null }));
    if (entries.some(line => line.time === null)) return entries.map(({ text }) => ({ text, time: null }));
    if (entries.length) return ordered(entries);
  }
  const raw = typeof source === 'string' ? source : source.raw || source.text;
  if (typeof raw !== 'string') return [];
  const offset = Number(raw.match(/\[offset:([+-]?\d{1,8})\]/i)?.[1] || 0) / 1000;
  const timed = [];
  const plain = [];
  const stamp = /\[(\d{1,3}):([0-5]?\d(?:[.:]\d{1,3})?)\]/g;
  for (const line of raw.split(/\r\n?|\n/, maxLines)) {
    const text = line.replace(stamp, '').trim().slice(0, 2048);
    if (!text || /^\[[a-z]+:.*\]$/i.test(text)) continue;
    plain.push({ text, time: null });
    for (const match of line.matchAll(stamp)) {
      const seconds = Number(match[1]) * 60 + Number(match[2].replace(':', '.'));
      timed.push({ text, time: Math.max(0, seconds + offset) });
      if (timed.length === maxLines) return ordered(timed);
    }
  }
  return timed.length ? ordered(timed) : plain;
}

export function activeLine(lines, seconds) {
  let lo = 0;
  let hi = lines.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (lines[mid].time !== null && lines[mid].time <= seconds) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

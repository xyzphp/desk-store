export function formatFileSize(size) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 ** 2) return `${(size / 1024).toFixed(1)} KiB`;
  if (size < 1024 ** 3) return `${(size / 1024 ** 2).toFixed(1)} MiB`;
  return `${(size / 1024 ** 3).toFixed(1)} GiB`;
}

export function transferURL(value, base = document.baseURI) {
  const url = new URL(value, base);
  if (url.origin !== new URL(base).origin || url.username || url.password ||
    !/^\/xyzos\/api\/platform\/v1\/apps\/ssh-terminal\/terminal\/files\/content\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/.test(url.pathname) ||
    url.search || url.hash) throw new Error('Invalid transfer URL');
  return url.href;
}

export function parseConnectionAddress(input) {
  try {
    if (!/^ssh:\/\/[^\s\\]+$/i.test(input)) return null;
    const address = new URL(input);
    if (!address.hostname || (address.pathname && address.pathname !== '/') || /[?#]/.test(input)) return null;
    const host = address.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    if (!address.hostname.startsWith('[') && !host.replace(/\.$/, '').split('.').every((label) =>
      /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) return null;
    const port = address.port ? Number(address.port) : 22;
    const username = decodeURIComponent(address.username);
    const password = decodeURIComponent(address.password);
    if (port < 1 || port > 65535 || /[\x00-\x1f\x7f]/u.test(host + username + password)) return null;
    return { host, port, username, password };
  } catch {
    return null;
  }
}

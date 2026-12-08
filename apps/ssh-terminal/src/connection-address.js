export function parseConnectionAddress(input) {
  try {
    if (!/^ssh:\/\/[^\s\\]+$/i.test(input) || input.endsWith(':')) return null;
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

export function connectionFromAddress(current, input) {
  if (!input.trim()) {
    return { ...current, host: '', port: 22, username: '', secret: '', passphrase: '' };
  }
  const parsed = parseConnectionAddress(input.trim());
  if (!parsed) return null;
  const { host, port, username, password } = parsed;
  const targetChanged = host !== current.host || port !== Number(current.port) || username !== current.username;
  return {
    ...current, host, port, username,
    auth: password ? 'password' : current.auth,
    secret: password || (targetChanged ? '' : current.secret),
    passphrase: password || targetChanged ? '' : current.passphrase,
  };
}

export function formatConnectionAddress({ host = '', port = 22, username = '' }) {
  try {
    const hostname = host.trim().replace(/^\[|\]$/g, '').toLowerCase();
    const account = username.trim();
    const portNumber = Number(port);
    if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) return '';
    const destination = hostname.includes(':') ? `[${hostname}]` : hostname;
    const address = `ssh://${account ? `${encodeURIComponent(account)}@` : ''}${destination}:${portNumber}`;
    const parsed = parseConnectionAddress(address);
    return parsed && parsed.username === account && !parsed.password ? address : '';
  } catch {
    return '';
  }
}

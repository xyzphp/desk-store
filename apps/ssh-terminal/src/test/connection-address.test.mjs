import assert from 'node:assert/strict';
import test from 'node:test';
import { connectionFromAddress, formatConnectionAddress, parseConnectionAddress } from '../connection-address.js';

test('saved connection fields produce an editable address without credentials', () => {
  const connection = {
    host: ' server.example.com ', port: 2222, username: ' operator ',
    secret: 'test-only-password', passphrase: 'test-only-passphrase', auth: 'private-key',
  };
  assert.equal(formatConnectionAddress(connection), 'ssh://operator@server.example.com:2222');
  assert.equal(formatConnectionAddress({ ...connection, host: 'other.example.com', port: '22', username: 'admin' }),
    'ssh://admin@other.example.com:22');
});

test('IPv6 and encoded account names round trip through the address parser', () => {
  for (const host of ['2001:db8::1', '[2001:db8::1]']) {
    const address = formatConnectionAddress({ host, port: 2222, username: 'team+ops@example.com' });
    assert.equal(address, 'ssh://team%2Bops%40example.com@[2001:db8::1]:2222');
    assert.deepEqual(parseConnectionAddress(address), {
      host: '2001:db8::1', port: 2222, username: 'team+ops@example.com', password: '',
    });
  }
});

test('a parsed password is excluded when rebuilding the address', () => {
  const parsed = parseConnectionAddress('ssh://operator:sample%3Apassword@server.example.com:2222');
  assert.equal(parsed.password, 'sample:password');
  assert.equal(formatConnectionAddress(parsed), 'ssh://operator@server.example.com:2222');
  assert.equal(formatConnectionAddress({ ...parsed, username: 'updated' }), 'ssh://updated@server.example.com:2222');
});

test('empty or invalid destinations keep the address empty', () => {
  assert.equal(formatConnectionAddress({}), '');
  for (const host of ['', 'bad host', 'user@example.com', 'example.com/path', 'example.com?query', 'example.com#fragment']) {
    assert.equal(formatConnectionAddress({ host, username: 'operator' }), '');
  }
  for (const port of ['', 'abc', 0, 65536, 1.5]) {
    assert.equal(formatConnectionAddress({ host: 'example.com', port }), '');
  }
  assert.equal(formatConnectionAddress({ host: 'example.com' }), 'ssh://example.com:22');
});

test('address edits synchronize fields and clear credentials when the destination changes', () => {
  const current = { name: 'Example', host: 'example.com', port: 22, username: 'operator', auth: 'private-key',
    secret: 'synthetic-key', passphrase: 'synthetic-passphrase' };
  assert.deepEqual(connectionFromAddress(current, 'ssh://operator@example.com'), current);
  assert.deepEqual(connectionFromAddress(current, 'ssh://example.com:2222'), {
    ...current, port: 2222, username: '', secret: '', passphrase: '',
  });
  assert.deepEqual(connectionFromAddress(current, ''), {
    ...current, host: '', port: 22, username: '', secret: '', passphrase: '',
  });
  assert.deepEqual(connectionFromAddress(current, 'ssh://operator:synthetic-password@example.com'), {
    ...current, auth: 'password', secret: 'synthetic-password', passphrase: '',
  });
  assert.equal(current.secret, 'synthetic-key');
});

test('incomplete addresses cannot replace the existing field values', () => {
  for (const address of ['ssh://', 'ssh://operator@', 'ssh://example.com:', 'ssh://[2001:db8::', 'ssh://example.com:70000']) {
    assert.equal(connectionFromAddress({ host: 'existing.example' }, address), null);
  }
});

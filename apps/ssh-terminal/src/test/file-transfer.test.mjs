import test from 'node:test';
import assert from 'node:assert/strict';
import { formatFileSize, transferURL } from '../file-transfer.js';

const base = 'https://example.com/custom/ssh-terminal/index.html';
const resource = '/xyzos/api/platform/v1/apps/ssh-terminal/terminal/files/content/session-id/grant-id';

test('transfer links stay on the gateway file endpoint', () => {
  assert.equal(transferURL(resource, base), `https://example.com${resource}`);
  for (const value of [
    `https://other.example${resource}`, `https://name:secret@example.com${resource}`,
    '/xyzos/api/files', `${resource}?token=other`, `${resource}#fragment`, `${resource}/extra`, 'javascript:alert(1)',
  ]) assert.throws(() => transferURL(value, base));
});

test('file sizes cover empty files and the transfer limit', () => {
  assert.equal(formatFileSize(0), '0 B');
  assert.equal(formatFileSize(1024), '1.0 KiB');
  assert.equal(formatFileSize(1024 ** 2), '1.0 MiB');
  assert.equal(formatFileSize(1024 ** 3), '1.0 GiB');
});

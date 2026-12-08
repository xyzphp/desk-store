import assert from 'node:assert/strict';
import test from 'node:test';
import { checkIconReferences, registeredIcons } from '../check-icons.mjs';

const registry = `const registry = {
  'hard-drive': HardDrive,
  check: Check,
  copy: Copy,
}`;

test('build rejects unregistered JSX and configuration icons', () => {
  const names = registeredIcons(registry);
  for (const source of ['<ListItem icon="server" />', "{ icon: 'server' }", '<Icon name="server" />',
    "<Button icon={copied ? 'check' : 'server'} />"]) {
    assert.throws(() => checkIconReferences(source, 'main.jsx', names), /main\.jsx:.*server.*not registered/);
  }
  checkIconReferences('<ListItem icon="hard-drive" />', 'main.jsx', names);
  checkIconReferences("<Button icon={copied ? 'check' : 'copy'} />", 'form.jsx', names);
  assert.throws(() => registeredIcons(''), /Cannot locate/);
});

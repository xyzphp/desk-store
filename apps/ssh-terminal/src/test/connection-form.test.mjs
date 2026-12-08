import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild-wasm';
import { messages } from '../messages.js';

// Reuse the workspace UI's React and DOM test dependencies.
const uiRequire = createRequire(new URL('../../../../desk-ui/packages/ui/package.json', import.meta.url));

test('connection tabs preserve input, validate both pages, and exclude credentials from drafts', async () => {
  const { JSDOM } = uiRequire('jsdom');
  const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://example.com/' });
  const globals = {
    window: dom.window, document: dom.window.document, navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement, Node: dom.window.Node,
    MutationObserver: dom.window.MutationObserver, getComputedStyle: dom.window.getComputedStyle,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map(Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  const directory = await mkdtemp(join(tmpdir(), 'connection-form-'));
  let cleanup;
  try {
    const output = join(directory, 'form.mjs');
    await build({
      entryPoints: [fileURLToPath(new URL('../connection-form.jsx', import.meta.url))],
      outfile: output, bundle: true, platform: 'node', format: 'esm', jsx: 'automatic',
      alias: { '@xyzos/desk-ui': fileURLToPath(new URL('../../../../desk-ui/packages/ui/src/index.ts', import.meta.url)) },
      loader: { '.css': 'empty', '.png': 'empty', '.jpg': 'empty', '.webp': 'empty', '.svg': 'empty', '.mp4': 'empty' },
      plugins: [{ name: 'shared-react', setup(builder) {
        builder.onResolve({ filter: /^(react|react-dom)(\/.*)?$/ }, ({ path }) => ({ path: pathToFileURL(uiRequire.resolve(path)).href, external: true }));
      } }],
    });
    const { createElement } = uiRequire('react');
    const testing = uiRequire('@testing-library/react');
    cleanup = testing.cleanup;
    const { render, fireEvent } = testing;
    const { ConnectionForm } = await import(pathToFileURL(output).href);
    const drafts = [];
    const saves = [];
    const text = messages['en-US'];
    const props = {
      text, onDraft: (draft) => drafts.push(draft), onBusyChange() {}, onCancel() {},
      onSave: async (value) => { saves.push(value); },
    };
    const view = render(createElement(ConnectionForm, props));
    const connectionTab = view.getByRole('tab', { name: text.connectionSettings });
    const sharingTab = view.getByRole('tab', { name: text.share });
    fireEvent.change(view.getByLabelText(text.name, { exact: false }), { target: { value: 'Example' } });
    fireEvent.change(view.getByLabelText(text.host, { exact: false }), { target: { value: 'example.com' } });
    fireEvent.change(view.getByLabelText(text.username, { exact: false }), { target: { value: 'user' } });
    const password = view.container.querySelector('input[type="password"]');
    fireEvent.change(password, { target: { value: 'temporary-test-value' } });
    fireEvent.click(sharingTab);
    assert.equal(sharingTab.getAttribute('aria-selected'), 'true');
    assert.equal(password.value, 'temporary-test-value');
    assert.equal(drafts.at(-1).editorTab, 'sharing');
    for (const draft of drafts) {
      assert.equal('secret' in draft, false);
      assert.equal('passphrase' in draft, false);
    }

    fireEvent.change(password, { target: { value: '' } });
    fireEvent.click(view.getByRole('button', { name: text.save, exact: true }));
    assert.equal(connectionTab.getAttribute('aria-selected'), 'true');
    assert.equal(dom.window.document.activeElement, password);
    assert.equal(saves.length, 0);

    fireEvent.change(password, { target: { value: 'temporary-test-value' } });
    fireEvent.click(sharingTab);
    fireEvent.click(view.getByRole('button', { name: text.specificUsers, exact: true }));
    fireEvent.click(connectionTab);
    fireEvent.click(view.getByRole('button', { name: text.save, exact: true }));
    assert.equal(sharingTab.getAttribute('aria-selected'), 'true');
    assert.ok(view.getByText(text.selectSharedUsers));
    assert.equal(saves.length, 0);

    fireEvent.click(view.getByRole('button', { name: text.private, exact: true }));
    fireEvent.click(view.getByRole('button', { name: text.save, exact: true }));
    assert.equal(saves.length, 1);
    assert.equal(saves[0].host, 'example.com');
    assert.equal(saves[0].secret, 'temporary-test-value');
    assert.equal('editorTab' in saves[0], false);
    await testing.act(async () => {});
    view.unmount();

    const restored = render(createElement(ConnectionForm, { ...props, draft: drafts.at(-1) }));
    assert.equal(restored.getByRole('tab', { name: text.share }).getAttribute('aria-selected'), 'true');
    assert.equal(restored.container.querySelector('input[type="password"]').value, '');
  } finally {
    cleanup?.();
    await rm(directory, { recursive: true, force: true });
    dom.window.close();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});

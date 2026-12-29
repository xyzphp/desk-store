import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const source = await readFile(new URL('../src/features/articles/api.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
});
const { articleDraftKey, articlePublicationChanged, emptyArticleDraft } = await import(
  `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`
);

test('saved drafts compare equally after the backend reorders fields and omits zero cover dimensions', () => {
  const saved = JSON.parse(
    '{"title":"Saved article","summary":"","content":"Body","categoryId":0,"coverFileId":0,' +
      '"tagIds":[],"fileIds":[],"visibility":"private"}',
  );
  const draft = { ...emptyArticleDraft(), title: 'Saved article', content: 'Body' };
  assert.equal(articleDraftKey(saved), articleDraftKey(draft));
  assert.notEqual(articleDraftKey(saved), articleDraftKey({ ...draft, content: 'Changed body' }));
  assert.notEqual(articleDraftKey(saved), articleDraftKey({ ...draft, visibility: 'public' }));
  assert.notEqual(articleDraftKey(saved), articleDraftKey({ ...draft, coverWidth: 500, coverHeight: 500 }));
});

test('tag and file order is ignored while changes to their members remain dirty', () => {
  const draft = { ...emptyArticleDraft(), tagIds: [2, 1], fileIds: [4, 3] };
  assert.equal(articleDraftKey(draft), articleDraftKey({ ...draft, tagIds: [1, 2], fileIds: [3, 4] }));
  assert.notEqual(articleDraftKey(draft), articleDraftKey({ ...draft, tagIds: [1] }));
  assert.notEqual(articleDraftKey(draft), articleDraftKey({ ...draft, fileIds: [3] }));
  assert.deepEqual(draft.tagIds, [2, 1]);
  assert.deepEqual(draft.fileIds, [4, 3]);
});

test('saved drafts and saved edits can publish independently of their saved baseline', () => {
  const draft = { ...emptyArticleDraft(), title: 'Article', content: 'Body' };
  assert.equal(articlePublicationChanged(draft, { draft, publishedAt: 0 }), true);
  const published = { ...draft };
  const savedEdit = { ...draft, content: 'Saved change' };
  const record = { draft: savedEdit, published, publishedAt: 1 };
  assert.equal(articlePublicationChanged(savedEdit, record), true);
  assert.equal(articlePublicationChanged(published, record), false);
  assert.equal(articlePublicationChanged(published, { ...record, publishedAt: 0 }), true);
});

test('split preview consumes incomplete block markers and preserves source offsets while typing', async () => {
  const markdown = await readFile(new URL('../src/shared/markdown/SandboxMarkdownView.tsx', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(markdown, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  // Only the markup pass runs here. Bound its runtime so a stalled paragraph cannot hang the suite.
  const render = (value) => runInNewContext(
    `${outputText}\nrenderSandboxMarkdown(value, { editable: true, taskLabels: {} })`,
    { value, exports: {}, require: () => ({}) },
    { timeout: 1000 },
  );
  for (const prefix of ['#', '##', '## ', '```js x', '~~~text with']) {
    assert.equal(render(prefix), `<p data-md-start="0" data-md-end="${prefix.length}">${prefix}</p>`);
  }
  assert.equal(render('## 标题\n'), '<h2 data-md-start="0" data-md-end="5">标题</h2>');
  assert.equal(render('正文\n## '), '<p data-md-start="0" data-md-end="2">正文</p>\n<p data-md-start="3" data-md-end="6">## </p>');
});

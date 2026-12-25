import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild-wasm';

const root = dirname(fileURLToPath(import.meta.url));
const distDir = join(root, 'dist');
// 主窗口经 <meta name="xyzos-desk-ui" content="1"> 复用宿主提供的 React 与 Desk UI，确保外观令牌与桌面一致。
const hosted = ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', '@xyzos/desk-ui'];

await rm(distDir, { recursive: true, force: true });
await mkdir(distDir, { recursive: true });

const safe = (text) => text.replaceAll('</script', '<\\/script').replaceAll('</style', '<\\/style');

async function buildMainWindow() {
  const result = await esbuild.build({
    entryPoints: [join(root, 'src/main.tsx')],
    bundle: true,
    format: 'esm',
    target: ['es2022'],
    jsx: 'automatic',
    minify: true,
    legalComments: 'none',
    write: false,
    outfile: join(distDir, 'app.js'),
    external: hosted,
  });
  const script = result.outputFiles.find((f) => f.path.endsWith('.js'))?.text;
  const style = result.outputFiles.find((f) => f.path.endsWith('.css'))?.text ?? '';
  if (!script) throw new Error('Incomplete ai-subscriptions main UI bundle');

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="xyzos-desk-ui" content="1" />
  <title>AI 订阅账单</title>
  <style>${safe(style)}</style>
</head>
<body>
  <div id="root"></div>
  <script type="module">${safe(script)}</script>
</body>
</html>
`;
  await writeFile(join(distDir, 'index.html'), html, 'utf8');
}

async function buildWidget() {
  const result = await esbuild.build({
    entryPoints: [join(root, 'src/widget.ts')],
    bundle: true,
    format: 'esm',
    target: ['es2022'],
    minify: true,
    legalComments: 'none',
    write: false,
    outfile: join(distDir, 'widget.js'),
  });
  const script = result.outputFiles.find((f) => f.path.endsWith('.js'))?.text;
  const style = result.outputFiles.find((f) => f.path.endsWith('.css'))?.text ?? '';
  if (!script) throw new Error('Incomplete ai-subscriptions widget bundle');

  const html = `<!doctype html>
<html lang="zh-CN" data-theme="light" data-widget>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light dark" />
  <title>AI 订阅账单</title>
  <style>${safe(style)}</style>
</head>
<body data-mode="widget" data-size="3x2">
  <main id="app" class="aisub-widget" aria-live="polite"></main>
  <script type="module">${safe(script)}</script>
</body>
</html>
`;
  await writeFile(join(distDir, 'widget.html'), html, 'utf8');
}

await buildMainWindow();
await buildWidget();
console.log('ai-subscriptions ui built');

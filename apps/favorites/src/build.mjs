import { mkdir, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild-wasm';

const root = dirname(fileURLToPath(import.meta.url));
const distDir = join(root, 'dist');
// 组件库、React 和样式由目标系统提供（<meta name="xyzos-desk-ui">），玻璃、壁纸与组件始终和桌面同一版本。
const hosted = ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', '@xyzos/desk-ui'];

await rm(distDir, { recursive: true, force: true });

// 窗口中的视口级弹窗改由宿主顶层浮层打开。桌面导航直接显示编辑表单，网页预览仍走宿主浮层。
const overlayProxies = {
  name: 'overlay-proxies',
  setup(build) {
    build.onResolve({ filter: /^\.\/Bookmark(Editor|Import|Embed)$/ }, (args) => {
      const importer = basename(args.importer);
      if (importer !== 'Bookmarks.tsx' && !(importer === 'BookmarkNavigation.tsx' && args.path === './BookmarkEmbed'))
        return undefined;
      return { path: join(root, 'src/overlay/proxies', `${args.path.slice(2)}.tsx`) };
    });
  },
};

async function bundle(entry, plugins) {
  const result = await esbuild.build({
    entryPoints: [join(root, 'src/entries', entry)],
    bundle: true,
    format: 'esm',
    target: ['es2022'],
    jsx: 'automatic',
    minify: true,
    legalComments: 'none',
    write: false,
    outfile: join(distDir, 'bundle.js'),
    external: hosted,
    // 沙箱页面自身打开的窗口继承沙箱；外部网址改经宿主 ui.openUrl 打开（src/platform/navigation.ts）。
    define: {
      'window.open': 'globalThis.__favoritesOpen',
      'window.location.assign': 'globalThis.__favoritesOpenSelf',
    },
    plugins,
  });
  const script = result.outputFiles.find((file) => file.path.endsWith('.js'))?.text;
  const style = result.outputFiles.find((file) => file.path.endsWith('.css'))?.text ?? '';
  if (!script) throw new Error(`Incomplete bundle: ${entry}`);
  return { script, style };
}

function page(title, { script, style }) {
  // 应用自己的脚本和样式内联到已签名的 HTML，写在托管样式之后。
  const safe = (text) => text.replaceAll('</script', '<\\/script').replaceAll('</style', '<\\/style');
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="xyzos-desk-ui" content="1" />
  <title>${title}</title>
  <style>${safe(style)}</style>
</head>
<body>
  <div id="root"></div>
  <script type="module">${safe(script)}</script>
</body>
</html>
`;
}

async function bundleWidget(entry) {
  const result = await esbuild.build({
    entryPoints: [join(root, 'src/entries', entry)],
    bundle: true,
    format: 'iife',
    target: ['es2022'],
    minify: true,
    legalComments: 'none',
    write: false,
    outfile: join(distDir, 'widget.js'),
  });
  const script = result.outputFiles.find((file) => file.path.endsWith('.js'))?.text;
  const style = result.outputFiles.find((file) => file.path.endsWith('.css'))?.text ?? '';
  if (!script) throw new Error(`Incomplete widget bundle: ${entry}`);
  return { script, style };
}

function widgetPage(title, { script, style }) {
  const safe = (text) => text.replaceAll('</script', '<\\/script').replaceAll('</style', '<\\/style');
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title}</title>
  <style>${safe(style)}</style>
</head>
<body>
  <div id="app"></div>
  <script>${safe(script)}</script>
</body>
</html>
`;
}

const pages = [
  ['index.html', 'window.tsx', '收藏夹', [overlayProxies]],
  ['navigation/index.html', 'navigation.tsx', '导航', [overlayProxies]],
  ['overlay/index.html', 'overlay.tsx', '收藏夹', []],
];
for (const [output, entry, title, plugins] of pages) {
  const target = join(distDir, output);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, page(title, await bundle(entry, plugins)), 'utf8');
}
const widgets = [
  ['widget.html', 'widget-grid.ts', '收藏分组'],
  ['quickbar.html', 'quickbar.ts', '书签快捷栏'],
];
for (const [output, entry, title] of widgets) {
  const target = join(distDir, output);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, widgetPage(title, await bundleWidget(entry)), 'utf8');
}
console.log('favorites ui built');

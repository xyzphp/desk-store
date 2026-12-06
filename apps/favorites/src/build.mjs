import { execFileSync } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild-wasm';

const root = dirname(fileURLToPath(import.meta.url));
const distDir = join(root, 'dist');
// 默认使用 Desk Store 锁定的 Desk UI 子模块；本地逐字节对照目标系统样式时可用 DESK_UI_DIR 指向同一提交的组件库。
const deskUi = process.env.DESK_UI_DIR || join(root, '../../../desk-ui');
let deskUiCommit = 'unknown';
try {
  deskUiCommit = execFileSync('git', ['-C', deskUi, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
} catch {
  // 源码包构建时没有 git 信息
}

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

const omitWallpapers = {
  name: 'omit-desktop-wallpapers',
  setup(build) {
    build.onResolve({ filter: /shell\/wallpapers\/wallpapers\.css$/ }, () => ({ path: 'wallpapers', namespace: 'unused-style' }));
    build.onLoad({ filter: /.*/, namespace: 'unused-style' }, () => ({ contents: '', loader: 'css' }));
  },
};

async function bundle(entry, plugins, output) {
  // 桌面模式页需要场景壁纸图片：以独立文件放在 assets/，避免页面体积过大。
  const fileAssets = entry === 'navigation.tsx';
  const result = await esbuild.build({
    entryPoints: [join(root, 'src/entries', entry)],
    bundle: true,
    format: 'iife',
    target: ['es2022'],
    jsx: 'automatic',
    minify: true,
    legalComments: 'none',
    write: false,
    metafile: true,
    outfile: join(distDir, dirname(output), 'bundle.js'),
    assetNames: '../assets/[name]-[hash]',
    nodePaths: [join(root, 'node_modules')],
    alias: {
      '@xyzos/desk-ui': join(deskUi, 'packages/ui/src/index.ts'),
      react: join(root, 'node_modules/react'),
      'react-dom': join(root, 'node_modules/react-dom'),
    },
    // 沙箱页面自身打开的窗口继承沙箱；外部网址改经宿主 ui.openUrl 打开（src/platform/navigation.ts）。
    define: {
      'window.open': 'globalThis.__favoritesOpen',
      'window.location.assign': 'globalThis.__favoritesOpenSelf',
    },
    loader: {
      '.css': 'css',
      '.svg': 'dataurl',
      '.webp': fileAssets ? 'file' : 'dataurl',
      '.png': fileAssets ? 'file' : 'dataurl',
      '.jpg': fileAssets ? 'file' : 'dataurl',
      '.mp4': fileAssets ? 'file' : 'dataurl',
    },
    plugins,
  });
  const reactEntries = Object.keys(result.metafile.inputs).filter((path) => /(?:^|\/)react\/index\.js$/.test(path));
  if (reactEntries.length !== 1) throw new Error(`${entry} requires a single React runtime`);
  const script = result.outputFiles.find((file) => file.path.endsWith('.js'))?.text;
  const style = result.outputFiles.find((file) => file.path.endsWith('.css'))?.text ?? '';
  if (!script) throw new Error(`Incomplete bundle: ${entry}`);
  for (const file of result.outputFiles) {
    if (/\.(js|css)$/.test(file.path)) continue;
    await mkdir(dirname(file.path), { recursive: true });
    await writeFile(file.path, file.contents);
  }
  return { script, style };
}

function page(title, { script, style }) {
  // 内联到同一份已签名 HTML，不要求浏览器在不透明源沙箱中跨源加载模块。
  const safe = (text) => text.replaceAll('</script', '<\\/script').replaceAll('</style', '<\\/style');
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="desk-ui" content="${deskUiCommit}" />
  <title>${title}</title>
  <style>${safe(style)}</style>
</head>
<body>
  <div id="root"></div>
  <script>${safe(script)}</script>
</body>
</html>
`;
}

const pages = [
  ['index.html', 'window.tsx', '收藏夹', [overlayProxies, omitWallpapers]],
  ['navigation/index.html', 'navigation.tsx', '导航', [overlayProxies]],
  ['overlay/index.html', 'overlay.tsx', '收藏夹', [omitWallpapers]],
];
for (const [output, entry, title, plugins] of pages) {
  const target = join(distDir, output);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, page(title, await bundle(entry, plugins, output)), 'utf8');
}
console.log(`favorites ui built with desk-ui ${deskUiCommit}`);

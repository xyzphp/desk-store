import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild-wasm';

const root = dirname(fileURLToPath(import.meta.url));
const distDir = join(root, 'dist');

const external = [
  'react',
  'react-dom',
  'react-dom/client',
  'react/jsx-runtime',
  '@xyzos/desk-ui',
];

await rm(distDir, { recursive: true, force: true });
await mkdir(join(distDir, 'js'), { recursive: true });

// 工作台在不透明源的 sandbox iframe 内运行。把入口及其运行依赖放在同一份
// 已签名 HTML 里，不要求浏览器先跨源加载 ES 模块；不改变沙箱或宿主能力。
// 使用 Desk Store 锁定的 Desk UI 子模块，避免宿主与应用的组件版本错配。
const workbench = await esbuild.build({
  entryPoints: [join(root, 'src/workbench-entry.tsx')],
  bundle: true,
  format: 'iife',
  target: ['es2022'],
  jsx: 'automatic',
  minify: true,
  legalComments: 'none',
  write: false,
  metafile: true,
  outfile: join(distDir, 'workbench.js'),
  nodePaths: [join(root, 'node_modules')],
  alias: {
    '@xyzos/desk-ui': join(root, '../../../desk-ui/packages/ui/src/index.ts'),
    // Resolve hooks in Desk UI and the renderer to one React singleton.
    'react': join(root, 'node_modules/react'),
    'react-dom': join(root, 'node_modules/react-dom'),
  },
  loader: { '.css': 'css', '.svg': 'dataurl', '.webp': 'dataurl', '.png': 'dataurl', '.jpg': 'dataurl' },
  plugins: [{
    name: 'omit-desktop-wallpapers',
    setup(build) {
      // The workbench uses shared controls but does not render the desktop wallpaper.
      build.onResolve({ filter: /shell\/wallpapers\/wallpapers\.css$/ }, () => ({
        path: 'desktop-wallpapers',
        namespace: 'articles-unused-style',
      }));
      build.onLoad({ filter: /.*/, namespace: 'articles-unused-style' }, () => ({
        contents: '',
        loader: 'css',
      }));
    },
  }],
});
const reactEntries = Object.keys(workbench.metafile.inputs).filter((path) => /(?:^|\/)react\/index\.js$/.test(path));
if (reactEntries.length !== 1) throw new Error('Articles workbench requires a single React runtime');
const workbenchScript = workbench.outputFiles.find((file) => file.path.endsWith('.js'))?.text;
const workbenchStyle = workbench.outputFiles.find((file) => file.path.endsWith('.css'))?.text;
if (!workbenchScript || !workbenchStyle) throw new Error('Incomplete Articles workbench bundle');

// 2. 构建公开阅读站脚本（由 /public/ssr HTML 加载 js/public.js）
await esbuild.build({
  entryPoints: [join(root, 'src/public-entry.tsx')],
  bundle: true,
  format: 'esm',
  target: ['es2022'],
  jsx: 'automatic',
  minify: true,
  legalComments: 'none',
  external,
  outfile: join(distDir, 'js/public.js'),
});

// 3. 生成工作台入口；React 挂载后替换启动提示。
const indexHtml = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>文章管理</title>
  <style>${workbenchStyle}</style>
</head>
<body>
  <div id="root"><p id="articles-startup" role="status" style="padding:16px">正在打开文章管理…</p></div>
  <script>
    const root = document.getElementById('root');
    setTimeout(() => {
      const startup = root.querySelector('#articles-startup');
      if (startup) startup.textContent = '文章管理未能启动，请关闭窗口后重试。';
    }, 8000);
  </script>
  <script>${workbenchScript}</script>
</body>
</html>
`;

await writeFile(join(distDir, 'index.html'), indexHtml, 'utf8');

import { mkdir, readFile, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild-wasm';
import { checkIconReferences, registeredIcons } from './check-icons.mjs';

// 先把宿主提供的 Desk UI 解析到子模块源码，缺少的导出在构建时报错。
const linked = await esbuild.build({
  entryPoints: ['main.jsx'],
  bundle: true,
  write: false,
  metafile: true,
  outdir: 'dist/check',
  format: 'esm',
  jsx: 'automatic',
  packages: 'external',
  alias: {
    '@xyzos/desk-ui': fileURLToPath(new URL('../../../desk-ui/packages/ui/src/index.ts', import.meta.url)),
  },
  loader: { '.css': 'empty', '.png': 'empty', '.jpg': 'empty', '.webp': 'empty', '.svg': 'empty', '.mp4': 'empty' },
});

const iconSource = await readFile(new URL('../../../desk-ui/packages/ui/src/foundation/Icon.tsx', import.meta.url), 'utf8');
const names = registeredIcons(iconSource);
for (const filename of Object.keys(linked.metafile.inputs)) {
  if (!filename.endsWith('.jsx') || filename.startsWith('../') || filename.startsWith('node_modules/')) continue;
  checkIconReferences(await readFile(filename, 'utf8'), filename, names);
}

const output = new URL('./dist/', import.meta.url);
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
// React 与 Desk UI 由宿主按 xyzos-desk-ui 元标签提供，这里只打包应用自身代码。
await esbuild.build({
  entryPoints: ['main.jsx'],
  bundle: true,
  format: 'esm',
  minify: true,
  target: ['es2022'],
  jsx: 'automatic',
  external: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', '@xyzos/desk-ui'],
  outdir: 'dist/assets',
});

import { copyFile, mkdir, rm } from 'node:fs/promises';
import * as esbuild from 'esbuild-wasm';

const output = new URL('./dist/', import.meta.url);
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await copyFile('node_modules/jsqr/LICENSE', new URL('jsqr-LICENSE.txt', output));
await esbuild.build({
  entryPoints: ['main.jsx'],
  bundle: true,
  format: 'esm',
  splitting: true,
  minify: true,
  target: ['es2022'],
  jsx: 'automatic',
  external: ['react', 'react-dom/client', 'react/jsx-runtime', '@xyzos/desk-ui'],
  outdir: 'dist/assets',
});

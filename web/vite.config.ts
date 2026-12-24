import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// 商店网站是纯静态应用（hash 路由、相对 base）。`appcheck build` 把应用数据生成到
// ../dist/public，开发与构建都把它作为静态目录；构建产物输出到 ../dist/site。
const { homepage } = JSON.parse(readFileSync(new URL('../store.config.json', import.meta.url), 'utf8')) as { homepage?: string };

export default defineConfig({
  plugins: [
    react(),
    {
      // 同一份产物会发布到多个地址，用商店主页作为搜索引擎收录的网址。
      name: 'store-canonical',
      transformIndexHtml: () => (homepage ? [{ tag: 'link', attrs: { rel: 'canonical', href: homepage }, injectTo: 'head' as const }] : []),
    },
  ],
  resolve: { dedupe: ['react', 'react-dom'] },
  base: './',
  publicDir: '../dist/public',
  server: { host: '0.0.0.0', port: 5180, strictPort: true, fs: { allow: ['..'] } },
  build: { outDir: '../dist/site', emptyOutDir: true, sourcemap: false },
});

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { build } from 'esbuild-wasm'

// A sandboxed page cannot load a module worker from the host origin.
const base = { bundle: true, write: false, target: 'es2022', minify: true, legalComments: 'inline' }
const worker = await build({ ...base, entryPoints: ['src/print.worker.ts'], format: 'iife' })
const result = await build({
  ...base,
  entryPoints: ['src/main.tsx'],
  format: 'esm',
  jsx: 'automatic',
  external: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', '@xyzos/desk-ui'],
  define: { PRINT_WORKER: JSON.stringify(worker.outputFiles[0].text) },
  outfile: 'dist/app.js',
})

function inline(extension) {
  const file = result.outputFiles.find(item => item.path.endsWith(extension))
  if (!file) throw new Error(`Missing ${extension} bundle`)
  return file.text.replace(/<\/(script|style)/gi, '<\\/$1')
}

const notices = await Promise.all(['../LICENSE', 'node_modules/lucide-react/LICENSE'].map(path => readFile(path, 'utf8')))
const licenses = notices.join('\n').replace(/\r\n/g, '\n').replaceAll('*/', '* /').replace(/<\/script/gi, '<\\/script')
await mkdir('dist', { recursive: true })
await writeFile('dist/index.html', `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="xyzos-desk-ui" content="1">
  <title>魔方墙设计器</title>
  <style>${inline('.css')}</style>
</head>
<body>
  <div id="root"></div>
  <script type="module">/*!
${licenses}
*/
${inline('.js')}</script>
</body>
</html>
`)

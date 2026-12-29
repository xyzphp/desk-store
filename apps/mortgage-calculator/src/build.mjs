import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { build } from 'esbuild-wasm'

const license = (await readFile('../LICENSE', 'utf8')).replace(/\r\n/g, '\n')
await mkdir('dist', { recursive: true })
for (const page of ['index', 'widget']) {
  const result = await build({
    entryPoints: [`src/${page}.tsx`],
    bundle: true,
    write: false,
    format: 'esm',
    target: 'es2022',
    jsx: 'automatic',
    minify: true,
    legalComments: 'inline',
    external: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', '@xyzos/desk-ui'],
    outfile: `dist/${page}.js`,
  })
  function inline(extension) {
    const file = result.outputFiles.find(item => item.path.endsWith(extension))
    if (!file) throw new Error(`Missing ${extension} for ${page}`)
    return file.text.replace(/<\/(script|style)/gi, '<\\/$1')
  }
  await writeFile(`dist/${page}.html`, `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="xyzos-desk-ui" content="1">
  <title>房贷计算器</title>
  <style>${inline('.css')}</style>
</head>
<body>
  <div id="root"></div>
  <script type="module">/*!
${license}
*/
${inline('.js')}</script>
</body>
</html>
`)
}

import { copyFile, mkdir, readdir, rm } from 'node:fs/promises';

// Share the standalone skill source. Format 2 accepts only the entry and references.
const source = new URL('../../../skills/desk-store-app-dev/', import.meta.url);
const output = new URL('dist/skills/desk-store-app-dev/', import.meta.url);
await rm(output, { recursive: true, force: true });
await mkdir(new URL('references/', output), { recursive: true });
const references = await readdir(new URL('references/', source), { withFileTypes: true });
const files = ['SKILL.md', ...references.filter(file => file.isFile()).map(file => `references/${file.name}`)];
for (const file of files) {
  await copyFile(new URL(file, source), new URL(file, output));
}

// Check literal icon names against the shared registry, including conditional branches.
export function registeredIcons(source) {
  const block = /const registry = \{([\s\S]*?)\n\}/.exec(source)?.[1];
  if (!block) throw new Error('Cannot locate the shared icon registry');
  const names = [...block.matchAll(/^\s*(?:['"]([^'"]+)['"]|([\w-]+))\s*:/gm)]
    .map((match) => match[1] ?? match[2]);
  if (!names.length) throw new Error('The shared icon registry is empty');
  return new Set(names);
}

export function checkIconReferences(source, filename, names) {
  const literals = [...source.matchAll(/\bicon\s*(?:=|:)\s*['"]([^'"]+)['"]/g)].map((match) => match[1]);
  for (const match of source.matchAll(/\bicon\s*=\s*\{([^}]+)\}/g)) {
    literals.push(...[...match[1].matchAll(/[?:]\s*['"]([^'"]+)['"]/g)].map((value) => value[1]));
  }
  for (const match of source.matchAll(/<Icon\s+[^>]*?\bname=['"]([^'"]+)['"]/g)) {
    literals.push(match[1]);
  }
  for (const name of new Set(literals)) {
    if (!names.has(name)) throw new Error(`${filename}: shared icon "${name}" is not registered`);
  }
}

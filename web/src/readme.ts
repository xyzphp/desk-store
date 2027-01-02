const heading = '## 开发信息';
/** 没有「开发信息」小节的应用（例如作者独立维护的），按标题分出写给开发者的小节。 */
const technical = /^(构建|开发|本地开发|build|develop)/i;

/** 把应用的 README 分成写给使用者的介绍和写给开发者的说明。 */
export function splitReadme(text: string): { intro: string; developer: string } {
  const intro: string[] = [];
  const developer: string[] = [];
  let target = intro;
  let fenced = false;
  let rest = false;
  for (const line of text.split('\n')) {
    if (line.startsWith('```')) fenced = !fenced;
    if (!fenced && !rest && line.startsWith('## ')) {
      if (line.trim() === heading) {
        rest = true;
        target = developer;
        continue;
      }
      target = technical.test(line.slice(3).trim()) ? developer : intro;
    }
    target.push(line);
  }
  return { intro: intro.join('\n').trim(), developer: developer.join('\n').trim() };
}

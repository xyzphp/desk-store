import { useEffect, useState } from 'react';
import { Tour, useMessages, type TourStep } from '@xyzos/desk-ui';
import { onHostEvent } from '../../shared/sdk/bridge';
import { articleMessages } from './locale';

function visible(selector: string): HTMLElement | null {
  return (
    [...document.querySelectorAll<HTMLElement>(selector)].find(
      (element) => element.getClientRects().length > 0 && !element.closest('[hidden], [inert]'),
    ) ?? null
  );
}

/** 系统「使用帮助」打开的分步引导。当前布局里看不到的目标略过，每次都从第一步开始。 */
export function ArticleGuide() {
  const t = useMessages(articleMessages).guide;
  const [steps, setSteps] = useState<TourStep[] | null>(null);

  useEffect(
    () =>
      onHostEvent('help:open', () => {
        const targets: [selector: string, title: string, description: string][] = [
          ['[data-ar-new]', t.createTitle, t.create],
          ['[data-ar-editor]', t.writeTitle, t.write],
          ['[data-ar-publish]', t.publishTitle, t.publish],
          ['[data-ar-site-open]', t.siteTitle, t.site],
          ['.ar-public-open-app-btn', t.publicTitle, t.public],
        ];
        setSteps([
          { id: 'intro', title: t.introTitle, description: t.intro },
          ...targets
            .filter(([selector]) => visible(selector))
            .map(([selector, title, description]) => ({
              id: selector,
              title,
              description,
              target: () => visible(selector),
            })),
        ]);
      }),
    [t],
  );

  if (!steps) return null;
  return <Tour open steps={steps} onClose={() => setSteps(null)} />;
}

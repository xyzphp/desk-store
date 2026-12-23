import { useEffect, useState } from 'react';
import { Tour, defineMessages, useMessages, type TourStep } from '@xyzos/desk-ui';
import { onHostEvent } from '../shared/sdk/bridge';
import { getAppPrefs, updateAppPrefs } from '../shared/sdk/platform';

/** 原系统气泡引导 app:bookmarks 的文案（目标系统 shell/locale guides.apps.bookmarks）。 */
const guideMessages = defineMessages(
  'zh-CN',
  {
    title: '收藏夹',
    body: '收藏常用网址并按目录整理，也可以开启桌面导航，从菜单栏快速访问。',
    areaTitle: '目录',
    area: '左侧切换和管理收藏目录，底部开关控制是否显示桌面导航。',
  },
  {
    'en-US': {
      title: 'Bookmarks',
      body: 'Save frequently used sites in folders, and turn on desktop navigation for quick access from the menu bar.',
      areaTitle: 'Folders',
      area: 'Switch and manage folders on the left. The switch at the bottom controls desktop navigation.',
    },
  },
);

/** 看过引导的记录存在 desktop.prefs（不透明源页面不能用 localStorage）。 */
const seenKey = 'guideSeen';
/** 与系统引导相同：打开后稍等布局稳定再显示。 */
const settleDelay = 900;
const sidebarTarget = 'bookmarks-sidebar';

function findTarget(): HTMLElement | null {
  const element = document.querySelector<HTMLElement>(`[data-guide="${sidebarTarget}"]`);
  return element && !element.closest('[hidden], [inert]') ? element : null;
}

/**
 * 收藏夹窗口的气泡引导：先居中介绍，再指向左侧目录（找不到目录时略过该步）。
 * 首次打开窗口时自动显示，关闭即记为看过；之后由系统的「使用帮助」重新打开。
 */
export function WindowGuide() {
  const t = useMessages(guideMessages);
  const [steps, setSteps] = useState<TourStep[] | null>(null);
  const [current, setCurrent] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let timer = 0;
    const show = () => {
      setCurrent(0);
      setSteps([
        { id: 'step-0', title: t.title, description: t.body },
        ...(findTarget()
          ? [
              {
                id: sidebarTarget,
                title: t.areaTitle,
                description: t.area,
                placement: 'right-start' as const,
                target: findTarget,
              },
            ]
          : []),
      ]);
    };
    const offHelp = onHostEvent('help:open', () => {
      window.clearTimeout(timer);
      show();
    });
    void getAppPrefs()
      .then((prefs) => {
        if (cancelled || prefs?.[seenKey] === true) return;
        timer = window.setTimeout(show, settleDelay);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      offHelp();
      window.clearTimeout(timer);
    };
  }, [t]);

  if (!steps) return null;
  return (
    <Tour
      open
      steps={steps}
      current={current}
      onCurrentChange={setCurrent}
      data-guide-id="app:favorites"
      onClose={() => {
        setSteps(null);
        void updateAppPrefs({ [seenKey]: true }).catch(() => undefined);
      }}
    />
  );
}

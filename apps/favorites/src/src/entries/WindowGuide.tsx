import { useEffect, useState } from 'react';
import { Tour, defineMessages, useMessages, type TourStep } from '@xyzos/desk-ui';
import { onHostEvent } from '../shared/sdk/bridge';
import { getAppPrefs, updateAppPrefs } from '../shared/sdk/platform';

/** 原系统气泡引导 app:bookmarks 的文案（目标系统 shell/locale guides.apps.bookmarks）。 */
const guideMessages = defineMessages(
  'zh-CN',
  {
    title: '收藏夹',
    body: '收藏常用网址并按目录整理，既可以开启菜单栏的桌面导航，也可以在桌面直接添加「收藏分组」与「书签快捷栏」小组件，随时点开或随手收藏。',
    areaTitle: '目录',
    area: '左侧切换和管理收藏目录，底部开关控制是否显示菜单栏桌面导航；小组件里新增的收藏也会实时同步到这里。',
  },
  {
    'en-US': {
      title: 'Bookmarks',
      body: 'Save frequently used sites in folders, turn on menu-bar desktop navigation, or pin "Bookmarks" and "Bookmark Bar" widgets directly on your desktop with quick-add.',
      areaTitle: 'Folders',
      area: 'Switch and manage folders on the left. The switch at the bottom controls menu-bar navigation, and links added from widgets sync here automatically.',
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

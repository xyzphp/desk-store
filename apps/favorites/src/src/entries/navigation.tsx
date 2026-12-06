import { useEffect, useState, type CSSProperties } from 'react';
import { Desktop, DesktopArea } from '@xyzos/desk-ui';
import { mount } from './shared';
import { BookmarkNavigation } from '../features/bookmarks/BookmarkNavigation';
import { defaultDesktopPreferences, readBookmarkNavigation, type DesktopPreferences } from '../host/desktopPreferences';
import { useHostAppearance } from '../platform/appearance';
import { useDesktopInsets, useMirroredWallpaper } from '../platform/desktopSurface';
import { getAppPrefs, openApp, updateAppPrefs } from '../shared/sdk/platform';
import { currentContext } from '../shared/sdk/bridge';
import './navigation.css';

type Favorites = DesktopPreferences['bookmarkNavigation'];

/** 桌面模式页：镜像壁纸铺满视口，导航放在宿主工作区矩形内，宿主卡片列、菜单栏与任务栏在本页面之上。 */
function NavigationSurface() {
  const appearance = useHostAppearance();
  const insets = useDesktopInsets();
  const wallpaper = useMirroredWallpaper();
  const [favorites, setFavorites] = useState<Favorites>(defaultDesktopPreferences.bookmarkNavigation);
  useEffect(() => {
    void getAppPrefs()
      .then((value) => setFavorites(readBookmarkNavigation(value?.bookmarkNavigation)))
      .catch(() => undefined);
  }, []);
  const area = insets.workarea;
  return (
    <Desktop
      className="desk-root"
      dockStyle={appearance.chrome}
      dockAlign={appearance.dockAlign}
      cardStyle={appearance.cardStyle as never}
      wallpaper={wallpaper?.name}
      wallpaperContrast="enhanced"
      wallpaperUrl={wallpaper?.imageUrl}
      wallpaperMedia={wallpaper?.media}
      wallpaperMotion={wallpaper?.motion ?? false}
      data-workspace-mode="navigation"
      data-wallpaper-mirror={wallpaper ? undefined : 'pending'}
      style={
        {
          '--desk-cards-width': `${insets.cards.width}px`,
          '--desk-cards-height': `${insets.cards.height}px`,
          '--ds-card-rail-height': `${insets.cards.railHeight}px`,
        } as CSSProperties
      }
    >
      <DesktopArea
        className="desk-workarea"
        data-workspace-mode="navigation"
        style={{ top: area.y, left: area.x, width: area.width, height: area.height, right: 'auto', bottom: 'auto' }}
      >
        <BookmarkNavigation
          hidden={false}
          favorites={favorites}
          onFavoritesChange={(patch) => {
            setFavorites((previous) => {
              const next = { ...previous, ...patch };
              void updateAppPrefs({ bookmarkNavigation: next }).catch(() => undefined);
              return next;
            });
          }}
          onManage={() => {
            const appId = (currentContext() as { appId?: unknown } | null)?.appId;
            if (typeof appId === 'string') void openApp(appId).catch(() => undefined);
          }}
        />
      </DesktopArea>
    </Desktop>
  );
}

mount(<NavigationSurface />);

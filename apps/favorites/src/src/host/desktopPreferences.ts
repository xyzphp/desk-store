/** 原桌面偏好中“导航常用收藏”一段；商店版保存在 desktop.prefs（随桌面外观同步）。 */
export interface DesktopPreferences {
  bookmarkNavigation: {
    favoritesDisplay: 'card' | 'icon' | 'title';
    favoritesIconSize: number;
    favoritesShowDomain: boolean;
    favoritesOrder: readonly number[];
  };
}

export const defaultDesktopPreferences: DesktopPreferences = {
  bookmarkNavigation: {
    favoritesDisplay: 'card',
    favoritesIconSize: 26,
    favoritesShowDomain: true,
    favoritesOrder: [],
  },
};

/** 与原 readBookmarkNavigation 相同的校验。 */
export function readBookmarkNavigation(input: unknown): DesktopPreferences['bookmarkNavigation'] {
  const value = (input && typeof input === 'object' ? input : {}) as Partial<DesktopPreferences['bookmarkNavigation']>;
  const ids = Array.isArray(value.favoritesOrder)
    ? [...new Set(value.favoritesOrder.filter((id): id is number => Number.isSafeInteger(id) && id > 0))].slice(0, 512)
    : [];
  const display = value.favoritesDisplay;
  return {
    favoritesDisplay: display === 'icon' || display === 'title' ? display : 'card',
    favoritesIconSize:
      Number.isInteger(value.favoritesIconSize) && value.favoritesIconSize! >= 16 && value.favoritesIconSize! <= 48
        ? value.favoritesIconSize!
        : 26,
    favoritesShowDomain: value.favoritesShowDomain !== false,
    favoritesOrder: ids,
  };
}

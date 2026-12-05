/**
 * 导入书签时识别浏览器书签栏 / 收藏栏根目录的关键词（中文与英文浏览器界面都可能出现）。
 * 这里匹配的是用户数据里的标题，不是界面文案，不随界面语言变化，也不要翻译。
 */
export const bookmarkToolbarPattern = /书签栏|收藏栏|bookmarks? bar|favorites? bar/i;

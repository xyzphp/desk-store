import { defineMessages } from '@xyzos/desk-ui';
import { currentMessages } from '../../../shared/i18n/current';
import { enUS } from './en-US';
import { zhCN } from './zh-CN';

export const bookmarksMessages = defineMessages('zh-CN', zhCN, { 'en-US': enUS });
export type BookmarkMessages = typeof zhCN;

/** 非 React 代码在产生文案的那一刻取当前语言的字典；不要缓存返回值。 */
export const bookmarksText = () => currentMessages(bookmarksMessages);

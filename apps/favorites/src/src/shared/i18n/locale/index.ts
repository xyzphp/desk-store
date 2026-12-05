import { defineMessages } from '@xyzos/desk-ui';
import { currentMessages } from '../current';
import { enUS } from './en-US';
import { zhCN } from './zh-CN';

export const commonMessages = defineMessages('zh-CN', zhCN, { 'en-US': enUS });
export type CommonMessages = typeof zhCN;

/** 非 React 代码在产生文案的那一刻取通用词；组件里用 useMessages(commonMessages)。 */
export const commonText = () => currentMessages(commonMessages);

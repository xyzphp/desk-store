// 商店所服务的桌面系统与源码仓库。自建商店时改这里，官网网址在 web/.env 中设置。

const systemSite: string = import.meta.env.VITE_SYSTEM_SITE ?? '';

export const systemName = 'XYZOS';
export const repositoryURL = 'https://github.com/xyzphp/desk-store';
export const componentsURL = 'https://xyzphp.github.io/desk-ui/';

/** 官网页面地址；没有设置官网时返回空字符串，对应入口不显示。 */
export function systemLink(path = '') {
  return systemSite ? new URL(path, systemSite).href : '';
}

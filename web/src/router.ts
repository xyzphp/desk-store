import { useEffect, useState } from 'react';

/** 应用列表的筛选条件。全部写进网址，返回、刷新和分享时保持原样。 */
export interface AppFilters {
  category?: string;
  query?: string;
  type?: string;
  sort?: 'name';
  /** 没有选过时按屏幕宽度决定。 */
  view?: 'grid' | 'list';
}

export type AppsRoute = { name: 'apps' } & AppFilters;

export type Route =
  | { name: 'home' }
  | AppsRoute
  | { name: 'app'; slug: string }
  | { name: 'docs'; section?: string; page?: string }
  | { name: 'missing' };

/** 解析 hash 路由：#/、#/apps?category=&q=&type=&sort=&view=、#/apps/<slug>、#/docs/<section>/<page>。 */
export function parseRoute(hash: string): Route {
  const [path = '', query = ''] = hash.replace(/^#/, '').split('?');
  const parts = path.split('/').filter(Boolean).map((part) => decodeURIComponent(part));
  if (parts.length === 0) return { name: 'home' };
  if (parts[0] === 'apps') {
    if (parts.length === 1) {
      const search = new URLSearchParams(query);
      const view = search.get('view');
      return {
        name: 'apps',
        category: search.get('category') ?? undefined,
        query: search.get('q') ?? undefined,
        type: search.get('type') ?? undefined,
        sort: search.get('sort') === 'name' ? 'name' : undefined,
        view: view === 'grid' || view === 'list' ? view : undefined,
      };
    }
    if (parts.length === 2) return { name: 'app', slug: parts[1]! };
  }
  if (parts[0] === 'docs' && parts.length <= 3) return { name: 'docs', section: parts[1], page: parts[2] };
  return { name: 'missing' };
}

export function href(route: Route): string {
  switch (route.name) {
    case 'home':
      return '#/';
    case 'apps': {
      const search = new URLSearchParams();
      if (route.category) search.set('category', route.category);
      if (route.query) search.set('q', route.query);
      if (route.type) search.set('type', route.type);
      if (route.sort) search.set('sort', route.sort);
      if (route.view) search.set('view', route.view);
      return search.size > 0 ? `#/apps?${search}` : '#/apps';
    }
    case 'app':
      return `#/apps/${encodeURIComponent(route.slug)}`;
    case 'docs':
      return ['#/docs', route.section, route.page].filter(Boolean).join('/');
    default:
      return '#/';
  }
}

/** 最近一次看的应用列表，详情页的「应用」回到那里。 */
let listed = '#/apps';

export const listHref = () => listed;

function readRoute(): Route {
  const route = parseRoute(window.location.hash);
  if (route.name === 'apps') listed = href(route);
  return route;
}

export function useRoute(): Route {
  const [route, setRoute] = useState(readRoute);
  useEffect(() => {
    const update = () => {
      setRoute(readRoute());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  return route;
}

export function navigate(route: Route) {
  window.location.hash = href(route);
}

/** 只改写当前网址，不新增历史记录，也不触发 hashchange。 */
export function rememberFilters(filters: AppFilters) {
  listed = href({ name: 'apps', ...filters });
  window.history.replaceState(window.history.state, '', listed);
}

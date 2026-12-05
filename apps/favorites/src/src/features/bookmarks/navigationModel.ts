import { readBookmarkView, type BookmarkEdit, type BookmarkNode } from './model';

export interface BookmarkNavigationView {
  folder: number;
  query: string;
  expanded: readonly number[];
  scroll: number;
  edit: BookmarkEdit | null;
}

export const emptyBookmarkNavigationView: BookmarkNavigationView = {
  folder: 0,
  query: '',
  expanded: [],
  scroll: 0,
  edit: null,
};

export function canMoveBookmarkLinkInto(origin: BookmarkNode['origin'], target: BookmarkNode | undefined) {
  return target?.kind === 'folder' && (target.origin === 'manual' || (origin === 'html' && target.origin === 'html'));
}

export function reorderBookmarkIDs(
  ordered: readonly number[],
  sourceId: number,
  targetId: number | undefined,
  position: 'before' | 'after' | 'end',
) {
  const ids = [...ordered];
  const sourceIndex = ids.indexOf(sourceId);
  if (sourceIndex < 0 || (targetId !== undefined && targetId === sourceId)) return ids;
  ids.splice(sourceIndex, 1);
  const targetIndex = targetId === undefined ? ids.length : ids.indexOf(targetId);
  if (targetIndex < 0) return [...ordered];
  ids.splice(targetIndex + (position === 'after' ? 1 : 0), 0, sourceId);
  return ids;
}

/** Restore only the visible navigation state for folders that still belong to this account. */
export function readBookmarkNavigationView(value: unknown, nodes: readonly BookmarkNode[]): BookmarkNavigationView {
  const input = value && typeof value === 'object' ? (value as Partial<BookmarkNavigationView>) : {};
  const folders = new Set(nodes.filter((node) => node.kind === 'folder').map((node) => node.id));
  const folder = Number.isSafeInteger(input.folder) && folders.has(input.folder!) ? input.folder! : 0;
  const expanded = Array.isArray(input.expanded)
    ? [...new Set(input.expanded.filter((id): id is number => Number.isSafeInteger(id) && folders.has(id)))].slice(
        0,
        128,
      )
    : [];
  return {
    folder,
    query: typeof input.query === 'string' ? input.query.slice(0, 200) : '',
    expanded,
    scroll: typeof input.scroll === 'number' && Number.isFinite(input.scroll) ? Math.max(0, input.scroll) : 0,
    edit: readBookmarkView({ edit: input.edit }, nodes).edit,
  };
}

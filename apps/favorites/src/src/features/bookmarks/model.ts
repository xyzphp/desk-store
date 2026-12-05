import type { TreeNode } from '@xyzos/desk-ui';
import { bookmarksText, type BookmarkMessages } from './locale';

export type BookmarkKind = 'folder' | 'link';
export type BookmarkOpenMode = 'tab' | 'current' | 'iframe';
export interface BookmarkNode {
  id: number;
  parentId: number;
  kind: BookmarkKind;
  title: string;
  url?: string;
  position: number;
  origin: 'manual' | 'html';
  desktopPinned: boolean;
  openMode?: BookmarkOpenMode;
  iconData?: string;
  displayMode?: 'card' | 'icon' | 'title';
  showDomain: boolean;
  iconSize: number;
}
export interface BookmarkLibrary {
  nodes: BookmarkNode[];
  desktopEnabled: boolean;
}
export interface BookmarkEdit {
  id: number;
  kind: BookmarkKind;
  name: string;
  url: string;
  openMode: BookmarkOpenMode;
  parent: number;
  icon: string;
  iconChanged: boolean;
  displayMode: 'card' | 'icon' | 'title';
  iconSize: number;
  showDomain: boolean;
}
export interface BookmarkView {
  folder: number;
  query: string;
  scroll: number;
  edit: BookmarkEdit | null;
}

export function safeBookmarkURL(value: string) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

const pngDataURL = /^data:image\/png;base64,([A-Za-z0-9+/]+=*)$/;
const iconPayloadLimit = Math.ceil((32 * 1024) / 3) * 4;

/** Keep the gateway's PNG data URL intact through editing, saving and display. */
export const bookmarkIcon = (value: unknown): string => {
  if (typeof value !== 'string') return '';
  const encoded = pngDataURL.exec(value)?.[1];
  return encoded && encoded.length <= iconPayloadLimit && /^[A-Za-z0-9+/]+=*$/.test(encoded)
    ? `data:image/png;base64,${encoded}`
    : '';
};
export const storedBookmarkIcon = (value: unknown) => bookmarkIcon(value);
export const displayBookmarkIcon = (value: unknown) => bookmarkIcon(value);
export const bookmarkPosition = (a: BookmarkNode, b: BookmarkNode) => a.position - b.position || a.id - b.id;
export const bookmarkOpenMode = (value: unknown): BookmarkOpenMode =>
  value === 'current' || value === 'iframe' ? value : 'tab';

export function bookmarkIndex(nodes: readonly BookmarkNode[]) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const children = new Map<number, BookmarkNode[]>();
  for (const node of nodes) {
    const siblings = children.get(node.parentId) ?? [];
    siblings.push(node);
    children.set(node.parentId, siblings);
  }
  for (const siblings of children.values()) siblings.sort(bookmarkPosition);
  return { byId, children };
}

export function bookmarkPath(node: BookmarkNode, byId: ReadonlyMap<number, BookmarkNode>) {
  const parts: BookmarkNode[] = [node];
  const seen = new Set([node.id]);
  let parent = byId.get(node.parentId);
  while (parent && !seen.has(parent.id) && parts.length < 32) {
    seen.add(parent.id);
    parts.unshift(parent);
    parent = byId.get(parent.parentId);
  }
  return parts;
}

export function bookmarkTree(nodes: readonly BookmarkNode[], t: BookmarkMessages = bookmarksText()): TreeNode[] {
  // 侧栏目录树沿原站只列文件夹，链接在右侧内容区展示。
  const { children } = bookmarkIndex(nodes.filter((node) => node.kind === 'folder'));
  const visit = (parent: number, seen: ReadonlySet<number>): TreeNode[] =>
    (children.get(parent) ?? [])
      .filter((node) => !seen.has(node.id))
      .map((node) => ({
        id: String(node.id),
        label: node.title,
        icon: 'folder',
        children: seen.size < 32 ? visit(node.id, new Set([...seen, node.id])) : [],
      }));
  return [{ id: '0', label: t.allBookmarks, icon: 'bookmark', children: visit(0, new Set([0])) }];
}

export function createBookmarkEdit(kind: BookmarkKind, folder: number, node?: BookmarkNode): BookmarkEdit {
  const displayMode = node?.displayMode === 'icon' || node?.displayMode === 'title' ? node.displayMode : 'card';
  const iconSize = node?.iconSize;
  return {
    id: node?.id ?? 0,
    kind,
    name: node?.title ?? '',
    url: node?.url ?? '',
    openMode: bookmarkOpenMode(node?.openMode),
    parent: node?.parentId ?? folder,
    icon: '',
    iconChanged: false,
    displayMode,
    iconSize:
      Number.isInteger(iconSize) && iconSize! >= 16 && iconSize! <= 48 ? iconSize! : displayMode === 'icon' ? 44 : 26,
    showDomain: node?.showDomain !== false,
  };
}

/** Restore only the original explicitly declared fields, retaining signed HTML/manual node identifiers. */
export function readBookmarkView(value: unknown, nodes: readonly BookmarkNode[]): BookmarkView {
  const input = value && typeof value === 'object' ? (value as Partial<BookmarkView>) : {};
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const folder = Number.isSafeInteger(input.folder) && byId.get(input.folder!)?.kind === 'folder' ? input.folder! : 0;
  let edit: BookmarkEdit | null = null;
  const candidate = input.edit;
  if (candidate && (candidate.kind === 'folder' || candidate.kind === 'link') && Number.isSafeInteger(candidate.id)) {
    const node = byId.get(candidate.id);
    if (!candidate.id || node?.kind === candidate.kind) {
      const parent = byId.get(candidate.parent);
      edit = {
        ...createBookmarkEdit(candidate.kind, 0, node),
        name: typeof candidate.name === 'string' ? candidate.name.slice(0, 200) : '',
        url: typeof candidate.url === 'string' ? candidate.url.slice(0, 2048) : '',
        openMode: bookmarkOpenMode(candidate.openMode),
        parent: node?.parentId ?? (parent?.kind === 'folder' ? parent.id : 0),
        icon: bookmarkIcon(candidate.icon),
        iconChanged: candidate.iconChanged === true,
        displayMode:
          candidate.displayMode === 'icon' || candidate.displayMode === 'title' ? candidate.displayMode : 'card',
        iconSize:
          Number.isInteger(candidate.iconSize) && candidate.iconSize! >= 16 && candidate.iconSize! <= 48
            ? candidate.iconSize!
            : candidate.displayMode === 'icon'
              ? 44
              : 26,
        showDomain: candidate.showDomain !== false,
      };
    }
  }
  return {
    folder,
    edit,
    query: typeof input.query === 'string' ? input.query.slice(0, 200) : '',
    scroll: typeof input.scroll === 'number' && Number.isFinite(input.scroll) ? Math.max(0, input.scroll) : 0,
  };
}

export function bookmarkEditBody(
  edit: BookmarkEdit,
  nodes: readonly BookmarkNode[],
  t: BookmarkMessages = bookmarksText(),
) {
  const node = nodes.find((item) => item.id === edit.id);
  if (edit.id && node?.kind !== edit.kind) throw new Error(t.model.nodeMissing);
  const title = edit.name.trim();
  if (!title || [...title].length > 200) throw new Error(t.model.nameLength);
  const body: Record<string, unknown> = { title };
  if (!edit.id) {
    const parent = nodes.find((item) => item.id === edit.parent);
    if (edit.parent && (parent?.kind !== 'folder' || (edit.kind === 'folder' && parent.origin !== 'manual')))
      throw new Error(t.model.invalidParent);
    Object.assign(body, { kind: edit.kind, parentId: edit.parent });
  }
  if (edit.kind === 'folder') {
    if (!Number.isInteger(edit.iconSize) || edit.iconSize < 16 || edit.iconSize > 48)
      throw new Error(t.model.iconSizeRange);
    Object.assign(body, {
      displayMode: edit.displayMode,
      iconSize: edit.iconSize,
      showDomain: edit.showDomain,
    });
  }
  if (edit.kind === 'link') {
    const url = safeBookmarkURL(edit.url.trim());
    if (!url || url.length > 2048) throw new Error(t.model.invalidUrl);
    Object.assign(body, { url, openMode: edit.openMode });
    if (edit.iconChanged) body.iconData = storedBookmarkIcon(edit.icon);
    else if (node && node.url !== url) body.iconData = '';
  }
  return body;
}

const escapeHTML = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[character]!,
  );

/** Original Netscape export includes all nodes, independent of the current search/folder. */
export function bookmarkHTML(nodes: readonly BookmarkNode[], siteName: string, t: BookmarkMessages = bookmarksText()) {
  const { children } = bookmarkIndex(nodes);
  const render = (parent: number, seen: ReadonlySet<number>): string =>
    (children.get(parent) ?? [])
      .filter((node) => !seen.has(node.id))
      .map((node) => {
        if (node.kind === 'folder') {
          const nested = seen.size < 32 ? render(node.id, new Set([...seen, node.id])) : '';
          return `<DT><H3>${escapeHTML(node.title)}</H3>\n<DL><p>\n${nested}\n</DL><p>`;
        }
        const url = safeBookmarkURL(node.url ?? '');
        return url ? `<DT><A HREF="${escapeHTML(url)}">${escapeHTML(node.title)}</A>` : '';
      })
      .join('\n');
  const title = escapeHTML(`${siteName} ${t.model.exportSuffix}`);
  return (
    `<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n` +
    `<TITLE>${title}</TITLE>\n<H1>${title}</H1>\n<DL><p>\n${render(0, new Set([0]))}\n</DL><p>\n`
  );
}

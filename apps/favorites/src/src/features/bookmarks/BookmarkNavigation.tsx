import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import type { DragEvent as ReactDragEvent, MouseEvent as ReactMouseEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  Button,
  Checkbox,
  ContextMenu,
  ContextMenuDivider,
  ContextMenuItem,
  EmptyState,
  Icon,
  IconButton,
  Range,
  Popover,
  PopoverTitle,
  SearchField,
  SegmentedControl,
  setDragGhostImage,
  SortableList,
  type SortableListItem,
  useDesktop,
  useGlassRefractionWithin,
  useMessages,
} from '@xyzos/desk-ui';
import { bookmarksMessages, bookmarksText, type BookmarkMessages } from './locale';
import { useHost } from '../../host/HostProvider';
import type { DesktopPreferences } from '../../host/desktopPreferences';
import { commonMessages, commonText } from '../../shared/i18n/locale';
import { useDialogs } from '../../shared/hooks/useDialogs';
import { useWorkspaceState } from '../../shared/hooks/useWorkspaceState';
import { BookmarkEmbed } from './BookmarkEmbed';
import { BookmarkEditor } from './BookmarkEditor';
import { BookmarkIcon } from './BookmarkIcon';
import { useBookmarkLibrary } from './useBookmarkLibrary';
import { useBookmarkTask } from './useBookmarkTask';
import {
  bookmarkEditBody,
  bookmarkIndex,
  bookmarkPath,
  bookmarkPosition,
  createBookmarkEdit,
  safeBookmarkURL,
  type BookmarkEdit,
  type BookmarkKind,
  type BookmarkNode,
} from './model';
import {
  emptyBookmarkNavigationView,
  canMoveBookmarkLinkInto,
  readBookmarkNavigationView,
  reorderBookmarkIDs,
  type BookmarkNavigationView,
} from './navigationModel';
import './bookmarks.css';
import './navigation.css';

type FavoritePreferences = DesktopPreferences['bookmarkNavigation'];
type DisplayMode = FavoritePreferences['favoritesDisplay'];
type NavigationMenu = { x: number; y: number; kind: 'folder' | 'link' | 'favorite'; id: number };
type NavigationDrag = {
  kind: 'folder' | 'link' | 'favorite';
  id: number;
  parentId: number;
  origin?: BookmarkNode['origin'];
};
type DropHint = {
  kind: NavigationDrag['kind'];
  id?: number;
  parentId: number;
  position: 'before' | 'after' | 'end' | 'into';
};

const favoriteDisplayOptions = (t: BookmarkMessages['navigation']) =>
  [
    { value: 'card', label: t.displayCard },
    { value: 'icon', label: t.displayIcon },
    { value: 'title', label: t.displayTitleMode },
  ] satisfies { value: DisplayMode; label: string }[];

function validDisplayMode(value: unknown): DisplayMode {
  return value === 'icon' || value === 'title' ? value : 'card';
}

function displayFor(folder?: BookmarkNode): { mode: DisplayMode; iconSize: number; showDomain: boolean } {
  const mode = validDisplayMode(folder?.displayMode);
  const size = folder?.iconSize ?? (mode === 'icon' ? 44 : 26);
  return {
    mode,
    iconSize: Number.isInteger(size) && size >= 16 && size <= 48 ? size : mode === 'icon' ? 44 : 26,
    showDomain: folder?.showDomain !== false,
  };
}

export function BookmarkNavigation({
  hidden,
  favorites,
  onFavoritesChange,
  onManage,
}: {
  hidden: boolean;
  favorites: FavoritePreferences;
  onFavoritesChange(value: Partial<FavoritePreferences>): void;
  onManage(): void;
}) {
  const host = useHost();
  const common = useMessages(commonMessages);
  const t = useMessages(bookmarksMessages);
  const library = useBookmarkLibrary();
  const task = useBookmarkTask();
  const dialogs = useDialogs(library.active);
  const [view, setView] = useState<BookmarkNavigationView>(emptyBookmarkNavigationView);
  const [embedded, setEmbedded] = useState<BookmarkNode>();
  const [menu, setMenu] = useState<NavigationMenu | null>(null);
  const [dropHint, setDropHint] = useState<DropHint | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const navigation = useRef<HTMLElement>(null);
  // 与桌面小组件同一套折射：浏览器不支持或壁纸在动时由组件库改用侧壁明暗。旧版系统没有 glassLens，保持普通玻璃。
  const { glassLens = false } = useDesktop() as { glassLens?: boolean };
  const lens = { enabled: glassLens, attached: false, dispersion: 0, highlight: 0 };
  useGlassRefractionWithin(navigation, '.ds-glass-surface[data-liquid-panel]', lens);
  const content = useRef<HTMLDivElement>(null);
  const settings = useRef<HTMLButtonElement>(null);
  const touched = useRef(false);
  const scrollPending = useRef<number | null>(null);
  const dragged = useRef<NavigationDrag | null>(null);
  const suppressFolderClick = useRef<number | null>(null);
  const version = useRef(0);
  const lastDialogError = useRef('');
  const nodes = useMemo(() => library.data?.nodes ?? [], [library.data?.nodes]);
  const index = useMemo(() => bookmarkIndex(nodes), [nodes]);
  const selectedFolder = index.byId.get(view.folder)?.kind === 'folder' ? view.folder : 0;
  const needle = view.query.trim().toLocaleLowerCase();
  const navigationError =
    task.error || (library.error instanceof Error ? library.error.message : library.error ? String(library.error) : '');
  useEffect(() => {
    if (hidden || view.edit || !library.active || !navigationError) {
      lastDialogError.current = '';
      return;
    }
    if (lastDialogError.current === navigationError) return;
    lastDialogError.current = navigationError;
    void dialogs.alert({ title: common.failed, message: navigationError }).catch(() => undefined);
  }, [common.failed, dialogs, hidden, library.active, navigationError, view.edit]);
  const changed = useWorkspaceState('bookmark-navigation', {
    capture: () =>
      library.active && library.data?.desktopEnabled
        ? { ...view, scroll: content.current?.scrollTop ?? view.scroll }
        : undefined,
    restore: async (value) => {
      const current = version.current;
      const data = await library.refresh();
      if (touched.current || version.current !== current) return;
      const restored = readBookmarkNavigationView(value, data.nodes);
      scrollPending.current = restored.scroll;
      setView(restored);
    },
    blocked: () => task.busy,
  });
  useLayoutEffect(() => {
    if (scrollPending.current === null || !content.current) return;
    content.current.scrollTop = scrollPending.current;
    scrollPending.current = null;
  }, [view]);
  useEffect(() => changed(), [changed, view]);
  useEffect(() => {
    if (library.active) return;
    touched.current = false;
    version.current++;
    setView(emptyBookmarkNavigationView);
    setEmbedded(undefined);
    setMenu(null);
    setDropHint(null);
    setSettingsOpen(false);
  }, [library.active]);
  useEffect(() => {
    if (hidden) setMenu(null);
  }, [hidden]);

  const favoritesList = useMemo(() => {
    const pinned = nodes.filter(
      (node) => node.kind === 'link' && node.desktopPinned && !!safeBookmarkURL(node.url ?? ''),
    );
    const rank = new Map(favorites.favoritesOrder.map((id, position) => [id, position]));
    return pinned.sort(
      (left, right) =>
        (rank.get(left.id) ?? Number.MAX_SAFE_INTEGER) - (rank.get(right.id) ?? Number.MAX_SAFE_INTEGER) ||
        bookmarkPosition(left, right),
    );
  }, [favorites.favoritesOrder, nodes]);

  function edit(patch: Partial<BookmarkNavigationView>) {
    touched.current = true;
    version.current++;
    setView((previous) => ({ ...previous, ...patch }));
  }

  function showMenu(kind: NavigationMenu['kind'], id: number, x: number, y: number) {
    setMenu({ kind, id, x, y });
  }

  function showContextMenu(event: ReactMouseEvent<HTMLElement>, kind: NavigationMenu['kind'], id: number) {
    event.preventDefault();
    event.stopPropagation();
    showMenu(kind, id, event.clientX, event.clientY);
  }

  function showAnchoredMenu(event: ReactMouseEvent<HTMLElement>, kind: NavigationMenu['kind'], id: number) {
    event.preventDefault();
    event.stopPropagation();
    if (menu?.kind === kind && menu.id === id) {
      setMenu(null);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    showMenu(kind, id, rect.right, rect.bottom);
  }

  function openEditor(kind: BookmarkKind, node?: BookmarkNode, parent = selectedFolder) {
    if (task.busy) return;
    const validParent = kind === 'folder' && index.byId.get(parent)?.origin !== 'manual' ? 0 : parent;
    task.clearError();
    setMenu(null);
    edit({ edit: createBookmarkEdit(kind, validParent, node) });
  }

  function patchEditor(patch: Partial<BookmarkEdit>) {
    if (view.edit) edit({ edit: { ...view.edit, ...patch } });
  }

  function closeEditor() {
    if (task.busy) return;
    task.clearError();
    edit({ edit: null });
  }

  function openLink(node: BookmarkNode) {
    const href = safeBookmarkURL(node.url ?? '');
    if (!href) return;
    if (node.openMode === 'iframe') setEmbedded(node);
    else if (node.openMode === 'current') window.location.assign(href);
    else window.open(href, '_blank', 'noopener,noreferrer');
  }

  function saveEditor() {
    const draft = view.edit;
    if (!draft || task.busy || !library.available()) return;
    void task.run(async (signal, current) => {
      const body = bookmarkEditBody(draft, nodes);
      const moveAfterCreate = draft.kind === 'link' && !draft.id && draft.parent > 0;
      const result = await host.request<{ node?: BookmarkNode }>(
        draft.id ? `bookmarks/nodes/${draft.id}` : 'bookmarks/nodes',
        {
          method: draft.id ? 'PUT' : 'POST',
          body: moveAfterCreate ? { ...body, parentId: 0 } : body,
          signal,
          fallbackError: bookmarksText().saveFailed,
        },
      );
      if (!current()) return;
      const saved = result.node;
      if (!saved || !Number.isSafeInteger(saved.id) || !saved.id) throw new Error(bookmarksText().saveResponseInvalid);
      library.acceptNode(saved);
      if (!draft.id) edit({ edit: { ...draft, id: saved.id } });
      let committed = saved;
      if (draft.kind === 'link' && saved.parentId !== draft.parent) {
        const moved = await host.request<{ node?: BookmarkNode }>('bookmarks/move', {
          method: 'PUT',
          body: { id: saved.id, parentId: draft.parent },
          signal,
          fallbackError: bookmarksText().moveAfterSaveFailed,
        });
        if (!current()) return;
        if (moved.node) {
          committed = moved.node;
          library.acceptNode(moved.node);
        }
      }
      edit({
        edit: null,
        folder: committed.kind === 'folder' ? committed.id : committed.parentId,
        query: '',
        ...(committed.kind === 'folder' ? { expanded: [...new Set([...view.expanded, committed.parentId])] } : {}),
      });
      await library.refresh();
    });
  }

  async function deleteNode(node: BookmarkNode) {
    const contents: BookmarkNode[] = [];
    const seen = new Set<number>([node.id]);
    const visit = (parentId: number) => {
      for (const child of index.children.get(parentId) ?? []) {
        if (seen.has(child.id)) continue;
        seen.add(child.id);
        contents.push(child);
        if (child.kind === 'folder') visit(child.id);
      }
    };
    if (node.kind === 'folder') visit(node.id);
    const preserved =
      node.kind === 'folder' && node.origin === 'html'
        ? contents.filter((item) => item.kind === 'link' && item.origin === 'manual')
        : [];
    const removed = contents.filter((item) => !preserved.includes(item));
    const removedFolders = removed.filter((item) => item.kind === 'folder').length;
    const removedLinks = removed.filter((item) => item.kind === 'link').length;
    const menuText = bookmarksText().navigation;
    const message =
      node.kind === 'link'
        ? menuText.deleteLinkMessage(node.title)
        : node.origin === 'html'
          ? menuText.deleteImportedFolder(node.title, removedFolders, removedLinks, preserved.length)
          : removed.length
            ? menuText.deleteFolderContents(node.title, removedFolders, removedLinks)
            : menuText.folderEmptyMessage;
    const accepted = await dialogs.confirm({
      title: node.kind === 'folder' ? menuText.deleteGroupTitle : menuText.deleteLinkTitle,
      message,
      confirmLabel: commonText().delete,
      danger: true,
      defaultCancel: true,
    });
    if (!accepted || !library.available()) return;
    setMenu(null);
    void task.run(async (signal, current) => {
      await host.request(`bookmarks/nodes/${node.id}`, {
        method: 'DELETE',
        signal,
        fallbackError: menuText.deleteFailed,
      });
      if (!current()) return;
      const selected = index.byId.get(selectedFolder);
      const selectedInside =
        node.kind === 'folder' &&
        selected?.kind === 'folder' &&
        bookmarkPath(selected, index.byId).some((item) => item.id === node.id);
      if (selectedInside) edit({ folder: 0, query: '', edit: null });
      await library.refresh();
    });
  }

  function folderName(id: number) {
    const folder = index.byId.get(id);
    return folder?.kind === 'folder'
      ? bookmarkPath(folder, index.byId)
          .map((item) => item.title)
          .join(' / ')
      : t.allFavorites;
  }

  function matches(node: BookmarkNode, parentId: number) {
    if (!needle) return true;
    const href = safeBookmarkURL(node.url ?? '');
    const domain = href ? new URL(href).hostname : '';
    return `${node.title} ${node.url ?? ''} ${domain} ${folderName(parentId)}`.toLocaleLowerCase().includes(needle);
  }

  function togglePinned(node: BookmarkNode) {
    const url = safeBookmarkURL(node.url ?? '');
    if (!url || !library.available()) return;
    void task.run(async (signal, current) => {
      await host.request(`bookmarks/nodes/${node.id}`, {
        method: 'PUT',
        body: { title: node.title, url, desktopPinned: !node.desktopPinned },
        signal,
        fallbackError: bookmarksText().navigation.updateFavoritesFailed,
      });
      if (current()) await library.refresh();
    });
  }

  function reorderFavorites(ids: readonly string[]) {
    onFavoritesChange({ favoritesOrder: ids.map(Number) });
  }

  function reorderLinks(parentId: number, ids: readonly string[]) {
    if (!library.available() || needle) return;
    void task.run(async (signal, current) => {
      await host.request('bookmarks/reorder', {
        method: 'PUT',
        body: { parentId, ids: ids.map(Number), kind: 'link' },
        signal,
        fallbackError: bookmarksText().navigation.reorderLinksFailed,
      });
      if (current()) await library.refresh();
    });
  }

  function reorderNodes(parentId: number, ids: readonly number[], kind: BookmarkKind) {
    if (!library.available() || needle) return;
    void task.run(async (signal, current) => {
      await host.request('bookmarks/reorder', {
        method: 'PUT',
        body: { parentId, ids, kind },
        signal,
        fallbackError: bookmarksText().navigation[kind === 'folder' ? 'reorderFoldersFailed' : 'reorderLinksFailed'],
      });
      if (current()) await library.refresh();
    });
  }

  function moveLink(node: BookmarkNode, parentId: number) {
    if (!library.available() || node.kind !== 'link') return;
    const target = index.byId.get(parentId);
    if (!canMoveBookmarkLinkInto(node.origin, target)) return;
    void task.run(async (signal, current) => {
      await host.request('bookmarks/move', {
        method: 'PUT',
        body: { id: node.id, parentId },
        signal,
        fallbackError: bookmarksText().navigation.moveFailed,
      });
      if (current()) await library.refresh();
    });
  }

  function reorderSibling(node: BookmarkNode, offset: number) {
    const siblings = (index.children.get(node.parentId) ?? []).filter((item) => item.kind === node.kind);
    const from = siblings.findIndex((item) => item.id === node.id);
    const to = Math.max(0, Math.min(siblings.length - 1, from + offset));
    if (from < 0 || to === from || !siblings[from] || !siblings[to]) return;
    [siblings[from], siblings[to]] = [siblings[to], siblings[from]];
    reorderNodes(
      node.parentId,
      siblings.map((item) => item.id),
      node.kind,
    );
  }

  function reorderFavorite(nodeId: number, offset: number) {
    const ids = favoritesList.map((node) => node.id);
    const from = ids.indexOf(nodeId);
    const to = Math.max(0, Math.min(ids.length - 1, from + offset));
    if (from < 0 || to === from || ids[from] === undefined || ids[to] === undefined) return;
    [ids[from], ids[to]] = [ids[to], ids[from]];
    reorderFavorites(ids.map(String));
  }

  async function runMenuAction(action: string) {
    if (!menu) return;
    const { id } = menu;
    const node = index.byId.get(id);
    setMenu(null);
    if (action === 'new-folder') openEditor('folder', undefined, 0);
    else if (action === 'new-subfolder' && node?.kind === 'folder') openEditor('folder', undefined, node.id);
    else if (action === 'new-link') openEditor('link', undefined, id);
    else if ((action === 'edit-folder' || action === 'edit-link') && node) openEditor(node.kind, node);
    else if ((action === 'delete-folder' || action === 'delete-link') && node) await deleteNode(node);
    else if (action === 'open-link' && node?.kind === 'link') openLink(node);
    else if (action === 'toggle-pin' && node?.kind === 'link') togglePinned(node);
    else if (action === 'move-up' && node) reorderSibling(node, -1);
    else if (action === 'move-down' && node) reorderSibling(node, 1);
    else if (action === 'favorite-up') reorderFavorite(id, -1);
    else if (action === 'favorite-down') reorderFavorite(id, 1);
  }

  function linkRow(node: BookmarkNode, mode: DisplayMode, iconSize: number, showDomain: boolean, favorite = false) {
    const href = safeBookmarkURL(node.url ?? '');
    if (!href) return null;
    const domain = new URL(href).hostname;
    const openMode = node.openMode === 'current' || node.openMode === 'iframe' ? node.openMode : 'tab';
    const icon = mode === 'title' ? null : <BookmarkIcon node={node} />;
    const className = [
      'desk-navigation-link',
      node.desktopPinned && 'has-pinned',
      mode === 'icon' && 'is-icon-mode',
      mode === 'title' && 'is-title-mode',
      dropHint?.kind === (favorite ? 'favorite' : 'link') && dropHint.id === node.id && `is-drop-${dropHint.position}`,
    ]
      .filter((value): value is string => typeof value === 'string')
      .join(' ');
    return (
      <div
        data-navigation-link-entry={!favorite ? node.id : undefined}
        data-navigation-link-parent={!favorite ? node.parentId : undefined}
        data-navigation-favorite-entry={favorite ? node.id : undefined}
        className={className}
        draggable={!task.busy && !needle}
        style={{ '--desk-navigation-icon-size': `${iconSize}px` } as CSSProperties}
        onContextMenu={(event) => showContextMenu(event, favorite ? 'favorite' : 'link', node.id)}
        onKeyDown={(event) => {
          if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
          event.preventDefault();
          const rect = event.currentTarget.getBoundingClientRect();
          showMenu(favorite ? 'favorite' : 'link', node.id, rect.left + 16, rect.bottom + 6);
        }}
      >
        <a
          href={href}
          className="desk-navigation-link-anchor"
          draggable={!task.busy && !needle}
          target={openMode === 'current' ? '_self' : '_blank'}
          rel="noopener noreferrer"
          title={`${node.title} · ${domain}`}
          onClick={(event) => {
            if (openMode === 'iframe') {
              event.preventDefault();
              setEmbedded(node);
            }
          }}
        >
          {icon}
          <span className="desk-navigation-link-copy">
            <strong>{node.title}</strong>
            {mode === 'card' && showDomain && <span>{domain}</span>}
          </span>
          {mode === 'card' && <Icon name={openMode === 'iframe' ? 'panels-top-left' : 'external-link'} />}
        </a>
        <span className="desk-navigation-link-actions">
          <IconButton
            variant="quiet"
            icon="pin"
            label={node.desktopPinned ? t.navigation.pinOffWith(node.title) : t.navigation.pinOnWith(node.title)}
            aria-pressed={node.desktopPinned}
            disabled={task.busy}
            onClick={() => togglePinned(node)}
          />
        </span>
      </div>
    );
  }

  function linkList(parentId: number, folder?: BookmarkNode) {
    const display = displayFor(folder);
    const links = (index.children.get(parentId) ?? []).filter(
      (node) => node.kind === 'link' && !!safeBookmarkURL(node.url ?? '') && matches(node, parentId),
    );
    if (!links.length && (needle || !folder)) return null;
    const items: readonly SortableListItem[] = links.map((node) => ({ id: String(node.id), label: node.title }));
    const byId = new Map(links.map((node) => [String(node.id), node]));
    const className =
      `desk-navigation-links is-${display.mode}-mode` +
      (dropHint?.kind === 'link' && dropHint.parentId === parentId && dropHint.position === 'into'
        ? ' is-drop-target'
        : '');
    return (
      <SortableList
        label={t.navigation.listIn(folderName(parentId))}
        className={className}
        data-navigation-link-list={parentId}
        dragMode="row"
        orientation="horizontal"
        showMoveButtons={false}
        readOnly={!!needle}
        disabled={task.busy}
        items={items}
        renderItem={(item) => linkRow(byId.get(item.id)!, display.mode, display.iconSize, display.showDomain)}
        onOrderChange={(ids) => reorderLinks(parentId, ids)}
        trailing={
          folder && !needle ? (
            <Button
              className="desk-navigation-add-link"
              variant="quiet"
              icon="plus"
              disabled={task.busy}
              onClick={() => openEditor('link', undefined, parentId)}
            >
              {t.addLink}
            </Button>
          ) : undefined
        }
      />
    );
  }

  function group(id: number, depth = 0, seen = new Set<number>()): ReactNode {
    if (depth > 32 || seen.has(id)) return null;
    const folder = index.byId.get(id);
    const nextSeen = new Set(seen).add(id);
    const children = (index.children.get(id) ?? []).filter((node) => node.kind === 'folder');
    const visibleChildren = children
      .map((child) => group(child.id, depth + 1, nextSeen))
      .filter((child) => child != null);
    const links = linkList(id, folder?.kind === 'folder' ? folder : undefined);
    if (!links && visibleChildren.length === 0) return null;
    const section = (
      <section
        key={id}
        data-navigation-group-parent={id}
        data-navigation-group-entry={folder?.kind === 'folder' ? folder.id : undefined}
        data-navigation-folder-parent={folder?.kind === 'folder' ? folder.parentId : undefined}
        className={[
          'desk-navigation-group ds-glass-surface',
          depth > 0 && !!folder?.parentId && 'is-nested ds-glass-surface--inset',
          dropHint?.kind === 'folder' && dropHint.id === folder?.id && `is-drop-${dropHint.position}`,
        ]
          .filter(Boolean)
          .join(' ')}
        data-liquid-panel={depth > 0 && !!folder?.parentId ? undefined : true}
        data-depth={Math.min(depth, 10)}
      >
        <header className="desk-navigation-group-heading">
          <h2
            draggable={folder?.kind === 'folder' && !needle}
            data-navigation-drag-group={folder?.kind === 'folder' ? folder.id : undefined}
          >
            {folderName(id)}
          </h2>
          {folder?.kind === 'folder' && (
            <IconButton
              variant="quiet"
              icon="ellipsis"
              label={t.navigation.groupActions(folder.title)}
              aria-haspopup="menu"
              aria-expanded={menu?.kind === 'folder' && menu.id === folder.id}
              onClick={(event) => showAnchoredMenu(event, 'folder', folder.id)}
            />
          )}
        </header>
        {links}
        {id !== 0 && visibleChildren.length > 0 && <div className="desk-navigation-groups">{visibleChildren}</div>}
      </section>
    );
    return id === 0 ? (
      <Fragment key={id}>
        {links && section}
        {visibleChildren}
      </Fragment>
    ) : (
      section
    );
  }

  function folderTree(parentId: number, depth: number, seen = new Set<number>()): ReactNode {
    if (depth > 32 || seen.has(parentId)) return null;
    const nextSeen = new Set(seen).add(parentId);
    return (index.children.get(parentId) ?? [])
      .filter((node) => node.kind === 'folder')
      .map((folder) => {
        const nested = (index.children.get(folder.id) ?? []).some((node) => node.kind === 'folder');
        const isExpanded = view.expanded.includes(folder.id) || !!needle;
        return (
          <div
            key={folder.id}
            className={`desk-navigation-tree-folder${dropHint?.kind === 'folder' && dropHint.id === folder.id ? ` is-drop-${dropHint.position}` : ''}`}
            data-navigation-folder-entry={folder.id}
            data-navigation-folder-parent={folder.parentId}
          >
            <div
              className={`desk-navigation-tree-entry${selectedFolder === folder.id ? ' is-selected' : ''}`}
              style={{ '--desk-navigation-depth': `${depth}` } as CSSProperties}
            >
              <button
                type="button"
                className="desk-navigation-tree-toggle"
                aria-label={
                  isExpanded ? t.navigation.collapseFolder(folder.title) : t.navigation.expandFolder(folder.title)
                }
                aria-expanded={isExpanded}
                disabled={!nested}
                onClick={() =>
                  edit({
                    expanded: isExpanded
                      ? view.expanded.filter((id) => id !== folder.id)
                      : [...view.expanded, folder.id],
                  })
                }
              >
                {nested && <Icon name={isExpanded ? 'chevron-down' : 'chevron-right'} />}
              </button>
              <button
                type="button"
                className={`desk-navigation-tree-select${selectedFolder === folder.id ? ' is-selected' : ''}`}
                aria-current={selectedFolder === folder.id ? 'page' : undefined}
                draggable={!needle}
                onClick={() => selectFolder(folder.id)}
                onContextMenu={(event) => showContextMenu(event, 'folder', folder.id)}
              >
                <span>{folder.title}</span>
              </button>
              <IconButton
                variant="quiet"
                className="desk-navigation-tree-menu"
                icon="ellipsis"
                label={t.navigation.groupActions(folder.title)}
                aria-haspopup="menu"
                aria-expanded={menu?.kind === 'folder' && menu.id === folder.id}
                onClick={(event) => showAnchoredMenu(event, 'folder', folder.id)}
              />
            </div>
            {nested && isExpanded && (
              <div className="desk-navigation-tree-branch">{folderTree(folder.id, depth + 1, nextSeen)}</div>
            )}
          </div>
        );
      });
  }

  function startDrag(event: ReactDragEvent<HTMLElement>) {
    if (!(event.target instanceof Element)) return;
    const target = event.target;
    const favorite = target.closest<HTMLElement>('[data-navigation-favorite-entry]');
    const link = target.closest<HTMLElement>('[data-navigation-link-entry]');
    const folder = target.closest<HTMLElement>('[data-navigation-drag-group], [data-navigation-folder-entry]');
    if (task.busy || needle) {
      if (favorite || link || folder) event.preventDefault();
      return;
    }
    let source: NavigationDrag | null = null;
    if (favorite) {
      source = { kind: 'favorite', id: Number(favorite.dataset.navigationFavoriteEntry), parentId: -1 };
    } else if (link) {
      const node = index.byId.get(Number(link.dataset.navigationLinkEntry));
      if (node?.kind === 'link') source = { kind: 'link', id: node.id, parentId: node.parentId, origin: node.origin };
    } else if (folder) {
      const entry = folder.closest<HTMLElement>('[data-navigation-folder-entry], [data-navigation-group-entry]');
      const id = Number(entry?.dataset.navigationFolderEntry ?? entry?.dataset.navigationGroupEntry);
      const node = index.byId.get(id);
      if (node?.kind === 'folder') source = { kind: 'folder', id, parentId: node.parentId, origin: node.origin };
    }
    if (!source?.id) return;
    dragged.current = source;
    // 沿原站 navigation.js setDragImage：目录拖动时用卡片样式的影子作为拖动图像。
    const handle = target.closest<HTMLElement>('.desk-navigation-tree-select, [data-navigation-drag-group]');
    if (source.kind === 'folder' && handle)
      setDragGhostImage(
        event.dataTransfer,
        handle,
        { x: event.clientX, y: event.clientY },
        {
          host: event.currentTarget,
          className: 'desk-navigation-drag-preview',
          removeClasses: ['is-selected'],
        },
      );
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', `${source.kind}:${source.id}`);
  }

  function dragOver(event: ReactDragEvent<HTMLElement>) {
    const source = dragged.current;
    if (!source || task.busy || needle || !(event.target instanceof Element)) return;
    const target = event.target;
    if (source.kind === 'favorite') {
      const entry = target.closest<HTMLElement>('[data-navigation-favorite-entry]');
      const id = Number(entry?.dataset.navigationFavoriteEntry);
      if (!entry || id === source.id) return setDropHint(null);
      event.preventDefault();
      const rect = entry.getBoundingClientRect();
      setDropHint({
        kind: 'favorite',
        id,
        parentId: -1,
        position: event.clientX < rect.left + rect.width / 2 ? 'before' : 'after',
      });
      return;
    }
    if (source.kind === 'link') {
      const list =
        target.closest<HTMLElement>('[data-navigation-link-list]') ??
        target
          .closest<HTMLElement>('[data-navigation-group-parent]')
          ?.querySelector<HTMLElement>('[data-navigation-link-list]');
      if (!list) return setDropHint(null);
      const parentId = Number(list.dataset.navigationLinkList);
      if (parentId !== source.parentId) {
        const folder = index.byId.get(parentId);
        if (!canMoveBookmarkLinkInto(source.origin ?? 'manual', folder)) return setDropHint(null);
        event.preventDefault();
        setDropHint({ kind: 'link', parentId, position: 'into' });
        return;
      }
      const entry = target.closest<HTMLElement>('[data-navigation-link-entry]');
      const id = Number(entry?.dataset.navigationLinkEntry);
      if (entry && id === source.id) return setDropHint(null);
      event.preventDefault();
      if (!entry) {
        setDropHint({ kind: 'link', parentId, position: 'end' });
        return;
      }
      const rect = entry.getBoundingClientRect();
      const row = entry.closest('[data-sort-id]')?.getBoundingClientRect();
      const sameRow = row && Math.abs(row.top - rect.top) < Math.min(row.height, rect.height) / 2;
      const before = sameRow ? event.clientX < rect.left + rect.width / 2 : event.clientY < rect.top + rect.height / 2;
      setDropHint({ kind: 'link', id, parentId, position: before ? 'before' : 'after' });
      return;
    }
    const entry = target.closest<HTMLElement>('[data-navigation-folder-entry], [data-navigation-group-entry]');
    const id = Number(entry?.dataset.navigationFolderEntry ?? entry?.dataset.navigationGroupEntry);
    const node = index.byId.get(id);
    if (!entry || node?.kind !== 'folder' || id === source.id || node.parentId !== source.parentId)
      return setDropHint(null);
    event.preventDefault();
    const rect = entry.getBoundingClientRect();
    setDropHint({
      kind: 'folder',
      id,
      parentId: node.parentId,
      position: event.clientY < rect.top + rect.height / 2 ? 'before' : 'after',
    });
  }

  function drop(event: ReactDragEvent<HTMLElement>) {
    const source = dragged.current;
    if (!source || !(event.target instanceof Element)) return;
    const target = event.target;
    if (source.kind === 'favorite') {
      const entry = target.closest<HTMLElement>('[data-navigation-favorite-entry]');
      const targetId = Number(entry?.dataset.navigationFavoriteEntry);
      if (!entry || targetId === source.id) return;
      event.preventDefault();
      const rect = entry.getBoundingClientRect();
      const reordered = reorderBookmarkIDs(
        favoritesList.map((item) => item.id),
        source.id,
        targetId,
        event.clientX < rect.left + rect.width / 2 ? 'before' : 'after',
      );
      if (reordered.some((id, position) => id !== favoritesList[position]?.id)) reorderFavorites(reordered.map(String));
      return;
    }
    if (source.kind === 'link') {
      const list =
        target.closest<HTMLElement>('[data-navigation-link-list]') ??
        target
          .closest<HTMLElement>('[data-navigation-group-parent]')
          ?.querySelector<HTMLElement>('[data-navigation-link-list]');
      if (!list) return;
      event.preventDefault();
      const parentId = Number(list.dataset.navigationLinkList);
      if (parentId !== source.parentId) {
        const node = index.byId.get(source.id);
        const folder = index.byId.get(parentId);
        if (node?.kind === 'link' && canMoveBookmarkLinkInto(node.origin, folder)) moveLink(node, parentId);
        return;
      }
      const siblings = (index.children.get(parentId) ?? []).filter(
        (item) => item.kind === 'link' && safeBookmarkURL(item.url ?? ''),
      );
      const ids = siblings.map((item) => item.id);
      const entry = target.closest<HTMLElement>('[data-navigation-link-entry]');
      const targetId = Number(entry?.dataset.navigationLinkEntry);
      let before = true;
      if (entry) {
        const rect = entry.getBoundingClientRect();
        const row = entry.closest('[data-sort-id]')?.getBoundingClientRect();
        const sameRow = row && Math.abs(row.top - rect.top) < Math.min(row.height, rect.height) / 2;
        before = sameRow ? event.clientX < rect.left + rect.width / 2 : event.clientY < rect.top + rect.height / 2;
      }
      const reordered = reorderBookmarkIDs(
        ids,
        source.id,
        entry ? targetId : undefined,
        entry ? (before ? 'before' : 'after') : 'end',
      );
      if (reordered.some((id, position) => id !== siblings[position]?.id)) reorderNodes(parentId, reordered, 'link');
      return;
    }
    const entry = target.closest<HTMLElement>('[data-navigation-folder-entry], [data-navigation-group-entry]');
    const targetId = Number(entry?.dataset.navigationFolderEntry ?? entry?.dataset.navigationGroupEntry);
    const targetNode = index.byId.get(targetId);
    if (!entry || targetNode?.kind !== 'folder' || targetId === source.id || targetNode.parentId !== source.parentId)
      return;
    event.preventDefault();
    const siblings = (index.children.get(source.parentId) ?? []).filter((item) => item.kind === 'folder');
    const ids = siblings.map((item) => item.id);
    const rect = entry.getBoundingClientRect();
    const reordered = reorderBookmarkIDs(
      ids,
      source.id,
      targetId,
      event.clientY < rect.top + rect.height / 2 ? 'before' : 'after',
    );
    if (reordered.some((id, position) => id !== siblings[position]?.id))
      reorderNodes(source.parentId, reordered, 'folder');
  }

  function finishDrag() {
    if (dragged.current?.kind === 'folder') {
      const id = dragged.current.id;
      suppressFolderClick.current = id;
      window.setTimeout(() => {
        if (suppressFolderClick.current === id) suppressFolderClick.current = null;
      }, 900);
    }
    dragged.current = null;
    setDropHint(null);
  }

  function selectFolder(id: number) {
    if (suppressFolderClick.current === id) {
      suppressFolderClick.current = null;
      return;
    }
    edit({ folder: id, query: '' });
  }

  const favoritesItems: readonly SortableListItem[] = favoritesList.map((node) => ({
    id: String(node.id),
    label: node.title,
  }));
  const favoritesById = new Map(favoritesList.map((node) => [String(node.id), node]));
  const favoritesSize = favorites.favoritesIconSize;
  const favoriteMode = validDisplayMode(favorites.favoritesDisplay);
  const active = library.active && (library.data?.desktopEnabled === true || library.loading || !!library.error);
  const visibleGroup = group(needle ? 0 : selectedFolder);
  const favoritePopover = (
    <Popover
      anchor={settings}
      open={settingsOpen}
      variant="control"
      align="left"
      aria-label={t.navigation.favoritesSettings}
      onClose={() => setSettingsOpen(false)}
    >
      <PopoverTitle>{t.navigation.displayTitle}</PopoverTitle>
      <SegmentedControl
        aria-label={t.navigation.favoritesStyle}
        options={favoriteDisplayOptions(t.navigation)}
        value={favoriteMode}
        onChange={(value) => {
          const size =
            value === 'icon' && favoritesSize < 32 ? 44 : value !== 'icon' && favoritesSize > 32 ? 26 : favoritesSize;
          onFavoritesChange({ favoritesDisplay: value, favoritesIconSize: size });
        }}
      />
      {favoriteMode === 'card' && (
        <Checkbox
          checked={favorites.favoritesShowDomain}
          onChange={(event) => onFavoritesChange({ favoritesShowDomain: event.currentTarget.checked })}
        >
          {t.showDomain}
        </Checkbox>
      )}
      {favoriteMode !== 'title' && (
        <div className="desk-navigation-size-control">
          <div>
            <label htmlFor="desk-navigation-favorites-size">{t.iconSize}</label>
            <output htmlFor="desk-navigation-favorites-size">{favoritesSize} px</output>
          </div>
          <Range
            id="desk-navigation-favorites-size"
            aria-label={t.navigation.favoritesSizeAria}
            value={favoritesSize}
            min={16}
            max={48}
            step={2}
            onValueChange={(value) => onFavoritesChange({ favoritesIconSize: value })}
          />
        </div>
      )}
    </Popover>
  );

  const menuNode = menu ? index.byId.get(menu.id) : undefined;
  const menuSiblings = menuNode
    ? (index.children.get(menuNode.parentId) ?? []).filter((node) => node.kind === menuNode.kind)
    : [];
  const menuPosition = menuNode ? menuSiblings.findIndex((node) => node.id === menuNode.id) : -1;
  const contextMenu = menu && (
    <ContextMenu
      x={menu.x}
      y={menu.y}
      aria-label={t.navigation.operationsAria}
      style={{ pointerEvents: 'auto' }}
      onClose={() => setMenu(null)}
    >
      {menu.kind === 'folder' ? (
        menu.id === 0 ? (
          <>
            <ContextMenuItem icon="folder-plus" disabled={task.busy} onClick={() => void runMenuAction('new-folder')}>
              {t.navigation.newGroup}
            </ContextMenuItem>
            <ContextMenuItem
              icon="book-open"
              onClick={() => {
                setMenu(null);
                onManage();
              }}
            >
              {t.manage}
            </ContextMenuItem>
          </>
        ) : menuNode?.kind === 'folder' ? (
          <>
            {menuNode.origin === 'manual' && (
              <ContextMenuItem
                icon="folder-plus"
                disabled={task.busy}
                onClick={() => void runMenuAction('new-subfolder')}
              >
                {t.navigation.newSubgroup}
              </ContextMenuItem>
            )}
            <ContextMenuItem icon="plus" disabled={task.busy} onClick={() => void runMenuAction('new-link')}>
              {t.addLink}
            </ContextMenuItem>
            <ContextMenuDivider />
            <ContextMenuItem icon="pencil" disabled={task.busy} onClick={() => void runMenuAction('edit-folder')}>
              {t.navigation.editFolderStyle}
            </ContextMenuItem>
            <ContextMenuItem
              className="is-danger"
              icon="trash-2"
              disabled={task.busy}
              onClick={() => void runMenuAction('delete-folder')}
            >
              {t.navigation.deleteGroup}
            </ContextMenuItem>
            {menuSiblings.length > 1 && (
              <>
                <ContextMenuDivider />
                <ContextMenuItem
                  icon="arrow-up"
                  disabled={task.busy || menuPosition <= 0}
                  onClick={() => void runMenuAction('move-up')}
                >
                  {t.navigation.moveGroupUp}
                </ContextMenuItem>
                <ContextMenuItem
                  icon="arrow-down"
                  disabled={task.busy || menuPosition >= menuSiblings.length - 1}
                  onClick={() => void runMenuAction('move-down')}
                >
                  {t.navigation.moveGroupDown}
                </ContextMenuItem>
              </>
            )}
          </>
        ) : null
      ) : menuNode?.kind === 'link' ? (
        <>
          <ContextMenuItem icon="external-link" disabled={task.busy} onClick={() => void runMenuAction('open-link')}>
            {t.navigation.openLink}
          </ContextMenuItem>
          <ContextMenuItem icon="pencil" disabled={task.busy} onClick={() => void runMenuAction('edit-link')}>
            {t.editLink}
          </ContextMenuItem>
          <ContextMenuItem icon="pin" disabled={task.busy} onClick={() => void runMenuAction('toggle-pin')}>
            {menuNode.desktopPinned ? t.navigation.pinOff : t.navigation.pinOn}
          </ContextMenuItem>
          <ContextMenuItem
            className="is-danger"
            icon="trash-2"
            disabled={task.busy}
            onClick={() => void runMenuAction('delete-link')}
          >
            {t.navigation.deleteLink}
          </ContextMenuItem>
          {menu.kind === 'favorite' && favoritesList.length > 1 && (
            <>
              <ContextMenuDivider />
              <ContextMenuItem
                icon="chevron-left"
                disabled={task.busy || favoritesList.findIndex((node) => node.id === menu.id) <= 0}
                onClick={() => void runMenuAction('favorite-up')}
              >
                {t.navigation.favoriteUp}
              </ContextMenuItem>
              <ContextMenuItem
                icon="chevron-right"
                disabled={
                  task.busy || favoritesList.findIndex((node) => node.id === menu.id) >= favoritesList.length - 1
                }
                onClick={() => void runMenuAction('favorite-down')}
              >
                {t.navigation.favoriteDown}
              </ContextMenuItem>
            </>
          )}
          {menu.kind === 'link' && menuSiblings.length > 1 && (
            <>
              <ContextMenuDivider />
              <ContextMenuItem
                icon="arrow-up"
                disabled={task.busy || menuPosition <= 0}
                onClick={() => void runMenuAction('move-up')}
              >
                {t.navigation.moveLinkUp}
              </ContextMenuItem>
              <ContextMenuItem
                icon="arrow-down"
                disabled={task.busy || menuPosition >= menuSiblings.length - 1}
                onClick={() => void runMenuAction('move-down')}
              >
                {t.navigation.moveLinkDown}
              </ContextMenuItem>
            </>
          )}
        </>
      ) : null}
    </ContextMenu>
  );

  const search = (
    <form
      className="desk-navigation-search-form ds-glass-surface"
      data-liquid-panel
      role="search"
      aria-label={t.searchLabel}
      onSubmit={(event) => {
        event.preventDefault();
        const value = view.query.trim();
        if (value)
          window.open(`https://www.baidu.com/s?wd=${encodeURIComponent(value)}`, '_blank', 'noopener,noreferrer');
      }}
    >
      <SearchField
        className="desk-navigation-search-input"
        label={t.searchLabel}
        variant="pill"
        placeholder={t.navigation.searchPlaceholder}
        value={view.query}
        onChange={(event) => {
          edit({ query: event.currentTarget.value });
          if (content.current) content.current.scrollTop = 0;
        }}
      />
    </form>
  );

  return (
    <section
      ref={navigation}
      className="desk-navigation-mode"
      aria-label={t.desktopNav}
      aria-busy={library.loading || task.busy}
      data-desktop-interactive
      hidden={hidden || !active}
      onDragStartCapture={startDrag}
      onDragOver={dragOver}
      onDrop={drop}
      onDragEnd={finishDrag}
    >
      <header className="desk-navigation-header">{search}</header>
      <aside className="desk-navigation-sidebar">
        <nav
          className="desk-navigation-tree ds-glass-surface ds-scrollable ds-scrollable-hidden"
          data-liquid-panel
          aria-label={t.navigation.treeAria}
          tabIndex={0}
        >
          <div
            className={`desk-navigation-tree-entry desk-navigation-tree-root${selectedFolder === 0 ? ' is-selected' : ''}`}
          >
            <span className="desk-navigation-tree-toggle" aria-hidden="true" />
            <button
              type="button"
              className={`desk-navigation-tree-select desk-navigation-tree-all${selectedFolder === 0 ? ' is-selected' : ''}`}
              aria-current={selectedFolder === 0 ? 'page' : undefined}
              onClick={() => selectFolder(0)}
            >
              <span>{t.allFavorites}</span>
            </button>
            <IconButton
              variant="quiet"
              className="desk-navigation-tree-menu"
              icon="ellipsis"
              label={t.navigation.treeRootActions}
              aria-haspopup="menu"
              aria-expanded={menu?.kind === 'folder' && menu.id === 0}
              onClick={(event) => showAnchoredMenu(event, 'folder', 0)}
            />
          </div>
          {folderTree(0, 0)}
        </nav>
      </aside>
      <section className="desk-navigation-main">
        <div
          className="desk-navigation-content ds-scrollable ds-scrollable-hidden"
          ref={content}
          role="region"
          aria-label={t.navigation.contentAria}
          tabIndex={0}
          onScroll={() => changed()}
        >
          {favoritesList.length > 0 && (
            <section className="desk-navigation-favorites ds-glass-surface" data-liquid-panel aria-label={t.navigation.favorites}>
              <header className="desk-navigation-favorites-heading">
                <strong>{t.navigation.favorites}</strong>
                <IconButton
                  variant="quiet"
                  className="desk-navigation-favorites-settings"
                  ref={settings}
                  icon="ellipsis"
                  label={t.navigation.favoritesSettings}
                  aria-haspopup="dialog"
                  aria-expanded={settingsOpen}
                  onClick={() => setSettingsOpen((open) => !open)}
                />
              </header>
              <SortableList
                label={t.navigation.favoritesOrderLabel}
                className={`desk-navigation-favorites-list is-${favoriteMode}-mode`}
                dragMode="row"
                orientation="horizontal"
                showMoveButtons={false}
                disabled={task.busy}
                items={favoritesItems}
                renderItem={(item) =>
                  linkRow(
                    favoritesById.get(item.id)!,
                    favoriteMode,
                    favoritesSize,
                    favoriteMode === 'card' && favorites.favoritesShowDomain,
                    true,
                  )
                }
                onOrderChange={reorderFavorites}
              />
            </section>
          )}
          {library.loading && !library.data ? (
            <EmptyState>{t.loading}</EmptyState>
          ) : (
            <div className="desk-navigation-groups-root">
              {visibleGroup}
              {!visibleGroup && (
                <EmptyState>
                  {needle ? (
                    <>
                      <strong>{t.noMatch}</strong>
                      <span>{t.navigation.noMatchHint}</span>
                    </>
                  ) : !nodes.length ? (
                    <>
                      <strong>{t.emptyTitle}</strong>
                      <span>{t.navigation.emptyHint}</span>
                      <Button onClick={onManage}>{t.manage}</Button>
                    </>
                  ) : (
                    <>
                      <strong>{t.navigation.folderNoLinks}</strong>
                      <Button onClick={onManage}>{t.manage}</Button>
                    </>
                  )}
                </EmptyState>
              )}
            </div>
          )}
        </div>
      </section>
      {favoritePopover}
      {contextMenu}
      {createPortal(
        <BookmarkEditor
          draft={hidden ? null : view.edit}
          nodes={nodes}
          busy={task.busy}
          error={task.error}
          task={task}
          onChange={patchEditor}
          onSave={saveEditor}
          onClose={closeEditor}
        />,
        document.body,
      )}
      {embedded && <BookmarkEmbed node={embedded} onClose={() => setEmbedded(undefined)} />}
    </section>
  );
}

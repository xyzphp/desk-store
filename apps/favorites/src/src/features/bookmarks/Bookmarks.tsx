import { useEffect, useId, useRef, useState } from 'react';
import {
  Button,
  EmptyState,
  Icon,
  IconButton,
  Inline,
  MenuItem,
  NavItem,
  NavSidebar,
  Notice,
  Popover,
  SearchField,
  SegmentedControl,
  SortableList,
  SplitLayout,
  Stack,
  Switch,
  Toolbar,
  ToolbarActions,
  Workspace,
  useMessages,
} from '@xyzos/desk-ui';
import { commonMessages } from '../../shared/i18n/locale';
import { useAppLaunch } from '../../shared/hooks/useAppLaunch';
import { bookmarksMessages } from './locale';
import { useBookmarks } from './useBookmarks';
import { bookmarkPath, safeBookmarkURL, type BookmarkNode } from './model';
import { BookmarkEditor } from './BookmarkEditor';
import { BookmarkImport } from './BookmarkImport';
import { BookmarkGuide } from './BookmarkGuide';
import { BookmarkIcon } from './BookmarkIcon';
import { BookmarkEmbed } from './BookmarkEmbed';
import './bookmarks.css';

export default function Bookmarks() {
  const common = useMessages(commonMessages);
  const t = useMessages(bookmarksMessages);
  const { scroll, ...state } = useBookmarks();
  const launch = useAppLaunch();
  const upload = useRef<HTMLInputElement>(null);
  const createButton = useRef<HTMLButtonElement>(null);
  const createMenuId = useId();
  const [createFocus, setCreateFocus] = useState<'first' | 'last'>();
  const [embedded, setEmbedded] = useState<BookmarkNode>();
  const lastEmbedReq = useRef<unknown>(undefined);
  useEffect(() => {
    const embedId = launch.params.embedId;
    const reqKey = launch.params.requested ?? embedId;
    if (typeof embedId !== 'number' || !Number.isSafeInteger(embedId) || reqKey === lastEmbedReq.current) return;
    const target = state.nodes.find((node) => node.id === embedId && node.kind === 'link');
    if (target) {
      lastEmbedReq.current = reqKey;
      setEmbedded(target);
    }
  }, [launch.params, state.nodes]);
  const [page, setPage] = useState('main');
  const [compact, setCompact] = useState(false);
  const [menu, setMenu] = useState<BookmarkNode>();
  const anchor = useRef<HTMLButtonElement>(null);
  const pending = useRef<number | undefined>(undefined);
  const origin = useRef({ x: 0, y: 0 });
  const held = useRef(false);
  const cancelHold = () => window.clearTimeout(pending.current);
  useEffect(() => {
    const query = matchMedia('(max-width: 680px), (max-height: 480px) and (max-width: 960px), (pointer: coarse)');
    const sync = () => { setCompact(query.matches); setMenu(undefined); };
    sync();
    query.addEventListener('change', sync);
    return () => { query.removeEventListener('change', sync); cancelHold(); };
  }, []);
  function mobileActions(node: BookmarkNode) {
    if (!compact) return {};
    return {
      onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
        cancelHold();
        held.current = false;
        if (!event.isPrimary || event.pointerType !== 'touch' || state.busy) return;
        const button = event.currentTarget.querySelector<HTMLButtonElement>('[data-more]');
        origin.current = { x: event.clientX, y: event.clientY };
        pending.current = window.setTimeout(() => {
          if (!button?.isConnected) return;
          held.current = true;
          anchor.current = button;
          setMenu(node);
        }, 500);
      },
      onPointerMove(event: React.PointerEvent) {
        if (Math.hypot(event.clientX - origin.current.x, event.clientY - origin.current.y) > 9) cancelHold();
      },
      onPointerUp: cancelHold, onPointerCancel: cancelHold, onPointerLeave: cancelHold,
      onContextMenu(event: React.MouseEvent) { event.preventDefault(); },
      onClickCapture(event: React.MouseEvent) {
        if (held.current && event.detail) { event.preventDefault(); event.stopPropagation(); held.current = false; }
      },
    };
  }
  const [guideOpen, setGuideOpen] = useState(false);
  const links = state.listed.filter((node) => node.kind === 'link');
  const folders = state.listed.filter((node) => node.kind === 'folder');
  const linkById = new Map(links.map((node) => [String(node.id), node]));
  if (!state.active) return null;
  function actions(node: BookmarkNode) {
    if (compact) return (
      <IconButton icon="ellipsis" data-more="" label={node.title} aria-haspopup="menu" aria-expanded={menu?.id === node.id}
        disabled={state.busy} onClick={(event) => { anchor.current = event.currentTarget; setMenu(node); }} />
    );
    return (
      <Inline wrap={false} className="desk-bookmark-item-actions">
        {node.kind === 'link' && (
          <IconButton
            icon="pin"
            label={node.desktopPinned ? t.page.pinOff : t.page.pinOn}
            aria-pressed={node.desktopPinned}
            disabled={state.busy}
            onClick={() =>
              void state.mutate(`bookmarks/nodes/${node.id}`, 'PUT', {
                title: node.title,
                url: node.url,
                desktopPinned: !node.desktopPinned,
              })
            }
          />
        )}
        <IconButton
          icon="pencil"
          label={t.page.editNode(node.title)}
          disabled={state.busy}
          onClick={() => state.openEdit(node.kind, node)}
        />
        <IconButton
          icon="trash-2"
          label={t.page.deleteNode(node.title)}
          disabled={state.busy}
          onClick={() => void state.remove(node)}
        />
      </Inline>
    );
  }
  function link(node: BookmarkNode) {
    const href = safeBookmarkURL(node.url ?? '');
    const path = bookmarkPath(node, state.index.byId)
      .slice(0, -1)
      .map((item) => item.title)
      .join(' / ');
    const address = href || node.url || '';
    const subtitle = state.query && path ? `${path} · ${address}` : address;
    return (
      <div className="desk-bookmark-link-row" {...mobileActions(node)}>
        <a
          href={href || undefined}
          className="desk-bookmark-link"
          target={node.openMode === 'current' ? '_self' : '_blank'}
          rel="noopener noreferrer"
          draggable={false}
          aria-description={node.url}
          aria-disabled={!href || state.busy || undefined}
          onClick={(event) => {
            if (!href || state.busy) {
              event.preventDefault();
              return;
            }
            if (node.openMode === 'iframe') {
              event.preventDefault();
              setEmbedded(node);
            }
          }}
        >
          <BookmarkIcon node={node} />
          <span className="desk-bookmark-copy">
            <strong>{node.title}</strong>
            <span>{subtitle}</span>
          </span>
          <span className="desk-bookmark-link-arrow">
            <Icon name={node.openMode === 'iframe' ? 'panels-top-left' : 'external-link'} />
          </span>
        </a>
        {actions(node)}
      </div>
    );
  }
  function folderCard(node: BookmarkNode) {
    return (
      <div key={node.id} className="desk-bookmark-folder" {...mobileActions(node)}>
        <Button variant="quiet" icon="folder" onClick={() => state.edit({ folder: node.id })}>{node.title}</Button>
        {actions(node)}
      </div>
    );
  }
  function folderBranch(parentId: number) {
    const folders = (state.index.children.get(parentId) ?? []).filter((node) => node.kind === 'folder');
    return folders.map((node) => {
      const hasFolderChildren = (state.index.children.get(node.id) ?? []).some((child) => child.kind === 'folder');
      return (
        <div key={node.id}>
          <NavItem
            icon="folder"
            current={state.selectedFolder === node.id}
            onClick={() => { state.edit({ folder: node.id }); setPage('main'); }}
          >
            <span className="desk-bookmark-tree-text">{node.title}</span>
          </NavItem>
          {hasFolderChildren && <div className="desk-bookmark-tree-branch">{folderBranch(node.id)}</div>}
        </div>
      );
    });
  }
  return (
    <Workspace className="desk-bookmarks" aria-label={t.page.ariaLabel} aria-busy={state.busy || state.loading}>
      {menu && <Popover anchor={anchor} align="right" open initialFocus="first" aria-label={menu.title} onClose={() => setMenu(undefined)}>
        {menu.kind === 'link' && <MenuItem icon="pin" onClick={() => {
          setMenu(undefined);
          void state.mutate(`bookmarks/nodes/${menu.id}`, 'PUT', { title: menu.title, url: menu.url, desktopPinned: !menu.desktopPinned });
        }}>{menu.desktopPinned ? t.page.pinOff : t.page.pinOn}</MenuItem>}
        <MenuItem icon="pencil" onClick={() => { setMenu(undefined); state.openEdit(menu.kind, menu); }}>{t.page.editNode(menu.title)}</MenuItem>
        <MenuItem icon="trash-2" onClick={() => { setMenu(undefined); void state.remove(menu); }}>{t.page.deleteNode(menu.title)}</MenuItem>
      </Popover>}
      <SegmentedControl className="desk-bookmark-pages ds-segmented--panes" aria-label={t.page.ariaLabel} value={page} onChange={setPage}
        options={[{ value: 'menu', label: t.page.foldersTitle }, { value: 'main', label: t.page.ariaLabel }]} />
      <SplitLayout data-pane-layout={page}
        className="desk-bookmark-split"
        sidebar={
          <NavSidebar
            as="aside"
            data-guide="bookmarks-sidebar"
            title={t.page.foldersTitle}
            aria-label={t.page.foldersAria}
            className="desk-bookmark-sidebar workspace-scrollbars"
            footer={
              <Switch
                aria-label={t.desktopNav}
                checked={state.data?.desktopEnabled ?? false}
                disabled={state.busy || !state.data}
                onCheckedChange={(desktopEnabled) => void state.mutate('bookmarks/settings', 'PUT', { desktopEnabled })}
              >
                {t.desktopNav}
              </Switch>
            }
          >
            <NavItem icon="bookmark" current={state.selectedFolder === 0} onClick={() => { state.edit({ folder: 0 }); setPage('main'); }}>
              <span className="desk-bookmark-tree-text">{t.allBookmarks}</span>
            </NavItem>
            {folderBranch(0)}
          </NavSidebar>
        }
      >
        <Toolbar className="desk-bookmark-toolbar">
          <div className="desk-bookmark-search">
            <SearchField
              label={t.page.searchField}
              placeholder={t.page.searchPlaceholder}
              value={state.view.query}
              onChange={(event) => state.edit({ query: event.currentTarget.value })}
            />
          </div>
          <ToolbarActions className="desk-bookmark-actions">
            <Button icon="upload" disabled={state.busy} onClick={() => upload.current?.click()}>
              {common.import}
            </Button>
            <Button icon="download" disabled={state.busy || !state.nodes.length} onClick={state.exportHTML}>
              {common.export}
            </Button>
            <Button
              icon="help-circle"
              aria-expanded={guideOpen}
              aria-controls="desk-bookmark-migration-guide"
              onClick={() => setGuideOpen((open) => !open)}
            >
              {t.page.guide}
            </Button>
            <IconButton
              ref={createButton}
              variant="quiet"
              icon="plus"
              label={t.page.createMenu}
              disabled={state.busy || !state.data}
              aria-haspopup="menu"
              aria-expanded={!!createFocus}
              aria-controls={createFocus && createMenuId}
              onClick={() => setCreateFocus(createFocus ? undefined : 'first')}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  event.preventDefault();
                  setCreateFocus(event.key === 'ArrowDown' ? 'first' : 'last');
                }
              }}
            />
            <Popover
              id={createMenuId}
              anchor={createButton}
              align="right"
              open={!!createFocus}
              initialFocus={createFocus}
              aria-label={t.page.createMenu}
              onClose={() => setCreateFocus(undefined)}
            >
              <MenuItem icon="folder-plus" disabled={state.busy || !state.data} onClick={() => state.openEdit('folder')}>
                {t.newFolder}
              </MenuItem>
              <MenuItem icon="link" disabled={state.busy || !state.data} onClick={() => state.openEdit('link')}>
                {t.addLink}
              </MenuItem>
            </Popover>
            <input
              ref={upload}
              type="file"
              hidden
              accept=".html,.htm,text/html"
              aria-label={t.page.fileInput}
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file) state.previewFile(file);
              }}
            />
          </ToolbarActions>
        </Toolbar>
        <BookmarkGuide open={guideOpen} />
        <div className="desk-bookmark-content ds-scrollable" ref={scroll} onScroll={state.changed}>
          <Stack gap="md" className="desk-bookmark-content-stack">
            {state.error && !state.view.edit && !state.transfer && <Notice tone="error">{state.error}</Notice>}
            {state.message && <span role="status">{state.message}</span>}
            {folders.length > 0 && (compact ?
              <SortableList label={t.page.foldersTitle} className="desk-bookmark-sort-list is-touch"
                items={folders.map((node) => ({ id: String(node.id), label: node.title }))}
                readOnly={!!state.query} disabled={state.busy} showMoveButtons={false}
                renderItem={(item) => folderCard(state.index.byId.get(Number(item.id))!)}
                onOrderChange={(ids) => void state.mutate('bookmarks/reorder', 'PUT', {
                  parentId: state.selectedFolder, ids: ids.map(Number), kind: 'folder',
                })} /> :
              <div className="desk-bookmark-folders">{folders.map(folderCard)}</div>)}
            {links.length > 0 && (
              <SortableList
                label={t.page.sortLabel}
                className={`desk-bookmark-sort-list${compact ? ' is-touch' : ''}`}
                dragMode={compact ? 'handle' : 'row'}
                showMoveButtons={false}
                readOnly={!!state.query}
                disabled={state.busy}
                items={links.map((node) => ({ id: String(node.id), label: node.title }))}
                renderItem={(item) => link(linkById.get(item.id)!)}
                onOrderChange={(ids) =>
                  void state.mutate('bookmarks/reorder', 'PUT', {
                    parentId: state.selectedFolder,
                    ids: ids.map(Number),
                    kind: 'link',
                  })
                }
              />
            )}
            {!state.listed.length && (
              <EmptyState className="desk-bookmark-empty" aria-live="polite">
                {state.loading ? (
                  t.loading
                ) : state.query ? (
                  t.noMatch
                ) : !state.nodes.length && state.selectedFolder === 0 ? (
                  <>
                    <strong>{t.emptyTitle}</strong>
                    <span>{t.page.emptyHint}</span>
                  </>
                ) : (
                  t.page.folderEmpty
                )}
              </EmptyState>
            )}
          </Stack>
        </div>
      </SplitLayout>
      <BookmarkEditor
        draft={state.view.edit}
        nodes={state.nodes}
        busy={state.busy}
        error={state.error}
        task={state.task}
        onChange={state.patchDraft}
        onSave={state.saveEdit}
        onClose={() => state.edit({ edit: null })}
      />
      <BookmarkImport
        value={state.transfer}
        busy={state.busy}
        error={state.error}
        onConfirm={state.commitImport}
        onCancel={() => state.setTransfer(undefined)}
        onRoot={(root) => state.setTransfer((value) => value && { ...value, root })}
      />
      {embedded && <BookmarkEmbed node={embedded} onClose={() => setEmbedded(undefined)} />}
    </Workspace>
  );
}

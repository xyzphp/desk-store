import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useHost } from '../../host/HostProvider';
import { useDialogs } from '../../shared/hooks/useDialogs';
import { useAppLaunch } from '../../shared/hooks/useAppLaunch';
import { useWorkspaceState } from '../../shared/hooks/useWorkspaceState';
import { useBookmarkLibrary } from './useBookmarkLibrary';
import { useBookmarkTask } from './useBookmarkTask';
import { bookmarkUpload, type BookmarkPreview } from './api';
import { commonText } from '../../shared/i18n/locale';
import { bookmarksText } from './locale';
import { bookmarkToolbarPattern } from './locale/server';
import {
  bookmarkEditBody,
  bookmarkHTML,
  bookmarkIndex,
  bookmarkPath,
  bookmarkPosition,
  createBookmarkEdit,
  readBookmarkView,
  type BookmarkEdit,
  type BookmarkKind,
  type BookmarkNode,
  type BookmarkView,
} from './model';

const emptyView: BookmarkView = { folder: 0, query: '', scroll: 0, edit: null };
const emptyNodes: BookmarkNode[] = [];

export function useBookmarks(overlay?: { draft: BookmarkEdit; onSaved(): void }) {
  const host = useHost();
  const library = useBookmarkLibrary();
  const task = useBookmarkTask();
  const { refresh } = library;
  const dialogs = useDialogs(library.active);
  const launch = useAppLaunch();
  const [view, setView] = useState(() => (overlay ? { ...emptyView, edit: overlay.draft } : emptyView));
  const [transfer, setTransfer] = useState<{ file: File; preview: BookmarkPreview; root: number }>();
  const [message, setMessage] = useState('');
  const scroll = useRef<HTMLDivElement>(null);
  const latest = useRef(view);
  const touched = useRef(false);
  const scrollPending = useRef<number | null>(null);
  const editVersion = useRef(0);
  const nodes = library.data?.nodes ?? emptyNodes;
  const index = useMemo(() => bookmarkIndex(nodes), [nodes]);
  const selectedFolder = index.byId.get(view.folder)?.kind === 'folder' ? view.folder : 0;
  const query = view.query.trim().toLocaleLowerCase();
  const listed = useMemo(
    () =>
      nodes
        .filter((node) => {
          if (!query) return node.parentId === selectedFolder;
          if (node.kind === 'folder') return node.title.toLocaleLowerCase().includes(query);
          const path = bookmarkPath(node, index.byId)
            .slice(0, -1)
            .map((item) => item.title)
            .join(' ');
          return `${node.title} ${node.url ?? ''} ${path}`.toLocaleLowerCase().includes(query);
        })
        .sort((a, b) => Number(b.kind === 'folder') - Number(a.kind === 'folder') || bookmarkPosition(a, b)),
    [nodes, query, selectedFolder, index],
  );
  useLayoutEffect(() => {
    latest.current = view;
  }, [view]);
  useLayoutEffect(() => {
    if (scrollPending.current === null || !scroll.current || !library.data) return;
    scroll.current.scrollTop = scrollPending.current;
    scrollPending.current = null;
  }, [library.data, view]);
  const changed = useWorkspaceState('bookmarks', {
    capture: () => (!overlay && library.active ? { ...view, scroll: scroll.current?.scrollTop ?? view.scroll } : undefined),
    restore: async (value) => {
      if (overlay) return;
      const version = editVersion.current;
      const data = await refresh();
      if (touched.current || editVersion.current !== version) return;
      const restored = readBookmarkView(value, data.nodes);
      if (!restored.edit && launch.params.create === 'link')
        restored.edit = createBookmarkEdit('link', restored.folder);
      scrollPending.current = restored.scroll;
      setView(restored);
    },
    blocked: () => task.busy || !!transfer,
  });
  useEffect(() => {
    changed();
  }, [changed, view]);
  useEffect(() => {
    if (library.active) return;
    setView(emptyView);
    setTransfer(undefined);
    setMessage('');
  }, [library.active]);

  function edit(patch: Partial<BookmarkView>) {
    touched.current = true;
    editVersion.current++;
    setView((previous) => ({ ...previous, ...patch }));
    setMessage('');
  }
  function openEdit(kind: BookmarkKind, node?: BookmarkNode) {
    task.clearError();
    const parent = kind === 'folder' && index.byId.get(selectedFolder)?.origin !== 'manual' ? 0 : selectedFolder;
    edit({ edit: createBookmarkEdit(kind, parent, node) });
  }
  useEffect(() => {
    if (overlay || !library.active) return;
    const rawFolder = launch.params.folderId;
    if (typeof rawFolder === 'number' && Number.isSafeInteger(rawFolder)) {
      if (rawFolder === 0 || index.byId.get(rawFolder)?.kind === 'folder') {
        touched.current = true;
        editVersion.current++;
        setView((previous) => ({ ...previous, folder: rawFolder, query: '' }));
      }
    }
    if (launch.params.create !== 'link') return;
    if (launch.restored && touched.current) return;
    touched.current = !launch.restored;
    editVersion.current++;
    setView((previous) => ({ ...previous, edit: createBookmarkEdit('link', previous.folder) }));
  }, [launch, library.active, overlay, index]);

  async function mutate(path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown, committed?: () => void) {
    return task.run(async (signal, current) => {
      await host.request(path, { method, body, signal, fallbackError: bookmarksText().operationFailed });
      if (!current()) return;
      committed?.();
      await refresh();
      if (current()) setMessage(bookmarksText().savedToAccount);
    });
  }
  function saveEdit() {
    const draft = latest.current.edit;
    if (!draft || !library.data || !library.available()) return;
    void task.run(async (signal, current) => {
      const body = bookmarkEditBody(draft, nodes);
      // The original create endpoint accepts root/manual parents. Imported destinations use its move endpoint.
      const creatingInImported = !draft.id && draft.parent > 0;
      const result = await host.request<{ node: BookmarkNode }>(
        draft.id ? `bookmarks/nodes/${draft.id}` : 'bookmarks/nodes',
        {
          method: draft.id ? 'PUT' : 'POST',
          body: creatingInImported ? { ...body, parentId: 0 } : body,
          signal,
          fallbackError: bookmarksText().saveFailed,
        },
      );
      if (!current()) return;
      const saved = result.node;
      if (!saved || !Number.isSafeInteger(saved.id) || !saved.id) throw new Error(bookmarksText().saveResponseInvalid);
      library.acceptNode(saved);
      if (!draft.id) edit({ edit: { ...draft, id: saved.id } });
      if (draft.kind === 'link' && saved.parentId !== draft.parent) {
        const moved = await host.request<{ node: BookmarkNode }>('bookmarks/move', {
          method: 'PUT',
          body: { id: saved.id, parentId: draft.parent },
          signal,
          fallbackError: bookmarksText().moveAfterSaveFailed,
        });
        if (!current()) return;
        if (moved.node) library.acceptNode(moved.node);
      }
      if (overlay) {
        overlay.onSaved();
        return;
      }
      edit({ edit: null });
      await refresh();
      if (current()) setMessage(bookmarksText().savedToAccount);
    });
  }
  async function remove(node: BookmarkNode) {
    const pageText = bookmarksText().page;
    const accepted = await dialogs.confirm({
      title: node.kind === 'folder' ? pageText.deleteFolderTitle : pageText.deleteLinkTitle,
      message:
        node.kind !== 'folder'
          ? pageText.deleteLinkMessage
          : node.origin === 'html'
            ? pageText.deleteImportedFolderMessage
            : pageText.deleteFolderMessage,
      confirmLabel: commonText().delete,
      danger: true,
      defaultCancel: true,
    });
    if (accepted)
      await mutate(`bookmarks/nodes/${node.id}`, 'DELETE', undefined, () => {
        touched.current = true;
        if (latest.current.folder === node.id) edit({ folder: 0 });
      });
  }
  function previewFile(file: File) {
    void task.run(async (signal, current) => {
      const preview = await bookmarkUpload(host, file, signal);
      if (!current()) return;
      const toolbar = preview.roots?.find((root) => root.toolbar || bookmarkToolbarPattern.test(root.title));
      setTransfer({ file, preview, root: toolbar?.linkCount ? toolbar.id : 0 });
    });
  }
  function commitImport() {
    if (!transfer) return;
    const importing = transfer;
    void task.run(async (signal, current) => {
      await bookmarkUpload(host, importing.file, signal, importing.preview, importing.root);
      if (!current()) return;
      setTransfer(undefined);
      edit({ folder: 0, query: '' });
      await refresh();
      if (current()) setMessage(bookmarksText().imported);
    });
  }
  function exportHTML() {
    if (!library.available()) return;
    const title = host.getSession().siteName;
    host.saveFile(new Blob([bookmarkHTML(nodes, title)], { type: 'text/html;charset=utf-8' }), 'bookmarks.html');
  }
  function patchDraft(patch: Partial<BookmarkEdit>) {
    if (latest.current.edit) edit({ edit: { ...latest.current.edit, ...patch } });
  }
  return {
    ...library,
    nodes,
    index,
    listed,
    selectedFolder,
    query,
    view,
    edit,
    scroll,
    changed,
    busy: task.busy,
    error: task.error || (library.error instanceof Error ? library.error.message : ''),
    message,
    task,
    openEdit,
    saveEdit,
    patchDraft,
    remove,
    mutate,
    transfer,
    setTransfer,
    previewFile,
    commitImport,
    exportHTML,
  };
}

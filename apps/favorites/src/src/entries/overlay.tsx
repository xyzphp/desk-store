import { useEffect, useMemo, useRef, useState } from 'react';
import { mount } from './shared';
import { BookmarkEditor } from '../features/bookmarks/BookmarkEditor';
import { BookmarkImport } from '../features/bookmarks/BookmarkImport';
import { BookmarkEmbed } from '../features/bookmarks/BookmarkEmbed';
import { useBookmarks } from '../features/bookmarks/useBookmarks';
import type { BookmarkEdit, BookmarkNode } from '../features/bookmarks/model';
import type { BookmarkPreview } from '../features/bookmarks/api';
import { currentContext, onHostEvent } from '../shared/sdk/bridge';
import { closeOverlay } from '../shared/sdk/platform';
import './overlay.css';

type OverlayParams =
  | { kind: 'edit'; draft: BookmarkEdit }
  | { kind: 'import'; preview: BookmarkPreview; root: number; fileName: string; error?: string }
  | { kind: 'embed'; node: BookmarkNode };

function useParams() {
  const [params, setParams] = useState<OverlayParams | null>(
    () => ((currentContext() as { params?: OverlayParams } | null)?.params ?? null) as OverlayParams | null,
  );
  useEffect(() => onHostEvent('init', (data) => setParams(((data as { params?: OverlayParams })?.params ?? null) as OverlayParams | null)), []);
  return params;
}

/** 编辑：沿用窗口的 useBookmarks 状态与保存流程，保存成功（草稿被清空）后带结果关闭浮层。 */
function EditOverlay({ draft }: { draft: BookmarkEdit }) {
  const state = useBookmarks();
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    state.edit({ edit: draft });
  }, [draft, state]);
  useEffect(() => {
    if (started.current && !state.view.edit && !state.busy) void closeOverlay({ saved: true });
  }, [state.busy, state.view.edit]);
  return (
    <BookmarkEditor
      draft={state.view.edit}
      nodes={state.nodes}
      busy={state.busy}
      error={state.error}
      task={state.task}
      onChange={state.patchDraft}
      onSave={state.saveEdit}
      onClose={() => void closeOverlay(null)}
    />
  );
}

function ImportOverlay({ preview, root: initialRoot, fileName, error }: Extract<OverlayParams, { kind: 'import' }>) {
  const [root, setRoot] = useState(initialRoot);
  const file = useMemo(() => new File([], fileName), [fileName]);
  return (
    <BookmarkImport
      value={{ file, preview, root }}
      busy={false}
      error={error ?? ''}
      onRoot={setRoot}
      onConfirm={() => void closeOverlay({ root })}
      onCancel={() => void closeOverlay(null)}
    />
  );
}

function OverlayPage() {
  const params = useParams();
  if (!params) return null;
  if (params.kind === 'edit') return <EditOverlay draft={params.draft} />;
  if (params.kind === 'import') return <ImportOverlay {...params} />;
  return <BookmarkEmbed node={params.node} onClose={() => void closeOverlay(null)} />;
}

mount(<OverlayPage />);

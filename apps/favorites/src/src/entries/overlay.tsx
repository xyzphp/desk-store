import { useEffect, useMemo, useState } from 'react';
import { mount } from './shared';
import { BookmarkEditor } from '../features/bookmarks/BookmarkEditor';
import { BookmarkImport } from '../features/bookmarks/BookmarkImport';
import { BookmarkEmbed } from '../features/bookmarks/BookmarkEmbed';
import { useBookmarks } from '../features/bookmarks/useBookmarks';
import { useSession } from '../host/HostProvider';
import type { BookmarkEdit, BookmarkNode } from '../features/bookmarks/model';
import type { BookmarkPreview } from '../features/bookmarks/api';
import { currentContext, onHostEvent } from '../shared/sdk/bridge';
import { closeOverlay } from '../shared/sdk/platform';
import '../features/bookmarks/bookmarks.css';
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

/** 编辑：复用保存流程，只有写入完成才向发起页返回成功。 */
function EditOverlay({ draft }: { draft: BookmarkEdit }) {
  const state = useBookmarks({ draft, onSaved: () => void closeOverlay({ saved: true }) });
  return (
    <BookmarkEditor
      draft={state.view.edit}
      nodes={state.nodes}
      busy={state.busy}
      canSave={!!state.data}
      error={state.error}
      task={state.task}
      onChange={state.patchDraft}
      onSave={state.saveEdit}
      onClose={() => {
        if (!state.busy) void closeOverlay(null);
      }}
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
  const session = useSession();
  if (!params) return null;
  if (params.kind === 'edit')
    return session.status === 'ready' ? <EditOverlay key={session.generation} draft={params.draft} /> : null;
  if (params.kind === 'import') return <ImportOverlay {...params} />;
  return <BookmarkEmbed node={params.node} onClose={() => void closeOverlay(null)} />;
}

mount(<OverlayPage />);

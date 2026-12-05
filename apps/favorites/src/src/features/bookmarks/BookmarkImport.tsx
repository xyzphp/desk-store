import { Button, Field, Notice, Select, useMessages } from '@xyzos/desk-ui';
import type { BookmarkPreview } from './api';
import { BookmarkDialog } from './BookmarkDialog';
import { commonMessages } from '../../shared/i18n/locale';
import { bookmarksMessages } from './locale';

export function BookmarkImport({
  value,
  busy,
  error,
  onRoot,
  onConfirm,
  onCancel,
}: {
  value?: { file: File; preview: BookmarkPreview; root: number };
  busy: boolean;
  error: string;
  onRoot(root: number): void;
  onConfirm(): void;
  onCancel(): void;
}) {
  const common = useMessages(commonMessages);
  const t = useMessages(bookmarksMessages).importDialog;
  const chosen = value?.preview.roots?.find((root) => root.id === value.root);
  const count = chosen ?? value?.preview;
  return (
    <BookmarkDialog
      open={!!value}
      title={t.title}
      busy={busy}
      onCancel={onCancel}
      footer={
        <>
          <Button onClick={onCancel} disabled={busy}>
            {common.cancel}
          </Button>
          <Button variant="primary" disabled={busy || !count?.linkCount} onClick={onConfirm}>
            {t.confirm}
          </Button>
        </>
      }
    >
      {value && (
        <div className="desk-bookmark-import-content">
          <p className="desk-bookmark-import-filename" title={value.file.name}>
            {value.file.name}
          </p>
          {error && <Notice tone="error">{error}</Notice>}
          <div className="desk-bookmark-stats">
            {[
              { value: count?.folderCount ?? 0, label: t.statFolders },
              { value: count?.linkCount ?? 0, label: t.statLinks },
              { value: value.preview.skipped ?? 0, label: t.statSkipped },
            ].map((stat) => (
              <div key={stat.label} className="desk-bookmark-stat">
                <strong>{stat.value}</strong>
                <span>{stat.label}</span>
              </div>
            ))}
          </div>
          <Field label={t.scope}>
            <Select value={String(value.root)} onChange={(event) => onRoot(Number(event.currentTarget.value))}>
              <option value="0">{t.allOption(value.preview.linkCount ?? 0)}</option>
              {value.preview.roots?.map((root) => (
                <option key={root.id} value={root.id}>
                  {t.rootOption(root.title, root.linkCount)}
                </option>
              ))}
            </Select>
          </Field>
          <p className="desk-bookmark-import-note">{chosen ? t.importChosen(chosen.title) : t.importAll}</p>
          <p className="desk-bookmark-import-preservation">{t.preservation}</p>
        </div>
      )}
    </BookmarkDialog>
  );
}

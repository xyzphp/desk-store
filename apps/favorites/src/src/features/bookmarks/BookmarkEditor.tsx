import { useLayoutEffect, useRef } from 'react';
import {
  Button,
  Checkbox,
  Field,
  Icon,
  Inline,
  Input,
  Notice,
  Range,
  SegmentedControl,
  Select,
  Stack,
  useMessages,
} from '@xyzos/desk-ui';
import {
  bookmarkIcon,
  displayBookmarkIcon,
  bookmarkPath,
  safeBookmarkURL,
  type BookmarkEdit,
  type BookmarkNode,
} from './model';
import { useHost } from '../../host/HostProvider';
import { commonMessages } from '../../shared/i18n/locale';
import { bookmarksMessages, bookmarksText, type BookmarkMessages } from './locale';
import { prepareBookmarkIcon } from './icon';
import type { useBookmarkTask } from './useBookmarkTask';
import { BookmarkDialog } from './BookmarkDialog';

const folderDisplayOptions = (t: BookmarkMessages['editor']) =>
  [
    { value: 'card', label: t.displayCard },
    { value: 'icon', label: t.displayIcon },
    { value: 'title', label: t.displayTitle },
  ] satisfies { value: NonNullable<BookmarkNode['displayMode']>; label: string }[];

export function BookmarkEditor({
  draft,
  nodes,
  busy,
  canSave = true,
  error,
  showError = true,
  task,
  onChange,
  onSave,
  onClose,
}: {
  draft: BookmarkEdit | null;
  nodes: readonly BookmarkNode[];
  busy: boolean;
  canSave?: boolean;
  error: string;
  showError?: boolean;
  task: ReturnType<typeof useBookmarkTask>;
  onChange(patch: Partial<BookmarkEdit>): void;
  onSave(): void;
  onClose(): void;
}) {
  const host = useHost();
  const common = useMessages(commonMessages);
  const t = useMessages(bookmarksMessages);
  const name = useRef<HTMLInputElement>(null);
  const upload = useRef<HTMLInputElement>(null);
  const current = useRef(draft);
  useLayoutEffect(() => {
    current.current = draft;
  }, [draft]);
  // Async icon work is serialized by the page task and the modal cannot close while it runs.
  const original = nodes.find((node) => node.id === draft?.id);
  const preview = draft?.iconChanged
    ? displayBookmarkIcon(draft.icon)
    : original?.url === draft?.url
      ? displayBookmarkIcon(original?.iconData)
      : '';
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const parentOptions = nodes.filter(
    (node) => node.kind === 'folder' && (draft?.kind === 'link' || node.origin === 'manual'),
  );
  const title = draft?.id
    ? draft.kind === 'link'
      ? t.editLink
      : t.editor.renameFolder
    : draft?.kind === 'link'
      ? t.addLink
      : t.newFolder;
  function processIcon(file?: File) {
    if (!draft || !file) return;
    const source = draft;
    void task.run(async (signal, live) => {
      const icon = await prepareBookmarkIcon(file, signal);
      if (live() && current.current?.id === source.id) onChange({ icon, iconChanged: true });
    });
  }
  function extract() {
    if (!draft) return;
    const source = draft;
    void task.run(async (signal, live) => {
      const url = safeBookmarkURL(source.url);
      if (!url) throw new Error(bookmarksText().editor.validUrl);
      const result = await host.request<{ iconData: string }>('bookmarks/icons/extract', {
        method: 'POST',
        body: { url },
        signal,
        fallbackError: bookmarksText().editor.extractFailed,
      });
      if (live() && current.current?.id === source.id)
        onChange({ icon: bookmarkIcon(result.iconData), iconChanged: true });
    });
  }
  return (
    <BookmarkDialog
      open={!!draft}
      title={title}
      className="desk-bookmark-edit-modal"
      busy={busy}
      initialFocus={name}
      onCancel={onClose}
      footer={
        <>
          <Button disabled={busy} onClick={onClose}>
            {common.cancel}
          </Button>
          <Button variant="primary" disabled={busy || !canSave} onClick={onSave}>
            {common.save}
          </Button>
        </>
      }
    >
      {draft && (
        <Stack gap="md">
          {showError && error && <Notice tone="error">{error}</Notice>}
          <Field label={t.editor.name}>
            <Input
              ref={name}
              value={draft.name}
              maxLength={200}
              required
              autoComplete="off"
              onChange={(event) => onChange({ name: event.currentTarget.value })}
            />
          </Field>
          {draft.kind === 'link' && (
            <>
              <Field label={t.editor.url}>
                <Input
                  type="url"
                  value={draft.url}
                  maxLength={2048}
                  placeholder="https://"
                  autoComplete="url"
                  onChange={(event) => onChange({ url: event.currentTarget.value })}
                />
              </Field>
              <Field label={t.editor.openMode}>
                <Select
                  value={draft.openMode}
                  onChange={(event) => onChange({ openMode: event.currentTarget.value as BookmarkEdit['openMode'] })}
                >
                  <option value="tab">{t.editor.openTab}</option>
                  <option value="current">{t.editor.openCurrent}</option>
                  <option value="iframe">{t.editor.openEmbed}</option>
                </Select>
              </Field>
              <Field label={t.editor.siteIcon}>
                <Inline>
                  {preview ? (
                    <img className="desk-bookmark-preview-icon" src={preview} alt={t.editor.currentIcon} />
                  ) : (
                    <span>{t.editor.noIcon}</span>
                  )}
                  <Button icon="globe-2" onClick={extract}>
                    {t.editor.extract}
                  </Button>
                  <Button icon="upload" onClick={() => upload.current?.click()}>
                    {t.editor.uploadIcon}
                  </Button>
                  <Button icon="rotate-ccw" onClick={() => onChange({ icon: '', iconChanged: true })}>
                    {common.reset}
                  </Button>
                  <input
                    ref={upload}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    hidden
                    aria-label={t.editor.selectIcon}
                    onChange={(event) => {
                      const file = event.currentTarget.files?.[0];
                      event.currentTarget.value = '';
                      processIcon(file);
                    }}
                  />
                </Inline>
              </Field>
            </>
          )}
          {draft.kind === 'folder' && (
            <>
              <Field label={t.editor.groupLinkStyle}>
                <SegmentedControl
                  aria-label={t.editor.groupLinkStyleAria}
                  options={folderDisplayOptions(t.editor)}
                  value={draft.displayMode}
                  onChange={(displayMode) => onChange({ displayMode })}
                />
              </Field>
              {draft.displayMode === 'card' && (
                <Checkbox
                  checked={draft.showDomain}
                  onChange={(event) => onChange({ showDomain: event.currentTarget.checked })}
                >
                  {t.showDomain}
                </Checkbox>
              )}
              {draft.displayMode !== 'title' && (
                <div className="desk-bookmark-size-control">
                  <div className="desk-bookmark-size-head">
                    <label htmlFor="desk-bookmark-icon-size">{t.iconSize}</label>
                    <output htmlFor="desk-bookmark-icon-size">{draft.iconSize} px</output>
                  </div>
                  <Range
                    id="desk-bookmark-icon-size"
                    aria-label={t.editor.iconSizeAria}
                    value={draft.iconSize}
                    min={16}
                    max={48}
                    step={2}
                    onValueChange={(iconSize) => iconSize !== null && onChange({ iconSize })}
                  />
                  <div className="desk-bookmark-size-preview" data-mode={draft.displayMode}>
                    <span className="desk-bookmark-size-icon" style={{ width: draft.iconSize, height: draft.iconSize }}>
                      <Icon name="globe-2" />
                    </span>
                    <span className="desk-bookmark-size-copy">
                      <strong>{t.editor.sampleLink}</strong>
                      {draft.displayMode === 'card' && <span>www.example.com</span>}
                    </span>
                    {draft.displayMode === 'card' && <Icon name="external-link" />}
                  </div>
                </div>
              )}
            </>
          )}
          {!draft.id && (
            <Field label={t.editor.location}>
              <Select
                value={String(draft.parent)}
                onChange={(event) => onChange({ parent: Number(event.currentTarget.value) })}
              >
                <option value="0">{t.allBookmarks}</option>
                {parentOptions.map((node) => (
                  <option key={node.id} value={node.id}>
                    {bookmarkPath(node, byId)
                      .map((item) => item.title)
                      .join(' / ')}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </Stack>
      )}
    </BookmarkDialog>
  );
}

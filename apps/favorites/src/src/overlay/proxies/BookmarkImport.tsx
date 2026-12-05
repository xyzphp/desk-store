import { useEffect, useRef } from 'react';
import type { BookmarkImport as Original } from '../../features/bookmarks/BookmarkImport';
import { useOverlayRequest } from '../useOverlayRequest';

/** 导入确认在顶层浮层中以原组件选择根目录；确认后由本页面继续导入（文件留在本页面），失败时带错误重新打开。 */
export function BookmarkImport({ value, busy, error, onRoot, onConfirm, onCancel }: Parameters<typeof Original>[0]) {
  const pendingRoot = useRef<number | null>(null);
  useOverlayRequest(
    value && !busy && pendingRoot.current === null
      ? { kind: 'import', preview: value.preview, root: value.root, fileName: value.file.name, error }
      : null,
    '',
    (result) => {
      const root = result && typeof result === 'object' ? (result as { root?: unknown }).root : undefined;
      if (typeof root !== 'number') {
        onCancel();
        return;
      }
      if (value?.root === root) {
        onConfirm();
        return;
      }
      pendingRoot.current = root;
      onRoot(root);
    },
  );
  useEffect(() => {
    if (pendingRoot.current === null || value?.root !== pendingRoot.current) return;
    pendingRoot.current = null;
    onConfirm();
  }, [onConfirm, value?.root]);
  return null;
}

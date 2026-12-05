import { useQueryClient } from '@tanstack/react-query';
import type { BookmarkEditor as Original } from '../../features/bookmarks/BookmarkEditor';
import { useOverlayRequest } from '../useOverlayRequest';

/** 编辑弹窗在顶层浮层中以原组件打开（overlay/ 页面），保存成功后刷新收藏库并关闭本地草稿。 */
export function BookmarkEditor({ draft, onClose }: Parameters<typeof Original>[0]) {
  const client = useQueryClient();
  useOverlayRequest(draft ? { kind: 'edit', draft } : null, '', (result) => {
    if (result && typeof result === 'object' && (result as { saved?: unknown }).saved === true)
      void client.invalidateQueries({ queryKey: ['bookmark-library'] });
    onClose();
  });
  return null;
}

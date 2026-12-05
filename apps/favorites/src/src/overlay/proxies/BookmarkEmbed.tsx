import type { BookmarkEmbed as Original } from '../../features/bookmarks/BookmarkEmbed';
import { useOverlayRequest } from '../useOverlayRequest';

/** 网页预览窗口在顶层浮层中以原组件打开，大小与位置相对整个视口。 */
export function BookmarkEmbed({ node, onClose }: Parameters<typeof Original>[0]) {
  useOverlayRequest({ kind: 'embed', node: { id: node.id, kind: node.kind, title: node.title, url: node.url } }, node.title, () =>
    onClose(),
  );
  return null;
}

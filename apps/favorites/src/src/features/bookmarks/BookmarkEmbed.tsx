import { useState } from 'react';
import { IconButton, useMessages, WindowDialog, type WindowGeometry } from '@xyzos/desk-ui';
import { safeBookmarkURL, type BookmarkNode } from './model';
import { bookmarksMessages } from './locale';

function initialGeometry(): WindowGeometry {
  const viewportWidth = typeof window === 'undefined' ? 1280 : window.innerWidth;
  const viewportHeight = typeof window === 'undefined' ? 800 : window.innerHeight;
  const width = Math.max(1, Math.min(1120, viewportWidth - 40));
  const height = Math.max(1, Math.min(780, viewportHeight - 40));
  return { x: (viewportWidth - width) / 2, y: (viewportHeight - height) / 2, width, height };
}

/** The web preview retains the original sandbox, titlebar actions, and viewport-sized window. */
export function BookmarkEmbed({ node, onClose }: { node: BookmarkNode; onClose(): void }) {
  const t = useMessages(bookmarksMessages).embed;
  const [geometry, setGeometry] = useState<WindowGeometry>(initialGeometry);
  const [maximized, setMaximized] = useState(false);
  const url = safeBookmarkURL(node.url ?? '');
  return (
    <WindowDialog
      open
      title={node.title}
      geometry={geometry}
      onGeometryChange={setGeometry}
      maximized={maximized}
      onToggleMaximize={() => setMaximized((value) => !value)}
      titlebarControls={['close', 'maximize']}
      titlebarActions={
        <IconButton
          className="desk-bookmark-embed-open"
          icon="external-link"
          label={t.openTab}
          onClick={() => {
            if (url) window.open(url, '_blank', 'noopener,noreferrer');
          }}
        />
      }
      scrollable={false}
      className="desk-bookmark-embed-window"
      onCancel={onClose}
    >
      <iframe
        className="desk-bookmark-embed"
        title={t.previewTitle}
        src={url}
        sandbox="allow-forms allow-scripts allow-popups allow-downloads"
        referrerPolicy="no-referrer"
      />
    </WindowDialog>
  );
}

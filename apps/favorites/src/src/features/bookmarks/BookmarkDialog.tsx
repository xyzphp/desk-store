import type { ReactNode, RefObject } from 'react';
import { Modal } from '@xyzos/desk-ui';
import { useHostAppearance } from '../../platform/appearance';

export function BookmarkDialog({
  open,
  title,
  children,
  footer,
  onCancel,
  busy = false,
  initialFocus,
  className,
}: {
  open: boolean;
  title: string;
  children?: ReactNode;
  footer?: ReactNode;
  onCancel: () => void;
  busy?: boolean;
  initialFocus?: RefObject<HTMLElement | null>;
  className?: string;
}) {
  const { chrome } = useHostAppearance();
  return (
    <Modal
      open={open}
      title={title}
      busy={busy}
      initialFocus={initialFocus}
      titlebarPlatform={chrome}
      onCancel={onCancel}
      footer={footer}
      className={className ? `desk-bookmark-modal ${className}` : 'desk-bookmark-modal'}
    >
      <div className="desk-bookmark-modal-body">{children}</div>
    </Modal>
  );
}

import type { ReactNode, RefObject } from 'react';
import { Modal, WindowTitlebar } from '@xyzos/desk-ui';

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
  return (
    <Modal
      open={open}
      title={title}
      busy={busy}
      initialFocus={initialFocus}
      closable={false}
      onCancel={onCancel}
      footer={footer}
      className={className ? `desk-bookmark-modal ${className}` : 'desk-bookmark-modal'}
    >
      <WindowTitlebar className="desk-bookmark-modal-titlebar" title={title} controls={['close']} onClose={onCancel} />
      <div className="desk-bookmark-modal-body">{children}</div>
    </Modal>
  );
}

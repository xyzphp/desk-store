import { Button, EmptyState, IconButton, Notice, Stack, Toolbar, ToolbarActions } from '@xyzos/desk-ui';

export function EmptyWithActions({ children, actions }) {
  const message = <EmptyState compact>{children}</EmptyState>;
  if (!actions) return message;
  return (
    <Stack align="center" gap="sm">
      {message}
      {actions}
    </Stack>
  );
}

/** 右侧内容的标题行：窄窗口有返回按钮，名称过长时省略，右边放操作。 */
export function DetailHeader({ title, note, tip, text, onBack, children }) {
  return (
    <Toolbar className="cs-header" title={
      <span className="cs-title">
        <IconButton className="cs-back" icon="chevron-left" variant="quiet" label={text.back} onClick={onBack} />
        <span className="cs-ellipsis" title={tip}>{title}</span>
        {note}
      </span>
    }>
      {children ? <ToolbarActions>{children}</ToolbarActions> : null}
    </Toolbar>
  );
}

/** 第一次读取时的加载、失败与空状态；已有数据时返回 null。 */
export function LoadState({ state, text }) {
  if (state.error && !state.data) {
    return (
      <div className="cs-pad">
        <Stack gap="sm" align="start">
          <Notice tone="error">{state.error}</Notice>
          <Button size="sm" onClick={state.reload}>{text.retry}</Button>
        </Stack>
      </div>
    );
  }
  return state.data ? null : <EmptyState role="status">{text.loading}</EmptyState>;
}

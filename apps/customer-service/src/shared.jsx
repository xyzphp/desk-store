import { Button, EmptyState, HelpTip, Notice, Stack, Toolbar, ToolbarActions } from '@xyzos/desk-ui';

/** 页面标题行：左边标题（可带问号），右边操作。 */
export function PageHeader({ title, tip, children }) {
  return (
    <Toolbar className="cs-header" title={<span className="cs-title">{title}{tip ? <HelpTip text={tip} /> : null}</span>}>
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

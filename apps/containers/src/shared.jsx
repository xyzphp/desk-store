import { Button, EmptyState, HelpTip, Notice, Stack, Tag, Toolbar, ToolbarActions } from '@xyzos/desk-ui';

const stateTones = { running: 'success', restarting: 'warning', paused: 'warning', exited: 'muted', created: 'muted', dead: 'danger', removing: 'warning' };

export function isUnhealthy(item) {
  return item.state === 'dead' || item.state === 'restarting' || /unhealthy/i.test(item.status || '');
}

export function StateTag({ item, text }) {
  if (isUnhealthy(item)) return <Tag tone="danger" shape="pill" dot>{text.states.unhealthy}</Tag>;
  return <Tag tone={stateTones[item.state] ?? 'muted'} shape="pill" dot>{text.states[item.state] ?? item.state}</Tag>;
}

export function CategoryTip({ category, text }) {
  const tip = text.categoryTips[category];
  return tip ? <HelpTip text={tip} /> : null;
}

/** 页面标题行：左边标题（可带问号），右边操作。 */
export function PageHeader({ title, tip, children }) {
  return (
    <Toolbar className="cm-header" title={<span className="cm-title">{title}{tip ? <HelpTip text={tip} /> : null}</span>}>
      {children ? <ToolbarActions>{children}</ToolbarActions> : null}
    </Toolbar>
  );
}

/** 详情摘要：每项标签在上、值在下，放不下时换行；长值单行省略，完整值放在 title 里。 */
export function Facts({ children }) {
  return <dl className="cm-facts">{children}</dl>;
}

export function Fact({ label, title, wide, children }) {
  const plain = typeof children === 'string' || typeof children === 'number';
  return (
    <div className={wide ? 'cm-fact is-wide' : 'cm-fact'}>
      <dt>{label}</dt>
      <dd title={title}>{plain ? <span className="cm-fact-text">{children}</span> : children}</dd>
    </div>
  );
}

export function LoadState({ state, text, empty }) {
  if (state.error && !state.data) {
    return (
      <div className="cm-pad">
        <Stack gap="sm" align="start">
          <Notice tone="error">{state.error}</Notice>
          <Button size="sm" onClick={state.reload}>{text.retry}</Button>
        </Stack>
      </div>
    );
  }
  if (!state.data) return <EmptyState role="status">{text.loading}</EmptyState>;
  return empty ? <EmptyState>{empty}</EmptyState> : null;
}

/** 校验数字输入范围；空值返回 0（表示不限）。 */
export function clampNumber(value, lo, hi) {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return 0;
  return Math.min(hi, Math.max(lo, Math.round(number)));
}

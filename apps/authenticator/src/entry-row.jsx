import { ExpiringValue, IconButton, Panel, Switch, Text } from '@xyzos/desk-ui';
import { entryDetails } from './entry-details.jsx';

async function copyCode(code) {
  try {
    await navigator.clipboard.writeText(code);
    return;
  } catch {
    // Opaque frames can also support a user-initiated copy operation.
  }
  const focus = document.activeElement;
  const field = document.createElement('textarea');
  field.className = 'clipboard-buffer';
  field.value = code;
  field.readOnly = true;
  document.body.append(field);
  try {
    field.select();
    if (!document.execCommand('copy')) throw new Error('无法访问剪贴板');
  } finally {
    field.remove();
    if (focus instanceof HTMLElement) focus.focus({ preventScroll: true });
  }
}

export function EntryRow({
  entry,
  now,
  compact,
  layout = 'list',
  hidden,
  onHiddenChange = undefined,
  onEdit,
  onDelete,
  onPin,
  busy,
}) {
  const remainingMS = Math.max(0, entry.expiresAt - now);
  const period = entry.periodMs || 30_000;
  const details = entryDetails(entry);
  const site = details.siteUrl.replace(/^https?:\/\//, '').replace(/\/$/, '');
  const hasIdentity = !!(details.name || details.account || site);
  const identityLabel = details.name || details.account || site;
  const codeLabel = identityLabel ? `${identityLabel} 的验证码` : '验证码';
  const copy = (code) => {
    if (performance.now() >= entry.expiresAt) throw new Error('口令已过期，请等待更新');
    return copyCode(code);
  };
  const midpoint = Math.ceil(entry.code.length / 2);
  const displayed = `${entry.code.slice(0, midpoint)} ${entry.code.slice(midpoint)}`;
  const cardLayout = !compact && layout === 'grid';
  const rowContent = (
    <>
      {hasIdentity && (
        <div className="otp-identity">
          {(details.name || site) && (
            <div className="otp-heading">
              {details.name && (
                <Text strong size="lg" ellipsis title={details.name}>
                  {details.name}
                </Text>
              )}
              {site && (
                <Text tone="muted" size="sm" ellipsis title={`站点地址 ${details.siteUrl}`}>
                  {site}
                </Text>
              )}
            </div>
          )}
          {details.account && (
            <Text tone="muted" ellipsis title={`账号名 ${details.account}`}>
              {details.account}
            </Text>
          )}
        </div>
      )}
      <ExpiringValue
        className="otp-credential"
        label={codeLabel}
        value={entry.code}
        displayValue={displayed}
        remainingMs={remainingMS}
        durationMs={period}
        hidden={hidden}
        revealable
        onHiddenChange={onHiddenChange}
        onCopy={copy}
      />
      {!compact && (
        <div className="otp-actions">
          <Switch
            checked={entry.onDesktop}
            disabled={busy}
            onCheckedChange={() => onPin(entry)}
            aria-label={identityLabel ? `在桌面卡片显示 ${identityLabel}` : '在桌面卡片显示此口令'}
          >
            桌面显示
          </Switch>
          <div className="otp-management">
            <IconButton
              icon="pencil"
              variant="quiet"
              disabled={busy}
              label={identityLabel ? `编辑 ${identityLabel}` : '编辑口令'}
              onClick={() => onEdit(entry)}
            />
            <IconButton
              icon="trash-2"
              variant="quiet"
              disabled={busy}
              label={identityLabel ? `删除 ${identityLabel}` : '删除口令'}
              onClick={() => onDelete(entry)}
            />
          </div>
        </div>
      )}
    </>
  );

  return (
    <li
      className={
        cardLayout
          ? 'otp-grid-item'
          : `otp-row${compact ? ' otp-row-compact' : ''}${hasIdentity ? '' : ' otp-row-code-only'}`
      }
    >
      {cardLayout ? (
        <Panel className="otp-card-panel" aria-label={codeLabel}>
          {rowContent}
        </Panel>
      ) : (
        rowContent
      )}
    </li>
  );
}

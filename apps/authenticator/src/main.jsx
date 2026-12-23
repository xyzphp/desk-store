import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  IconButton,
  List,
  Modal,
  Notice,
  SearchField,
  SegmentedControl,
  Switch,
  Text,
  Toolbar,
  ToolbarActions,
  Workspace,
} from '@xyzos/desk-ui';
import { backendJSON, connect, reportActivity, reportWidgetHeight } from './bridge.js';
import { EnrollmentForm } from './enrollment-form.jsx';
import { useEntries } from './use-entries.js';
import { useViewState } from './use-view-state.js';
import { EntryDetailsFields, entryDetails } from './entry-details.jsx';
import { useDesktopWidget } from './use-desktop-widget.js';
import { EntryRow } from './entry-row.jsx';
import { WindowGuide } from './window-guide.jsx';
import './style.css';

const layoutOptions = [
  { value: 'grid', label: '卡片' },
  { value: 'list', label: '列表' },
];

function App({ mode, workspaceState, appearance }) {
  const compact = mode === 'widget';
  const { view, update, error: workspaceError } = useViewState(mode, workspaceState);
  const desktopWidget = useDesktopWidget(mode);
  const [version, setVersion] = useState(0);
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);
  const [mutationError, setMutationError] = useState('');
  const container = useRef(null);
  const alive = useRef(true);
  const { entries, error, loading, now } = useEntries(mode, version);
  const refresh = () => setVersion((current) => current + 1);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useEffect(() => {
    if (!compact || !container.current) return;
    let lastHeight = 0;
    const observer = new ResizeObserver(() => {
      const height = Math.ceil(container.current?.getBoundingClientRect().height || 0);
      if (height && height !== lastHeight) {
        lastHeight = height;
        reportWidgetHeight(height);
      }
    });
    observer.observe(container.current);
    return () => observer.disconnect();
  }, [compact]);

  async function mutate(entry, method, data) {
    if (busy) return;
    setBusy(true);
    setMutationError('');
    try {
      await backendJSON(`/entries/${entry.id}`, method, data);
      if (!alive.current) return;
      setDeleting(null);
      update({
        editingID: '',
        editingName: '',
        editingSiteURL: '',
        editingAccount: '',
      });
      refresh();
    } catch (failure) {
      if (alive.current) setMutationError(failure.message);
    } finally {
      if (alive.current) setBusy(false);
    }
  }

  const query = view.search.trim().toLocaleLowerCase();
  const filtered = compact
    ? entries
    : entries.filter((entry) =>
        [entry.name, entry.account, entry.siteUrl].filter(Boolean).join(' ').toLocaleLowerCase().includes(query),
      );
  const editing = entries.find((entry) => entry.id === view.editingID);
  const privacyLabel = view.hidden ? '显示验证码' : '隐藏验证码';
  const listLayout =
    filtered.length === 1
      ? 'otp-list-single'
      : filtered.length > 1 && filtered.length <= 4
        ? 'otp-list-balanced'
        : '';
  const entryLayoutClass = compact ? '' : view.layout === 'grid' ? 'otp-list-grid' : listLayout;

  return (
    <Workspace
      className={compact ? 'authenticator-card' : 'authenticator-window'}
      onPointerDown={compact ? undefined : (event) => reportActivity(event.nativeEvent)}
      onKeyDown={compact ? undefined : (event) => reportActivity(event.nativeEvent)}
    >
      <div ref={container} className="authenticator-content">
        {!compact && (
          <Toolbar>
            <div className="authenticator-title">
              <h1>我的验证码</h1>
              <Text tone="muted" size="sm">
                {filtered.length} 个口令
              </Text>
            </div>
            <ToolbarActions>
              <IconButton
                icon={view.hidden ? 'eye' : 'eye-off'}
                label={privacyLabel}
                variant="quiet"
                pressed={view.hidden}
                data-guide="privacy"
                onClick={() => update({ hidden: !view.hidden, entryHidden: {} })}
              />
              <IconButton icon="refresh-cw" label="刷新口令" variant="quiet" onClick={refresh} disabled={loading} />
              <IconButton
                variant="quiet"
                icon="plus"
                label="添加口令"
                data-guide="add"
                onClick={() => update({ addOpen: true })}
              />
            </ToolbarActions>
          </Toolbar>
        )}
        <div className={compact ? 'authenticator-card-content' : 'authenticator-body'}>
          {!compact && (
            <div className="authenticator-search">
              <SearchField
                label="搜索口令名称、站点或账号"
                placeholder="搜索名称、站点或账号"
                value={view.search}
                maxLength={100}
                onChange={(event) => update({ search: event.target.value })}
              />
              <div className="authenticator-search-options">
                <span data-guide="desktop">
                  <Switch
                    checked={desktopWidget.visible}
                    disabled={desktopWidget.loading || desktopWidget.busy}
                    onCheckedChange={(visible) => void desktopWidget.setVisible(visible)}
                  >
                    显示桌面卡片
                  </Switch>
                </span>
                <SegmentedControl
                  aria-label="口令视图"
                  options={layoutOptions}
                  value={view.layout}
                  onChange={(layout) => update({ layout })}
                />
              </div>
            </div>
          )}
          {error && <Notice tone="error">{error}</Notice>}
          {!compact && desktopWidget.error && <Notice tone="error">{desktopWidget.error}</Notice>}
          {workspaceError && <Notice tone="warning">{workspaceError}</Notice>}
          {mutationError && !editing && !deleting && <Notice tone="error">{mutationError}</Notice>}
          {loading && <p role="status">正在读取口令…</p>}
          {!error && !loading && !filtered.length && (
            <EmptyState>
              {entries.length ? '没有匹配的口令' : compact ? '在应用中开启口令的「桌面显示」。' : '还没有保存口令'}
            </EmptyState>
          )}
          {filtered.length > 0 && (
            <List className={`otp-list ${entryLayoutClass}`} aria-label={compact ? '桌面口令' : '已保存口令'}>
              {filtered.map((entry) => (
                <EntryRow
                  key={entry.id}
                  entry={entry}
                  now={now}
                  compact={compact}
                  layout={compact ? 'list' : view.layout}
                  hidden={compact ? undefined : (view.entryHidden[entry.id] ?? view.hidden)}
                  onHiddenChange={
                    compact
                      ? undefined
                      : (hidden) =>
                          update({
                            entryHidden: {
                              ...Object.fromEntries(
                                Object.entries(view.entryHidden).filter(([id]) =>
                                  entries.some((item) => item.id === id),
                                ),
                              ),
                              [entry.id]: hidden,
                            },
                          })
                  }
                  busy={busy}
                  onPin={(item) => void mutate(item, 'PATCH', { onDesktop: !item.onDesktop })}
                  onEdit={(item) => {
                    const details = entryDetails(item);
                    setMutationError('');
                    update({
                      editingID: item.id,
                      editingName: details.name,
                      editingSiteURL: details.siteUrl,
                      editingAccount: details.account,
                    });
                  }}
                  onDelete={(item) => {
                    setMutationError('');
                    setDeleting(item);
                  }}
                />
              ))}
            </List>
          )}
        </div>
      </div>
      {!compact && view.addOpen && (
        <EnrollmentForm
          titlebarPlatform={appearance.windowPlatform}
          details={{
            name: view.addName,
            siteUrl: view.addSiteURL,
            account: view.addAccount,
          }}
          onDetailsChange={(changes) =>
            update({
              addName: changes.name ?? view.addName,
              addSiteURL: changes.siteUrl ?? view.addSiteURL,
              addAccount: changes.account ?? view.addAccount,
            })
          }
          onCancel={() =>
            update({
              addOpen: false,
              addName: '',
              addSiteURL: '',
              addAccount: '',
            })
          }
          onSaved={() => {
            update({
              addOpen: false,
              addName: '',
              addSiteURL: '',
              addAccount: '',
              search: '',
            });
            refresh();
          }}
        />
      )}
      {!compact && editing && (
        <Modal
          open
          title="编辑口令信息"
          titlebarPlatform={appearance.windowPlatform}
          size="sm"
          busy={busy}
          onCancel={() =>
            update({
              editingID: '',
              editingName: '',
              editingSiteURL: '',
              editingAccount: '',
            })
          }
        >
          <form
            className="enrollment-form"
            autoComplete="off"
            onSubmit={(event) => {
              event.preventDefault();
              void mutate(editing, 'PATCH', {
                name: view.editingName,
                siteUrl: view.editingSiteURL,
                account: view.editingAccount,
              });
            }}
          >
            <EntryDetailsFields
              disabled={busy}
              value={{
                name: view.editingName,
                siteUrl: view.editingSiteURL,
                account: view.editingAccount,
              }}
              onChange={(changes) =>
                update({
                  editingName: changes.name ?? view.editingName,
                  editingSiteURL: changes.siteUrl ?? view.editingSiteURL,
                  editingAccount: changes.account ?? view.editingAccount,
                })
              }
            />
            {mutationError && <Notice tone="error">{mutationError}</Notice>}
            <div className="dialog-actions">
              <Button
                disabled={busy}
                onClick={() =>
                  update({
                    editingID: '',
                    editingName: '',
                    editingSiteURL: '',
                    editingAccount: '',
                  })
                }
              >
                取消
              </Button>
              <Button type="submit" variant="primary" disabled={busy}>
                {busy ? '保存中…' : '保存'}
              </Button>
            </div>
          </form>
        </Modal>
      )}
      {!compact && deleting && (
        <ConfirmDialog
          open
          title="删除口令？"
          danger
          busy={busy}
          error={mutationError}
          message={`${deleting.name ? `删除「${deleting.name}」后` : '删除此口令后'}，它也会从桌面卡片移除，需要重新导入密钥才能恢复。`}
          confirmLabel="确认删除"
          cancelLabel="取消"
          onCancel={() => setDeleting(null)}
          onConfirm={() => void mutate(deleting, 'DELETE')}
        />
      )}
      {!compact && <WindowGuide />}
    </Workspace>
  );
}

const root = createRoot(document.getElementById('root'));
connect((context) => root.render(<App key={context.mode} {...context} />));

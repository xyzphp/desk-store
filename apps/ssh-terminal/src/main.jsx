import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Badge, Button, ConfigProvider, EmptyState, IconButton, List, ListItem, Notice, SearchField, SegmentedControl,
  Sidebar, Toolbar, ToolbarActions, Tour, Workspace,
} from '@xyzos/desk-ui';
import { connect, platform, terminal } from './bridge.js';
import { ConnectionForm } from './connection-form.jsx';
import { CommandForm } from './command-form.jsx';
import { messages } from './messages.js';
import { TerminalView, terminalKeys } from './terminal-view.jsx';
import { RemoteFiles } from './remote-files.jsx';
import './style.css';

function App({ context }) {
  const text = messages[context.locale] ?? messages['zh-CN'];
  const platformName = context.theme?.windowPlatform;
  const initial = context.workspaceState ?? {};
  const [connections, setConnections] = useState([]);
  const [canManage, setCanManage] = useState(false);
  const [legacyUnconfigured, setLegacyUnconfigured] = useState(false);
  const [selected, setSelected] = useState(typeof initial.selected === 'string' ? initial.selected : '');
  const [page, setPage] = useState(initial.selected || initial.edit ? 'main' : 'menu');
  const [filter, setFilter] = useState(['private', 'shared'].includes(initial.filter) ? initial.filter : 'all');
  const [query, setQuery] = useState(typeof initial.query === 'string' ? initial.query : '');
  const [connectionsCollapsed, setConnectionsCollapsed] = useState(initial.connectionsCollapsed === true);
  const [terminalTheme, setTerminalTheme] = useState(() =>
    ['system', 'light', 'dark'].includes(initial.terminalTheme) ? initial.terminalTheme : 'system');
  const [loading, setLoading] = useState(true);
  const [dialog, setDialog] = useState(() => initial.edit && typeof initial.edit === 'object' ? {
    draft: initial.edit.draft, connectionID: initial.edit.connectionID,
  } : undefined);
  const [error, setError] = useState('');
  const [terminalError, setTerminalError] = useState('');
  const [checkingKey, setCheckingKey] = useState(false);
  const [terminalState, setTerminalState] = useState(null);
  const [sessionId, setSessionId] = useState('');
  const [pane, setPane] = useState(initial.pane === 'files' ? 'files' : 'terminal');
  const [fileLocation, setFileLocation] = useState(() => {
    const value = initial.fileLocation;
    return value && typeof value.connectionId === 'string' && typeof value.path === 'string' &&
      value.path.startsWith('/') && value.path.length <= 4096 ? value : undefined;
  });
  const saveFileLocation = useCallback((connectionId, path) => setFileLocation({ connectionId, path }), []);
  const [tour, setTour] = useState(false);
  const [commandDialog, setCommandDialog] = useState(null);
  const [deletingCommand, setDeletingCommand] = useState(false);
  const [editorBusy, setEditorBusy] = useState(false);
  const editorNavigation = useRef(false);
  const editorSequence = useRef(0);
  const editorTrigger = useRef(null);
  const control = useRef(null);
  const openAfterTrust = useRef(null);
  const sidebar = useRef(null);
  const main = useRef(null);
  const commandList = useRef(null);
  const themeButton = useRef(null);
  const viewSwitcher = useRef(null);
  const connectionToggle = useRef(null);
  const focusConnectionToggle = useRef(false);
  const requestSequence = useRef(0);
  const haveLoaded = useRef(false);
  const selectedConnection = connections.find((item) => item.id === selected);
  const canConnect = !legacyUnconfigured && selectedConnection?.canConnect !== false;
  const activeView = selectedConnection && `${selectedConnection.id}:${selectedConnection.revision}`;
  const onStatus = useCallback((status) => setTerminalState({ view: activeView, status }), [activeView]);
  const status = terminalState && terminalState.view === activeView ? terminalState.status : 'disconnected';
  const connected = Boolean(selectedConnection) && status === 'connected';
  const connecting = Boolean(selectedConnection) && status === 'connecting';
  const systemTheme = context.theme?.theme === 'dark' ? 'dark' : 'light';
  const resolvedTheme = terminalTheme === 'system' ? systemTheme : terminalTheme;
  const themeModes = [
    { value: 'system', label: text.followSystem, icon: 'monitor' },
    { value: 'light', label: text.light, icon: 'sun' },
    { value: 'dark', label: text.dark, icon: 'moon' },
  ];
  const themeIndex = themeModes.findIndex((mode) => mode.value === terminalTheme);
  const currentThemeMode = themeModes[themeIndex];
  const nextThemeMode = themeModes[(themeIndex + 1) % themeModes.length];

  const reload = useCallback(async () => {
    const sequence = ++requestSequence.current;
    setLoading(true);
    setError('');
    try {
      const data = await terminal('list');
      if (sequence !== requestSequence.current) return;
      setConnections(data.connections);
      setCanManage(data.canManage ?? true);
      setLegacyUnconfigured(data.canManage === undefined && data.configured === false);
      haveLoaded.current = true;
      setSelected((id) => data.connections.some((item) => item.id === id) ? id : '');
      setDialog((current) => {
        if (!current?.connectionID) return current;
        const owned = data.connections.find((item) => item.id === current.connectionID && item.owned);
        return owned && (data.canManage ?? true) ? { ...current, connection: owned, connectionID: undefined } : undefined;
      });
    } catch (failure) {
      if (sequence === requestSequence.current) setError(failure.message);
    } finally {
      if (sequence === requestSequence.current) setLoading(false);
    }
  }, []);
  useEffect(() => { void reload(); return () => { requestSequence.current++; }; }, [reload]);

  useEffect(() => {
    if (loading || !haveLoaded.current) return;
    const save = () => void platform('workspace.state', 'save', {
      selected, filter, query, terminalTheme, connectionsCollapsed, pane, fileLocation,
      ...(dialog ? { edit: { connectionID: dialog.connection?.id, draft: dialog.draft } } : {}),
    }).catch(() => {});
    save();
    window.addEventListener('pagehide', save);
    return () => window.removeEventListener('pagehide', save);
  }, [selected, filter, query, terminalTheme, connectionsCollapsed, pane, fileLocation, loading, dialog]);
  useEffect(() => {
    setTerminalError('');
    if (openAfterTrust.current && openAfterTrust.current === activeView) {
      openAfterTrust.current = null;
      void control.current?.open();
    }
    // The selected TerminalView initializes its control after mounting.
  }, [activeView]);
  useEffect(() => {
    if (context.helpRequest !== undefined) {
      setConnectionsCollapsed(false);
      setTour(true);
    }
  }, [context.helpRequest]);
  useEffect(() => { setTour(false); }, [pane, dialog?.draft?.editorTab]);
  useEffect(() => {
    if (focusConnectionToggle.current) {
      connectionToggle.current?.focus();
      focusConnectionToggle.current = false;
    }
  }, [connectionsCollapsed]);
  useEffect(() => {
    if (!dialog && editorTrigger.current?.isConnected) {
      editorTrigger.current.focus();
      editorTrigger.current = null;
    }
  }, [dialog]);
  useEffect(() => {
    if (!dialog && !commandDialog) return;
    const warn = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dialog, commandDialog]);

  async function save(profile) {
    const saved = await terminal('save', profile);
    setConnections((current) => [...current.filter((item) => item.id !== saved.id), saved]);
    setPage('main');
    setSelected(saved.id);
    setDialog(undefined);
  }

  async function navigateConnection(connection, editing, trigger) {
    if (editorBusy || editorNavigation.current) return;
    editorNavigation.current = true;
    try {
      if (dialog && !(await platform('ui', 'confirm', {
        title: text.discardTitle, message: text.discardEdit, defaultCancel: true,
      }))) return;
      setPage('main');
      if (editing) editorTrigger.current = trigger;
      setDialog(editing ? { connection, instance: ++editorSequence.current } : undefined);
      if (connection) setSelected(connection.id);
    } catch (failure) {
      setError(failure.message);
    } finally {
      editorNavigation.current = false;
    }
  }

  function toggleConnections() {
    setPage('main');
    focusConnectionToggle.current = true;
    setConnectionsCollapsed((current) => !current);
  }

  async function remove(item) {
    try {
      if (!(await platform('ui', 'confirm', { title: text.remove, message: text.deletePrompt(item.name), danger: true }))) return;
      await terminal('delete', { id: item.id, revision: item.revision });
      setConnections((current) => current.filter(({ id }) => id !== item.id));
      setSelected((current) => current === item.id ? '' : current);
    } catch (failure) {
      setError(failure.message);
    }
  }

  async function saveCommands(connection, commands) {
    const { id, revision, commands: before } = connection;
    const saved = await terminal('commands', { id, revision, before, commands });
    setConnections((current) => current.map((entry) =>
      entry.id === id && entry.revision === revision && entry.commands === before ? { ...entry, commands: saved.commands } : entry));
  }

  async function deleteCommand(connection, index) {
    setDeletingCommand(true);
    try {
      const confirmed = await platform('ui', 'confirm', {
        title: text.remove, message: text.deleteCommandPrompt(connection.commands[index].name), danger: true,
      });
      if (confirmed) await saveCommands(connection, connection.commands.filter((_, position) => position !== index));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setDeletingCommand(false);
    }
  }

  async function openTerminal() {
    const item = selectedConnection;
    if (!item || checkingKey) return;
    if (item.fingerprint) {
      void control.current?.open();
      return;
    }
    if (!item.owned) return;
    setCheckingKey(true);
    setError('');
    const id = item.id;
    const revision = item.revision;
    try {
      const { fingerprint } = await terminal('probe', { id, revision });
      const trusted = await platform('ui', 'confirm', {
        title: text.trustTitle, message: text.trustMessage(item.host, item.port, fingerprint), okText: text.trust,
        defaultCancel: true,
      });
      if (!trusted) return;
      const saved = await terminal('trust', { id, revision, fingerprint });
      openAfterTrust.current = `${id}:${saved.revision}`;
      setConnections((current) => current.map((entry) =>
        entry.id === id && entry.revision === revision ? { ...entry, fingerprint: saved.fingerprint, revision: saved.revision } : entry));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setCheckingKey(false);
    }
  }

  const list = connections.filter((item) => {
    const shared = item.shareScope ? item.shareScope !== 'private' : item.shared;
    if (filter !== 'all' && shared !== (filter === 'shared')) return false;
    return `${item.name} ${item.host} ${item.username}`.toLowerCase().includes(query.trim().toLowerCase());
  }).sort((left, right) => left.name.localeCompare(right.name, context.locale));
  const segments = [{ value: 'all', label: text.all }, { value: 'private', label: text.private }, { value: 'shared', label: text.shared }];
  const canEditCommands = canManage && selectedConnection?.owned && !checkingKey && !deletingCommand;
  const showCommands = connected && !dialog && pane === 'terminal';
  const mobilePage = dialog || (page === 'commands' && !showCommands) ? 'main' : page;
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport || !connected || pane !== 'terminal') return;
    const target = document.documentElement;
    const resize = () => {
      if (viewport.scale === 1) target.style.setProperty('--ssh-height', `${Math.min(innerHeight, viewport.height)}px`);
      else target.style.removeProperty('--ssh-height');
    };
    resize();
    viewport.addEventListener('resize', resize);
    return () => {
      viewport.removeEventListener('resize', resize);
      target.style.removeProperty('--ssh-height');
    };
  }, [connected, pane]);
  const sharingPage = dialog?.draft?.editorTab === 'sharing';
  const tourSteps = [
    { title: text.connections, description: text.guideConnections, target: () => sidebar.current },
    ...(dialog ? [{
      title: sharingPage ? text.share : text.connectionSettings,
      description: sharingPage ? text.guideSharing : text.guideConnectionForm,
      target: () => main.current?.querySelector('[role="tabpanel"]') ?? main.current,
    }] : [
      { title: pane === 'files' ? text.files : text.shell,
        description: pane === 'files' ? text.guideFiles : text.guideTerminal, target: () => main.current },
      { title: text.terminalTheme, description: text.guideTheme, target: () => themeButton.current },
      ...(selectedConnection && pane === 'terminal' ? [{ title: text.files, description: text.guideFiles, target: () => viewSwitcher.current }] : []),
      ...(showCommands ? [{ title: text.commands, description: text.guideCommands, target: () => commandList.current }] : []),
    ]),
  ];

  return (
    <Workspace className="ssh-app">
      {!dialog && <SegmentedControl className="ssh-pages" variant="panes" aria-label={text.title}
        value={mobilePage} onChange={setPage}
        options={[{ value: 'menu', label: text.connections }, { value: 'main', label: text.shell },
          ...(showCommands ? [{ value: 'commands', label: text.commands }] : [])]} />}
      <div data-pane-layout={mobilePage} className={`ssh-layout${connectionsCollapsed ? ' is-connections-collapsed' : ''}${showCommands ? '' : ' has-no-commands'}`}>
        <Sidebar key="connections" ref={sidebar} className="ssh-connections-pane" aria-label={text.connections}
          title={text.connections} count={list.length} actions={<>
          <IconButton className="ssh-pane-toggle" ref={connectionToggle} variant="quiet" icon="panel-left-close"
            label={text.collapseConnections} aria-expanded onClick={toggleConnections} />
          <IconButton variant="quiet" icon="refresh-cw" label={text.refresh}
            disabled={loading || checkingKey || Boolean(dialog)} onClick={reload} />
          {canManage && <IconButton variant="quiet" icon="plus" label={text.newConnection} disabled={checkingKey || editorBusy}
            onClick={(event) => navigateConnection(undefined, true, event.currentTarget)} />}
        </>} search={
          <div className="ssh-sidebar-search">
            <SearchField placeholder={text.search} value={query} maxLength={128} onChange={(event) => setQuery(event.target.value)} />
            <SegmentedControl aria-label={text.connections} value={filter} onChange={setFilter} options={segments} />
          </div>
        }>
          {loading && !connections.length ? <EmptyState role="status">{text.loading}</EmptyState> :
            !list.length ? <EmptyState>{text.empty}</EmptyState> : <List className="ssh-connections" aria-label={text.connections}>
              {list.map((item) => {
                const current = dialog ? dialog.connection?.id === item.id : selected === item.id;
                const scope = item.shareScope === 'users' ? text.specificUsers : item.shared ? text.allAuthorized : text.private;
                const address = `${item.username}@${item.host.includes(':') ? `[${item.host}]` : item.host}:${item.port}`;
                return (
                  <ListItem key={item.id} icon="hard-drive" title={<span title={`${item.name} · ${scope} · ${address}`}
                    aria-label={`${item.name} · ${scope} · ${address}`}>{item.name}</span>}
                    selected={current} showSelectionMark={false} disabled={checkingKey || editorBusy}
                    onSelect={() => navigateConnection(item, false)}
                    actions={item.owned ? <>
                      {canManage && <IconButton variant="quiet" icon="pencil" label={text.editConnection(item.name)} disabled={checkingKey || editorBusy}
                        onClick={(event) => navigateConnection(item, true, event.currentTarget)} />}
                      <IconButton variant="quiet" icon="trash-2" label={text.deleteConnection(item.name)}
                        disabled={checkingKey || Boolean(dialog)} onClick={() => remove(item)} />
                    </> : undefined} />
                );
              })}
            </List>}
        </Sidebar>
        {showCommands && <Sidebar key="commands" ref={commandList} className="ssh-commands-pane" title={text.commands}
          count={selectedConnection.commands.length}
          actions={<>
            {connectionsCollapsed && <IconButton className="ssh-pane-toggle" ref={connectionToggle} variant="quiet" icon="panel-left-open"
              label={text.expandConnections} aria-expanded={false} onClick={toggleConnections} />}
            {canEditCommands && <IconButton variant="quiet" icon="plus" label={text.addCommand}
              disabled={selectedConnection.commands.length >= 30} onClick={() => setCommandDialog({ connection: selectedConnection })} />}
          </>}>
            {selectedConnection.commands.length ? <List density="dense" aria-label={text.commands}>
              {selectedConnection.commands.map((item, index) => (
                <ListItem key={item.id ?? index} icon={item.kind === 'password' ? 'key-round' : undefined}
                  title={<span title={item.kind === 'password' ? text.passwordCommandHint : item.command}>{item.name}</span>}
                  disabled={!canConnect}
                  onSelect={() => {
                    setPage('main');
                    if (item.kind === 'password') control.current?.insertPassword(item.id, item.passwordRevision);
                    else control.current?.insert(item.command);
                  }} actions={canEditCommands ? <>
                    <IconButton variant="quiet" icon="pencil" label={text.editNamedCommand(item.name)}
                      onClick={() => setCommandDialog({ connection: selectedConnection, index })} />
                    <IconButton variant="quiet" icon="trash-2" label={text.deleteCommandPrompt(item.name)}
                      onClick={() => deleteCommand(selectedConnection, index)} />
                  </> : undefined} />
              ))}
            </List> : <EmptyState>{text.emptyCommands}</EmptyState>}
        </Sidebar>}
        <main key="terminal" ref={main} className="ssh-main">
          <div className="ssh-terminal-pane" hidden={Boolean(dialog)}>
            <Toolbar>
              {selectedConnection && <div ref={viewSwitcher} className="ssh-view-switcher">
                <SegmentedControl variant="settings" aria-label={text.title} value={pane} onChange={setPane} options={[
                  { value: 'terminal', label: text.shell }, { value: 'files', label: text.files },
                ]} />
              </div>}
              {connectionsCollapsed && !showCommands && <IconButton className="ssh-pane-toggle" ref={connectionToggle} variant="quiet" icon="panel-left-open"
                label={text.expandConnections} aria-expanded={false} onClick={toggleConnections} />}
              <ToolbarActions className="ssh-terminal-status">
                {selectedConnection && connected && <>
                  <Badge tone="success" label={text.connected} value={text.connected} />
                  <Button size="sm" icon="log-out" onClick={() => control.current?.close()}>{text.disconnect}</Button>
                </>}
                <span ref={themeButton}>
                  <IconButton variant="quiet" icon={currentThemeMode.icon}
                    label={text.switchTheme(currentThemeMode.label, nextThemeMode.label)}
                    onClick={() => setTerminalTheme(nextThemeMode.value)} />
                </span>
              </ToolbarActions>
            </Toolbar>
            {legacyUnconfigured && <Notice tone="warning">{text.hostUpgradeRequired}</Notice>}
            {!legacyUnconfigured && selectedConnection && !canConnect && <Notice tone="warning">{text.adminConnectionRequired}</Notice>}
            {canConnect && selectedConnection && !selectedConnection.fingerprint && !selectedConnection.owned &&
              <Notice tone="info">{text.ownerMustTrust}</Notice>}
            {error && <Notice tone="error">{error}</Notice>}
            {terminalError && <Notice tone="error">{terminalError}</Notice>}
            <div className="ssh-view" role="region" aria-label={text.shell}>
              <div className="ssh-shell-content" hidden={pane !== 'terminal'}>
                {selectedConnection && <TerminalView control={control} key={activeView} connection={selectedConnection}
                  theme={resolvedTheme} active={connected && pane === 'terminal'} onStatus={onStatus}
                  onError={setTerminalError} onSession={setSessionId} />}
              </div>
              {sessionId && connected && <div className="ssh-files-region" hidden={pane !== 'files'}>
                <RemoteFiles key={sessionId} sessionId={sessionId} connectionId={selectedConnection.id}
                  initialPath={fileLocation?.connectionId === selectedConnection.id ? fileLocation.path : ''}
                  onDirectoryChange={saveFileLocation} active={pane === 'files'} text={text} locale={context.locale} />
              </div>}
              {!connected && <div className="ssh-connect-state">
                {selectedConnection ? <>
                  <strong>{selectedConnection.name}</strong>
                  {pane === 'files' && <span>{text.connectForFiles}</span>}
                  <span className="ssh-connect-address">
                    {selectedConnection.username}@
                    {selectedConnection.host.includes(':') ? `[${selectedConnection.host}]` : selectedConnection.host}
                    :{selectedConnection.port}
                  </span>
                  {connecting ? <>
                    <span role="status">{text.connecting}</span>
                    <Button onClick={() => control.current?.close()}>{text.cancel}</Button>
                  </> : <Button variant="primary" icon="plug-zap" loading={checkingKey}
                    disabled={!canConnect || (!selectedConnection.fingerprint && !selectedConnection.owned)}
                    onClick={openTerminal}>{selectedConnection.fingerprint ? text.connect : text.verifyAndConnect}</Button>}
                </> : <EmptyState>{text.select}</EmptyState>}
              </div>}
            </div>
            {connected && pane === 'terminal' && <div className="ssh-keys" role="group" aria-label={text.shell}>
              {terminalKeys.map((key) => <Button key={key} variant="quiet" onPointerDown={(event) => event.preventDefault()}
                onClick={() => control.current?.key(key)}>{key}</Button>)}
            </div>}
          </div>
          {dialog && error && <Notice tone="error">{error}</Notice>}
          {dialog?.connectionID && <EmptyState role="status">{text.loading}</EmptyState>}
          {dialog && !dialog.connectionID && <ConnectionForm key={`${dialog.connection?.id ?? 'new'}:${dialog.instance ?? 0}`}
            connection={dialog.connection} draft={dialog.draft} text={text}
            onSave={save} onCancel={() => { setDialog(undefined); setPage('menu'); }} onBusyChange={setEditorBusy}
            navigation={connectionsCollapsed && <IconButton className="ssh-pane-toggle" ref={connectionToggle} variant="quiet" icon="panel-left-open"
              label={text.expandConnections} aria-expanded={false} onClick={toggleConnections} />}
            onDraft={(draft) => setDialog((current) => current ? { ...current, draft } : current)} />}
        </main>
      </div>
      {commandDialog && <CommandForm command={commandDialog.connection.commands[commandDialog.index]} text={text}
        platform={platformName} onCancel={() => setCommandDialog(null)} onSave={async (command) => {
          const { connection, index } = commandDialog;
          const commands = [...connection.commands];
          if (index === undefined) commands.push(command);
          else commands[index] = command;
          await saveCommands(connection, commands);
          setCommandDialog(null);
        }} />}
      <Tour open={tour} steps={tourSteps} onClose={() => setTour(false)} />
    </Workspace>
  );
}

const root = createRoot(document.getElementById('root'));
connect((context) => root.render(<ConfigProvider locale={context.locale || 'zh-CN'}><App context={context} /></ConfigProvider>));

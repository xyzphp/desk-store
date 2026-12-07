import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Badge, Button, ConfigProvider, EmptyState, IconButton, List, ListItem, Notice, Panel, SearchField, SegmentedControl,
  Sidebar, SplitLayout, Tour, Workspace,
} from '@xyzos/desk-ui';
import { connect, platform, terminal } from './bridge.js';
import { ConnectionForm } from './connection-form.jsx';
import { CommandForm } from './command-form.jsx';
import { messages } from './messages.js';
import { TerminalView } from './terminal-view.jsx';
import './style.css';

function App({ context }) {
  const text = messages[context.locale] ?? messages['zh-CN'];
  const platformName = context.theme?.windowPlatform;
  const initial = context.workspaceState ?? {};
  const [connections, setConnections] = useState([]);
  const [canManage, setCanManage] = useState(false);
  const [legacyUnconfigured, setLegacyUnconfigured] = useState(false);
  const [selected, setSelected] = useState(typeof initial.selected === 'string' ? initial.selected : '');
  const [filter, setFilter] = useState(['private', 'shared'].includes(initial.filter) ? initial.filter : 'all');
  const [query, setQuery] = useState(typeof initial.query === 'string' ? initial.query : '');
  const [loading, setLoading] = useState(true);
  const [dialog, setDialog] = useState(() => initial.edit && typeof initial.edit === 'object' ? {
    draft: initial.edit.draft, connectionID: initial.edit.connectionID,
  } : undefined);
  const [error, setError] = useState('');
  const [terminalError, setTerminalError] = useState('');
  const [checkingKey, setCheckingKey] = useState(false);
  const [status, setStatus] = useState('disconnected');
  const [tour, setTour] = useState(false);
  const [commandDialog, setCommandDialog] = useState(null);
  const [deletingCommand, setDeletingCommand] = useState(false);
  const control = useRef(null);
  const openAfterTrust = useRef(null);
  const connectSelection = useRef(null);
  const sidebar = useRef(null);
  const main = useRef(null);
  const commandList = useRef(null);
  const requestSequence = useRef(0);
  const haveLoaded = useRef(false);
  const selectedConnection = connections.find((item) => item.id === selected);
  const canConnect = !legacyUnconfigured && selectedConnection?.canConnect !== false;
  const activeView = selectedConnection && `${selectedConnection.id}:${selectedConnection.revision}`;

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
      selected, filter, query,
      ...(dialog ? { edit: { connectionID: dialog.connection?.id, draft: dialog.draft } } : {}),
    }).catch(() => {});
    save();
    window.addEventListener('pagehide', save);
    return () => window.removeEventListener('pagehide', save);
  }, [selected, filter, query, loading, dialog]);
  useEffect(() => {
    setTerminalError('');
    if (openAfterTrust.current && openAfterTrust.current === activeView) {
      openAfterTrust.current = null;
      void control.current?.open();
    }
    const requested = connectSelection.current;
    connectSelection.current = null;
    if (requested && requested === activeView) {
      void openTerminal();
    }
    // The selected TerminalView initializes its control after mounting.
  }, [activeView]);
  useEffect(() => {
    if (context.helpRequest !== undefined) setTour(true);
  }, [context.helpRequest]);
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
    setSelected(saved.id);
    setDialog(undefined);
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

  function connectCard(item) {
    if (item.id === selected) {
      void openTerminal();
      return;
    }
    connectSelection.current = `${item.id}:${item.revision}`;
    setSelected(item.id);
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
    if (filter !== 'all' && item.shared !== (filter === 'shared')) return false;
    return `${item.name} ${item.host} ${item.username}`.toLowerCase().includes(query.trim().toLowerCase());
  }).sort((left, right) => left.name.localeCompare(right.name, context.locale));
  const segments = [{ value: 'all', label: text.all }, { value: 'private', label: text.private }, { value: 'shared', label: text.shared }];
  const canEditCommands = canManage && selectedConnection?.owned && !checkingKey && !deletingCommand;
  const tourSteps = [
    { title: text.connections, description: text.guideConnections, target: () => sidebar.current },
    { title: text.shell, description: text.guideTerminal, target: () => main.current },
    { title: text.commands, description: text.guideCommands, target: () => commandList.current },
  ];

  return (
    <Workspace className="ssh-app">
      <SplitLayout className="ssh-layout" sidebar={
        <Sidebar ref={sidebar} title={text.connections} count={list.length} actions={<>
          <IconButton variant="quiet" icon="refresh-cw" label={text.refresh} disabled={loading || checkingKey} onClick={reload} />
          {canManage && <IconButton variant="quiet" icon="plus" label={text.newConnection} disabled={checkingKey}
            onClick={() => setDialog({})} />}
        </>} search={
          <div className="ssh-sidebar-search">
            <SearchField placeholder={text.search} value={query} maxLength={128} onChange={(event) => setQuery(event.target.value)} />
            <SegmentedControl aria-label={text.connections} value={filter} onChange={setFilter} options={segments} />
          </div>
        }>
          {loading && !connections.length ? <EmptyState role="status">{text.loading}</EmptyState> :
            !list.length ? <EmptyState>{text.empty}</EmptyState> : <List className="ssh-connections" aria-label={text.connections}>
              {list.map((item) => {
                const current = selected === item.id;
                const connected = current && status === 'connected';
                const connecting = current && status === 'connecting';
                const scope = item.shared ? text.shared : text.private;
                const address = `${item.username}@${item.host.includes(':') ? `[${item.host}]` : item.host}:${item.port}`;
                return (
                  <li key={item.id}>
                    <Panel flush className="ssh-connection-card">
                      <List density="dense">
                        <ListItem title={item.name} subtitle={address}
                          trailing={<Badge tone={item.shared ? 'accent' : 'muted'} label={scope} value={scope} />}
                          selected={current} disabled={checkingKey} onSelect={() => setSelected(item.id)} />
                      </List>
                      <div className="ssh-card-actions">
                        {connected || connecting ? (
                          <Button size="sm" onClick={() => control.current?.close()}>{connecting ? text.cancel : text.disconnect}</Button>
                        ) : (
                          <Button size="sm" variant={current ? 'primary' : 'default'} loading={current && checkingKey}
                            disabled={checkingKey || legacyUnconfigured || item.canConnect === false || (!item.fingerprint && !item.owned)}
                            onClick={() => connectCard(item)}>{item.fingerprint ? text.connect : text.verifyHost}</Button>
                        )}
                        {item.owned && <div className="ssh-card-edit">
                          {canManage && <IconButton variant="quiet" icon="pencil" label={text.editConnection(item.name)} disabled={checkingKey}
                            onClick={() => setDialog({ connection: item })} />}
                          <IconButton variant="quiet" icon="trash-2" label={text.deleteConnection(item.name)}
                            disabled={checkingKey} onClick={() => remove(item)} />
                        </div>}
                      </div>
                      {(connected || connecting) && <span className="ssh-card-status" role="status">
                        {connected ? text.connected : text.connecting}
                      </span>}
                    </Panel>
                  </li>
                );
              })}
            </List>}
          {legacyUnconfigured && <Notice tone="warning">{text.hostUpgradeRequired}</Notice>}
          {!legacyUnconfigured && selectedConnection && !canConnect && <Notice tone="warning">{text.adminConnectionRequired}</Notice>}
          {canConnect && selectedConnection && !selectedConnection.fingerprint && !selectedConnection.owned &&
            <Notice tone="info">{text.ownerMustTrust}</Notice>}
          {error && <Notice tone="error">{error}</Notice>}
          {terminalError && <Notice tone="error">{terminalError}</Notice>}
          <section ref={commandList} className="ssh-commands" aria-label={text.commands}>
            <div className="ssh-command-head">
              <h3>{text.commands}</h3>
              {canEditCommands && <IconButton variant="quiet" icon="plus" label={text.addCommand}
                disabled={selectedConnection.commands.length >= 30} onClick={() => setCommandDialog({ connection: selectedConnection })} />}
            </div>
            {selectedConnection?.commands.length ? <List density="dense" aria-label={text.commands}>
              {selectedConnection.commands.map((item, index) => (
                <li className="ssh-command-row" key={index}>
                  <List density="dense">
                    <ListItem icon="copy" title={item.name} disabled={!canConnect || status !== 'connected'}
                      onSelect={() => control.current?.insert(item.command)} />
                  </List>
                  {canEditCommands && <>
                    <IconButton variant="quiet" icon="pencil" label={text.editNamedCommand(item.name)}
                      onClick={() => setCommandDialog({ connection: selectedConnection, index })} />
                    <IconButton variant="quiet" icon="trash-2" label={text.deleteCommandPrompt(item.name)}
                      onClick={() => deleteCommand(selectedConnection, index)} />
                  </>}
                </li>
              ))}
            </List> : <p>{text.emptyCommands}</p>}
          </section>
        </Sidebar>
      }>
        <main ref={main} className="ssh-main">
          {selectedConnection ?
            <div className="ssh-view" role="region" aria-label={text.shell}>
              <TerminalView control={control} key={activeView} connection={selectedConnection} onStatus={setStatus} onError={setTerminalError} />
            </div>
          : <EmptyState>{text.select}</EmptyState>}
        </main>
      </SplitLayout>
      {dialog && !dialog.connectionID && <ConnectionForm connection={dialog.connection} draft={dialog.draft} text={text}
        platform={platformName} onSave={save} onCancel={() => setDialog(undefined)}
        onDraft={(draft) => setDialog((current) => current ? { ...current, draft } : current)} />}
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

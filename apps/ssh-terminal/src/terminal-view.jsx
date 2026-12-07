import { useEffect, useImperativeHandle, useRef } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { call, reportActivity, terminal } from './bridge.js';

const size = (term) => ({ cols: Math.min(400, term.cols), rows: Math.min(200, term.rows) });

export function TerminalView({ control, connection, onStatus, onError }) {
  const element = useRef(null);
  const command = useRef(null);
  useImperativeHandle(control, () => ({
    open: () => command.current?.open(),
    close: () => command.current?.close(),
    insert: (text) => command.current?.insert(text),
  }), []);
  useEffect(() => {
    const host = element.current;
    const term = new Terminal({
      fontFamily: 'Cascadia Code, SFMono-Regular, Consolas, monospace',
      fontSize: 14,
      cursorBlink: true,
      scrollback: 1000,
      disableStdin: true,
      linkHandler: { activate: () => {} },
      theme: { background: '#101820', foreground: '#e8f1fa', cursor: '#e8f1fa', selectionBackground: '#365376' },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(host);

    let live = true;
    let session = '';
    let generation = 0;
    let sending = false;
    let pendingText = '';
    let pendingSize;
    let opening = false;

    function close(status = 'disconnected') {
      generation++;
      opening = false;
      pendingText = '';
      pendingSize = undefined;
      const id = session;
      session = '';
      if (id) void terminal('close', { sessionId: id }).catch(() => {});
      if (live) {
        term.options.disableStdin = true;
        onStatus(status);
      }
    }

    function fail(error, version) {
      if (live && version === generation) {
        close();
        onError(error.message);
      }
    }

    async function send() {
      if (sending || !session) return;
      sending = true;
      const version = generation;
      try {
        while (session && version === generation && (pendingText || pendingSize)) {
          let input;
          if (pendingText) {
            let end = Math.min(2000, pendingText.length);
            const tail = pendingText.charCodeAt(end - 1);
            if (end < pendingText.length && tail >= 0xd800 && tail <= 0xdbff) end--;
            input = { data: pendingText.slice(0, end) };
            pendingText = pendingText.slice(end);
          } else {
            input = pendingSize;
            pendingSize = undefined;
          }
          await terminal('input', { sessionId: session, ...input });
        }
      } catch (error) {
        fail(error, version);
      } finally {
        sending = false;
        if (session && (pendingText || pendingSize)) void send();
      }
    }

    async function readOutput(version) {
      let cursor = 0;
      while (live && session && generation === version) {
        const reply = await terminal('poll', { sessionId: session, cursor });
        if (!live || generation !== version) return;
        cursor = reply.cursor;
        if (reply.skipped) term.writeln('\r\n[部分输出已跳过 / Earlier output skipped]\r\n');
        if (reply.data) {
          const bytes = Uint8Array.from(atob(reply.data), (character) => character.charCodeAt(0));
          await new Promise((resolve) => term.write(bytes, resolve));
        }
        if (reply.closed && generation === version) close();
      }
    }

    async function open() {
      if (!connection || session || opening) return;
      opening = true;
      onStatus('connecting');
      onError('');
      term.reset();
      fit.fit();
      const version = ++generation;
      try {
        const reply = await terminal('open', { id: connection.id, revision: connection.revision, ...size(term) });
        if (!live || generation !== version) {
          void terminal('close', { sessionId: reply.sessionId }).catch(() => {});
          return;
        }
        session = reply.sessionId;
        opening = false;
        term.options.disableStdin = false;
        term.focus();
        onStatus('connected');
        pendingSize = size(term);
        void send();
        await readOutput(version);
      } catch (error) {
        fail(error, version);
      }
    }

    const resize = new ResizeObserver(() => fit.fit());
    resize.observe(host);
    const sized = term.onResize(() => {
      if (!session) return;
      pendingSize = size(term);
      void send();
    });
    const data = term.onData((input) => {
      if (!session) return;
      if (pendingText.length + input.length > 32768) {
        fail(new Error('终端输入过大 / Terminal input too large'), generation);
        return;
      }
      pendingText += input;
      void send();
    });
    term.attachCustomKeyEventHandler((event) => {
      if (
        event.type === 'keydown' && !event.altKey && !event.shiftKey && !event.isComposing &&
        (event.ctrlKey || event.metaKey) && event.code === 'Slash'
      ) {
        void call('openCommandPalette').catch(() => {});
        return false;
      }
      return true;
    });
    // OSC 52 permits clipboard access. Remote shell output must stay inside the terminal.
    const clipboardControl = term.parser.registerOscHandler(52, () => true);
    command.current = {
      open,
      close,
      insert(text) {
        // Paste into the remote line editor without sending a line terminator.
        if (!session || !text || /[\x00-\x1f\x7f-\x9f\u2028\u2029]/u.test(text)) return;
        term.focus();
        term.paste(text);
      },
    };
    onStatus('disconnected');
    return () => {
      live = false;
      close();
      command.current = null;
      resize.disconnect();
      sized.dispose();
      data.dispose();
      clipboardControl.dispose();
      term.dispose();
    };
  }, [connection?.id, connection?.revision, onStatus, onError]);

  return <div ref={element} className="ssh-terminal-view" onKeyDown={reportActivity} onPointerDown={reportActivity} />;
}

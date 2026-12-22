import { useEffect, useImperativeHandle, useRef } from 'react';
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { call, reportActivity, terminal } from './bridge.js';

const size = (term) => ({ cols: Math.min(400, term.cols), rows: Math.min(200, term.rows) });
const scrollbarTheme = {
  scrollbarSliderBackground: '#00000000', scrollbarSliderHoverBackground: '#00000000', scrollbarSliderActiveBackground: '#00000000',
};

const activeKeys = new Map([
  ['Esc', '\x1b'], ['Tab', '\t'], ['Ctrl+C', '\x03'], ['↑', '\x1b[A'], ['↓', '\x1b[B'], ['←', '\x1b[D'], ['→', '\x1b[C'],
]);
export const terminalKeys = [...activeKeys.keys()];

export const terminalThemes = {
  light: {
    ...scrollbarTheme,
    background: '#ffffff', foreground: '#202b38', cursor: '#202b38', cursorAccent: '#ffffff',
    selectionBackground: '#c8dff5', selectionInactiveBackground: '#e3ebf3',
    black: '#202b38', red: '#b42318', green: '#26723b', yellow: '#806000',
    blue: '#1756a9', magenta: '#8839a6', cyan: '#076b78', white: '#697582',
    brightBlack: '#596674', brightRed: '#c62924', brightGreen: '#28733c', brightYellow: '#886100',
    brightBlue: '#175db6', brightMagenta: '#943aaf', brightCyan: '#087381', brightWhite: '#202b38',
  },
  dark: {
    ...scrollbarTheme,
    background: '#101820', foreground: '#e8f1fa', cursor: '#e8f1fa', cursorAccent: '#101820',
    selectionBackground: '#365376', selectionInactiveBackground: '#293c52',
    black: '#526070', red: '#ff8a82', green: '#8edb9f', yellow: '#edce79',
    blue: '#8dbbfa', magenta: '#dca1ed', cyan: '#86d6e2', white: '#d0dce8',
    brightBlack: '#899bad', brightRed: '#ffaaa4', brightGreen: '#aceabe', brightYellow: '#f4dfaa',
    brightBlue: '#b4d2fc', brightMagenta: '#e9bdf6', brightCyan: '#ace7ed', brightWhite: '#ffffff',
  },
};

export function TerminalView({ control, connection, theme, active, onStatus, onError, onSession }) {
  const element = useRef(null);
  const instance = useRef(null);
  const currentTheme = useRef(theme);
  const command = useRef(null);
  useEffect(() => { currentTheme.current = theme; }, [theme]);
  useImperativeHandle(control, () => ({
    open: () => command.current?.open(),
    close: () => command.current?.close(),
    key: (name) => command.current?.key(name),
    insert: (text) => command.current?.insert(text),
    insertPassword: (id, revision) => command.current?.insertPassword(id, revision),
  }), []);
  useEffect(() => {
    const host = element.current;
    const term = new Terminal({
      fontFamily: 'Cascadia Code, SFMono-Regular, Consolas, monospace',
      fontSize: 14,
      cursorBlink: true,
      scrollback: 1000,
      overviewRuler: {
        width: parseFloat(getComputedStyle(host).getPropertyValue('--ds-scrollbar-size')) || 8,
        showTopBorder: false, showBottomBorder: false,
      },
      disableStdin: true,
      linkHandler: { activate: () => {} },
      minimumContrastRatio: 4.5,
      theme: terminalThemes[currentTheme.current],
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(host);
    host.querySelector('.xterm-scrollable-element > .scrollbar > .slider')?.classList.add('ds-scrollbar-thumb');
    instance.current = term;

    let live = true;
    let session = '';
    let generation = 0;
    let sending = false;
    let pendingInputs = [];
    let pendingLength = 0;
    let pendingSize;
    let opening = false;

    function close(status = 'disconnected') {
      generation++;
      opening = false;
      pendingInputs = [];
      pendingLength = 0;
      pendingSize = undefined;
      const id = session;
      session = '';
      onSession('');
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
        while (session && version === generation && (pendingInputs.length || pendingSize)) {
          let input;
          if (pendingInputs.length) {
            input = pendingInputs.shift();
            if (input.data) {
              let end = Math.min(2000, input.data.length);
              const tail = input.data.charCodeAt(end - 1);
              if (end < input.data.length && tail >= 0xd800 && tail <= 0xdbff) end--;
              const remainder = input.data.slice(end);
              if (remainder) pendingInputs.unshift({ data: remainder });
              input = { data: input.data.slice(0, end) };
              pendingLength -= input.data.length;
            }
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
        if (session && (pendingInputs.length || pendingSize)) void send();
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
        onSession(session);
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

    const resize = new ResizeObserver(() => {
      if (host.clientWidth > 0 && host.clientHeight > 0) fit.fit();
    });
    resize.observe(host);
    const sized = term.onResize(() => {
      if (!session) return;
      pendingSize = size(term);
      void send();
    });
    const data = term.onData((input) => {
      if (!session) return;
      if (pendingLength + input.length > 32768 || pendingInputs.length >= 100) {
        fail(new Error('终端输入过大 / Terminal input too large'), generation);
        return;
      }
      const tail = pendingInputs.at(-1);
      if (tail?.data) tail.data += input;
      else pendingInputs.push({ data: input });
      pendingLength += input.length;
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
      key(name) {
        if (!session || !activeKeys.has(name)) return;
        reportActivity();
        term.focus();
        term.input(activeKeys.get(name));
      },
      insertPassword(id, revision) {
        if (!session || !id || !revision || pendingInputs.length >= 100) return;
        pendingInputs.push({ commandId: id, commandRevision: revision });
        term.focus();
        void send();
      },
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
      instance.current = null;
    };
  }, [connection?.id, connection?.revision, onStatus, onError, onSession]);

  useEffect(() => {
    if (instance.current) instance.current.options.theme = terminalThemes[theme];
  }, [theme]);
  useEffect(() => {
    if (active) instance.current?.focus();
  }, [active]);

  return <div ref={element} className="ssh-terminal-view" style={{ visibility: active ? 'visible' : 'hidden' }}
    aria-hidden={!active} inert={!active} onKeyDown={reportActivity} onPointerDown={reportActivity} />;
}

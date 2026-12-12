const params = new URLSearchParams(window.location.search);
if (params.get('size')) {
  document.body.dataset.size = params.get('size');
}
if (params.get('theme') === 'dark' || params.get('theme') === 'light') {
  document.documentElement.dataset.theme = params.get('theme');
}

function applyTheme(theme, glass) {
  if (theme) {
    const mode = typeof theme === 'string' ? theme : theme.theme;
    if (mode === 'light' || mode === 'dark') {
      document.documentElement.dataset.theme = mode;
    }
    if (typeof theme === 'object' && typeof theme.accent === 'string' && theme.accent) {
      document.documentElement.style.setProperty('--accent', theme.accent);
    }
  }
  if (glass && typeof glass === 'object' && document.body.dataset.mode === 'widget') {
    const s = document.documentElement.style;
    s.setProperty('--text', glass.text || '');
    s.setProperty('--chip', glass.chipBg || '');
    s.setProperty('--key-border', glass.chipBorder || '');
    s.setProperty('--text-shadow', glass.textShadow || '');
    if (glass.accent) s.setProperty('--accent', glass.accent);
  }
}

window.addEventListener('message', (event) => {
  if (event.source !== window.parent || event.origin !== new URL(document.baseURI).origin) return;
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;
  if (msg.__xyzos === 1) {
    if (msg.event === 'init' && msg.data?.theme) applyTheme(msg.data.theme);
    if (msg.event === 'theme' && msg.data) applyTheme(msg.data);
  }
  if (msg.type === 'xyzos:widget:theme') {
    applyTheme(msg.theme, msg.glass);
    if (typeof msg.size === 'string') document.body.dataset.size = msg.size;
  }
  if (msg.type === 'xyzos:widget:size' && typeof msg.size === 'string') {
    document.body.dataset.size = msg.size;
  }
});

let current = '0';
let stored = null;
let operator = null;
let resetNext = false;
let exprText = '';
const root = document.getElementById('app');
export const calculator = new EventTarget();
let changed = false;

function formatNum(n) {
  if (!Number.isFinite(n)) return '错误';
  const rounded = Math.round(n * 1e10) / 1e10;
  const text = String(rounded);
  return text.length > 14 ? rounded.toPrecision(10) : text;
}

function compute(a, b, op) {
  switch (op) {
    case '+': return a + b;
    case '-': return a - b;
    case '*': return a * b;
    case '/': return b === 0 ? Number.NaN : a / b;
    default: return b;
  }
}

const OP_SYMBOLS = { '+': '+', '-': '−', '*': '×', '/': '÷' };

function inputDigit(d) {
  if (current === '错误') current = '0';
  if (resetNext) {
    current = d === '.' ? '0.' : d;
    resetNext = false;
  } else if (d === '.') {
    if (!current.includes('.')) current += '.';
  } else {
    current = current === '0' ? d : current.length < 15 ? current + d : current;
  }
  render();
}

function chooseOp(op) {
  if (current === '错误') return;
  const num = Number(current);
  if (stored !== null && operator && !resetNext) {
    const res = compute(stored, num, operator);
    current = formatNum(res);
    stored = Number.isFinite(res) ? res : null;
  } else {
    stored = num;
  }
  operator = op;
  resetNext = true;
  exprText = `${formatNum(stored ?? num)} ${OP_SYMBOLS[op]}`;
  render();
}

function evaluate() {
  if (stored === null || !operator || current === '错误') return;
  const right = Number(current);
  const res = compute(stored, right, operator);
  const label = `${formatNum(stored)} ${OP_SYMBOLS[operator]} ${formatNum(right)}`;
  const formatted = formatNum(res);
  calculator.dispatchEvent(new CustomEvent('result', { detail: { expr: label, result: formatted } }));
  exprText = `${label} =`;
  current = formatted;
  stored = null;
  operator = null;
  resetNext = true;
  render();
}

function clearAll() {
  current = '0';
  stored = null;
  operator = null;
  resetNext = false;
  exprText = '';
  render();
}

function backspace() {
  if (resetNext || current === '错误') {
    current = '0';
    resetNext = false;
  } else {
    current = current.length > 1 ? current.slice(0, -1) : '0';
  }
  render();
}

function percent() {
  if (current === '错误') return;
  current = formatNum(Number(current) / 100);
  render();
}

function toggleSign() {
  if (current === '错误' || current === '0') return;
  current = current.startsWith('-') ? current.slice(1) : `-${current}`;
  render();
}

const KEYS = [
  { label: 'C', cls: 'is-fn', act: clearAll },
  { label: '±', cls: 'is-fn', act: toggleSign },
  { label: '%', cls: 'is-fn', act: percent },
  { label: '÷', cls: 'is-op', op: '/', act: () => chooseOp('/') },
  { label: '7', act: () => inputDigit('7') },
  { label: '8', act: () => inputDigit('8') },
  { label: '9', act: () => inputDigit('9') },
  { label: '×', cls: 'is-op', op: '*', act: () => chooseOp('*') },
  { label: '4', act: () => inputDigit('4') },
  { label: '5', act: () => inputDigit('5') },
  { label: '6', act: () => inputDigit('6') },
  { label: '−', cls: 'is-op', op: '-', act: () => chooseOp('-') },
  { label: '1', act: () => inputDigit('1') },
  { label: '2', act: () => inputDigit('2') },
  { label: '3', act: () => inputDigit('3') },
  { label: '+', cls: 'is-op', op: '+', act: () => chooseOp('+') },
  { label: '0', cls: 'is-zero', act: () => inputDigit('0') },
  { label: '.', act: () => inputDigit('.') },
  { label: '=', cls: 'is-eq', act: evaluate },
];

export function recall(item) {
  current = item.result;
  if (operator && stored !== null) {
    resetNext = false;
  } else {
    exprText = `${item.expr} =`;
    resetNext = true;
  }
  render();
}

export function snapshot() {
  return { current, stored, operator, resetNext, exprText };
}

export function restore(state) {
  if (changed || !state || typeof state.current !== 'string' || state.current.length > 24 ||
      !(state.current === '错误' || Number.isFinite(Number(state.current))) ||
      !(state.operator === null || Object.hasOwn(OP_SYMBOLS, state.operator)) ||
      !(state.stored === null || Number.isFinite(state.stored)) || typeof state.exprText !== 'string') return;
  current = state.current;
  stored = state.stored;
  operator = state.operator;
  resetNext = state.resetNext === true;
  exprText = state.exprText.slice(0, 80);
  render(false);
}

const display = document.createElement('div');
display.className = 'calc-display';
const expr = document.createElement('div');
expr.className = 'calc-expr';
const val = document.createElement('div');
val.className = 'calc-value';
val.setAttribute('aria-live', 'polite');
display.append(expr, val);
const keypad = document.createElement('div');
keypad.className = 'calc-keys';
const operators = new Map();
for (const key of KEYS) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `calc-key ${key.cls ?? ''}`;
  btn.textContent = key.label;
  btn.addEventListener('click', key.act);
  if (key.op) operators.set(key.op, btn);
  keypad.appendChild(btn);
}
root.append(display, keypad);

function render(notify = true) {
  expr.textContent = exprText;
  expr.title = exprText;
  val.textContent = current;
  val.title = current;
  val.classList.toggle('is-long', current.length > 10);
  for (const [op, button] of operators) button.classList.toggle('is-active', op === operator && resetNext);
  if (notify) {
    changed = true;
    calculator.dispatchEvent(new Event('change'));
  }
}

window.addEventListener('keydown', (event) => {
  if (root.hidden || event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.target.closest?.('#history')) {
    if (event.key === 'Enter' || event.key === ' ') return;
    if (/^[0-9.+*/%=-]$/.test(event.key)) event.target.blur();
  }
  if (event.key >= '0' && event.key <= '9') {
    inputDigit(event.key);
  } else if (event.key === '.') {
    inputDigit('.');
  } else if (['+', '-', '*', '/'].includes(event.key)) {
    chooseOp(event.key);
  } else if (event.key === 'Enter' || event.key === '=') {
    event.preventDefault();
    evaluate();
  } else if (event.key === 'Backspace') {
    backspace();
  } else if (event.key === 'Escape') {
    clearAll();
  } else if (event.key === '%') {
    percent();
  }
});

render(false);

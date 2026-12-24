import { useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';

const storageKey = 'desk-store-theme';
const listeners = new Set<() => void>();

function savedTheme(): Theme {
  try {
    const saved = window.localStorage.getItem(storageKey);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // 无法读取本地存储时跟随系统。
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

// 渲染前就写到根节点，避免深色访客先看到一帧浅色页面。
let current = savedTheme();
document.documentElement.dataset.theme = current;

export function setTheme(next: Theme) {
  current = next;
  document.documentElement.dataset.theme = next;
  try {
    window.localStorage.setItem(storageKey, next);
  } catch {
    // 偏好只是便利功能，保存失败不影响使用。
  }
  listeners.forEach((listener) => listener());
}

export function useTheme() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
}

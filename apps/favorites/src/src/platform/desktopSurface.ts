import { useEffect, useState } from 'react';
import type { WallpaperMedia, WallpaperName } from '@xyzos/desk-ui';
import { currentContext, onHostEvent } from '../shared/sdk/bridge';

/** 桌面模式保留区（init.insets 与 insets 事件）。 */
export interface DesktopInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
  workarea: { x: number; y: number; width: number; height: number };
  cards: { width: number; height: number; railHeight: number };
}

const emptyInsets: DesktopInsets = {
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
  workarea: { x: 0, y: 0, width: 0, height: 0 },
  cards: { width: 0, height: 0, railHeight: 0 },
};

const readInsets = (value: unknown): DesktopInsets =>
  value && typeof value === 'object' && 'workarea' in value ? (value as DesktopInsets) : emptyInsets;

export function useDesktopInsets() {
  const [insets, setInsets] = useState(() => readInsets((currentContext() as { insets?: unknown } | null)?.insets));
  useEffect(() => {
    const offInit = onHostEvent('init', (data) => setInsets(readInsets((data as { insets?: unknown } | null)?.insets)));
    const offInsets = onHostEvent('insets', (data) => setInsets(readInsets(data)));
    return () => {
      offInit();
      offInsets();
    };
  }, []);
  // 浮层安全区：宿主菜单栏、任务栏与卡片列盖在本页面之上，菜单与弹出层应避开（组件库读取这些变量）。
  useEffect(() => {
    const style = document.documentElement.style;
    style.setProperty('--ds-floating-safe-top', `${insets.top}px`);
    style.setProperty('--ds-floating-safe-right', `${insets.right + insets.cards.width}px`);
    style.setProperty('--ds-floating-safe-bottom', `${insets.bottom + insets.cards.height}px`);
    style.setProperty('--ds-floating-safe-left', `${insets.left}px`);
  }, [insets]);
  return insets;
}

interface MirrorEvent {
  name?: WallpaperName;
  motion?: boolean;
  image?: Blob;
  media?: WallpaperMedia;
  assets?: Record<string, Blob>;
  slideshow?: { images: readonly string[]; interval: number; random: boolean };
}

export interface MirroredWallpaper {
  name?: WallpaperName;
  motion: boolean;
  imageUrl?: string;
  media?: WallpaperMedia;
}

/** 把媒体描述中的资源路径替换为本页面的 Blob 地址。 */
function resolveMedia(value: unknown, urls: ReadonlyMap<string, string>): unknown {
  if (typeof value === 'string') return urls.get(value) ?? value;
  if (Array.isArray(value)) return value.map((item) => resolveMedia(item, urls));
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, resolveMedia(item, urls)]));
  return value;
}

/** 壁纸镜像（wallpaper.mirror）：与宿主同一张壁纸，供页面内的玻璃效果模糊。 */
export function useMirroredWallpaper(): MirroredWallpaper | undefined {
  const [event, setEvent] = useState<MirrorEvent>();
  const [state, setState] = useState<MirroredWallpaper & { images: string[]; interval: number; random: boolean }>();
  const [slide, setSlide] = useState(0);
  useEffect(() => onHostEvent('wallpaper', (data) => setEvent((data ?? undefined) as MirrorEvent | undefined)), []);
  useEffect(() => {
    if (!event) {
      setState(undefined);
      return;
    }
    const urls = new Map<string, string>();
    const blob = (key: string, value: Blob) => {
      const url = URL.createObjectURL(value);
      urls.set(key, url);
      return url;
    };
    const imageUrl = event.image instanceof Blob ? blob('', event.image) : undefined;
    for (const [path, value] of Object.entries(event.assets ?? {})) if (value instanceof Blob) blob(path, value);
    setState({
      name: event.name,
      motion: event.motion !== false,
      imageUrl,
      media: event.media ? (resolveMedia(event.media, urls) as WallpaperMedia) : undefined,
      images: (event.slideshow?.images ?? []).flatMap((path) => (urls.has(path) ? [urls.get(path)!] : [])),
      interval: Math.max(5, event.slideshow?.interval ?? 15),
      random: event.slideshow?.random === true,
    });
    return () => {
      for (const url of urls.values()) URL.revokeObjectURL(url);
    };
  }, [event]);
  useEffect(() => {
    if (!state?.images.length || !state.motion) return;
    const timer = setInterval(() => {
      setSlide((value) =>
        state.random ? Math.floor(Math.random() * state.images.length) : (value + 1) % state.images.length,
      );
    }, state.interval * 1000);
    return () => clearInterval(timer);
  }, [state]);
  if (!state) return undefined;
  const poster = state.images.length ? state.images[slide % state.images.length] : undefined;
  return poster
    ? { ...state, media: { effect: 'image', light: { poster }, dark: { poster }, nightTint: state.media?.nightTint } as WallpaperMedia }
    : state;
}

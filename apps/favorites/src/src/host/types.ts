/** 原收藏夹组件用到的宿主接口子集；由 HostProvider 以平台 SDK 实现。 */
export interface RequestOptions {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  fallbackError?: string;
}

export interface HostUser {
  id: number;
  displayName: string;
  isAdmin: boolean;
  apps: string[];
}

export interface SessionState {
  status: 'loading' | 'ready' | 'locked' | 'ended';
  generation: number;
  user?: HostUser;
  siteName: string;
}

export interface OsHost {
  getSession(): SessionState;
  subscribeSession(listener: () => void): () => void;
  request<T = unknown>(path: string, options?: RequestOptions): Promise<T>;
  saveFile(blob: Blob, filename: string): void;
  uuid(): string;
}

export interface PickedPlatformFile {
  fileId: string;
  name: string;
  mediaType: string;
  size: number;
  url: string;
  expiresAt: number;
}

export interface SavedPlatformFile {
  fileId: string;
  name: string;
  mediaType: string;
  size: number;
  width?: number;
  height?: number;
  refKey?: string;
}

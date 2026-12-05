import type { OsHost } from '../../host/types';
import type { BookmarkLibrary } from './model';
import { bookmarksText } from './locale';

export interface BookmarkPreview {
  digest: string;
  folderCount?: number;
  linkCount?: number;
  skipped?: number;
  roots?: { id: number; title: string; folderCount: number; linkCount: number; toolbar: boolean }[];
}

export async function readBookmarks(host: OsHost, signal: AbortSignal): Promise<BookmarkLibrary> {
  const result = await host.request<BookmarkLibrary>('bookmarks', {
    signal,
    fallbackError: bookmarksText().readFailed,
  });
  return { nodes: result.nodes ?? [], desktopEnabled: result.desktopEnabled === true };
}

export function bookmarkUpload(host: OsHost, file: File, signal: AbortSignal, preview?: BookmarkPreview, root = 0) {
  if (!/\.html?$/i.test(file.name) || !file.size || file.size > 8 * 1024 * 1024)
    throw new Error(bookmarksText().importDialog.fileTooLarge);
  return host.request<BookmarkPreview>(preview ? `bookmarks/import?root=${root}` : 'bookmarks/preview', {
    method: 'POST',
    body: file,
    signal,
    headers: { 'Content-Type': 'text/html; charset=utf-8', ...(preview ? { 'X-Import-Digest': preview.digest } : {}) },
    fallbackError: preview ? bookmarksText().importFailed : bookmarksText().parseFailed,
  });
}

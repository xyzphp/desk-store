import { bookmarksText } from './locale';

/** Original bookmark upload fits the whole image in a transparent 64px PNG. */
export async function prepareBookmarkIcon(file: File, signal: AbortSignal) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024)
    throw new Error(bookmarksText().icon.fileTooLarge);
  const bitmap = await createImageBitmap(file);
  try {
    if (signal.aborted) throw new DOMException(bookmarksText().iconProcessingCancelled, 'AbortError');
    if (!bitmap.width || !bitmap.height || bitmap.width * bitmap.height > 32_000_000)
      throw new Error(bookmarksText().icon.imageTooLarge);
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const context = canvas.getContext('2d');
    if (!context) throw new Error(bookmarksText().icon.processingUnavailable);
    const scale = Math.min(64 / bitmap.width, 64 / bitmap.height);
    const width = bitmap.width * scale;
    const height = bitmap.height * scale;
    context.drawImage(bitmap, (64 - width) / 2, (64 - height) / 2, width, height);
    return canvas.toDataURL('image/png');
  } finally {
    bitmap.close();
  }
}

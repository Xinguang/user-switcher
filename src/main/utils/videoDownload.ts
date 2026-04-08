import { basename, extname } from 'node:path';

const VIDEO_EXTENSIONS = new Set([
  '.mp4',
  '.webm',
  '.mov',
  '.m4v',
  '.mkv',
  '.avi',
  '.flv',
  '.wmv',
  '.m3u8'
]);

export function isHttpUrl(value: string): boolean {
  return value.startsWith('https://') || value.startsWith('http://');
}

export function isLikelyVideoUrl(value: string): boolean {
  if (!isHttpUrl(value)) {
    return false;
  }

  const parsedUrl = new URL(value);
  const extension = extname(parsedUrl.pathname).toLowerCase();

  if (VIDEO_EXTENSIONS.has(extension)) {
    return true;
  }

  return /[?&](format|mime|type)=video/i.test(parsedUrl.search);
}

export function deriveSuggestedVideoFileName(videoUrl: string, fallbackBaseName = 'video-download'): string {
  const parsedUrl = new URL(videoUrl);
  const rawName = basename(parsedUrl.pathname) || fallbackBaseName;
  const sanitizedName = rawName.replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_');
  const extension = extname(sanitizedName).toLowerCase();

  if (VIDEO_EXTENSIONS.has(extension)) {
    return sanitizedName;
  }

  return `${sanitizedName || fallbackBaseName}.mp4`;
}

"use client";

/**
 * Save a client's finished media to their device.
 *
 * The raw R2 URL sends no CORS headers (OPTIONS -> 403), so a browser fetch of
 * it throws and the only thing left was opening the video in a new tab — which
 * on an iPhone is a web page, not the camera roll. Every download therefore
 * goes through the ownership-scoped backend proxy
 * `GET /api/studio/download/:id` (same-origin, streams the R2 bytes), is turned
 * into a File, and handed to the native share sheet ("Save Video") when the
 * device supports sharing files. Otherwise it downloads via `a.download`, and
 * if the proxy itself fails we keep the old new-tab fallback.
 */

import { API_URL } from '@/lib/config';
import { getAuthHeader, withToken } from '@/lib/authToken';

const MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
};

const EXT_BY_MIME: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
};

const mimeFromUrl = (url?: string | null): string => {
  if (!url) return '';
  const clean = url.split('?')[0].split('#')[0].toLowerCase();
  const ext = clean.slice(clean.lastIndexOf('.') + 1);
  return MIME_BY_EXT[ext] || '';
};

const safeFilename = (title: string, ext: string): string => {
  const base = (title || 'empirelaunch-asset')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80) || 'empirelaunch-asset';
  const withoutExt = base.replace(/\.[a-z0-9]{2,5}$/i, '');
  return `${withoutExt || 'empirelaunch-asset'}.${ext}`;
};

/** True on phones/tablets, where the native share sheet is the way to the camera roll. */
export const isMobileDevice = (): boolean => {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return true;
  // iPadOS 13+ reports a desktop UA but has touch points.
  return typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1 && /Macintosh/.test(ua);
};

export type SaveOutcome = 'shared' | 'downloaded' | 'opened' | 'cancelled';

/**
 * Fetch `id` through the download proxy and save it to the device.
 * Never throws: a failure lands on the new-tab fallback so the client still
 * has a way to the file.
 */
export async function saveMediaToDevice(
  id: string,
  opts: { title?: string; sourceUrl?: string } = {},
): Promise<SaveOutcome> {
  if (!id) return 'opened';
  const url = `${API_URL}/api/studio/download/${id}`;
  const openFallback = (): SaveOutcome => {
    if (typeof window !== 'undefined') window.open(withToken(url), '_blank');
    return 'opened';
  };

  try {
    const headers: Record<string, string> = {};
    const auth = getAuthHeader();
    if (auth) headers.Authorization = auth;
    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error(`download proxy ${res.status}`);
    const blob = await res.blob();

    // The proxy always answers video/mp4; trust the asset's own extension when
    // it names an image so the share sheet offers the right action.
    const hinted = mimeFromUrl(opts.sourceUrl);
    const type = hinted && hinted !== 'video/mp4' && blob.type === 'video/mp4'
      ? hinted
      : (blob.type || hinted || 'video/mp4');
    const ext = EXT_BY_MIME[type] || (type.startsWith('image/') ? 'png' : 'mp4');
    const file = new File([blob], safeFilename(opts.title || '', ext), { type });

    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] })
    ) {
      try {
        await navigator.share({ files: [file], title: opts.title || 'EmpireLaunch Asset' });
        return 'shared';
      } catch (shareErr: any) {
        // The client closed the sheet — that is not a failure.
        if (shareErr && shareErr.name === 'AbortError') return 'cancelled';
        throw shareErr;
      }
    }

    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    return 'downloaded';
  } catch (e: any) {
    console.warn('Download failed:', e?.message || e);
    return openFallback();
  }
}

import { getApiUrl } from '../api/client';
import { store } from '../store/index';

export interface PrivateDownloadOptions {
  fileName?: string;
}

function defaultFileName(prefix = 'check-in-love'): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${prefix}-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}.jpg`;
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 3_000);
}

/**
 * Downloads a private couple image without ever navigating the tab to a raw media URL.
 * - Android native wrapper: delegates to LoveCheckAndroid.downloadFile().
 * - Web/PWA: calls authenticated `/api/media/download` with Bearer JWT and triggers a Blob download.
 */
export async function downloadPrivateMedia(
  mediaUrl: string,
  options: PrivateDownloadOptions = {},
): Promise<void> {
  const fileName = options.fileName?.trim() || defaultFileName();
  const nativeBridge = window.LoveCheckAndroid as {
    downloadFile?: (url: string, fileName: string) => void;
  } | undefined;

  if (nativeBridge?.downloadFile) {
    nativeBridge.downloadFile(mediaUrl, fileName);
    return;
  }

  // Local data/blob URLs (e.g. generated occasion card PNG or mock preview)
  if (mediaUrl.startsWith('data:') || mediaUrl.startsWith('blob:')) {
    const res = await fetch(mediaUrl);
    if (!res.ok) throw new Error('Không thể đọc dữ liệu ảnh');
    triggerBlobDownload(await res.blob(), fileName);
    return;
  }

  const token = store.getToken() || localStorage.getItem('lovecheck_token') || '';
  const apiBase = getApiUrl().replace(/\/+$/, '');

  // 1. Primary path: Authenticated API media download endpoint (Content-Disposition: attachment + CORS)
  if (token) {
    const params = new URLSearchParams({ url: mediaUrl, filename: fileName });
    const downloadEndpoint = `${apiBase}/media/download?${params.toString()}`;
    const res = await fetch(downloadEndpoint, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` },
      credentials: 'include',
    });
    if (res.ok) {
      triggerBlobDownload(await res.blob(), fileName);
      return;
    }
  }

  // 2. Secondary path: Same-origin or CORS-enabled signed URL -> Blob (never navigate!)
  const directRes = await fetch(mediaUrl, { mode: 'cors' });
  if (!directRes.ok) {
    throw new Error(`Không thể tải ảnh (${directRes.status})`);
  }
  triggerBlobDownload(await directRes.blob(), fileName);
}

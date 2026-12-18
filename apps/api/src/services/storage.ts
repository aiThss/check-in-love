import type { AppConfig } from '../config/env';
import { AppError } from '../utils/errors';

const ALLOWED_EXTENSIONS = new Map<string, string>([
  ['image/jpeg', 'jpg'],
  ['image/jpg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
  ['image/gif', 'gif'],
  ['image/heic', 'heic'],
  ['image/heif', 'heif'],
]);

function detectImageType(bytes: Uint8Array, declaredMime: string, fileName?: string): { mime: string; ext: string } | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png' };
  }
  if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    return { mime: 'image/gif', ext: 'gif' };
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }
  // ISO BMFF (HEIC/HEIF/AVIF): 'ftyp' at bytes 4..7
  if (bytes.length >= 12 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
    const lowerMime = declaredMime.toLowerCase();
    if (lowerMime.includes('heif')) return { mime: 'image/heif', ext: 'heif' };
    return { mime: 'image/heic', ext: 'heic' };
  }

  const normalizedMime = declaredMime.toLowerCase().split(';')[0].trim();
  const mappedExt = ALLOWED_EXTENSIONS.get(normalizedMime);
  if (mappedExt) {
    return { mime: normalizedMime === 'image/jpg' ? 'image/jpeg' : normalizedMime, ext: mappedExt };
  }

  const extMatch = fileName?.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
  if (extMatch === 'jpg' || extMatch === 'jpeg') return { mime: 'image/jpeg', ext: 'jpg' };
  if (extMatch === 'png') return { mime: 'image/png', ext: 'png' };
  if (extMatch === 'webp') return { mime: 'image/webp', ext: 'webp' };
  if (extMatch === 'gif') return { mime: 'image/gif', ext: 'gif' };
  return null;
}

export interface StoredUpload {
  url: string;
  storagePath: string;
}

export function isUploadedFile(value: unknown): value is File {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as File).arrayBuffer === 'function' &&
    typeof (value as File).size === 'number'
  );
}

const ALLOWED_AUDIO_EXTENSIONS = new Map<string, string>([
  ['audio/webm', 'webm'],
  ['audio/ogg', 'ogg'],
  ['audio/mp4', 'm4a'],
  ['audio/x-m4a', 'm4a'],
  ['audio/aac', 'm4a'],
  ['audio/mpeg', 'mp3'],
  ['audio/wav', 'wav'],
  ['audio/x-wav', 'wav'],
]);

const MAX_AUDIO_UPLOAD_BYTES = 4 * 1024 * 1024; // 4 MB (plenty for 60s voice note)

function detectAudioType(bytes: Uint8Array, declaredMime: string, fileName?: string): { mime: string; ext: string } | null {
  // WebM / Matroska EBML header: 1A 45 DF A3
  if (bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return { mime: 'audio/webm', ext: 'webm' };
  }
  // OggS: 4F 67 67 53
  if (bytes.length >= 4 && bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) {
    return { mime: 'audio/ogg', ext: 'ogg' };
  }
  // MP4 / M4A ISO BMFF: 'ftyp' at bytes 4..7
  if (bytes.length >= 12 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
    return { mime: 'audio/mp4', ext: 'm4a' };
  }
  // RIFF....WAVE
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x41 &&
    bytes[10] === 0x56 &&
    bytes[11] === 0x45
  ) {
    return { mime: 'audio/wav', ext: 'wav' };
  }
  // MP3 ID3 or sync word
  if (
    (bytes.length >= 3 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) ||
    (bytes.length >= 2 && bytes[0] === 0xff && (bytes[1]! & 0xe0) === 0xe0)
  ) {
    return { mime: 'audio/mpeg', ext: 'mp3' };
  }

  const normalizedMime = declaredMime.toLowerCase().split(';')[0]!.trim();
  const mappedExt = ALLOWED_AUDIO_EXTENSIONS.get(normalizedMime);
  if (mappedExt) {
    return { mime: normalizedMime === 'audio/x-m4a' || normalizedMime === 'audio/aac' ? 'audio/mp4' : normalizedMime, ext: mappedExt };
  }

  const extMatch = fileName?.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
  if (extMatch === 'webm') return { mime: 'audio/webm', ext: 'webm' };
  if (extMatch === 'ogg' || extMatch === 'opus') return { mime: 'audio/ogg', ext: 'ogg' };
  if (extMatch === 'm4a' || extMatch === 'mp4') return { mime: 'audio/mp4', ext: 'm4a' };
  if (extMatch === 'mp3') return { mime: 'audio/mpeg', ext: 'mp3' };
  if (extMatch === 'wav') return { mime: 'audio/wav', ext: 'wav' };
  return null;
}

export async function saveUploadedAudio(
  bucket: R2Bucket,
  config: AppConfig,
  file: File,
  folder: 'voice-messages' | 'checkin-audios',
): Promise<StoredUpload> {
  if (file.size <= 0) {
    throw new AppError('Tệp âm thanh trống', 400, 'EMPTY_AUDIO');
  }
  if (file.size > MAX_AUDIO_UPLOAD_BYTES) {
    throw new AppError('Tệp âm thanh vượt quá giới hạn 4MB', 413, 'AUDIO_TOO_LARGE');
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const detected = detectAudioType(bytes, file.type || '', file.name);
  if (!detected) {
    throw new AppError('Định dạng âm thanh không được hỗ trợ (WebM, M4A/MP4, OGG, MP3, WAV)', 400, 'INVALID_AUDIO_TYPE');
  }

  const now = new Date();
  const monthKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const key = `${folder}/${monthKey}/${crypto.randomUUID()}.${detected.ext}`;

  await bucket.put(key, bytes, {
    httpMetadata: {
      contentType: detected.mime,
      cacheControl: 'private, max-age=1800',
    },
  });

  const url = `${config.PUBLIC_BASE_URL}/uploads/${key}`;
  return { url, storagePath: key };
}

export async function saveUploadedImage(
  bucket: R2Bucket,
  config: AppConfig,
  file: File,
  folder: 'checkins' | 'avatars' | 'messages' | 'chat-backgrounds' | 'occasion-cards',
): Promise<StoredUpload> {
  const maxBytes = config.MAX_UPLOAD_MB * 1024 * 1024;
  if (file.size <= 0) {
    throw new AppError('Tệp ảnh trống', 400, 'EMPTY_FILE');
  }
  if (file.size > maxBytes) {
    throw new AppError(`Ảnh vượt quá giới hạn ${config.MAX_UPLOAD_MB}MB`, 413, 'FILE_TOO_LARGE');
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const detected = detectImageType(bytes, file.type || '', file.name);
  if (!detected) {
    throw new AppError('Định dạng ảnh không được hỗ trợ (chỉ hỗ trợ JPG, PNG, WebP, GIF, HEIC)', 400, 'INVALID_IMAGE_TYPE');
  }

  const now = new Date();
  const monthKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const key = `${folder}/${monthKey}/${crypto.randomUUID()}.${detected.ext}`;

  await bucket.put(key, bytes, {
    httpMetadata: {
      contentType: detected.mime,
      cacheControl: 'private, max-age=1800',
    },
  });

  // Always store canonical internal /uploads/<key> reference (never expose raw public r2.dev URLs).
  // API responses automatically transform this into a short-lived HMAC-signed /api/media/s/... URL.
  const url = `${config.PUBLIC_BASE_URL}/uploads/${key}`;

  return { url, storagePath: key };
}

export async function saveGeneratedImageBytes(
  bucket: R2Bucket,
  config: AppConfig,
  bytes: Uint8Array,
  declaredMime: string,
  folder: 'messages' | 'occasion-cards' = 'messages',
): Promise<StoredUpload> {
  const maxBytes = config.MAX_UPLOAD_MB * 1024 * 1024;
  if (bytes.byteLength <= 0) {
    throw new AppError('Ảnh tạo ra trống', 502, 'EMPTY_GENERATED_IMAGE');
  }
  if (bytes.byteLength > maxBytes) {
    throw new AppError(`Ảnh tạo ra vượt quá giới hạn ${config.MAX_UPLOAD_MB}MB`, 413, 'FILE_TOO_LARGE');
  }

  const detected = detectImageType(bytes, declaredMime || 'image/png');
  if (!detected) {
    throw new AppError('Định dạng ảnh tạo ra không hợp lệ', 502, 'INVALID_IMAGE_TYPE');
  }

  const now = new Date();
  const monthKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const key = `${folder}/${monthKey}/${crypto.randomUUID()}.${detected.ext}`;

  await bucket.put(key, bytes, {
    httpMetadata: {
      contentType: detected.mime,
      cacheControl: 'private, max-age=1800',
    },
  });

  const url = `${config.PUBLIC_BASE_URL}/uploads/${key}`;
  return { url, storagePath: key };
}

const MAX_THUMB_UPLOAD_BYTES = 512 * 1024; // 512 KB

export async function saveUploadedThumbnail(
  bucket: R2Bucket | undefined,
  storagePath: string,
  file: File,
): Promise<void> {
  if (!bucket || !storagePath || file.size <= 0 || file.size > MAX_THUMB_UPLOAD_BYTES) return;
  try {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const detected = detectImageType(bytes, file.type || '', file.name);
    if (!detected) return;
    await bucket.put(`thumbs/${storagePath}`, bytes, {
      httpMetadata: {
        contentType: detected.mime,
        cacheControl: 'private, max-age=21600, immutable',
      },
    });
  } catch {
    // Thumbnail storage is best-effort; full image remains authoritative
  }
}

export async function deleteStoredFile(
  bucket: R2Bucket | undefined,
  storagePathOrUrl: string | null | undefined,
  r2PublicUrl?: string,
): Promise<void> {
  if (!bucket || !storagePathOrUrl) return;
  const trimmed = storagePathOrUrl.trim();
  if (!trimmed) return;

  let key: string;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    const normalizedBase = (r2PublicUrl ?? '').replace(/\/+$/, '');
    const [withoutQuery] = trimmed.split('?');
    if (normalizedBase && withoutQuery.startsWith(`${normalizedBase}/`)) {
      key = withoutQuery.slice(normalizedBase.length + 1);
    } else if (withoutQuery.includes('/api/media/s/')) {
      const rest = withoutQuery.slice(withoutQuery.indexOf('/api/media/s/') + '/api/media/s/'.length);
      const parts = rest.split('/');
      if (parts.length < 3) return;
      key = decodeURIComponent(parts.slice(2).join('/'));
    } else {
      const uploadsIndex = withoutQuery.indexOf('/uploads/');
      if (uploadsIndex >= 0) {
        key = withoutQuery.slice(uploadsIndex + '/uploads/'.length);
      } else {
        return;
      }
    }
  } else {
    key = trimmed.replace(/^\/+uploads\//, '').replace(/^\/+/, '');
  }

  if (!key) return;
  try {
    await bucket.delete(key);
    if (!key.startsWith('thumbs/')) {
      await bucket.delete(`thumbs/${key}`).catch(() => {});
    }
  } catch {
    // Non-fatal storage cleanup error
  }
}

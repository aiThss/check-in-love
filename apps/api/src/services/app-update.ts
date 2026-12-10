import type { AppConfig, WorkerEnv } from '../config/env';
import { execute, queryOne } from '../db/d1';
import { AppError } from '../utils/errors';
import { logger } from '../utils/logger';

export const APK_LATEST_RELEASE_KV_KEY = 'apk:latest_release';
export const APK_R2_PREFIX = 'app-releases';
export const MAX_APK_BYTES = 100 * 1024 * 1024; // 100 MB

export interface StoredApkRelease {
  version: string;
  versionCode?: number;
  tagName: string;
  r2Key?: string;
  githubApkUrl?: string;
  sha256?: string;
  sizeBytes?: number;
  notes?: string;
  publishedAt: string;
}

export interface PublicApkReleaseDto {
  version: string;
  versionCode?: number;
  tagName: string;
  apkUrl: string;
  mirrorApkUrl?: string;
  githubApkUrl?: string;
  sha256?: string;
  sizeBytes?: number;
  notes?: string;
  publishedAt: string;
  source: 'r2' | 'github';
}

export function normalizeApkVersion(raw: string | undefined | null): string {
  const cleaned = (raw ?? '').trim().replace(/^v/i, '');
  if (!cleaned || cleaned.includes('..') || !/^[0-9A-Za-z][0-9A-Za-z._-]{0,39}$/.test(cleaned)) {
    return '';
  }
  return cleaned;
}

export function compareApkVersions(left: string, right: string): number {
  const toParts = (version: string) =>
    version
      .trim()
      .replace(/^v/i, '')
      .split(/[._-]/)
      .map((part) => Number.parseInt(part, 10) || 0);
  const leftParts = toParts(left);
  const rightParts = toParts(right);
  const max = Math.max(leftParts.length, rightParts.length);
  for (let i = 0; i < max; i += 1) {
    const diff = (leftParts[i] || 0) - (rightParts[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function extractSha256Hex(assetDigest?: string, releaseBody?: string): string | undefined {
  const cleanDigest = (assetDigest ?? '').trim().replace(/^sha256:/i, '').trim();
  if (/^[0-9a-fA-F]{64}$/.test(cleanDigest)) {
    return cleanDigest.toLowerCase();
  }
  const bodyMatch = /sha-?256\s*[:=]\s*([0-9a-f]{64})/i.exec(releaseBody ?? '');
  return bodyMatch?.[1]?.toLowerCase();
}

export function isTrustedGithubApkUrl(rawUrl: string): boolean {
  try {
    const uri = new URL(rawUrl);
    if (uri.protocol !== 'https:') return false;
    const host = uri.hostname.toLowerCase();
    if (host === 'github.com') {
      return (
        uri.pathname.startsWith('/aiThss/check-in-love/releases/download/') &&
        uri.pathname.toLowerCase().endsWith('.apk')
      );
    }
    return host === 'objects.githubusercontent.com' || host === 'release-assets.githubusercontent.com';
  } catch {
    return false;
  }
}

export function buildApkR2Key(version: string): string {
  const clean = normalizeApkVersion(version);
  if (!clean) {
    throw new AppError('Phiên bản APK không hợp lệ', 400, 'INVALID_VERSION');
  }
  return `${APK_R2_PREFIX}/v${clean}/app-release.apk`;
}

export function buildMirrorApkUrl(publicBaseUrl: string, version: string): string {
  const clean = normalizeApkVersion(version);
  const base = (publicBaseUrl || 'https://api.couple.io.vn').replace(/\/+$/, '');
  return `${base}/api/app-update/download/v${encodeURIComponent(clean)}/app-release.apk`;
}

export async function computeSha256Hex(bytes: Uint8Array | ArrayBuffer): Promise<string> {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const copy = new Uint8Array(view.byteLength);
  copy.set(view);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', copy));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function validateApkZipBytes(bytes: Uint8Array): void {
  if (bytes.byteLength < 4 || bytes.byteLength > MAX_APK_BYTES) {
    throw new AppError('Kích thước tệp APK không hợp lệ', 400, 'INVALID_APK_SIZE');
  }
  // APK files are ZIP archives starting with local file header PK\x03\x04
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b || bytes[2] !== 0x03 || bytes[3] !== 0x04) {
    throw new AppError('Tệp tải lên không đúng định dạng APK (ZIP)', 400, 'INVALID_APK_MAGIC');
  }
}

export async function storeApkInR2(
  storage: R2Bucket,
  version: string,
  rawBytes: ArrayBuffer | Uint8Array,
  expectedSha256?: string,
): Promise<{ r2Key: string; sha256: string; sizeBytes: number }> {
  const bytes = rawBytes instanceof Uint8Array ? rawBytes : new Uint8Array(rawBytes);
  validateApkZipBytes(bytes);

  const actualSha256 = await computeSha256Hex(bytes);
  const cleanExpected = expectedSha256?.trim().replace(/^sha256:/i, '').toLowerCase();
  if (cleanExpected && /^[0-9a-f]{64}$/.test(cleanExpected) && actualSha256 !== cleanExpected) {
    throw new AppError('Mã kiểm tra SHA-256 của tệp APK không khớp', 400, 'SHA256_MISMATCH');
  }

  const r2Key = buildApkR2Key(version);
  const uploadBuf = new Uint8Array(bytes.byteLength);
  uploadBuf.set(bytes);
  await storage.put(r2Key, uploadBuf.buffer, {
    httpMetadata: {
      contentType: 'application/vnd.android.package-archive',
      cacheControl: 'public, max-age=3600',
    },
    customMetadata: {
      version: normalizeApkVersion(version),
      sha256: actualSha256,
    },
  });

  return { r2Key, sha256: actualSha256, sizeBytes: bytes.byteLength };
}

export async function mirrorApkFromGithubToR2(
  storage: R2Bucket | undefined,
  version: string,
  downloadUrl: string | undefined,
  expectedSha256?: string,
  githubToken?: string,
): Promise<{ r2Key: string; sha256: string; sizeBytes: number } | null> {
  if (!storage || !downloadUrl || !isTrustedGithubApkUrl(downloadUrl)) {
    return null;
  }
  try {
    const headers: Record<string, string> = {
      'User-Agent': 'CheckInLoveAPI',
      Accept: 'application/octet-stream',
    };
    if (githubToken) {
      headers.Authorization = `Bearer ${githubToken}`;
    }
    const res = await fetch(downloadUrl, { headers, redirect: 'follow' });
    if (!res.ok) {
      logger.warn('Failed to download GitHub APK for R2 mirror', {
        version,
        status: res.status,
      });
      return null;
    }
    const buf = await res.arrayBuffer();
    return await storeApkInR2(storage, version, buf, expectedSha256);
  } catch (err) {
    logger.warn('Error mirroring APK from GitHub to R2', { version, err: String(err) });
    return null;
  }
}

export async function getStoredLatestApkRelease(db: D1Database): Promise<StoredApkRelease | null> {
  const row = await queryOne<{ value: string }>(
    db,
    'SELECT value FROM system_kv WHERE key = ? LIMIT 1',
    [APK_LATEST_RELEASE_KV_KEY],
  );
  if (!row?.value) return null;
  try {
    const parsed = JSON.parse(row.value) as Partial<StoredApkRelease>;
    const version = normalizeApkVersion(parsed.version);
    if (!version) return null;
    return {
      version,
      versionCode: typeof parsed.versionCode === 'number' ? parsed.versionCode : undefined,
      tagName: parsed.tagName || `v${version}`,
      r2Key: parsed.r2Key,
      githubApkUrl: parsed.githubApkUrl,
      sha256: parsed.sha256,
      sizeBytes: typeof parsed.sizeBytes === 'number' ? parsed.sizeBytes : undefined,
      notes: parsed.notes,
      publishedAt: parsed.publishedAt || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export async function saveStoredLatestApkRelease(
  db: D1Database,
  release: StoredApkRelease,
  options?: { force?: boolean },
): Promise<StoredApkRelease> {
  const cleanVersion = normalizeApkVersion(release.version);
  if (!cleanVersion) {
    throw new AppError('Phiên bản APK không hợp lệ', 400, 'INVALID_VERSION');
  }

  const existing = await getStoredLatestApkRelease(db);
  if (existing && !options?.force && compareApkVersions(cleanVersion, existing.version) < 0) {
    return existing;
  }

  const merged: StoredApkRelease = {
    version: cleanVersion,
    versionCode: release.versionCode ?? (existing?.version === cleanVersion ? existing.versionCode : undefined),
    tagName: release.tagName?.trim() || `v${cleanVersion}`,
    r2Key: release.r2Key ?? (existing?.version === cleanVersion ? existing.r2Key : undefined),
    githubApkUrl: release.githubApkUrl ?? (existing?.version === cleanVersion ? existing.githubApkUrl : undefined),
    sha256: release.sha256 ?? (existing?.version === cleanVersion ? existing.sha256 : undefined),
    sizeBytes: release.sizeBytes ?? (existing?.version === cleanVersion ? existing.sizeBytes : undefined),
    notes: release.notes ?? (existing?.version === cleanVersion ? existing.notes : undefined),
    publishedAt: release.publishedAt || new Date().toISOString(),
  };

  await execute(
    db,
    `INSERT INTO system_kv (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    [APK_LATEST_RELEASE_KV_KEY, JSON.stringify(merged), new Date().toISOString()],
  );
  return merged;
}

export function toPublicApkReleaseDto(
  release: StoredApkRelease,
  publicBaseUrl: string,
): PublicApkReleaseDto | null {
  const mirrorApkUrl = release.r2Key ? buildMirrorApkUrl(publicBaseUrl, release.version) : undefined;
  const apkUrl = mirrorApkUrl || release.githubApkUrl;
  if (!apkUrl) return null;
  return {
    version: release.version,
    versionCode: release.versionCode,
    tagName: release.tagName || `v${release.version}`,
    apkUrl,
    ...(mirrorApkUrl ? { mirrorApkUrl } : {}),
    ...(release.githubApkUrl ? { githubApkUrl: release.githubApkUrl } : {}),
    ...(release.sha256 ? { sha256: release.sha256 } : {}),
    ...(typeof release.sizeBytes === 'number' ? { sizeBytes: release.sizeBytes } : {}),
    ...(release.notes ? { notes: release.notes } : {}),
    publishedAt: release.publishedAt,
    source: mirrorApkUrl ? 'r2' : 'github',
  };
}

export async function ensureR2ObjectForVersion(
  env: Pick<WorkerEnv, 'DB' | 'STORAGE'>,
  config: AppConfig,
  rawVersion: string,
): Promise<{ version: string; r2Key: string; githubApkUrl?: string } | null> {
  const stored = await getStoredLatestApkRelease(env.DB);
  if (rawVersion.toLowerCase() === 'latest') {
    if (!stored) return null;
    return {
      version: stored.version,
      r2Key: stored.r2Key || buildApkR2Key(stored.version),
      githubApkUrl: stored.githubApkUrl,
    };
  }

  const version = normalizeApkVersion(rawVersion);
  if (!version) return null;
  const r2Key = buildApkR2Key(version);
  const githubApkUrl =
    stored?.version === version
      ? stored.githubApkUrl
      : `https://github.com/aiThss/check-in-love/releases/download/v${version}/app-release.apk`;
  void config;
  return { version, r2Key, githubApkUrl };
}

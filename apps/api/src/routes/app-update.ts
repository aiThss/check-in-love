import { Hono, type Context } from 'hono';
import { queryOne } from '../db/d1';
import {
  buildMirrorApkUrl,
  compareApkVersions,
  ensureR2ObjectForVersion,
  extractSha256Hex,
  getStoredLatestApkRelease,
  isTrustedGithubApkUrl,
  mirrorApkFromGithubToR2,
  normalizeApkVersion,
  saveStoredLatestApkRelease,
  storeApkInR2,
  toPublicApkReleaseDto,
} from '../services/app-update';
import {
  APK_UPDATE_KV_KEY,
  broadcastAppUpdatePush,
  fetchLatestGithubApkRelease,
  recordLastNotifiedApkVersion,
} from '../services/push';
import type { HonoAppEnv } from '../types/hono';
import { timingSafeEqualStrings, verifyHmacSha256Hex } from '../utils/crypto';
import { AppError } from '../utils/errors';

export const appUpdateRoutes = new Hono<HonoAppEnv>();

/**
 * Public latest APK release endpoint served from Cloudflare D1/Edge (no GitHub rate limit).
 * Falls back once to GitHub API when D1 has not been seeded yet.
 */
appUpdateRoutes.get('/app-update/latest', async (c) => {
  const config = c.get('config');
  let stored = await getStoredLatestApkRelease(c.env.DB);

  if (!stored) {
    const githubLatest = await fetchLatestGithubApkRelease(config);
    if (githubLatest && githubLatest.hasApkAsset) {
      stored = await saveStoredLatestApkRelease(c.env.DB, {
        version: githubLatest.version,
        tagName: githubLatest.tagName,
        githubApkUrl: githubLatest.githubApkUrl,
        sha256: githubLatest.sha256,
        sizeBytes: githubLatest.sizeBytes,
        notes: githubLatest.notes,
        publishedAt: githubLatest.publishedAt || new Date().toISOString(),
      });
    }
  }

  const dto = stored ? toPublicApkReleaseDto(stored, config.PUBLIC_BASE_URL) : null;
  if (!dto) {
    return c.json(
      {
        error: 'Chưa có thông tin phiên bản Android',
        message: 'Chưa có thông tin phiên bản Android',
        code: 'NO_RELEASE_FOUND',
      },
      404,
    );
  }

  c.header('Cache-Control', 'public, max-age=30');
  return c.json(dto);
});

async function handleApkDownload(c: Context<HonoAppEnv>, rawVersion: string): Promise<Response> {
  const config = c.get('config');
  const resolved = await ensureR2ObjectForVersion(c.env, config, rawVersion);
  if (!resolved) {
    throw new AppError('Phiên bản APK không hợp lệ hoặc chưa tồn tại', 404, 'RELEASE_NOT_FOUND');
  }

  const filename = `CheckInLove-v${resolved.version}.apk`;

  if (c.env.STORAGE) {
    const rangeHeader = c.req.header('range');
    if (rangeHeader) {
      const headObj = await c.env.STORAGE.head(resolved.r2Key);
      if (headObj) {
        const totalSize = headObj.size;
        const match = rangeHeader.match(/^bytes=(\d*)-(\d*)$/i);
        if (!match || totalSize <= 0) {
          return new Response(null, {
            status: 416,
            headers: { 'content-range': `bytes */${totalSize}` },
          });
        }
        const startRaw = match[1];
        const endRaw = match[2];
        let start: number;
        let end: number;
        if (startRaw === '' && endRaw !== '') {
          const suffixLen = Number.parseInt(endRaw, 10);
          start = Math.max(0, totalSize - suffixLen);
          end = totalSize - 1;
        } else {
          start = Number.parseInt(startRaw || '0', 10);
          end = endRaw ? Math.min(totalSize - 1, Number.parseInt(endRaw, 10)) : totalSize - 1;
        }
        if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start >= totalSize || start > end) {
          return new Response(null, {
            status: 416,
            headers: { 'content-range': `bytes */${totalSize}` },
          });
        }

        const length = end - start + 1;
        const rangedObj = await c.env.STORAGE.get(resolved.r2Key, { range: { offset: start, length } });
        if (rangedObj) {
          const headers = new Headers();
          headers.set('content-type', 'application/vnd.android.package-archive');
          headers.set('content-disposition', `attachment; filename="${filename}"`);
          headers.set('accept-ranges', 'bytes');
          headers.set('content-range', `bytes ${start}-${end}/${totalSize}`);
          headers.set('content-length', String(length));
          headers.set('cache-control', 'public, max-age=3600');
          if (rangedObj.httpEtag) headers.set('etag', rangedObj.httpEtag);
          headers.set('x-content-type-options', 'nosniff');
          return new Response(rangedObj.body, { status: 206, headers });
        }
      }
    } else if (c.req.method === 'HEAD') {
      const headObj = await c.env.STORAGE.head(resolved.r2Key);
      if (headObj) {
        const headers = new Headers();
        headers.set('content-type', 'application/vnd.android.package-archive');
        headers.set('content-disposition', `attachment; filename="${filename}"`);
        headers.set('accept-ranges', 'bytes');
        headers.set('content-length', String(headObj.size));
        headers.set('cache-control', 'public, max-age=3600');
        if (headObj.httpEtag) headers.set('etag', headObj.httpEtag);
        headers.set('x-content-type-options', 'nosniff');
        return new Response(null, { status: 200, headers });
      }
    } else {
      const obj = await c.env.STORAGE.get(resolved.r2Key);
      if (obj) {
        const headers = new Headers();
        headers.set('content-type', 'application/vnd.android.package-archive');
        headers.set('content-disposition', `attachment; filename="${filename}"`);
        headers.set('accept-ranges', 'bytes');
        if (typeof obj.size === 'number') {
          headers.set('content-length', String(obj.size));
        }
        headers.set('cache-control', 'public, max-age=3600');
        if (obj.httpEtag) headers.set('etag', obj.httpEtag);
        headers.set('x-content-type-options', 'nosniff');
        return new Response(obj.body, { status: 200, headers });
      }
    }
  }

  if (resolved.githubApkUrl && isTrustedGithubApkUrl(resolved.githubApkUrl)) {
    return c.redirect(resolved.githubApkUrl, 302);
  }

  throw new AppError('Không tìm thấy tệp APK cho phiên bản này', 404, 'APK_NOT_FOUND');
}

appUpdateRoutes.get('/app-update/download/:version/app-release.apk', (c) =>
  handleApkDownload(c, c.req.param('version') ?? ''),
);
appUpdateRoutes.on('HEAD', '/app-update/download/:version/app-release.apk', (c) =>
  handleApkDownload(c, c.req.param('version') ?? ''),
);
appUpdateRoutes.get('/app-update/download/:version', (c) =>
  handleApkDownload(c, c.req.param('version') ?? ''),
);
appUpdateRoutes.on('HEAD', '/app-update/download/:version', (c) =>
  handleApkDownload(c, c.req.param('version') ?? ''),
);

/**
 * GitHub Release webhook (`release: published`).
 * Verifies HMAC-SHA256 `X-Hub-Signature-256`, mirrors APK to R2, updates D1 metadata,
 * and broadcasts FCM + SSE real-time push within ~1 second.
 */
appUpdateRoutes.post('/webhooks/github-release', async (c) => {
  const config = c.get('config');
  if (!config.GITHUB_WEBHOOK_SECRET) {
    throw new AppError('Webhook secret chưa được cấu hình', 503, 'WEBHOOK_UNCONFIGURED');
  }

  const signature = c.req.header('x-hub-signature-256') ?? '';
  const rawBody = await c.req.text();
  const valid = await verifyHmacSha256Hex(config.GITHUB_WEBHOOK_SECRET, rawBody, signature);
  if (!valid) {
    throw new AppError('Chữ ký GitHub webhook không hợp lệ', 401, 'INVALID_SIGNATURE');
  }

  const eventType = (c.req.header('x-github-event') ?? '').toLowerCase();
  if (eventType === 'ping') {
    return c.json({ ok: true, pong: true });
  }
  if (eventType && eventType !== 'release') {
    return c.json({ ok: true, ignored: true, reason: `unsupported_event:${eventType}` });
  }

  let payload: {
    action?: string;
    release?: {
      tag_name?: string;
      draft?: boolean;
      prerelease?: boolean;
      body?: string;
      published_at?: string;
      assets?: Array<{
        name?: string;
        browser_download_url?: string;
        size?: number;
        digest?: string;
      }>;
    };
  };
  try {
    payload = JSON.parse(rawBody);
  } catch {
    throw new AppError('Payload webhook không hợp lệ', 400, 'INVALID_JSON');
  }

  const action = (payload.action ?? '').toLowerCase();
  if (action !== 'published' && action !== 'released') {
    return c.json({ ok: true, ignored: true, reason: `ignored_action:${action || 'unknown'}` });
  }
  if (!payload.release || payload.release.draft || payload.release.prerelease) {
    return c.json({ ok: true, ignored: true, reason: 'draft_or_prerelease' });
  }

  const tagName = (payload.release.tag_name ?? '').trim();
  const version = normalizeApkVersion(tagName);
  if (!version) {
    return c.json({ ok: true, ignored: true, reason: 'invalid_version' });
  }

  const apkAsset = payload.release.assets?.find((a) => (a.name ?? '').toLowerCase().endsWith('.apk'));
  if (!apkAsset?.browser_download_url) {
    return c.json({ ok: true, ignored: true, reason: 'no_apk_asset' });
  }

  const expectedSha256 = extractSha256Hex(apkAsset.digest, payload.release.body);
  const mirrored = await mirrorApkFromGithubToR2(
    c.env.STORAGE,
    version,
    apkAsset.browser_download_url,
    expectedSha256,
    config.GITHUB_TOKEN,
  );

  const saved = await saveStoredLatestApkRelease(c.env.DB, {
    version,
    tagName,
    r2Key: mirrored?.r2Key,
    githubApkUrl: apkAsset.browser_download_url,
    sha256: mirrored?.sha256 ?? expectedSha256,
    sizeBytes: mirrored?.sizeBytes ?? apkAsset.size,
    notes: payload.release.body?.trim() || undefined,
    publishedAt: payload.release.published_at || new Date().toISOString(),
  });

  const lastNotified = await queryOne<{ value: string }>(
    c.env.DB,
    'SELECT value FROM system_kv WHERE key = ? LIMIT 1',
    [APK_UPDATE_KV_KEY],
  );
  const shouldNotify =
    !lastNotified?.value || compareApkVersions(version, lastNotified.value) > 0;

  let broadcast = undefined;
  if (shouldNotify) {
    await recordLastNotifiedApkVersion(c.env.DB, version);
    broadcast = await broadcastAppUpdatePush(c.env, config, { version });
  }

  return c.json({
    ok: true,
    version: saved.version,
    mirroredToR2: Boolean(mirrored),
    notified: shouldNotify,
    ...(broadcast ? { broadcast } : {}),
  });
});

/**
 * Direct CI / release-script APK publish endpoint (`Authorization: Bearer <RELEASE_PUBLISH_SECRET>`).
 * Uploads signed APK straight into Cloudflare R2, updates `apk:latest_release`,
 * and fires FCM + SSE real-time push immediately (< 1s).
 */
appUpdateRoutes.post('/app-update/publish', async (c) => {
  const config = c.get('config');
  if (!config.RELEASE_PUBLISH_SECRET) {
    throw new AppError('RELEASE_PUBLISH_SECRET chưa được cấu hình', 503, 'PUBLISH_UNCONFIGURED');
  }

  const authHeader = c.req.header('authorization') ?? '';
  const bearerMatch = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!bearerMatch || !timingSafeEqualStrings(bearerMatch[1].trim(), config.RELEASE_PUBLISH_SECRET)) {
    throw new AppError('Token phát hành không hợp lệ', 401, 'UNAUTHORIZED');
  }

  const contentType = (c.req.header('content-type') ?? '').toLowerCase();
  let version: string;
  let versionCode: number | undefined;
  let githubApkUrl: string | undefined;
  let expectedSha256: string | undefined;
  let notes: string | undefined;
  let title: string | undefined;
  let pushBody: string | undefined;
  let notify: boolean;
  let forceNotify: boolean;
  let uploadedBytes: ArrayBuffer | null = null;

  if (contentType.includes('multipart/form-data')) {
    const form = await c.req.formData();
    version = normalizeApkVersion(String(form.get('version') ?? ''));
    const rawVc = String(form.get('versionCode') ?? '').trim();
    if (rawVc && /^\d+$/.test(rawVc)) versionCode = Number.parseInt(rawVc, 10);
    const rawGithubUrl = String(form.get('githubApkUrl') ?? '').trim();
    if (rawGithubUrl) {
      if (!isTrustedGithubApkUrl(rawGithubUrl)) {
        throw new AppError('githubApkUrl không nằm trong miền GitHub hợp lệ', 400, 'INVALID_GITHUB_URL');
      }
      githubApkUrl = rawGithubUrl;
    }
    expectedSha256 = String(form.get('sha256') ?? '').trim() || undefined;
    notes = String(form.get('notes') ?? '').trim() || undefined;
    title = String(form.get('title') ?? '').trim() || undefined;
    pushBody = String(form.get('body') ?? '').trim() || undefined;
    notify = String(form.get('notify') ?? 'true').toLowerCase() !== 'false';
    forceNotify = String(form.get('forceNotify') ?? 'false').toLowerCase() === 'true';

    const fileEntry = form.get('file') as unknown;
    if (fileEntry && typeof fileEntry === 'object' && 'arrayBuffer' in fileEntry && typeof (fileEntry as Blob).arrayBuffer === 'function') {
      uploadedBytes = await (fileEntry as Blob).arrayBuffer();
    }
  } else {
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) {
      throw new AppError('Dữ liệu phát hành không hợp lệ', 400, 'INVALID_BODY');
    }
    version = normalizeApkVersion(String(body.version ?? ''));
    if (typeof body.versionCode === 'number' && Number.isInteger(body.versionCode) && body.versionCode > 0) {
      versionCode = body.versionCode;
    }
    if (typeof body.githubApkUrl === 'string' && body.githubApkUrl.trim()) {
      if (!isTrustedGithubApkUrl(body.githubApkUrl.trim())) {
        throw new AppError('githubApkUrl không nằm trong miền GitHub hợp lệ', 400, 'INVALID_GITHUB_URL');
      }
      githubApkUrl = body.githubApkUrl.trim();
    }
    expectedSha256 = typeof body.sha256 === 'string' ? body.sha256.trim() : undefined;
    notes = typeof body.notes === 'string' ? body.notes.trim() : undefined;
    title = typeof body.title === 'string' ? body.title.trim() : undefined;
    pushBody = typeof body.body === 'string' ? body.body.trim() : undefined;
    notify = body.notify !== false;
    forceNotify = body.forceNotify === true;
  }

  if (!version) {
    throw new AppError('Thiếu hoặc sai định dạng version (ví dụ: 0.0.5)', 400, 'INVALID_VERSION');
  }

  let r2Result: { r2Key: string; sha256: string; sizeBytes: number } | null = null;
  if (uploadedBytes) {
    if (!c.env.STORAGE) {
      throw new AppError('Kho lưu trữ R2 chưa sẵn sàng', 503, 'STORAGE_UNAVAILABLE');
    }
    r2Result = await storeApkInR2(c.env.STORAGE, version, uploadedBytes, expectedSha256);
  } else if (githubApkUrl && c.env.STORAGE) {
    r2Result = await mirrorApkFromGithubToR2(
      c.env.STORAGE,
      version,
      githubApkUrl,
      expectedSha256,
      config.GITHUB_TOKEN,
    );
  }

  if (!r2Result && !githubApkUrl) {
    throw new AppError('Cần đính kèm tệp APK (file) hoặc cung cấp githubApkUrl hợp lệ', 400, 'MISSING_APK_SOURCE');
  }

  const saved = await saveStoredLatestApkRelease(
    c.env.DB,
    {
      version,
      versionCode,
      tagName: `v${version}`,
      r2Key: r2Result?.r2Key,
      githubApkUrl,
      sha256: r2Result?.sha256 ?? expectedSha256,
      sizeBytes: r2Result?.sizeBytes,
      notes,
      publishedAt: new Date().toISOString(),
    },
    { force: true },
  );

  const lastNotified = await queryOne<{ value: string }>(
    c.env.DB,
    'SELECT value FROM system_kv WHERE key = ? LIMIT 1',
    [APK_UPDATE_KV_KEY],
  );
  const shouldNotify =
    notify && (forceNotify || !lastNotified?.value || compareApkVersions(version, lastNotified.value) > 0);

  let broadcast = undefined;
  if (shouldNotify) {
    await recordLastNotifiedApkVersion(c.env.DB, version);
    broadcast = await broadcastAppUpdatePush(c.env, config, {
      version,
      title,
      body: pushBody,
    });
  }

  return c.json({
    ok: true,
    release: toPublicApkReleaseDto(saved, config.PUBLIC_BASE_URL),
    mirrorApkUrl: r2Result ? buildMirrorApkUrl(config.PUBLIC_BASE_URL, version) : undefined,
    notified: shouldNotify,
    ...(broadcast ? { broadcast } : {}),
  });
});

import type { AppConfig, WorkerEnv } from '../config/env';
import { execute, findUserById, queryAll, queryOne } from '../db/d1';
import { parseJsonSafe, type PushSubscriptionRow } from '../db/types';
import { base64UrlEncode } from '../utils/crypto';
import { logger } from '../utils/logger';
import {
  extractSha256Hex,
  getStoredLatestApkRelease,
  mirrorApkFromGithubToR2,
  saveStoredLatestApkRelease,
} from './app-update';
import { buildMediaScope, signMediaUrl } from './media-signing';
import { emitRealtimeEvent } from './realtime';
import { sendWebPushNotification } from './webpush';

export type PushActionType =
  | 'checkin'
  | 'reaction'
  | 'reply'
  | 'reminder'
  | 'message'
  | 'journey'
  | 'occasion_revealed'
  | 'occasion_prep'
  | 'app_update';

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  targetUrl?: string;
  icon?: string;
  badge?: string;
  tag?: string;
  type?: string;
  kind?: PushActionType;
  actionType?: PushActionType;
  checkinId?: string;
  messageId?: string;
  senderName?: string;
  senderAvatar?: string;
  photoUrl?: string;
  version?: string;
}

function normalizePushActionType(payload: PushPayload): PushActionType {
  if (payload.actionType) return payload.actionType;
  if (payload.kind) return payload.kind;
  switch (payload.type) {
    case 'chat_message':
    case 'message':
      return 'message';
    case 'checkin':
      return 'checkin';
    case 'reaction':
      return 'reaction';
    case 'reply':
      return 'reply';
    case 'journey':
      return 'journey';
    case 'occasion_revealed':
      return 'occasion_revealed';
    case 'occasion_prep':
      return 'occasion_prep';
    case 'app_update':
      return 'app_update';
    default:
      return 'reminder';
  }
}

function resolveAbsoluteMediaUrl(rawUrl: string | undefined, publicBaseUrl: string): string | undefined {
  if (!rawUrl) return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
  const base = (publicBaseUrl || 'https://api.couple.io.vn').replace(/\/+$/, '');
  return `${base}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`;
}

interface FcmServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
  token_uri?: string;
}

let cachedFcmToken: { token: string; expiresAt: number; clientEmail: string } | null = null;

function parseServiceAccount(jsonStr: string): FcmServiceAccount | null {
  if (!jsonStr) return null;
  try {
    const parsed = JSON.parse(jsonStr) as Partial<FcmServiceAccount>;
    if (!parsed.project_id || !parsed.client_email || !parsed.private_key) return null;
    return parsed as FcmServiceAccount;
  } catch {
    return null;
  }
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const b64 = pem
    .replace(/-----BEGIN [^-]+-----/g, '')
    .replace(/-----END [^-]+-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function getFcmAccessToken(sa: FcmServiceAccount): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  if (
    cachedFcmToken &&
    cachedFcmToken.clientEmail === sa.client_email &&
    cachedFcmToken.expiresAt > nowSec + 60
  ) {
    return cachedFcmToken.token;
  }

  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const tokenUri = sa.token_uri || 'https://oauth2.googleapis.com/token';
  const claimSet = base64UrlEncode(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: tokenUri,
      exp: nowSec + 3600,
      iat: nowSec,
    }),
  );

  const signingInput = `${header}.${claimSet}`;
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(sa.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );

  const signature = new Uint8Array(
    await crypto.subtle.sign(
      'RSASSA-PKCS1-v1_5',
      key,
      new TextEncoder().encode(signingInput),
    ),
  );

  const assertion = `${signingInput}.${base64UrlEncode(signature)}`;
  const res = await fetch(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`FCM OAuth token exchange failed (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as { access_token: string; expires_in?: number };
  cachedFcmToken = {
    token: data.access_token,
    expiresAt: nowSec + (data.expires_in ?? 3600),
    clientEmail: sa.client_email,
  };
  return data.access_token;
}

async function sendSingleFcm(
  sa: FcmServiceAccount,
  accessToken: string,
  fcmToken: string,
  payload: PushPayload,
  publicBaseUrl: string,
): Promise<{ ok: boolean; removeToken?: boolean }> {
  const actionType = normalizePushActionType(payload);
  const targetUrl = payload.targetUrl || payload.url || '/app/home';
  const senderAvatar = resolveAbsoluteMediaUrl(payload.senderAvatar, publicBaseUrl);
  const photoUrl = resolveAbsoluteMediaUrl(payload.photoUrl, publicBaseUrl);

  const dataPayload: Record<string, string> = {
    title: payload.title,
    body: payload.body,
    actionType,
    kind: actionType,
    targetUrl,
    url: targetUrl,
    type: payload.type || actionType,
    senderName: payload.senderName || 'Người ấy',
    photoUrl: photoUrl || '',
  };
  if (payload.checkinId) dataPayload.checkinId = payload.checkinId;
  if (payload.messageId) dataPayload.messageId = payload.messageId;
  if (payload.version) dataPayload.version = payload.version;
  if (senderAvatar) dataPayload.senderAvatar = senderAvatar;

  const endpoint = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(sa.project_id)}/messages:send`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: {
        token: fcmToken,
        data: dataPayload,
        android: {
          priority: 'HIGH',
          ttl: '86400s',
        },
      },
    }),
  });

  if (res.ok) {
    return { ok: true };
  }

  const errText = await res.text();
  const isUnregistered =
    res.status === 404 ||
    errText.includes('UNREGISTERED') ||
    errText.includes('Requested entity was not found') ||
    (res.status === 400 && errText.includes('not a valid FCM registration token'));

  if (!isUnregistered) {
    logger.warn('FCM send error', { status: res.status, body: errText.slice(0, 300) });
  }
  return { ok: false, removeToken: isUnregistered };
}

export async function sendPushToUser(
  env: Pick<WorkerEnv, 'DB'>,
  config: AppConfig,
  userId: string,
  payload: PushPayload,
): Promise<{ webSent: number; fcmSent: number }> {
  let webSent = 0;
  let fcmSent = 0;

  const user = await findUserById(env.DB, userId);
  if (!user || user.status === 'blocked') {
    return { webSent: 0, fcmSent: 0 };
  }

  const scope = buildMediaScope(user.couple_id, user.id);
  const signedPayload: PushPayload = {
    ...payload,
    icon: payload.icon ? await signMediaUrl(payload.icon, scope, config) : undefined,
    senderAvatar: payload.senderAvatar ? await signMediaUrl(payload.senderAvatar, scope, config) : undefined,
    photoUrl: payload.photoUrl ? await signMediaUrl(payload.photoUrl, scope, config) : undefined,
  };

  const sa = parseServiceAccount(config.FCM_SERVICE_ACCOUNT_JSON);
  const fcmTokens = parseJsonSafe<string[]>(user.fcm_tokens_json, []);

  if (sa && fcmTokens.length > 0) {
    try {
      const accessToken = await getFcmAccessToken(sa);
      const tokensToRemove = new Set<string>();
      await Promise.all(
        fcmTokens.map(async (token) => {
          const result = await sendSingleFcm(sa, accessToken, token, signedPayload, config.PUBLIC_BASE_URL);
          if (result.ok) fcmSent += 1;
          else if (result.removeToken) tokensToRemove.add(token);
        }),
      );

      if (tokensToRemove.size > 0) {
        const remaining = fcmTokens.filter((t) => !tokensToRemove.has(t));
        await execute(
          env.DB,
          'UPDATE users SET fcm_tokens_json = ?, updated_at = ? WHERE id = ?',
          [JSON.stringify(remaining), new Date().toISOString(), userId],
        );
      }
    } catch (err) {
      logger.error('Failed to send FCM push batch', err, { userId });
    }
  }

  if (config.VAPID_PUBLIC_KEY && config.VAPID_PRIVATE_KEY) {
    const subs = await queryAll<PushSubscriptionRow>(
      env.DB,
      'SELECT * FROM push_subscriptions WHERE user_id = ?',
      [userId],
    );

    if (subs.length > 0) {
      const actionType = normalizePushActionType(signedPayload);
      const targetUrl = signedPayload.targetUrl || signedPayload.url || '/app/home';
      const senderAvatar = resolveAbsoluteMediaUrl(signedPayload.senderAvatar, config.PUBLIC_BASE_URL);
      const photoUrl = resolveAbsoluteMediaUrl(signedPayload.photoUrl, config.PUBLIC_BASE_URL);
      const bodyStr = JSON.stringify({
        title: signedPayload.title,
        body: signedPayload.body,
        actionType,
        kind: actionType,
        targetUrl,
        url: targetUrl,
        icon: signedPayload.icon || senderAvatar || '/icons/icon-192.png',
        badge: signedPayload.badge || '/icons/icon-192.png',
        tag: signedPayload.tag || `lovecheck-${actionType}`,
        type: signedPayload.type || actionType,
        checkinId: signedPayload.checkinId,
        messageId: signedPayload.messageId,
        senderName: signedPayload.senderName || 'Người ấy',
        senderAvatar,
        photoUrl: photoUrl || '',
      });

      const vapid = {
        email: config.VAPID_EMAIL || 'admin@couple.io.vn',
        publicKey: config.VAPID_PUBLIC_KEY,
        privateKey: config.VAPID_PRIVATE_KEY,
      };

      await Promise.all(
        subs.map(async (sub) => {
          try {
            const res = await sendWebPushNotification(
              {
                endpoint: sub.endpoint,
                keys: { p256dh: sub.keys_p256dh, auth: sub.keys_auth },
              },
              bodyStr,
              vapid,
            );
            if (res.ok) {
              webSent += 1;
            } else if (res.status === 404 || res.status === 410) {
              await execute(env.DB, 'DELETE FROM push_subscriptions WHERE id = ?', [sub.id]);
            }
          } catch (err) {
            logger.warn('Web push send failed', { userId, subId: sub.id, err: String(err) });
          }
        }),
      );
    }
  }

  return { webSent, fcmSent };
}

export const APK_UPDATE_KV_KEY = 'apk:last_notified_version';
const GITHUB_LATEST_RELEASE_URL = 'https://api.github.com/repos/aiThss/check-in-love/releases/latest';

export interface LatestApkRelease {
  version: string;
  tagName: string;
  hasApkAsset: boolean;
  githubApkUrl?: string;
  sha256?: string;
  sizeBytes?: number;
  notes?: string;
  publishedAt?: string;
}

export async function fetchLatestGithubApkRelease(
  config?: Pick<AppConfig, 'GITHUB_TOKEN'>,
): Promise<LatestApkRelease | null> {
  try {
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'CheckInLoveAPI',
    };
    if (config?.GITHUB_TOKEN) {
      headers.Authorization = `Bearer ${config.GITHUB_TOKEN}`;
    }
    const res = await fetch(GITHUB_LATEST_RELEASE_URL, { headers });
    if (!res.ok) {
      logger.warn('GitHub latest release lookup returned non-200', {
        status: res.status,
        rateLimitRemaining: res.headers.get('x-ratelimit-remaining'),
      });
      return null;
    }
    const json = (await res.json()) as {
      tag_name?: string;
      body?: string;
      published_at?: string;
      assets?: Array<{
        name?: string;
        browser_download_url?: string;
        size?: number;
        digest?: string;
      }>;
    };
    const tagName = (json.tag_name ?? '').trim();
    const version = tagName.replace(/^v/i, '');
    if (!version) return null;
    const apkAsset = json.assets?.find((a) => (a.name ?? '').toLowerCase().endsWith('.apk'));
    const hasApkAsset = Boolean(apkAsset);
    const sha256 = extractSha256Hex(apkAsset?.digest, json.body);
    return {
      version,
      tagName,
      hasApkAsset,
      githubApkUrl: apkAsset?.browser_download_url,
      sha256,
      sizeBytes: typeof apkAsset?.size === 'number' ? apkAsset.size : undefined,
      notes: json.body?.trim() || undefined,
      publishedAt: json.published_at || undefined,
    };
  } catch (err) {
    logger.warn('Failed to fetch latest GitHub APK release', { err: String(err) });
    return null;
  }
}

export interface AppUpdateBroadcastResult {
  version: string;
  usersTargeted: number;
  tokensTargeted: number;
  fcmSent: number;
  fcmFailed: number;
  tokensPruned: number;
  fcmConfigured: boolean;
  sseSent?: number;
}

/**
 * Broadcasts a high-priority FCM data push to every active Android APK device and
 * emits an instant SSE `app.update` event to connected sessions so users get notified
 * immediately when a new APK release is published.
 */
export async function broadcastAppUpdatePush(
  env: Pick<WorkerEnv, 'DB'> & Partial<Pick<WorkerEnv, 'REALTIME_HUB'>>,
  config: AppConfig,
  params: { version: string; title?: string; body?: string },
): Promise<AppUpdateBroadcastResult> {
  const version = params.version.trim().replace(/^v/i, '');
  const title = params.title?.trim() || `Check IN Love có bản cập nhật v${version} ✨`;
  const body =
    params.body?.trim() ||
    'Chạm để mở ứng dụng và tải phiên bản mới nhất với các cải tiến mới.';

  let sseSent = 0;
  if (env.REALTIME_HUB) {
    const activeUsers = await queryAll<{ id: string }>(
      env.DB,
      `SELECT id FROM users WHERE status = 'active' AND role = 'user'`,
    );
    await Promise.all(
      activeUsers.map(async (u) => {
        await emitRealtimeEvent(env, u.id, {
          type: 'app.update',
          version,
          title,
          body,
          targetUrl: '/app/profile',
          url: '/app/profile',
        });
        sseSent += 1;
      }),
    );
  }

  const rows = await queryAll<{ id: string; fcm_tokens_json: string }>(
    env.DB,
    `SELECT id, fcm_tokens_json FROM users
     WHERE status = 'active' AND role = 'user'
       AND fcm_tokens_json IS NOT NULL AND fcm_tokens_json != '[]'`,
  );

  const userTokens = rows
    .map((row) => ({
      userId: row.id,
      tokens: parseJsonSafe<string[]>(row.fcm_tokens_json, []).filter(Boolean),
    }))
    .filter((entry) => entry.tokens.length > 0);

  const usersTargeted = userTokens.length;
  const tokensTargeted = userTokens.reduce((sum, entry) => sum + entry.tokens.length, 0);
  const sa = parseServiceAccount(config.FCM_SERVICE_ACCOUNT_JSON);
  if (!sa) {
    return {
      version,
      usersTargeted,
      tokensTargeted,
      fcmSent: 0,
      fcmFailed: 0,
      tokensPruned: 0,
      fcmConfigured: false,
      sseSent,
    };
  }
  if (tokensTargeted === 0) {
    return {
      version,
      usersTargeted: 0,
      tokensTargeted: 0,
      fcmSent: 0,
      fcmFailed: 0,
      tokensPruned: 0,
      fcmConfigured: true,
      sseSent,
    };
  }

  const accessToken = await getFcmAccessToken(sa);
  const payload: PushPayload = {
    title,
    body,
    actionType: 'app_update',
    kind: 'app_update',
    type: 'app_update',
    targetUrl: '/app/profile',
    url: '/app/profile',
    senderName: 'Check IN Love',
    version,
  };

  let fcmSent = 0;
  let fcmFailed = 0;
  let tokensPruned = 0;

  for (const entry of userTokens) {
    const tokensToRemove = new Set<string>();
    await Promise.all(
      entry.tokens.map(async (token) => {
        const result = await sendSingleFcm(sa, accessToken, token, payload, config.PUBLIC_BASE_URL);
        if (result.ok) {
          fcmSent += 1;
        } else {
          fcmFailed += 1;
          if (result.removeToken) tokensToRemove.add(token);
        }
      }),
    );

    if (tokensToRemove.size > 0) {
      tokensPruned += tokensToRemove.size;
      const remaining = entry.tokens.filter((t) => !tokensToRemove.has(t));
      await execute(
        env.DB,
        'UPDATE users SET fcm_tokens_json = ?, updated_at = ? WHERE id = ?',
        [JSON.stringify(remaining), new Date().toISOString(), entry.userId],
      );
    }
  }

  return {
    version,
    usersTargeted,
    tokensTargeted,
    fcmSent,
    fcmFailed,
    tokensPruned,
    fcmConfigured: true,
    sseSent,
  };
}

export async function recordLastNotifiedApkVersion(db: D1Database, version: string): Promise<void> {
  await execute(
    db,
    `INSERT INTO system_kv (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    [APK_UPDATE_KV_KEY, version.trim().replace(/^v/i, ''), new Date().toISOString()],
  );
}

/**
 * Checks GitHub Releases for a new APK version. Seeds on first run (never spams old releases),
 * syncs metadata + optional R2 mirror, then automatically broadcasts an FCM + SSE push once
 * whenever a newer release with an APK asset appears.
 */
export async function checkAndNotifyNewApkRelease(
  env: Pick<WorkerEnv, 'DB'> & Partial<Pick<WorkerEnv, 'STORAGE' | 'REALTIME_HUB'>>,
  config: AppConfig,
): Promise<{ action: 'noop' | 'seeded' | 'notified'; version?: string; result?: AppUpdateBroadcastResult }> {
  const latest = await fetchLatestGithubApkRelease(config);
  if (!latest || !latest.hasApkAsset) return { action: 'noop' };

  const existingRelease = await getStoredLatestApkRelease(env.DB);
  const stored = await queryOne<{ value: string }>(
    env.DB,
    'SELECT value FROM system_kv WHERE key = ? LIMIT 1',
    [APK_UPDATE_KV_KEY],
  );

  // Fast zero-write path when this release is already stored, mirrored (if STORAGE exists), and notified
  const alreadyMirrored = !env.STORAGE || Boolean(existingRelease?.r2Key);
  if (
    existingRelease?.version === latest.version &&
    alreadyMirrored &&
    stored?.value === latest.version
  ) {
    return { action: 'noop', version: latest.version };
  }

  let r2Key = existingRelease?.version === latest.version ? existingRelease.r2Key : undefined;
  let sha256 = latest.sha256;
  let sizeBytes = latest.sizeBytes;

  if (!r2Key && env.STORAGE && latest.githubApkUrl) {
    const mirrored = await mirrorApkFromGithubToR2(
      env.STORAGE,
      latest.version,
      latest.githubApkUrl,
      latest.sha256,
      config.GITHUB_TOKEN,
    );
    if (mirrored) {
      r2Key = mirrored.r2Key;
      sha256 = mirrored.sha256;
      sizeBytes = mirrored.sizeBytes;
    }
  }

  await saveStoredLatestApkRelease(env.DB, {
    version: latest.version,
    tagName: latest.tagName,
    r2Key,
    githubApkUrl: latest.githubApkUrl,
    sha256,
    sizeBytes,
    notes: latest.notes,
    publishedAt: latest.publishedAt || new Date().toISOString(),
  });

  if (!stored?.value) {
    await recordLastNotifiedApkVersion(env.DB, latest.version);
    return { action: 'seeded', version: latest.version };
  }
  if (stored.value === latest.version) {
    return { action: 'noop', version: latest.version };
  }

  await recordLastNotifiedApkVersion(env.DB, latest.version);
  const result = await broadcastAppUpdatePush(env, config, { version: latest.version });
  return { action: 'notified', version: latest.version, result };
}

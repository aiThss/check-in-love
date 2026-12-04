import type { AppConfig, WorkerEnv } from '../config/env';
import { execute, findUserById, queryAll } from '../db/d1';
import { parseJsonSafe, type PushSubscriptionRow } from '../db/types';
import { base64UrlEncode } from '../utils/crypto';
import { logger } from '../utils/logger';
import { buildMediaScope, signMediaUrl } from './media-signing';
import { sendWebPushNotification } from './webpush';

export type PushActionType =
  | 'checkin'
  | 'reaction'
  | 'reply'
  | 'reminder'
  | 'message'
  | 'journey'
  | 'occasion_revealed'
  | 'occasion_prep';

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

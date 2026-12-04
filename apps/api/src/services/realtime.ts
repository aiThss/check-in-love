import { resolveConfig, type WorkerEnv } from '../config/env';
import { buildMediaScope, signMediaUrl } from './media-signing';

export interface RealtimeEventPayload {
  type: string;
  checkinId?: string;
  messageId?: string;
  senderId?: string;
  senderName?: string;
  senderAvatar?: string;
  title?: string;
  body?: string;
  photoUrl?: string;
  targetUrl?: string;
  url?: string;
  deleted?: boolean;
  reactionType?: string;
  createdAt?: string;
  partnerAvatarUrl?: string;
  isTyping?: boolean;
  online?: boolean;
  lastSeenAt?: string | null;
  chatBackground?: Record<string, unknown>;
  journey?: {
    places: unknown[];
    bucketItems: unknown[];
  };
  journeyUpdated?: boolean;
  timestamp?: number;
  [key: string]: unknown;
}

export async function emitRealtimeEvent(
  env: Partial<WorkerEnv> | undefined,
  userId: string,
  event: RealtimeEventPayload,
): Promise<void> {
  if (!env?.REALTIME_HUB || !userId) return;
  try {
    const config = resolveConfig(env);
    const scope = buildMediaScope(null, userId);
    const signedAvatar = event.senderAvatar ? await signMediaUrl(event.senderAvatar, scope, config) : undefined;
    const signedPhoto = event.photoUrl ? await signMediaUrl(event.photoUrl, scope, config) : undefined;
    const signedPartnerAvatar = event.partnerAvatarUrl
      ? await signMediaUrl(event.partnerAvatarUrl, scope, config)
      : undefined;

    const resolvedTargetUrl = event.targetUrl ?? event.url;
    const normalized: RealtimeEventPayload = {
      ...event,
      ...(signedAvatar ? { senderAvatar: signedAvatar } : {}),
      ...(signedPhoto ? { photoUrl: signedPhoto } : {}),
      ...(signedPartnerAvatar ? { partnerAvatarUrl: signedPartnerAvatar } : {}),
      ...(resolvedTargetUrl ? { targetUrl: resolvedTargetUrl, url: resolvedTargetUrl } : {}),
      timestamp: event.timestamp ?? Date.now(),
    };
    const id = env.REALTIME_HUB.idFromName(userId);
    const stub = env.REALTIME_HUB.get(id);
    await stub.fetch('https://realtime/emit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(normalized),
    });
  } catch {
    // Non-fatal real-time emit error
  }
}

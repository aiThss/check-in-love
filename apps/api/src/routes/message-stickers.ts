import { Hono } from 'hono';
import { execute, findPartnerUser, findUserById, queryOne } from '../db/d1';
import { toMessageDto, type ChatMessageRow } from '../db/types';
import { authenticate } from '../middleware/auth';
import { sendPushToUser } from '../services/push';
import { emitRealtimeEvent } from '../services/realtime';
import { isUploadedFile, saveUploadedImage } from '../services/storage';
import type { HonoAppEnv } from '../types/hono';
import { runInBackground } from '../utils/background';
import { AppError } from '../utils/errors';
import { generateId } from '../utils/id';

export const messageStickerRoutes = new Hono<HonoAppEnv>();

const STICKER_QUERY_MARKER = 'lc-media=sticker';

function markStickerUrl(url: string): string {
  return `${url}${url.includes('?') ? '&' : '?'}${STICKER_QUERY_MARKER}`;
}

messageStickerRoutes.post('/messages/sticker', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }

  const formData = await c.req.formData().catch(() => null);
  if (!formData) {
    throw new AppError('Vui lòng tải lên tệp sticker', 400, 'VALIDATION_ERROR');
  }

  const fileEntry = formData.get('file') ?? formData.get('image') ?? formData.get('sticker');
  if (!isUploadedFile(fileEntry) || fileEntry.size <= 0) {
    throw new AppError('Tệp sticker không hợp lệ', 400, 'MISSING_FILE');
  }

  const rawMutationId = formData.get('clientMutationId');
  const clientMutationId =
    typeof rawMutationId === 'string' && rawMutationId.trim() ? rawMutationId.trim() : undefined;

  if (clientMutationId) {
    const existing = await queryOne<ChatMessageRow>(
      c.env.DB,
      'SELECT * FROM chat_messages WHERE couple_id = ? AND client_mutation_id = ? LIMIT 1',
      [auth.coupleId, clientMutationId],
    );
    if (existing) {
      return c.json({ message: toMessageDto(existing), duplicate: true }, 200);
    }
  }

  const config = c.get('config');
  const saved = await saveUploadedImage(c.env.STORAGE, config, fileEntry, 'messages');
  const stickerUrl = markStickerUrl(saved.url);
  const loadedUser = auth.displayName === undefined ? await findUserById(c.env.DB, auth.id) : null;
  const senderId = auth.id;
  const senderName = auth.displayName ?? loadedUser?.display_name ?? 'Bạn';
  const senderAvatar = auth.avatarUrl !== undefined ? auth.avatarUrl : (loadedUser?.avatar_url ?? null);

  const messageId = generateId();
  const nowIso = new Date().toISOString();
  const attachmentsJson = JSON.stringify([{ url: stickerUrl, storagePath: saved.storagePath }]);
  const readByJson = JSON.stringify([senderId]);

  await execute(
    c.env.DB,
    `INSERT INTO chat_messages (
      id, couple_id, sender_id, sender_name, type, image_url, storage_path,
      attachments_json, client_mutation_id, read_by_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'image', ?, ?, ?, ?, ?, ?, ?)`,
    [
      messageId,
      auth.coupleId,
      senderId,
      senderName,
      stickerUrl,
      saved.storagePath,
      attachmentsJson,
      clientMutationId ?? null,
      readByJson,
      nowIso,
      nowIso,
    ],
  );

  const createdRow: ChatMessageRow = {
    id: messageId,
    couple_id: auth.coupleId,
    sender_id: senderId,
    sender_name: senderName,
    type: 'image',
    text: null,
    image_url: stickerUrl,
    storage_path: saved.storagePath,
    attachments_json: attachmentsJson,
    reply_to_message_id: null,
    reply_to_json: null,
    referenced_checkin_id: null,
    referenced_checkin_json: null,
    system_event_json: null,
    client_mutation_id: clientMutationId ?? null,
    deleted_at: null,
    edited_at: null,
    edit_history_json: '[]',
    read_by_json: readByJson,
    reactions_json: '[]',
    created_at: nowIso,
    updated_at: nowIso,
  };

  const coupleId = auth.coupleId;
  await runInBackground(
    c,
    (async () => {
      const partner = await findPartnerUser(c.env.DB, coupleId, senderId);
      if (partner) {
        const title = `${senderName} đã nhắn cho bạn`;
        const body = 'Đã gửi một sticker';
        await Promise.allSettled([
          sendPushToUser(c.env, config, partner.id, {
            title,
            body,
            icon: senderAvatar ?? undefined,
            badge: '/icons/icon-192.png',
            url: '/app/messages',
            targetUrl: '/app/messages',
            tag: `message-${messageId}`,
            kind: 'message',
            actionType: 'message',
            type: 'message',
            messageId,
            senderName,
            senderAvatar: senderAvatar ?? undefined,
            photoUrl: stickerUrl,
          }),
          emitRealtimeEvent(c.env, partner.id, {
            type: 'message',
            messageId,
            senderId,
            senderName,
            senderAvatar: senderAvatar ?? undefined,
            title,
            body,
            photoUrl: stickerUrl,
            targetUrl: '/app/messages',
            url: '/app/messages',
            createdAt: nowIso,
          }),
        ]);
      }
    })(),
  );

  return c.json({ message: toMessageDto(createdRow) }, 201);
});

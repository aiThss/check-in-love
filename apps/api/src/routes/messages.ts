import { Hono } from 'hono';
import {
  execute,
  findPartnerUser,
  findUserById,
  queryAll,
  queryOne,
} from '../db/d1';
import {
  parseJsonSafe,
  toMessageDto,
  type ChatAttachment,
  type ChatEditHistoryEntry,
  type ChatMessageRow,
  type ChatReactionGroup,
  type CheckinRow,
  type MessageReplyReference,
  type ReferencedCheckinSnapshot,
} from '../db/types';
import { authenticate } from '../middleware/auth';
import {
  syncLegacyCheckinsToMessagesOnce,
  toReferencedCheckinSnapshot,
} from '../services/checkin-reply-message-sync';
import { sendPushToUser } from '../services/push';
import { emitRealtimeEvent } from '../services/realtime';
import { BOI_BOT_USER_ID, handleBoiReply, shouldInvokeBoi } from '../services/gemini-boi';
import { deleteStoredFile, isUploadedFile, saveUploadedAudio, saveUploadedImage } from '../services/storage';
import type { HonoAppEnv } from '../types/hono';
import { runInBackground } from '../utils/background';
import { AppError } from '../utils/errors';
import { generateId } from '../utils/id';

export const messageRoutes = new Hono<HonoAppEnv>();

function snippet(message: { text?: string | null; imageUrl?: string | null }): string {
  return (message.text?.replace(/\s+/g, ' ').trim() || (message.imageUrl ? 'Ảnh' : 'Tin nhắn')).slice(0, 160);
}

function normalizeVietnameseSearch(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

async function hydrateLiveCheckins(
  db: D1Database,
  coupleId: string,
  rows: ChatMessageRow[],
): Promise<ReturnType<typeof toMessageDto>[]> {
  const referencedIds = Array.from(
    new Set(
      rows
        .map((row) => row.referenced_checkin_id)
        .filter((value): value is string => Boolean(value)),
    ),
  );

  if (referencedIds.length === 0) {
    return rows.map(toMessageDto);
  }

  const placeholders = referencedIds.map(() => '?').join(', ');
  const checkins = await queryAll<CheckinRow>(
    db,
    `SELECT * FROM checkins
     WHERE couple_id = ? AND deleted_at IS NULL AND id IN (${placeholders})`,
    [coupleId, ...referencedIds],
  );

  const liveById = new Map(checkins.map((ci) => [ci.id, ci]));

  return rows.map((row) => {
    const dto = toMessageDto(row);
    const liveCheckin = row.referenced_checkin_id
      ? liveById.get(row.referenced_checkin_id)
      : undefined;
    if (!liveCheckin) return dto;

    dto.referencedCheckin = toReferencedCheckinSnapshot(liveCheckin);
    if (dto.type === 'image' && liveCheckin.type === 'photo') {
      dto.imageUrl = liveCheckin.image_url ?? dto.imageUrl;
      dto.text = liveCheckin.caption ?? liveCheckin.quick_message ?? dto.text;
    }
    return dto;
  });
}

messageRoutes.get('/messages', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }

  const limit = Math.min(100, Math.max(1, Number.parseInt(c.req.query('limit') || '30', 10) || 30));
  const before = c.req.query('before')?.trim();
  const after = c.req.query('after')?.trim();

  if (before && after) {
    throw new AppError('Không thể dùng đồng thời before và after', 400, 'VALIDATION_ERROR');
  }

  await syncLegacyCheckinsToMessagesOnce(c.env.DB, auth.coupleId);

  let rows: ChatMessageRow[];
  let hasMore: boolean;

  if (after) {
    const fetched = await queryAll<ChatMessageRow>(
      c.env.DB,
      `SELECT * FROM chat_messages
       WHERE couple_id = ? AND deleted_at IS NULL AND id > ?
       ORDER BY id ASC LIMIT ?`,
      [auth.coupleId, after, limit + 1],
    );
    hasMore = fetched.length > limit;
    rows = fetched.slice(0, limit);
  } else if (before) {
    const fetchedDesc = await queryAll<ChatMessageRow>(
      c.env.DB,
      `SELECT * FROM chat_messages
       WHERE couple_id = ? AND deleted_at IS NULL AND id < ?
       ORDER BY id DESC LIMIT ?`,
      [auth.coupleId, before, limit + 1],
    );
    hasMore = fetchedDesc.length > limit;
    rows = fetchedDesc.slice(0, limit).reverse();
  } else {
    const fetchedDesc = await queryAll<ChatMessageRow>(
      c.env.DB,
      `SELECT * FROM chat_messages
       WHERE couple_id = ? AND deleted_at IS NULL
       ORDER BY id DESC LIMIT ?`,
      [auth.coupleId, limit + 1],
    );
    hasMore = fetchedDesc.length > limit;
    rows = fetchedDesc.slice(0, limit).reverse();
  }

  const messages = await hydrateLiveCheckins(c.env.DB, auth.coupleId, rows);

  return c.json({
    messages,
    pagination: {
      hasMore,
      beforeCursor: rows[0]?.id ?? null,
      afterCursor: rows[rows.length - 1]?.id ?? null,
      limit,
    },
  });
});

messageRoutes.get('/messages/search', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }

  const rawQuery = (c.req.query('q') ?? '').trim();
  const limit = Math.min(50, Math.max(1, Number.parseInt(c.req.query('limit') || '30', 10) || 30));
  if (!rawQuery) {
    return c.json({ results: [], query: '' });
  }

  const normalizedQuery = normalizeVietnameseSearch(rawQuery);
  const likePattern = `%${rawQuery.toLowerCase()}%`;

  // Direct SQL match for accented / ASCII queries plus recent-window scan for Vietnamese diacritic-insensitive matching
  const [directMatches, recentWindow] = await Promise.all([
    queryAll<ChatMessageRow>(
      c.env.DB,
      `SELECT * FROM chat_messages
       WHERE couple_id = ? AND deleted_at IS NULL AND text IS NOT NULL
         AND LOWER(text) LIKE ?
       ORDER BY id DESC LIMIT ?`,
      [auth.coupleId, likePattern, limit],
    ),
    queryAll<ChatMessageRow>(
      c.env.DB,
      `SELECT * FROM chat_messages
       WHERE couple_id = ? AND deleted_at IS NULL AND text IS NOT NULL
       ORDER BY id DESC LIMIT 400`,
      [auth.coupleId],
    ),
  ]);

  const seen = new Set<string>();
  const matched: ChatMessageRow[] = [];
  for (const row of directMatches) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    matched.push(row);
  }
  if (normalizedQuery && matched.length < limit) {
    for (const row of recentWindow) {
      if (seen.has(row.id)) continue;
      if (normalizeVietnameseSearch(row.text ?? '').includes(normalizedQuery)) {
        seen.add(row.id);
        matched.push(row);
        if (matched.length >= limit) break;
      }
    }
  }

  matched.sort((a, b) => (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
  const results = matched.slice(0, limit).map((row) => {
    const dto = toMessageDto(row);
    return {
      id: dto.id,
      senderId: dto.senderId,
      senderName: dto.senderName,
      isAi: dto.isAi,
      text: dto.text ?? '',
      imageUrl: dto.imageUrl,
      createdAt: dto.createdAt,
    };
  });

  return c.json({ results, query: rawQuery });
});

messageRoutes.get('/messages/presence', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    return c.json({ online: false, lastSeenAt: null });
  }

  const partner = await findPartnerUser(c.env.DB, auth.coupleId, auth.id);
  if (!partner) {
    return c.json({ online: false, lastSeenAt: null });
  }

  if (c.env.REALTIME_HUB) {
    try {
      const stub = c.env.REALTIME_HUB.get(c.env.REALTIME_HUB.idFromName(partner.id));
      const res = await stub.fetch('https://realtime/status', { method: 'GET' });
      if (res.ok) {
        const data = (await res.json()) as { online?: boolean; lastSeenAt?: string | null };
        return c.json({
          online: Boolean(data.online),
          lastSeenAt: data.lastSeenAt ?? null,
          partnerId: partner.id,
          partnerName: partner.display_name,
        });
      }
    } catch {
      // Fall through to KV fallback
    }
  }

  const kv = await queryOne<{ value: string }>(
    c.env.DB,
    'SELECT value FROM system_kv WHERE key = ? LIMIT 1',
    [`presence:${partner.id}`],
  );
  const fallback = parseJsonSafe<{ online?: boolean; lastSeenAt?: string | null }>(kv?.value, {});
  return c.json({
    online: Boolean(fallback.online),
    lastSeenAt: fallback.lastSeenAt ?? null,
    partnerId: partner.id,
    partnerName: partner.display_name,
  });
});

messageRoutes.post('/messages/:id/ensure-checkin', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }

  const messageId = c.req.param('id');
  const row = await queryOne<ChatMessageRow>(
    c.env.DB,
    'SELECT * FROM chat_messages WHERE id = ? AND couple_id = ? AND deleted_at IS NULL LIMIT 1',
    [messageId, auth.coupleId],
  );
  if (!row) {
    throw new AppError('Không tìm thấy tin nhắn', 404, 'MESSAGE_NOT_FOUND');
  }
  if (!row.image_url) {
    throw new AppError('Tin nhắn này không có ảnh để thêm vào album', 400, 'NOT_A_PHOTO_MESSAGE');
  }
  if (row.referenced_checkin_id) {
    return c.json({ checkinId: row.referenced_checkin_id, created: false });
  }

  const checkinId = generateId();
  const nowIso = row.created_at || new Date().toISOString();
  await execute(
    c.env.DB,
    `INSERT INTO checkins (
      id, couple_id, owner_id, owner_name, type, image_url, storage_path,
      caption, include_scratch, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'photo', ?, ?, ?, 0, ?, ?)`,
    [
      checkinId,
      auth.coupleId,
      row.sender_id,
      row.sender_name,
      row.image_url,
      row.storage_path,
      row.text ?? null,
      nowIso,
      new Date().toISOString(),
    ],
  );

  const snapshot: ReferencedCheckinSnapshot = {
    checkinId,
    ownerId: row.sender_id,
    ownerName: row.sender_name,
    type: 'photo',
    caption: row.text ?? undefined,
    imageUrl: row.image_url,
    createdAt: nowIso,
  };
  await execute(
    c.env.DB,
    `UPDATE chat_messages
     SET referenced_checkin_id = ?, referenced_checkin_json = ?, updated_at = ?
     WHERE id = ?`,
    [checkinId, JSON.stringify(snapshot), new Date().toISOString(), row.id],
  );

  return c.json({ checkinId, created: true });
});

messageRoutes.post('/messages', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }

  const config = c.get('config');
  const contentType = c.req.header('content-type') || '';

  let type: ChatMessageRow['type'];
  let text: string | undefined;
  let replyToMessageId: string | undefined;
  let referencedCheckinId: string | undefined;
  let clientMutationId: string | undefined;
  let imageFile: File | null = null;

  if (contentType.includes('multipart/form-data')) {
    const formData = await c.req.formData().catch(() => null);
    if (!formData) {
      throw new AppError('Dữ liệu form không hợp lệ', 400, 'VALIDATION_ERROR');
    }
    const getStr = (k: string) => {
      const v = formData.get(k);
      return typeof v === 'string' && v.trim() ? v.trim() : undefined;
    };
    const rawType = getStr('type');
    type = rawType === 'image' || rawType === 'sticker' || rawType === 'checkin_reply' ? rawType : 'image';
    text = getStr('text');
    replyToMessageId = getStr('replyToMessageId');
    referencedCheckinId = getStr('referencedCheckinId');
    clientMutationId = getStr('clientMutationId');
    const fileEntry = formData.get('image') ?? formData.get('file') ?? formData.get('photo');
    if (isUploadedFile(fileEntry) && fileEntry.size > 0) {
      imageFile = fileEntry;
    }
  } else {
    const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) {
      throw new AppError('Payload tin nhắn không hợp lệ', 400, 'VALIDATION_ERROR');
    }
    type = body.type === 'checkin_reply' ? 'checkin_reply' : 'text';
    text = typeof body.text === 'string' && body.text.trim() ? body.text.trim() : undefined;
    replyToMessageId =
      typeof body.replyToMessageId === 'string' && body.replyToMessageId.trim()
        ? body.replyToMessageId.trim()
        : undefined;
    referencedCheckinId =
      typeof body.referencedCheckinId === 'string' && body.referencedCheckinId.trim()
        ? body.referencedCheckinId.trim()
        : undefined;
    clientMutationId =
      typeof body.clientMutationId === 'string' && body.clientMutationId.trim()
        ? body.clientMutationId.trim()
        : undefined;
  }

  if (!text && !imageFile) {
    throw new AppError('Tin nhắn không được để trống', 400, 'VALIDATION_ERROR');
  }
  if (text && text.length > 4000) {
    throw new AppError('Tin nhắn tối đa 4000 ký tự', 400, 'VALIDATION_ERROR');
  }

  const [existing, refMsg, checkin, loadedUser] = await Promise.all([
    clientMutationId
      ? queryOne<ChatMessageRow>(
          c.env.DB,
          'SELECT * FROM chat_messages WHERE couple_id = ? AND client_mutation_id = ? LIMIT 1',
          [auth.coupleId, clientMutationId],
        )
      : Promise.resolve(null),
    replyToMessageId
      ? queryOne<ChatMessageRow>(
          c.env.DB,
          'SELECT * FROM chat_messages WHERE id = ? AND couple_id = ? AND deleted_at IS NULL LIMIT 1',
          [replyToMessageId, auth.coupleId],
        )
      : Promise.resolve(null),
    referencedCheckinId
      ? queryOne<CheckinRow>(
          c.env.DB,
          'SELECT * FROM checkins WHERE id = ? AND couple_id = ? AND deleted_at IS NULL LIMIT 1',
          [referencedCheckinId, auth.coupleId],
        )
      : Promise.resolve(null),
    auth.displayName === undefined ? findUserById(c.env.DB, auth.id) : Promise.resolve(null),
  ]);

  if (existing) {
    return c.json({ message: toMessageDto(existing), duplicate: true }, 200);
  }

  const senderId = auth.id;
  const senderName = auth.displayName ?? loadedUser?.display_name ?? 'Bạn';
  const senderAvatar = auth.avatarUrl !== undefined ? auth.avatarUrl : (loadedUser?.avatar_url ?? null);

  let replyTo: MessageReplyReference | undefined;
  if (refMsg) {
    replyTo = {
      messageId: refMsg.id,
      senderId: refMsg.sender_id,
      senderName: refMsg.sender_name,
      type: refMsg.type,
      textSnippet: snippet({ text: refMsg.text, imageUrl: refMsg.image_url }),
      mediaUrl: refMsg.image_url ?? undefined,
    };
  }

  let referencedCheckin: ReferencedCheckinSnapshot | undefined;
  if (checkin) {
    referencedCheckin = toReferencedCheckinSnapshot(checkin);
    if (type === 'text') {
      type = 'checkin_reply';
    }
  }

  let imageUrl: string | null = null;
  let storagePath: string | null = null;
  const attachments: ChatAttachment[] = [];

  if (imageFile) {
    const saved = await saveUploadedImage(c.env.STORAGE, config, imageFile, 'messages');
    imageUrl = saved.url;
    storagePath = saved.storagePath;
    attachments.push({ url: saved.url, storagePath: saved.storagePath });
    if (type === 'text') type = 'image';
  }

  const messageId = generateId();
  const nowIso = new Date().toISOString();
  const attachmentsJson = JSON.stringify(attachments);
  const replyToJson = replyTo ? JSON.stringify(replyTo) : null;
  const referencedCheckinJson = referencedCheckin ? JSON.stringify(referencedCheckin) : null;
  const readByJson = JSON.stringify([senderId]);

  await execute(
    c.env.DB,
    `INSERT INTO chat_messages (
      id, couple_id, sender_id, sender_name, type, text,
      image_url, storage_path, attachments_json,
      reply_to_message_id, reply_to_json,
      referenced_checkin_id, referenced_checkin_json,
      client_mutation_id, read_by_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      messageId,
      auth.coupleId,
      senderId,
      senderName,
      type,
      text ?? null,
      imageUrl,
      storagePath,
      attachmentsJson,
      replyTo?.messageId ?? null,
      replyToJson,
      referencedCheckin?.checkinId ?? null,
      referencedCheckinJson,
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
    type,
    text: text ?? null,
    image_url: imageUrl,
    storage_path: storagePath,
    attachments_json: attachmentsJson,
    reply_to_message_id: replyTo?.messageId ?? null,
    reply_to_json: replyToJson,
    referenced_checkin_id: referencedCheckin?.checkinId ?? null,
    referenced_checkin_json: referencedCheckinJson,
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

  const invokeBoi = shouldInvokeBoi(text, replyTo?.senderId);
  const coupleId = auth.coupleId;

  await runInBackground(
    c,
    (async () => {
      const partner = await findPartnerUser(c.env.DB, coupleId, senderId);
      const notifyPromises: Promise<unknown>[] = [];

      if (partner) {
        const notifTitle = `${senderName} đã nhắn cho bạn`;
        const notifBody = snippet({ text, imageUrl });

        notifyPromises.push(
          sendPushToUser(c.env, config, partner.id, {
            title: notifTitle,
            body: notifBody,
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
            photoUrl: imageUrl ?? undefined,
          }),
          emitRealtimeEvent(c.env, partner.id, {
            type: 'message',
            messageId,
            senderId,
            senderName,
            senderAvatar: senderAvatar ?? undefined,
            title: notifTitle,
            body: notifBody,
            photoUrl: imageUrl ?? undefined,
            targetUrl: '/app/messages',
            url: '/app/messages',
            createdAt: nowIso,
          }),
        );
      }

      if (invokeBoi) {
        const triggerUser = loadedUser ?? (await findUserById(c.env.DB, senderId));
        if (triggerUser) {
          notifyPromises.push(
            handleBoiReply({
              env: c.env,
              config,
              coupleId,
              triggerMessage: createdRow,
              triggerUser,
              partner,
            }),
          );
        }
      }

      if (notifyPromises.length > 0) {
        await Promise.allSettled(notifyPromises);
      }
    })(),
  );

  return c.json({ message: toMessageDto(createdRow) }, 201);
});

function formatVoiceDurationLabel(durationMs: number): string {
  const sec = Math.max(1, Math.round(durationMs / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function parseWaveformPayload(raw: string | undefined, maxBars = 40): number[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .slice(0, maxBars)
      .map((n) => {
        const val = typeof n === 'number' ? n : Number(n);
        if (!Number.isFinite(val)) return 0.15;
        return Math.round(Math.max(0.08, Math.min(1, val)) * 100) / 100;
      });
  } catch {
    return [];
  }
}

messageRoutes.post('/messages/voice', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }

  const config = c.get('config');
  const formData = await c.req.formData().catch(() => null);
  if (!formData) {
    throw new AppError('Dữ liệu ghi âm không hợp lệ', 400, 'VALIDATION_ERROR');
  }

  const audioEntry = formData.get('audio') ?? formData.get('file');
  if (!isUploadedFile(audioEntry) || audioEntry.size <= 0) {
    throw new AppError('Vui lòng gửi tệp ghi âm hợp lệ', 400, 'MISSING_AUDIO');
  }

  const getField = (key: string): string | undefined => {
    const val = formData.get(key);
    return typeof val === 'string' && val.trim() ? val.trim() : undefined;
  };

  const durationRaw = Number.parseInt(getField('durationMs') ?? '0', 10);
  const durationMs = Number.isFinite(durationRaw) ? Math.max(500, Math.min(65_000, durationRaw)) : 1000;
  const waveform = parseWaveformPayload(getField('waveform'), 40);
  const clientMutationId = getField('clientMutationId');
  const replyToMessageId = getField('replyToMessageId');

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

  const [savedAudio, replyRow, loadedUser] = await Promise.all([
    saveUploadedAudio(c.env.STORAGE, config, audioEntry, 'voice-messages'),
    replyToMessageId
      ? queryOne<ChatMessageRow>(
          c.env.DB,
          'SELECT * FROM chat_messages WHERE id = ? AND couple_id = ? AND deleted_at IS NULL LIMIT 1',
          [replyToMessageId, auth.coupleId],
        )
      : Promise.resolve(null),
    auth.displayName ? Promise.resolve(null) : findUserById(c.env.DB, auth.id),
  ]);

  const senderName = auth.displayName ?? loadedUser?.display_name ?? 'Người ấy';
  const senderAvatar = auth.avatarUrl ?? loadedUser?.avatar_url ?? null;

  let replyTo: MessageReplyReference | undefined;
  if (replyRow) {
    replyTo = {
      messageId: replyRow.id,
      senderId: replyRow.sender_id,
      senderName: replyRow.sender_name,
      type: replyRow.audio_url ? 'voice' : replyRow.type,
      textSnippet: replyRow.audio_url
        ? `🎤 Tin nhắn giọng nói (${formatVoiceDurationLabel(replyRow.audio_duration_ms ?? 1000)})`
        : (replyRow.text?.replace(/\s+/g, ' ').trim() || (replyRow.image_url ? 'Ảnh' : 'Tin nhắn')).slice(0, 160),
      mediaUrl: replyRow.image_url ?? undefined,
    };
  }

  const messageId = generateId();
  const nowIso = new Date().toISOString();
  const readByJson = JSON.stringify([auth.id]);
  const replyToJson = replyTo ? JSON.stringify(replyTo) : null;
  const waveformJson = waveform.length > 0 ? JSON.stringify(waveform) : null;

  // Store SQL type='text' to satisfy production D1 CHECK constraint without table rebuild;
  // toMessageDto exposes type='voice' whenever audio_url is set.
  await execute(
    c.env.DB,
    `INSERT INTO chat_messages (
      id, couple_id, sender_id, sender_name, type, text,
      audio_url, audio_storage_path, audio_duration_ms, audio_waveform_json,
      attachments_json, reply_to_message_id, reply_to_json,
      client_mutation_id, read_by_json, reactions_json, edit_history_json,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'text', NULL, ?, ?, ?, ?, '[]', ?, ?, ?, ?, '[]', '[]', ?, ?)`,
    [
      messageId,
      auth.coupleId,
      auth.id,
      senderName,
      savedAudio.url,
      savedAudio.storagePath,
      durationMs,
      waveformJson,
      replyTo?.messageId ?? null,
      replyToJson,
      clientMutationId ?? null,
      readByJson,
      nowIso,
      nowIso,
    ],
  );

  const createdRow: ChatMessageRow = {
    id: messageId,
    couple_id: auth.coupleId,
    sender_id: auth.id,
    sender_name: senderName,
    type: 'voice',
    text: null,
    image_url: null,
    storage_path: null,
    audio_url: savedAudio.url,
    audio_storage_path: savedAudio.storagePath,
    audio_duration_ms: durationMs,
    audio_waveform_json: waveformJson,
    attachments_json: '[]',
    reply_to_message_id: replyTo?.messageId ?? null,
    reply_to_json: replyToJson,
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
  const durationLabel = formatVoiceDurationLabel(durationMs);

  await runInBackground(
    c,
    (async () => {
      const partner = await findPartnerUser(c.env.DB, coupleId, auth.id);
      if (!partner) return;
      const notifTitle = `${senderName} gửi lời nhắn giọng nói 🎤`;
      const notifBody = `Tin nhắn thoại (${durationLabel}) — chạm để nghe nhé`;
      await Promise.allSettled([
        sendPushToUser(c.env, config, partner.id, {
          title: notifTitle,
          body: notifBody,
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
        }),
        emitRealtimeEvent(c.env, partner.id, {
          type: 'message',
          messageId,
          senderId: auth.id,
          senderName,
          senderAvatar: senderAvatar ?? undefined,
          title: notifTitle,
          body: notifBody,
          targetUrl: '/app/messages',
          url: '/app/messages',
          createdAt: nowIso,
        }),
      ]);
    })(),
  );

  return c.json({ message: toMessageDto(createdRow) }, 201);
});

messageRoutes.get('/messages/:id/context', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }

  const targetId = c.req.param('id');
  const target = await queryOne<ChatMessageRow>(
    c.env.DB,
    'SELECT * FROM chat_messages WHERE id = ? AND couple_id = ? AND deleted_at IS NULL LIMIT 1',
    [targetId, auth.coupleId],
  );
  if (!target) {
    throw new AppError('Không tìm thấy tin nhắn', 404, 'MESSAGE_NOT_FOUND');
  }

  const [olderDesc, newerAsc] = await Promise.all([
    queryAll<ChatMessageRow>(
      c.env.DB,
      'SELECT * FROM chat_messages WHERE couple_id = ? AND deleted_at IS NULL AND id < ? ORDER BY id DESC LIMIT 10',
      [auth.coupleId, target.id],
    ),
    queryAll<ChatMessageRow>(
      c.env.DB,
      'SELECT * FROM chat_messages WHERE couple_id = ? AND deleted_at IS NULL AND id > ? ORDER BY id ASC LIMIT 10',
      [auth.coupleId, target.id],
    ),
  ]);

  const combined = [...olderDesc.reverse(), target, ...newerAsc];
  const messages = await hydrateLiveCheckins(c.env.DB, auth.coupleId, combined);
  return c.json({ messages });
});

messageRoutes.patch('/messages/:id', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }

  const messageId = c.req.param('id');
  const body = (await c.req.json().catch(() => null)) as { text?: string } | null;
  const nextText = body?.text?.trim();
  if (!nextText || nextText.length > 4000) {
    throw new AppError('Nội dung chỉnh sửa phải từ 1 đến 4000 ký tự', 400, 'VALIDATION_ERROR');
  }

  const row = await queryOne<ChatMessageRow>(
    c.env.DB,
    'SELECT * FROM chat_messages WHERE id = ? AND couple_id = ? AND deleted_at IS NULL LIMIT 1',
    [messageId, auth.coupleId],
  );
  if (!row) {
    throw new AppError('Không tìm thấy tin nhắn', 404, 'MESSAGE_NOT_FOUND');
  }
  if (row.sender_id !== auth.id) {
    throw new AppError('Bạn chỉ có thể chỉnh sửa tin nhắn của chính mình', 403, 'FORBIDDEN');
  }

  const nowIso = new Date().toISOString();
  const history = parseJsonSafe<ChatEditHistoryEntry[]>(row.edit_history_json, []);
  const previousText = row.text?.trim();
  if (previousText && previousText !== nextText) {
    history.push({ text: previousText, editedAt: row.edited_at ?? nowIso });
  }
  const trimmedHistory = history.slice(-20);

  await execute(
    c.env.DB,
    'UPDATE chat_messages SET text = ?, edited_at = ?, edit_history_json = ?, updated_at = ? WHERE id = ?',
    [nextText, nowIso, JSON.stringify(trimmedHistory), nowIso, row.id],
  );

  const updated = (await queryOne<ChatMessageRow>(
    c.env.DB,
    'SELECT * FROM chat_messages WHERE id = ? LIMIT 1',
    [row.id],
  ))!;

  const coupleId = auth.coupleId;
  await runInBackground(
    c,
    (async () => {
      const partner = await findPartnerUser(c.env.DB, coupleId, auth.id);
      if (partner) {
        await emitRealtimeEvent(c.env, partner.id, {
          type: 'message.updated',
          messageId: row.id,
          senderId: auth.id,
          senderName: row.sender_name,
          title: `${row.sender_name} đã chỉnh sửa tin nhắn`,
          body: snippet({ text: nextText, imageUrl: row.image_url }),
          targetUrl: '/app/messages',
        });
      }
    })(),
  );

  return c.json({ message: toMessageDto(updated) });
});

messageRoutes.post('/messages/:id/reactions', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }

  const messageId = c.req.param('id');
  const body = (await c.req.json().catch(() => null)) as { type?: string } | null;
  const reactionType = body?.type?.trim();
  if (!reactionType || reactionType.length > 32) {
    throw new AppError('Biểu tượng cảm xúc không hợp lệ', 400, 'VALIDATION_ERROR');
  }

  const row = await queryOne<ChatMessageRow>(
    c.env.DB,
    'SELECT * FROM chat_messages WHERE id = ? AND couple_id = ? AND deleted_at IS NULL LIMIT 1',
    [messageId, auth.coupleId],
  );
  if (!row) {
    throw new AppError('Không tìm thấy tin nhắn', 404, 'MESSAGE_NOT_FOUND');
  }

  const groups = parseJsonSafe<ChatReactionGroup[]>(row.reactions_json, []);
  let active: boolean;

  const targetGroup = groups.find((g) => g.type === reactionType);
  if (targetGroup) {
    const idx = targetGroup.userIds.indexOf(auth.id);
    if (idx >= 0) {
      targetGroup.userIds.splice(idx, 1);
      active = false;
    } else {
      targetGroup.userIds.push(auth.id);
      active = true;
    }
  } else {
    groups.push({ type: reactionType, userIds: [auth.id] });
    active = true;
  }

  const cleaned = groups.filter((g) => g.userIds.length > 0);
  const nowIso = new Date().toISOString();

  await execute(
    c.env.DB,
    'UPDATE chat_messages SET reactions_json = ?, updated_at = ? WHERE id = ?',
    [JSON.stringify(cleaned), nowIso, row.id],
  );

  const coupleId = auth.coupleId;
  await runInBackground(
    c,
    (async () => {
      const partner = await findPartnerUser(c.env.DB, coupleId, auth.id);
      if (partner) {
        const reactorName = auth.displayName ?? (await findUserById(c.env.DB, auth.id))?.display_name ?? row.sender_name;
        await emitRealtimeEvent(c.env, partner.id, {
          type: 'message.reaction',
          messageId: row.id,
          reactionType,
          senderId: auth.id,
          senderName: reactorName,
          title: active ? `${reactorName} đã bày tỏ cảm xúc` : '',
          body: active ? reactionType : '',
          targetUrl: '/app/messages',
        });
      }
    })(),
  );

  return c.json({ messageId: row.id, reactions: cleaned, active });
});

messageRoutes.post('/messages/read', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }

  const body = (await c.req.json().catch(() => null)) as { messageIds?: string[]; upTo?: string } | null;
  const targetIds = Array.isArray(body?.messageIds) ? body!.messageIds.filter(Boolean).slice(0, 100) : [];
  const upToId = typeof body?.upTo === 'string' && body.upTo.trim() ? body.upTo.trim() : undefined;

  let candidates: Array<{ id: string; read_by_json: string }>;
  if (targetIds.length > 0) {
    const placeholders = targetIds.map(() => '?').join(', ');
    candidates = await queryAll<{ id: string; read_by_json: string }>(
      c.env.DB,
      `SELECT id, read_by_json FROM chat_messages
       WHERE couple_id = ? AND deleted_at IS NULL AND id IN (${placeholders})`,
      [auth.coupleId, ...targetIds],
    );
  } else if (upToId) {
    candidates = await queryAll<{ id: string; read_by_json: string }>(
      c.env.DB,
      `SELECT id, read_by_json FROM chat_messages
       WHERE couple_id = ? AND deleted_at IS NULL AND sender_id != ? AND id <= ?
       ORDER BY id DESC LIMIT 100`,
      [auth.coupleId, auth.id, upToId],
    );
  } else {
    candidates = await queryAll<{ id: string; read_by_json: string }>(
      c.env.DB,
      `SELECT id, read_by_json FROM chat_messages
       WHERE couple_id = ? AND deleted_at IS NULL AND sender_id != ?
       ORDER BY id DESC LIMIT 100`,
      [auth.coupleId, auth.id],
    );
  }

  const nowIso = new Date().toISOString();
  const updateStatements: D1PreparedStatement[] = [];

  for (const row of candidates) {
    const readBy = parseJsonSafe<string[]>(row.read_by_json, []);
    if (readBy.includes(auth.id)) continue;
    readBy.push(auth.id);
    updateStatements.push(
      c.env.DB
        .prepare('UPDATE chat_messages SET read_by_json = ?, updated_at = ? WHERE id = ?')
        .bind(JSON.stringify(readBy), nowIso, row.id),
    );
  }

  const updatedCount = updateStatements.length;
  if (updatedCount > 0) {
    await c.env.DB.batch(updateStatements);
    const coupleId = auth.coupleId;
    await runInBackground(
      c,
      (async () => {
        const partner = await findPartnerUser(c.env.DB, coupleId, auth.id);
        if (partner) {
          await emitRealtimeEvent(c.env, partner.id, {
            type: 'message.read',
            senderId: auth.id,
            messageId: upToId ?? targetIds[targetIds.length - 1],
            title: '',
            body: '',
            targetUrl: '/app/messages',
          });
        }
      })(),
    );
  }

  return c.json({ success: true, updated: updatedCount, modifiedCount: updatedCount });
});

messageRoutes.post('/messages/typing', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) return c.json({ ok: true, success: true });

  const body = (await c.req.json().catch(() => null)) as { isTyping?: boolean } | null;
  const coupleId = auth.coupleId;
  await runInBackground(
    c,
    (async () => {
      const partner = await findPartnerUser(c.env.DB, coupleId, auth.id);
      if (partner) {
        const senderName = auth.displayName ?? (await findUserById(c.env.DB, auth.id))?.display_name;
        await emitRealtimeEvent(c.env, partner.id, {
          type: 'message.typing',
          senderId: auth.id,
          senderName,
          isTyping: Boolean(body?.isTyping),
          title: '',
          body: '',
          targetUrl: '/app/messages',
        });
      }
    })(),
  );
  return c.json({ ok: true, success: true });
});

messageRoutes.post('/messages/presence', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) return c.json({ ok: true, success: true });

  const body = (await c.req.json().catch(() => null)) as { online?: boolean } | null;
  const online = body?.online !== false;
  const nowIso = new Date().toISOString();

  await execute(
    c.env.DB,
    `INSERT INTO system_kv (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    [`presence:${auth.id}`, JSON.stringify({ online, lastSeenAt: nowIso }), nowIso],
  );

  const coupleId = auth.coupleId;
  await runInBackground(
    c,
    (async () => {
      const partner = await findPartnerUser(c.env.DB, coupleId, auth.id);
      if (partner) {
        const senderName = auth.displayName ?? (await findUserById(c.env.DB, auth.id))?.display_name;
        await emitRealtimeEvent(c.env, partner.id, {
          type: 'message.presence',
          senderId: auth.id,
          senderName,
          online,
          lastSeenAt: nowIso,
          title: '',
          body: '',
          targetUrl: '/app/messages',
        });
      }
    })(),
  );
  return c.json({ ok: true, success: true, online, lastSeenAt: nowIso });
});

messageRoutes.delete('/messages/:id', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }

  const messageId = c.req.param('id');
  const row = await queryOne<ChatMessageRow>(
    c.env.DB,
    'SELECT * FROM chat_messages WHERE id = ? AND couple_id = ? AND deleted_at IS NULL LIMIT 1',
    [messageId, auth.coupleId],
  );
  if (!row) {
    throw new AppError('Không tìm thấy tin nhắn', 404, 'MESSAGE_NOT_FOUND');
  }
  if (row.sender_id !== auth.id && row.sender_id !== BOI_BOT_USER_ID) {
    throw new AppError('Bạn chỉ có thể thu hồi tin nhắn của chính mình', 403, 'FORBIDDEN');
  }

  const nowIso = new Date().toISOString();

  await execute(
    c.env.DB,
    `UPDATE chat_messages
     SET deleted_at = ?, updated_at = ?
     WHERE id = ?`,
    [nowIso, nowIso, row.id],
  );

  const coupleId = auth.coupleId;
  const config = c.get('config');
  await runInBackground(
    c,
    (async () => {
      if (row.audio_storage_path) {
        await deleteStoredFile(c.env.STORAGE, row.audio_storage_path, config.R2_PUBLIC_URL).catch(() => {});
      }
      const partner = await findPartnerUser(c.env.DB, coupleId, auth.id);
      if (partner) {
        await emitRealtimeEvent(c.env, partner.id, {
          type: 'message.updated',
          deleted: true,
          messageId: row.id,
          senderId: auth.id,
          senderName: row.sender_name,
          title: `${row.sender_name} đã thu hồi tin nhắn`,
          body: 'Tin nhắn đã được thu hồi',
          targetUrl: '/app/messages',
        });
      }
    })(),
  );

  return c.json({ success: true });
});

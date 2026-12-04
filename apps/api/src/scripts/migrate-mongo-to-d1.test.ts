import { describe, expect, it } from 'vitest';
import { createApp } from '../app';
import type { WorkerEnv } from '../config/env';
import { createTestD1Database, MemoryR2Bucket } from '../db/sqlite-test-d1';
import { signJwt } from '../utils/crypto';
// @ts-expect-error ESM script without declaration file
import { decryptBackupPayload, encryptBackupPayload, generateD1SeedSql, parseMongoJsonContent } from '../../scripts/migrate-mongo-to-d1.mjs';

describe('migrate-mongo-to-d1 SQL converter', () => {
  it('converts MongoDB Extended JSON collections into valid D1 SQL and preserves legacy auth, media, checkins, and messages', async () => {
    const rawBundle = `\uFEFF${JSON.stringify({
      couples: [
        {
          _id: { $oid: '673000000000000000000001' },
          code: 'love24',
          loveStartDate: '2024-02-14',
          streak: { $numberInt: '12' },
          lastCheckinDate: '2026-11-15',
          chatBackground: {
            mode: 'custom',
            label: 'Ảnh tùy chọn',
            imageUrl: '/uploads/2026/06/bg.jpg',
          },
          createdAt: { $date: '2026-01-01T00:00:00.000Z' },
          updatedAt: { $date: '2026-11-15T10:00:00.000Z' },
        },
      ],
      users: [
        {
          _id: { $oid: '673000000000000000000011' },
          displayName: "Lan's Account",
          partnerName: 'Minh',
          email: 'lan@example.com',
          email_aliases: ['lan.alt@example.com'],
          passwordHash: '$2a$10$abcdef',
          avatarUrl: '/uploads/avatars/lan.jpg',
          trustedDevices: ['device-uuid-1'],
          checkinReminder: {
            enabled: true,
            time: '21:15',
            timezone: 'Asia/Ho_Chi_Minh',
          },
          coupleId: { $oid: '673000000000000000000001' },
          role: 'user',
          status: 'active',
          createdAt: { $date: '2026-01-01T00:00:00.000Z' },
          updatedAt: { $date: '2026-11-15T10:00:00.000Z' },
        },
      ],
      couplejourneys: [
        {
          _id: { $oid: '673000000000000000000021' },
          coupleId: { $oid: '673000000000000000000001' },
          places: [{ id: 'p1', name: 'Đà Lạt', latitude: 11.94, longitude: 108.45, status: 'visited' }],
          bucketItems: [{ id: 'b1', title: 'Đi ngắm mây', category: 'travel', completed: true }],
        },
      ],
      checkins: [
        {
          _id: { $oid: '673000000000000000000031' },
          coupleId: { $oid: '673000000000000000000001' },
          ownerId: { $oid: '673000000000000000000011' },
          ownerName: "Lan's Account",
          type: 'photo',
          imageUrl: '/uploads/checkins/2026-11/pic.jpg',
          storagePath: 'checkins/2026-11/pic.jpg',
          caption: 'Chào buổi sáng',
          reactions: [{ userId: '673000000000000000000011', type: '❤️' }],
          replies: [],
          createdAt: { $date: '2026-11-15T08:00:00.000Z' },
          updatedAt: { $date: '2026-11-15T08:00:00.000Z' },
        },
      ],
      chatmessages: [
        {
          _id: { $oid: '673000000000000000000041' },
          coupleId: { $oid: '673000000000000000000001' },
          senderId: { $oid: '673000000000000000000011' },
          senderName: "Lan's Account",
          type: 'text',
          text: 'Nhớ anh quá 💕',
          readBy: [{ $oid: '673000000000000000000011' }],
          createdAt: { $date: '2026-11-15T08:05:00.000Z' },
          updatedAt: { $date: '2026-11-15T08:05:00.000Z' },
        },
      ],
      pushsubscriptions: [],
      randomevents: [],
    })}`;

    const parsed = parseMongoJsonContent(rawBundle);
    const { sql, counts } = generateD1SeedSql(parsed, {
      r2PublicUrl: 'https://pub-55b9353a3b6545fc816821cc3c7dac73.r2.dev',
    });

    expect(counts).toEqual({
      couples: 1,
      users: 1,
      couple_journeys: 1,
      checkins: 1,
      chat_messages: 1,
      push_subscriptions: 0,
      random_events: 0,
    });

    const db = createTestD1Database();
    await db.exec(sql);

    const secret = 'test-jwt-secret-key-min-32-chars!!';
    const env = { DB: db, STORAGE: new MemoryR2Bucket() as unknown as R2Bucket, NODE_ENV: 'test', JWT_SECRET: secret } as unknown as WorkerEnv;
    const token = await signJwt({ userId: '673000000000000000000011', coupleId: '673000000000000000000001', role: 'user' }, secret);

    const seededCouple = await db
      .prepare('SELECT code, streak FROM couples WHERE id = ?')
      .bind('673000000000000000000001')
      .first<{ code: string; streak: number }>();
    expect(seededCouple).toEqual({ code: 'LOVE24', streak: 12 });

    const app = createApp();
    const meRes = await app.request('http://localhost/api/me', { headers: { Authorization: `Bearer ${token}` } }, env);
    expect(meRes.status).toBe(200);
    const meJson = (await meRes.json()) as {
      user: { displayName: string; avatarUrl: string; email_aliases: string[] };
      couple: { code: string; loveStartDate: string; chatBackground: { mode: string; imageUrl: string } };
    };
    expect(meJson).toMatchObject({
      user: {
        displayName: "Lan's Account",
        email_aliases: ['lan.alt@example.com'],
      },
      couple: {
        code: 'LOVE24',
        loveStartDate: '2024-02-14',
        chatBackground: {
          mode: 'custom',
        },
      },
    });
    // Raw r2.dev URLs must be rewritten to signed /api/media/s/... proxy URLs
    expect(meJson.user.avatarUrl).toContain('/api/media/s/');
    expect(meJson.user.avatarUrl).toContain('/avatars/lan.jpg');
    expect(meJson.user.avatarUrl).not.toContain('.r2.dev');
    expect(meJson.couple.chatBackground.imageUrl).toContain('/api/media/s/');
    expect(meJson.couple.chatBackground.imageUrl).toContain('/2026/06/bg.jpg');
    expect(meJson.couple.chatBackground.imageUrl).not.toContain('.r2.dev');

    const reminderRes = await app.request('http://localhost/api/me/reminder', { headers: { Authorization: `Bearer ${token}` } }, env);
    expect(reminderRes.status).toBe(200);
    await expect(reminderRes.json()).resolves.toMatchObject({
      reminder: { enabled: true, time: '21:15', timezone: 'Asia/Ho_Chi_Minh' },
    });

    const chkRes = await app.request('http://localhost/api/checkins', { headers: { Authorization: `Bearer ${token}` } }, env);
    expect(chkRes.status).toBe(200);
    const chkJson = (await chkRes.json()) as { checkIns: Array<{ imageUrl: string; caption: string }> };
    expect(chkJson.checkIns[0].caption).toBe('Chào buổi sáng');
    expect(chkJson.checkIns[0].imageUrl).toContain('/api/media/s/');
    expect(chkJson.checkIns[0].imageUrl).toContain('/checkins/2026-11/pic.jpg');
    expect(chkJson.checkIns[0].imageUrl).not.toContain('.r2.dev');

    const msgRes = await app.request('http://localhost/api/messages', { headers: { Authorization: `Bearer ${token}` } }, env);
    expect(msgRes.status).toBe(200);
    const msgJson = (await msgRes.json()) as { messages: Array<{ type: string; text?: string }> };
    expect(msgJson.messages.map((m) => m.text)).toEqual(['Chào buổi sáng', 'Nhớ anh quá 💕']);
    expect(msgJson.messages[0].type).toBe('image');
  });

  it('encrypts and decrypts AES-256-GCM compressed backup blobs for zero-SSH transfer via R2', () => {
    const sample = JSON.stringify({ couples: [{ _id: 'c1', code: 'AB12' }], users: [] });
    const encrypted = encryptBackupPayload(sample, 'super-secret-jwt-key');
    expect(encrypted.subarray(0, 6).toString('utf8')).toBe('CILBK1');
    const decrypted = decryptBackupPayload(encrypted, 'super-secret-jwt-key');
    expect(decrypted).toBe(sample);
    expect(() => decryptBackupPayload(encrypted, 'wrong-secret')).toThrow();
  });
});

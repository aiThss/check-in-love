import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import type { WorkerEnv } from '../config/env';
import { resolveConfig } from '../config/env';
import { createTestD1Database, MemoryR2Bucket } from '../db/sqlite-test-d1';
import { buildMediaScope, signMediaKey } from '../services/media-signing';
import { signJwt } from '../utils/crypto';

describe('Signed Private Media Gateway & Web Hardening', () => {
  const secret = 'test-jwt-secret-key-min-32-chars!!';
  let db: D1Database;
  let storage: MemoryR2Bucket;
  let env: WorkerEnv;
  let tokenOwner: string;
  let tokenStranger: string;

  beforeEach(async () => {
    db = createTestD1Database();
    storage = new MemoryR2Bucket();
    env = {
      DB: db,
      STORAGE: storage as unknown as R2Bucket,
      NODE_ENV: 'test',
      JWT_SECRET: secret,
      PUBLIC_BASE_URL: 'https://api.couple.io.vn',
    } as unknown as WorkerEnv;

    const now = new Date().toISOString();
    await db
      .prepare('INSERT INTO couples (id, code, streak, created_at, updated_at) VALUES (?, ?, 0, ?, ?)')
      .bind('couple_a', 'AAAA11', now, now)
      .run();
    await db
      .prepare('INSERT INTO couples (id, code, streak, created_at, updated_at) VALUES (?, ?, 0, ?, ?)')
      .bind('couple_b', 'BBBB22', now, now)
      .run();

    await db
      .prepare(
        `INSERT INTO users (id, display_name, partner_name, email, role, status, couple_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'user', 'active', ?, ?, ?)`,
      )
      .bind('u_owner', 'Minh', 'Lan', 'minh@example.com', 'couple_a', now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO users (id, display_name, partner_name, email, role, status, couple_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'user', 'active', ?, ?, ?)`,
      )
      .bind('u_stranger', 'Nguoi La', 'Ai Do', 'stranger@example.com', 'couple_b', now, now)
      .run();

    tokenOwner = await signJwt({ userId: 'u_owner', coupleId: 'couple_a', role: 'user' }, secret);
    tokenStranger = await signJwt({ userId: 'u_stranger', coupleId: 'couple_b', role: 'user' }, secret);
  });

  it('blocks direct legacy /uploads/* access and serves valid HMAC-signed /api/media/s/* URLs only', async () => {
    const app = createApp();
    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const key = 'checkins/2026-12/private-photo.jpg';
    await storage.put(key, jpegBytes, { httpMetadata: { contentType: 'image/jpeg' } });

    // Legacy /uploads/* MUST be blocked with 403
    const legacyRes = await app.request(`http://localhost/uploads/${key}`, {}, env);
    expect(legacyRes.status).toBe(403);
    expect(legacyRes.headers.get('X-Frame-Options')).toBe('DENY');
    expect(legacyRes.headers.get('Referrer-Policy')).toBe('no-referrer');

    // Valid signed URL succeeds with private Cache-Control
    const config = resolveConfig(env);
    const scope = buildMediaScope('couple_a', 'u_owner');
    const signedUrl = await signMediaKey(key, scope, config);
    const parsedSigned = new URL(signedUrl);

    const okRes = await app.request(`http://localhost${parsedSigned.pathname}${parsedSigned.search}`, {}, env);
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get('Content-Type')).toBe('image/jpeg');
    expect(okRes.headers.get('Cache-Control')).toContain('private');
    expect(okRes.headers.get('Cache-Control')).toContain('immutable');
    expect(okRes.headers.get('X-Robots-Tag')).toContain('noindex');

    // Sibling thumbnail `?w=480` serves thumbs/<key> when present
    const thumbBytes = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);
    await storage.put(`thumbs/${key}`, thumbBytes, { httpMetadata: { contentType: 'image/webp' } });
    const thumbRes = await app.request(`http://localhost${parsedSigned.pathname}${parsedSigned.search}&w=480`, {}, env);
    expect(thumbRes.status).toBe(200);
    expect(thumbRes.headers.get('Content-Type')).toBe('image/webp');
    expect(new Uint8Array(await thumbRes.arrayBuffer())).toEqual(thumbBytes);

    // Tampered signature -> 403
    const tamperedPath = parsedSigned.pathname.replace(/\/api\/media\/s\/(\d+)\/[^/]+\//, '/api/media/s/$1/tamperedSig0000000000000000000000/');
    const tamperedRes = await app.request(`http://localhost${tamperedPath}${parsedSigned.search}`, {}, env);
    expect(tamperedRes.status).toBe(403);

    // Tampered scope query -> 403
    const wrongScopeRes = await app.request(`http://localhost${parsedSigned.pathname}?sc=c%3Acouple_b`, {}, env);
    expect(wrongScopeRes.status).toBe(403);

    // Expired signed URL -> 403
    const expiredUrl = await signMediaKey(key, scope, config, {
      nowSeconds: Math.floor(Date.now() / 1000) - 3600,
      ttlSeconds: 60,
    });
    const parsedExpired = new URL(expiredUrl);
    const expiredRes = await app.request(`http://localhost${parsedExpired.pathname}${parsedExpired.search}`, {}, env);
    expect(expiredRes.status).toBe(403);
  });

  it('enforces D1 couple ownership on /api/media/download and responds with Content-Disposition: attachment', async () => {
    const app = createApp();
    const now = new Date().toISOString();
    const key = 'checkins/2026-12/couple-a-memory.jpg';
    await storage.put(key, new Uint8Array([0xff, 0xd8, 0xff, 0xdb]), {
      httpMetadata: { contentType: 'image/jpeg' },
    });
    await db
      .prepare(
        `INSERT INTO checkins (id, couple_id, owner_id, owner_name, type, image_url, storage_path, reactions_json, replies_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'photo', ?, ?, '[]', '[]', ?, ?)`,
      )
      .bind('chk_dl_1', 'couple_a', 'u_owner', 'Minh', `https://pub-55b9353a3b6545fc816821cc3c7dac73.r2.dev/${key}`, key, now, now)
      .run();

    // Unauthenticated -> 401
    const unauthRes = await app.request(
      `http://localhost/api/media/download?url=${encodeURIComponent(`https://pub-55b9353a3b6545fc816821cc3c7dac73.r2.dev/${key}`)}`,
      {},
      env,
    );
    expect(unauthRes.status).toBe(401);

    // Different couple -> 403
    const strangerRes = await app.request(
      `http://localhost/api/media/download?url=${encodeURIComponent(`https://pub-55b9353a3b6545fc816821cc3c7dac73.r2.dev/${key}`)}`,
      { headers: { Authorization: `Bearer ${tokenStranger}` } },
      env,
    );
    expect(strangerRes.status).toBe(403);

    // Owner couple -> 200 attachment
    const ownerRes = await app.request(
      `http://localhost/api/media/download?url=${encodeURIComponent(`https://pub-55b9353a3b6545fc816821cc3c7dac73.r2.dev/${key}`)}&filename=ky-niem.jpg`,
      { headers: { Authorization: `Bearer ${tokenOwner}` } },
      env,
    );
    expect(ownerRes.status).toBe(200);
    expect(ownerRes.headers.get('Content-Disposition')).toContain('attachment');
    expect(ownerRes.headers.get('Content-Disposition')).toContain('ky-niem.jpg');
    expect(ownerRes.headers.get('Content-Type')).toBe('image/jpeg');
  });

  it('auto-rewrites legacy r2.dev URLs in API JSON responses while preserving lc-media=sticker and external URLs', async () => {
    const app = createApp();
    const now = new Date().toISOString();

    await db
      .prepare('UPDATE users SET avatar_url = ? WHERE id = ?')
      .bind('https://lh3.googleusercontent.com/a/external-avatar', 'u_owner')
      .run();
    await db
      .prepare(
        `INSERT INTO chat_messages (id, couple_id, sender_id, sender_name, type, image_url, read_by_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'image', ?, '["u_owner"]', ?, ?)`,
      )
      .bind(
        'msg_sticker_1',
        'couple_a',
        'u_owner',
        'Minh',
        'https://pub-55b9353a3b6545fc816821cc3c7dac73.r2.dev/messages/2026-12/pho-bo.png?lc-media=sticker',
        now,
        now,
      )
      .run();

    const meRes = await app.request('http://localhost/api/me', {
      headers: { Authorization: `Bearer ${tokenOwner}` },
    }, env);
    expect(meRes.status).toBe(200);
    const meJson = (await meRes.json()) as { user: { avatarUrl: string } };
    // External Google avatar remains untouched
    expect(meJson.user.avatarUrl).toBe('https://lh3.googleusercontent.com/a/external-avatar');

    const msgRes = await app.request('http://localhost/api/messages', {
      headers: { Authorization: `Bearer ${tokenOwner}` },
    }, env);
    expect(msgRes.status).toBe(200);
    const msgJson = (await msgRes.json()) as { messages: Array<{ id: string; imageUrl: string }> };
    const sticker = msgJson.messages.find((m) => m.id === 'msg_sticker_1')!;
    expect(sticker.imageUrl).toContain('/api/media/s/');
    expect(sticker.imageUrl).toContain('lc-media=sticker');
    expect(sticker.imageUrl).not.toContain('.r2.dev');
  });
});

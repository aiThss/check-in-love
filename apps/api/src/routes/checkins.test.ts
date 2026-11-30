import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import type { WorkerEnv } from '../config/env';
import { createTestD1Database, MemoryR2Bucket } from '../db/sqlite-test-d1';
import { signJwt } from '../utils/crypto';

describe('Check-ins SQL routes', () => {
  const secret = 'test-jwt-secret-key-min-32-chars!!';
  let db: D1Database;
  let env: WorkerEnv;
  let tokenUser1: string;
  let tokenUser2: string;

  beforeEach(async () => {
    db = createTestD1Database();
    env = {
      DB: db,
      STORAGE: new MemoryR2Bucket() as unknown as R2Bucket,
      NODE_ENV: 'test',
      JWT_SECRET: secret,
      PUBLIC_BASE_URL: 'https://api.couple.io.vn',
      R2_PUBLIC_URL: 'https://pub-test.r2.dev',
    } as unknown as WorkerEnv;

    const now = new Date().toISOString();
    await db
      .prepare('INSERT INTO couples (id, code, streak, created_at, updated_at) VALUES (?, ?, 0, ?, ?)')
      .bind('couple_1', 'LOVE99', now, now)
      .run();

    await db
      .prepare(
        `INSERT INTO users (id, display_name, partner_name, email, role, status, couple_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'user', 'active', ?, ?, ?)`,
      )
      .bind('user_1', 'An', 'Binh', 'an@example.com', 'couple_1', now, now)
      .run();

    await db
      .prepare(
        `INSERT INTO users (id, display_name, partner_name, email, role, status, couple_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'user', 'active', ?, ?, ?)`,
      )
      .bind('user_2', 'Binh', 'An', 'binh@example.com', 'couple_1', now, now)
      .run();

    tokenUser1 = await signJwt({ userId: 'user_1', coupleId: 'couple_1', role: 'user' }, secret);
    tokenUser2 = await signJwt({ userId: 'user_2', coupleId: 'couple_1', role: 'user' }, secret);
  });

  it('creates text and photo check-ins, updates streak, syncs replies to chat, and soft deletes', async () => {
    const app = createApp();

    // 1) Create text check-in with idempotency
    const createRes = await app.request(
      'http://localhost/api/checkins',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tokenUser1}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          type: 'text',
          caption: 'Hôm nay trời đẹp quá!',
          clientMutationId: 'mut-checkin-1',
        }),
      },
      env,
    );
    expect(createRes.status).toBe(201);
    const createdJson = (await createRes.json()) as { checkIn: { id: string; caption: string }; streak: number };
    expect(createdJson.checkIn.caption).toBe('Hôm nay trời đẹp quá!');
    expect(createdJson.streak).toBe(1);

    // Repeat with same clientMutationId -> idempotent 200
    const repeatRes = await app.request(
      'http://localhost/api/checkins',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tokenUser1}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          type: 'text',
          caption: 'Duplicate',
          clientMutationId: 'mut-checkin-1',
        }),
      },
      env,
    );
    expect(repeatRes.status).toBe(200);
    const repeatJson = (await repeatRes.json()) as { checkIn: { id: string } };
    expect(repeatJson.checkIn.id).toBe(createdJson.checkIn.id);

    // 2) Partner fetches latest-partner
    const partnerRes = await app.request(
      'http://localhost/api/checkins/latest-partner',
      { headers: { Authorization: `Bearer ${tokenUser2}` } },
      env,
    );
    expect(partnerRes.status).toBe(200);
    const partnerJson = (await partnerRes.json()) as { checkIn: { id: string } | null };
    expect(partnerJson.checkIn?.id).toBe(createdJson.checkIn.id);

    // 3) Partner adds reaction + reply (verifies chat sync!)
    const reactRes = await app.request(
      `http://localhost/api/checkins/${createdJson.checkIn.id}/reactions`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tokenUser2}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ type: '❤️' }),
      },
      env,
    );
    expect(reactRes.status).toBe(200);
    const reactJson = (await reactRes.json()) as { reactions: Array<{ type: string; userId: string }> };
    expect(reactJson.reactions).toHaveLength(1);

    const replyRes = await app.request(
      `http://localhost/api/checkins/${createdJson.checkIn.id}/replies`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tokenUser2}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ message: 'Đi dạo không em?' }),
      },
      env,
    );
    expect(replyRes.status).toBe(200);

    const msgRes = await app.request(
      'http://localhost/api/messages',
      { headers: { Authorization: `Bearer ${tokenUser1}` } },
      env,
    );
    expect(msgRes.status).toBe(200);
    const msgJson = (await msgRes.json()) as { messages: Array<{ type: string; text: string }> };
    expect(msgJson.messages).toHaveLength(1);
    expect(msgJson.messages[0]).toMatchObject({
      type: 'checkin_reply',
      text: 'Đi dạo không em?',
    });

    // 4) Non-owner delete rejected (403), owner delete succeeds and updates streak
    const forbidRes = await app.request(
      `http://localhost/api/checkins/${createdJson.checkIn.id}`,
      { method: 'DELETE', headers: { Authorization: `Bearer ${tokenUser2}` } },
      env,
    );
    expect(forbidRes.status).toBe(403);

    const delRes = await app.request(
      `http://localhost/api/checkins/${createdJson.checkIn.id}`,
      { method: 'DELETE', headers: { Authorization: `Bearer ${tokenUser1}` } },
      env,
    );
    expect(delRes.status).toBe(200);

    const afterDeleteRes = await app.request(
      'http://localhost/api/checkins/latest',
      { headers: { Authorization: `Bearer ${tokenUser1}` } },
      env,
    );
    const afterDeleteJson = (await afterDeleteRes.json()) as { checkIn: unknown };
    expect(afterDeleteJson.checkIn).toBeNull();
  });

  it('creates paired image chatMessage for photo check-ins, supports chatReplyToMessageId, and scopes /checkins/latest to own user', async () => {
    const app = createApp();

    // Seed a chat message to reply to
    const msgRes = await app.request(
      'http://localhost/api/messages',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tokenUser2}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ type: 'text', text: 'Gửi ảnh đi anh' }),
      },
      env,
    );
    expect(msgRes.status).toBe(201);
    const msgJson = (await msgRes.json()) as { message: { id: string } };

    // Create a photo check-in replying to that chat message
    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
    const form = new FormData();
    form.append('type', 'photo');
    form.append('caption', 'Ảnh mới chụp nè');
    form.append('chatReplyToMessageId', msgJson.message.id);
    form.append('file', new File([jpegBytes], 'photo.jpg', { type: 'image/jpeg' }));

    const photoRes = await app.request(
      'http://localhost/api/checkins',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenUser1}` },
        body: form,
      },
      env,
    );
    expect(photoRes.status).toBe(201);
    const photoJson = (await photoRes.json()) as {
      checkIn: { id: string; imageUrl: string; caption: string };
      chatMessage?: {
        id: string;
        type: string;
        imageUrl: string;
        text?: string;
        referencedCheckinId?: string;
        replyTo?: { messageId: string };
      };
    };
    expect(photoJson.chatMessage).toBeDefined();
    expect(photoJson.chatMessage?.type).toBe('image');
    expect(photoJson.chatMessage?.imageUrl).toBe(photoJson.checkIn.imageUrl);
    expect(photoJson.chatMessage?.text).toBe('Ảnh mới chụp nè');
    expect(photoJson.chatMessage?.referencedCheckinId).toBe(photoJson.checkIn.id);
    expect(photoJson.chatMessage?.replyTo?.messageId).toBe(msgJson.message.id);

    // /checkins/latest must return only the requesting user's own check-in
    const myLatest = await app.request(
      'http://localhost/api/checkins/latest',
      { headers: { Authorization: `Bearer ${tokenUser1}` } },
      env,
    );
    expect(((await myLatest.json()) as { checkIn: { id: string } | null }).checkIn?.id).toBe(
      photoJson.checkIn.id,
    );

    const partnerOwnLatest = await app.request(
      'http://localhost/api/checkins/latest',
      { headers: { Authorization: `Bearer ${tokenUser2}` } },
      env,
    );
    expect(((await partnerOwnLatest.json()) as { checkIn: unknown }).checkIn).toBeNull();
  });

  it('round-trips optional venue { id, name } across multipart/JSON POST /checkins, GET /checkins, latest routes, and GET /albums/:id', async () => {
    const app = createApp();

    // 1) JSON check-in with only venueId -> resolves brand name from VN_VENUE_BRAND_NAMES
    const jsonRes = await app.request(
      'http://localhost/api/checkins',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tokenUser1}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          type: 'text',
          caption: 'Đang ngồi uống trà sen vàng',
          venueId: 'highlands',
        }),
      },
      env,
    );
    expect(jsonRes.status).toBe(201);
    const jsonBody = (await jsonRes.json()) as {
      checkIn: { id: string; venue: { id: string; name: string } | null };
    };
    expect(jsonBody.checkIn.venue).toEqual({
      id: 'highlands',
      name: 'Highlands Coffee',
    });

    // 2) Multipart photo check-in with explicit venueId + venueName
    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
    const form = new FormData();
    form.append('type', 'photo');
    form.append('caption', 'Đi ăn pizza tối cuối tuần');
    form.append('venueId', 'pizza-4ps');
    form.append('venueName', "Pizza 4P's");
    form.append('file', new File([jpegBytes], 'dinner.jpg', { type: 'image/jpeg' }));

    const photoRes = await app.request(
      'http://localhost/api/checkins',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenUser2}` },
        body: form,
      },
      env,
    );
    expect(photoRes.status).toBe(201);
    const photoBody = (await photoRes.json()) as {
      checkIn: { id: string; venue: { id: string; name: string } | null };
    };
    expect(photoBody.checkIn.venue).toEqual({
      id: 'pizza-4ps',
      name: "Pizza 4P's",
    });

    // 3) Check-in without venue -> venue is null
    const plainRes = await app.request(
      'http://localhost/api/checkins',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tokenUser1}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          type: 'text',
          caption: 'Ở nhà đọc sách',
        }),
      },
      env,
    );
    expect(plainRes.status).toBe(201);
    const plainBody = (await plainRes.json()) as {
      checkIn: { id: string; venue: { id: string; name: string } | null };
    };
    expect(plainBody.checkIn.venue).toBeNull();

    // 4) GET /checkins hydrates venues for all items
    const listRes = await app.request(
      'http://localhost/api/checkins',
      { headers: { Authorization: `Bearer ${tokenUser1}` } },
      env,
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      checkIns: Array<{ id: string; venue: { id: string; name: string } | null }>;
    };
    const byId = new Map(listBody.checkIns.map((c) => [c.id, c.venue]));
    expect(byId.get(jsonBody.checkIn.id)).toEqual({ id: 'highlands', name: 'Highlands Coffee' });
    expect(byId.get(photoBody.checkIn.id)).toEqual({ id: 'pizza-4ps', name: "Pizza 4P's" });
    expect(byId.get(plainBody.checkIn.id)).toBeNull();

    // 5) GET /checkins/latest-partner hydrates partner's photo venue
    const latestPartnerRes = await app.request(
      'http://localhost/api/checkins/latest-partner',
      { headers: { Authorization: `Bearer ${tokenUser1}` } },
      env,
    );
    expect(latestPartnerRes.status).toBe(200);
    const latestPartnerBody = (await latestPartnerRes.json()) as {
      checkIn: { id: string; venue: { id: string; name: string } | null } | null;
    };
    expect(latestPartnerBody.checkIn?.venue).toEqual({
      id: 'pizza-4ps',
      name: "Pizza 4P's",
    });

    // 6) GET /albums/:id also hydrates venue onto album checkins
    const createAlbumRes = await app.request(
      'http://localhost/api/albums',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tokenUser1}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: 'Date Night' }),
      },
      env,
    );
    const { album } = (await createAlbumRes.json()) as { album: { id: string } };
    await app.request(
      `http://localhost/api/albums/${album.id}/items`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tokenUser1}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ checkinIds: [photoBody.checkIn.id] }),
      },
      env,
    );

    const albumDetailRes = await app.request(
      `http://localhost/api/albums/${album.id}`,
      { headers: { Authorization: `Bearer ${tokenUser2}` } },
      env,
    );
    expect(albumDetailRes.status).toBe(200);
    const albumDetailBody = (await albumDetailRes.json()) as {
      checkins: Array<{ id: string; venue: { id: string; name: string } | null }>;
    };
    expect(albumDetailBody.checkins[0]?.venue).toEqual({
      id: 'pizza-4ps',
      name: "Pizza 4P's",
    });
  });

  it('still succeeds 100% when saving to checkin_venues fails due to a simulated database error', async () => {
    const app = createApp();

    // Force any INSERT into checkin_venues to abort with a SQLite error
    await db.exec(`
      CREATE TRIGGER fail_checkin_venues_insert
      BEFORE INSERT ON checkin_venues
      BEGIN
        SELECT RAISE(ABORT, 'simulated checkin_venues write failure');
      END;
    `);

    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
    const form = new FormData();
    form.append('type', 'photo');
    form.append('caption', 'Vẫn gửi ảnh bình thường dù bảng quán lỗi');
    form.append('venueId', 'phuc-long');
    form.append('venueName', 'Phúc Long');
    form.append('file', new File([jpegBytes], 'resilient.jpg', { type: 'image/jpeg' }));

    const res = await app.request(
      'http://localhost/api/checkins',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenUser1}` },
        body: form,
      },
      env,
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      checkIn: { id: string; caption: string; venue: { id: string; name: string } | null };
      streak: number;
    };
    expect(body.checkIn.id).toBeTruthy();
    expect(body.checkIn.caption).toBe('Vẫn gửi ảnh bình thường dù bảng quán lỗi');
    expect(body.checkIn.venue).toBeNull();
    expect(body.streak).toBe(1);

    // Underlying check-in is persisted and returned cleanly on GET /checkins
    const listRes = await app.request(
      'http://localhost/api/checkins',
      { headers: { Authorization: `Bearer ${tokenUser1}` } },
      env,
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      checkIns: Array<{ id: string; venue: unknown }>;
    };
    expect(listBody.checkIns).toHaveLength(1);
    expect(listBody.checkIns[0].id).toBe(body.checkIn.id);
    expect(listBody.checkIns[0].venue).toBeNull();
  });
});

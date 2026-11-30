import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import type { WorkerEnv } from '../config/env';
import { createTestD1Database, MemoryR2Bucket } from '../db/sqlite-test-d1';
import { signJwt } from '../utils/crypto';
import type { AlbumDto } from './albums';

describe('Shared couple photo albums API (/api/albums)', () => {
  const secret = 'test-jwt-secret-key-min-32-chars!!';
  let db: D1Database;
  let env: WorkerEnv;
  let tokenA1: string;
  let tokenA2: string;
  let tokenB1: string;
  let tokenNoCouple: string;

  beforeEach(async () => {
    db = createTestD1Database();
    env = {
      DB: db,
      STORAGE: new MemoryR2Bucket() as unknown as R2Bucket,
      NODE_ENV: 'test',
      JWT_SECRET: secret,
    } as unknown as WorkerEnv;

    const now = '2026-11-29T10:00:00.000Z';

    // Couple A (two partners)
    await db
      .prepare('INSERT INTO couples (id, code, streak, created_at, updated_at) VALUES (?, ?, 4, ?, ?)')
      .bind('couple_a', 'ALBM01', now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO users (id, display_name, partner_name, email, role, status, couple_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'user', 'active', ?, ?, ?)`,
      )
      .bind('user_a1', 'Thái', 'Hà', 'thai@example.com', 'couple_a', now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO users (id, display_name, partner_name, email, role, status, couple_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'user', 'active', ?, ?, ?)`,
      )
      .bind('user_a2', 'Hà', 'Thái', 'ha@example.com', 'couple_a', now, now)
      .run();

    // Couple B (separate couple for isolation tests)
    await db
      .prepare('INSERT INTO couples (id, code, streak, created_at, updated_at) VALUES (?, ?, 1, ?, ?)')
      .bind('couple_b', 'ALBM02', now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO users (id, display_name, partner_name, email, role, status, couple_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'user', 'active', ?, ?, ?)`,
      )
      .bind('user_b1', 'Nam', 'Mai', 'nam@example.com', 'couple_b', now, now)
      .run();

    // Solo user without couple
    await db
      .prepare(
        `INSERT INTO users (id, display_name, partner_name, email, role, status, couple_id, created_at, updated_at)
         VALUES (?, ?, '', ?, 'user', 'active', NULL, ?, ?)`,
      )
      .bind('user_solo', 'Solo', 'solo@example.com', now, now)
      .run();

    // Seed check-ins for Couple A and Couple B
    await db
      .prepare(
        `INSERT INTO checkins (id, couple_id, owner_id, owner_name, type, image_url, caption, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'photo', ?, ?, ?, ?)`,
      )
      .bind(
        'ci_a1',
        'couple_a',
        'user_a1',
        'Thái',
        'https://cdn.example.com/a1.jpg',
        'Tràng An sáng sớm',
        '2026-11-29T08:00:00.000Z',
        '2026-11-29T08:00:00.000Z',
      )
      .run();

    await db
      .prepare(
        `INSERT INTO checkins (id, couple_id, owner_id, owner_name, type, image_url, caption, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'photo', ?, ?, ?, ?)`,
      )
      .bind(
        'ci_a2',
        'couple_a',
        'user_a2',
        'Hà',
        'https://cdn.example.com/a2.jpg',
        'Hang Múa hoàng hôn',
        '2026-11-29T09:00:00.000Z',
        '2026-11-29T09:00:00.000Z',
      )
      .run();

    await db
      .prepare(
        `INSERT INTO checkins (id, couple_id, owner_id, owner_name, type, image_url, caption, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'photo', ?, ?, ?, ?)`,
      )
      .bind(
        'ci_b1',
        'couple_b',
        'user_b1',
        'Nam',
        'https://cdn.example.com/b1.jpg',
        'Ảnh riêng của cặp đôi B',
        '2026-11-29T09:30:00.000Z',
        '2026-11-29T09:30:00.000Z',
      )
      .run();

    tokenA1 = await signJwt({ userId: 'user_a1', coupleId: 'couple_a', role: 'user' }, secret);
    tokenA2 = await signJwt({ userId: 'user_a2', coupleId: 'couple_a', role: 'user' }, secret);
    tokenB1 = await signJwt({ userId: 'user_b1', coupleId: 'couple_b', role: 'user' }, secret);
    tokenNoCouple = await signJwt({ userId: 'user_solo', role: 'user' }, secret);
  });

  it('requires authentication and an active couple membership', async () => {
    const app = createApp();

    const unauthRes = await app.request('http://localhost/api/albums', {}, env);
    expect(unauthRes.status).toBe(401);

    const noCoupleRes = await app.request(
      'http://localhost/api/albums',
      { headers: { Authorization: `Bearer ${tokenNoCouple}` } },
      env,
    );
    expect(noCoupleRes.status).toBe(400);
    const noCoupleBody = (await noCoupleRes.json()) as { code: string };
    expect(noCoupleBody.code).toBe('NO_COUPLE');
  });

  it('lazily creates album tables via ensureAlbumsSchema even if migration was not pre-applied', async () => {
    await db.exec('DROP TABLE IF EXISTS couple_album_items; DROP TABLE IF EXISTS couple_albums;');
    const app = createApp();

    const createRes = await app.request(
      'http://localhost/api/albums',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tokenA1}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: 'Hạ Long', iconId: 'quang-ninh-ha-long' }),
      },
      env,
    );
    expect(createRes.status).toBe(201);
    const body = (await createRes.json()) as { album: AlbumDto };
    expect(body.album.name).toBe('Hạ Long');
    expect(body.album.iconId).toBe('quang-ninh-ha-long');
  });

  it('validates album names (trimmed, 1..40 chars) and enforces case-insensitive uniqueness per couple', async () => {
    const app = createApp();

    // Blank / whitespace-only rejected
    const blankRes = await app.request(
      'http://localhost/api/albums',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA1}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: '   ' }),
      },
      env,
    );
    expect(blankRes.status).toBe(400);

    // > 40 chars rejected
    const longRes = await app.request(
      'http://localhost/api/albums',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA1}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'A'.repeat(41) }),
      },
      env,
    );
    expect(longRes.status).toBe(400);

    // Valid creation trims whitespace
    const okRes = await app.request(
      'http://localhost/api/albums',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA1}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: '  Đà Lạt  ', iconId: 'lam-dong-da-lat' }),
      },
      env,
    );
    expect(okRes.status).toBe(201);
    const { album } = (await okRes.json()) as { album: AlbumDto };
    expect(album.name).toBe('Đà Lạt');

    // Case-insensitive Vietnamese duplicate in same couple rejected (even from partner)
    const dupRes = await app.request(
      'http://localhost/api/albums',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA2}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'đà lạt' }),
      },
      env,
    );
    expect(dupRes.status).toBe(409);
    const dupBody = (await dupRes.json()) as { code: string };
    expect(dupBody.code).toBe('ALBUM_NAME_EXISTS');

    // Same name in a DIFFERENT couple is allowed
    const otherCoupleRes = await app.request(
      'http://localhost/api/albums',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenB1}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Đà Lạt' }),
      },
      env,
    );
    expect(otherCoupleRes.status).toBe(201);

    // Updating casing on the SAME album is allowed
    const selfRenameRes = await app.request(
      `http://localhost/api/albums/${album.id}`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${tokenA2}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'ĐÀ LẠT' }),
      },
      env,
    );
    expect(selfRenameRes.status).toBe(200);
    const renamed = (await selfRenameRes.json()) as { album: AlbumDto };
    expect(renamed.album.name).toBe('ĐÀ LẠT');
  });

  it('supports adding/removing items, multi-album check-ins, cover selection & fallback, and preserves check-ins on delete', async () => {
    const app = createApp();

    // Partner 1 creates Album 1, Partner 2 creates Album 2
    const res1 = await app.request(
      'http://localhost/api/albums',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA1}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Ninh Bình', iconId: 'ninh-binh-trang-an' }),
      },
      env,
    );
    const { album: album1 } = (await res1.json()) as { album: AlbumDto };

    const res2 = await app.request(
      'http://localhost/api/albums',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA2}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Yêu thích nhất' }),
      },
      env,
    );
    const { album: album2 } = (await res2.json()) as { album: AlbumDto };

    // Add both check-ins to Album 1
    const addItems1 = await app.request(
      `http://localhost/api/albums/${album1.id}/items`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA2}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ checkinIds: ['ci_a1', 'ci_a2'] }),
      },
      env,
    );
    expect(addItems1.status).toBe(200);
    const added1Body = (await addItems1.json()) as { album: AlbumDto; addedCount: number };
    expect(added1Body.addedCount).toBe(2);
    expect(added1Body.album.itemCount).toBe(2);
    expect(added1Body.album.checkinIds).toEqual(expect.arrayContaining(['ci_a1', 'ci_a2']));
    // Auto cover falls back to an item photo
    expect(added1Body.album.cover).not.toBeNull();
    expect(added1Body.album.coverImageUrl).toBeTruthy();

    // Same check-in ci_a1 can ALSO be added to Album 2
    const addItems2 = await app.request(
      `http://localhost/api/albums/${album2.id}/items`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA1}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ checkinIds: ['ci_a1'] }),
      },
      env,
    );
    expect(addItems2.status).toBe(200);

    // Explicitly set coverCheckinId & iconId via PATCH
    const patchRes = await app.request(
      `http://localhost/api/albums/${album1.id}`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${tokenA1}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ coverCheckinId: 'ci_a1', iconId: 'ninh-binh-bai-dinh' }),
      },
      env,
    );
    expect(patchRes.status).toBe(200);
    const patchedBody = (await patchRes.json()) as { album: AlbumDto };
    expect(patchedBody.album.coverCheckinId).toBe('ci_a1');
    expect(patchedBody.album.coverImageUrl).toBe('https://cdn.example.com/a1.jpg');
    expect(patchedBody.album.iconId).toBe('ninh-binh-bai-dinh');

    // GET /albums returns shared albums with itemCount, cover info, icon_id, and checkinIds
    const listRes = await app.request(
      'http://localhost/api/albums',
      { headers: { Authorization: `Bearer ${tokenA2}` } },
      env,
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { albums: AlbumDto[] };
    expect(listBody.albums).toHaveLength(2);

    // Remove ci_a1 from Album 1 -> cover automatically falls back to remaining ci_a2, and ci_a1 stays in Album 2 & checkins
    const removeItemRes = await app.request(
      `http://localhost/api/albums/${album1.id}/items/ci_a1`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${tokenA1}` },
      },
      env,
    );
    expect(removeItemRes.status).toBe(200);
    const removedBody = (await removeItemRes.json()) as { album: AlbumDto; removed: boolean };
    expect(removedBody.removed).toBe(true);
    expect(removedBody.album.itemCount).toBe(1);
    expect(removedBody.album.coverCheckinId).toBe('ci_a2');
    expect(removedBody.album.coverImageUrl).toBe('https://cdn.example.com/a2.jpg');

    // Delete Album 1 -> never deletes check-ins (ci_a1 & ci_a2 still exist, Album 2 still has ci_a1)
    const delAlbumRes = await app.request(
      `http://localhost/api/albums/${album1.id}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${tokenA2}` },
      },
      env,
    );
    expect(delAlbumRes.status).toBe(200);

    const checkinsRes = await app.request(
      'http://localhost/api/checkins',
      { headers: { Authorization: `Bearer ${tokenA1}` } },
      env,
    );
    expect(checkinsRes.status).toBe(200);
    const checkinsBody = (await checkinsRes.json()) as { checkIns: Array<{ id: string }> };
    expect(checkinsBody.checkIns.map((c) => c.id)).toEqual(expect.arrayContaining(['ci_a1', 'ci_a2']));

    const album2DetailRes = await app.request(
      `http://localhost/api/albums/${album2.id}`,
      { headers: { Authorization: `Bearer ${tokenA1}` } },
      env,
    );
    expect(album2DetailRes.status).toBe(200);
    const album2Detail = (await album2DetailRes.json()) as {
      album: AlbumDto;
      checkins: Array<{ id: string }>;
    };
    expect(album2Detail.album.itemCount).toBe(1);
    expect(album2Detail.checkins.map((c) => c.id)).toEqual(['ci_a1']);
  });

  it('strictly denies cross-couple access across every album and check-in endpoint', async () => {
    const app = createApp();

    // Couple A creates an album with ci_a1
    const createRes = await app.request(
      'http://localhost/api/albums',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA1}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Riêng đôi mình' }),
      },
      env,
    );
    const { album: albumA } = (await createRes.json()) as { album: AlbumDto };
    await app.request(
      `http://localhost/api/albums/${albumA.id}/items`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA1}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ checkinIds: ['ci_a1'] }),
      },
      env,
    );

    // Couple B listing GET /albums never sees Couple A's album
    const listB = await app.request(
      'http://localhost/api/albums',
      { headers: { Authorization: `Bearer ${tokenB1}` } },
      env,
    );
    const listBBody = (await listB.json()) as { albums: AlbumDto[] };
    expect(listBBody.albums).toHaveLength(0);

    // Couple B cannot GET /albums/:id of Couple A
    const getB = await app.request(
      `http://localhost/api/albums/${albumA.id}`,
      { headers: { Authorization: `Bearer ${tokenB1}` } },
      env,
    );
    expect(getB.status).toBe(403);

    // Couple B cannot PATCH Couple A's album
    const patchB = await app.request(
      `http://localhost/api/albums/${albumA.id}`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${tokenB1}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Hack' }),
      },
      env,
    );
    expect(patchB.status).toBe(403);

    // Couple B cannot POST items to Couple A's album
    const addB = await app.request(
      `http://localhost/api/albums/${albumA.id}/items`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenB1}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ checkinIds: ['ci_b1'] }),
      },
      env,
    );
    expect(addB.status).toBe(403);

    // Couple B cannot DELETE item from Couple A's album
    const delItemB = await app.request(
      `http://localhost/api/albums/${albumA.id}/items/ci_a1`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${tokenB1}` },
      },
      env,
    );
    expect(delItemB.status).toBe(403);

    // Couple B cannot DELETE Couple A's album
    const delB = await app.request(
      `http://localhost/api/albums/${albumA.id}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${tokenB1}` },
      },
      env,
    );
    expect(delB.status).toBe(403);

    // Couple A cannot add Couple B's check-in (ci_b1) into Couple A's album
    const crossCheckinAdd = await app.request(
      `http://localhost/api/albums/${albumA.id}/items`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA1}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ checkinIds: ['ci_b1'] }),
      },
      env,
    );
    expect(crossCheckinAdd.status).toBe(403);

    // Couple A cannot set Couple B's check-in (ci_b1) as coverCheckinId
    const crossCoverPatch = await app.request(
      `http://localhost/api/albums/${albumA.id}`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${tokenA1}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ coverCheckinId: 'ci_b1' }),
      },
      env,
    );
    expect(crossCoverPatch.status).toBe(403);
  });

  it('chunks large batches (150 check-ins and >100 albums/covers) under Cloudflare D1 100-parameter limit', async () => {
    const app = createApp();
    const bulkIds: string[] = [];

    for (let i = 1; i <= 150; i += 1) {
      const id = `ci_bulk_${i}`;
      bulkIds.push(id);
      const ts = new Date(Date.UTC(2026, 10, 29, 12, 0, i)).toISOString();
      await db
        .prepare(
          `INSERT INTO checkins (id, couple_id, owner_id, owner_name, type, image_url, caption, created_at, updated_at)
           VALUES (?, 'couple_a', 'user_a1', 'Thái', 'photo', ?, ?, ?, ?)`,
        )
        .bind(id, `https://cdn.example.com/${id}.jpg`, `Ảnh #${i}`, ts, ts)
        .run();
    }

    // Create 105 albums with distinct explicit covers (not in couple_album_items) to exercise both >100 albumIds and >100 missingCoverIds
    let targetAlbumId = '';
    for (let i = 1; i <= 105; i += 1) {
      const createRes = await app.request(
        'http://localhost/api/albums',
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${tokenA1}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: `Chuyến đi #${i}`,
            coverCheckinId: bulkIds[i - 1],
          }),
        },
        env,
      );
      expect(createRes.status).toBe(201);
      if (i === 1) {
        const created = (await createRes.json()) as { album: AlbumDto };
        targetAlbumId = created.album.id;
      }
    }

    // Add 150 check-ins in one request (> 100 SQL variables if unchunked)
    const addBulkRes = await app.request(
      `http://localhost/api/albums/${targetAlbumId}/items`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA1}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ checkinIds: bulkIds }),
      },
      env,
    );
    expect(addBulkRes.status).toBe(200);
    const addBulkBody = (await addBulkRes.json()) as { album: AlbumDto; addedCount: number };
    expect(addBulkBody.addedCount).toBe(150);
    expect(addBulkBody.album.itemCount).toBe(150);

    // List all 105 albums (> 100 albumIds & > 100 explicit covers)
    const listRes = await app.request(
      'http://localhost/api/albums',
      { headers: { Authorization: `Bearer ${tokenA2}` } },
      env,
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { albums: AlbumDto[] };
    expect(listBody.albums).toHaveLength(105);
  });
});

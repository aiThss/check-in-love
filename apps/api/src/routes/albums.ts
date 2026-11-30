import { Hono } from 'hono';
import { z } from 'zod';
import { execute, findPartnerUser, queryAll, queryOne } from '../db/d1';
import { toCheckinDto, type CheckinRow } from '../db/types';
import { authenticate } from '../middleware/auth';
import { hydrateCheckinDtosWithVenues } from '../services/checkin-venues';
import { emitRealtimeEvent } from '../services/realtime';
import type { HonoAppEnv } from '../types/hono';
import { AppError } from '../utils/errors';
import { generateId } from '../utils/id';

export const albumRoutes = new Hono<HonoAppEnv>();

export interface CoupleAlbumRow {
  id: string;
  couple_id: string;
  name: string;
  cover_checkin_id: string | null;
  icon_id: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface CoupleAlbumItemRow {
  album_id: string;
  checkin_id: string;
  added_by: string;
  added_at: string;
}

interface JoinedAlbumItemRow {
  album_id: string;
  checkin_id: string;
  added_at: string;
  image_url: string | null;
  caption: string | null;
  checkin_created_at: string;
}

export interface AlbumCoverDto {
  checkinId: string;
  imageUrl: string;
  caption?: string;
  createdAt: string;
}

export interface AlbumDto {
  id: string;
  coupleId: string;
  name: string;
  iconId: string | null;
  icon_id: string | null;
  coverCheckinId: string | null;
  coverImageUrl: string | null;
  cover: AlbumCoverDto | null;
  itemCount: number;
  checkinIds?: string[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

const bootstrappedDbs = new WeakSet<D1Database>();

export async function ensureAlbumsSchema(db: D1Database): Promise<void> {
  if (bootstrappedDbs.has(db)) return;
  await execute(
    db,
    `CREATE TABLE IF NOT EXISTS couple_albums (
      id TEXT PRIMARY KEY,
      couple_id TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      cover_checkin_id TEXT REFERENCES checkins(id) ON DELETE SET NULL,
      icon_id TEXT,
      created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
  );
  await execute(
    db,
    `CREATE INDEX IF NOT EXISTS idx_couple_albums_couple
     ON couple_albums(couple_id, updated_at DESC)`,
  );
  await execute(
    db,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_couple_albums_couple_name
     ON couple_albums(couple_id, name COLLATE NOCASE)`,
  );
  await execute(
    db,
    `CREATE TABLE IF NOT EXISTS couple_album_items (
      album_id TEXT NOT NULL REFERENCES couple_albums(id) ON DELETE CASCADE,
      checkin_id TEXT NOT NULL REFERENCES checkins(id) ON DELETE CASCADE,
      added_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      added_at TEXT NOT NULL,
      PRIMARY KEY (album_id, checkin_id)
    )`,
  );
  await execute(
    db,
    `CREATE INDEX IF NOT EXISTS idx_couple_album_items_album_added
     ON couple_album_items(album_id, added_at DESC)`,
  );
  await execute(
    db,
    `CREATE INDEX IF NOT EXISTS idx_couple_album_items_checkin
     ON couple_album_items(checkin_id)`,
  );
  bootstrappedDbs.add(db);
}

const albumNameSchema = z
  .string({ required_error: 'Vui lòng nhập tên album', invalid_type_error: 'Tên album không hợp lệ' })
  .transform((val) => val.normalize('NFC').trim())
  .pipe(
    z
      .string()
      .min(1, 'Tên album phải từ 1 đến 40 ký tự')
      .max(40, 'Tên album phải từ 1 đến 40 ký tự'),
  );

const iconIdSchema = z
  .string({ invalid_type_error: 'Mã biểu tượng không hợp lệ' })
  .trim()
  .max(120, 'Mã biểu tượng tối đa 120 ký tự')
  .transform((val) => (val.length > 0 ? val : null));

const checkinIdParamSchema = z
  .string({ invalid_type_error: 'Mã ảnh không hợp lệ' })
  .trim()
  .min(1, 'Mã ảnh không hợp lệ')
  .max(80, 'Mã ảnh không hợp lệ');

const createAlbumSchema = z.object({
  name: albumNameSchema,
  iconId: iconIdSchema.nullable().optional(),
  coverCheckinId: checkinIdParamSchema.nullable().optional(),
});

const updateAlbumSchema = z.object({
  name: albumNameSchema.optional(),
  coverCheckinId: checkinIdParamSchema.nullable().optional(),
  iconId: iconIdSchema.nullable().optional(),
});

const addAlbumItemsSchema = z.object({
  checkinIds: z
    .array(checkinIdParamSchema, {
      required_error: 'Vui lòng chọn ít nhất một ảnh',
      invalid_type_error: 'Danh sách ảnh không hợp lệ',
    })
    .min(1, 'Vui lòng chọn ít nhất một ảnh')
    .max(200, 'Tối đa 200 ảnh mỗi lần thêm'),
});

const D1_IN_CHUNK_SIZE = 80;

function chunkArray<T>(items: readonly T[], chunkSize = D1_IN_CHUNK_SIZE): T[][] {
  if (items.length === 0) return [];
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  return chunks;
}

function normalizeAlbumNameKey(name: string): string {
  return name.normalize('NFC').trim().toLocaleLowerCase('vi');
}

async function requireAlbumForCouple(
  db: D1Database,
  albumId: string,
  coupleId: string,
): Promise<CoupleAlbumRow> {
  const row = await queryOne<CoupleAlbumRow>(
    db,
    'SELECT * FROM couple_albums WHERE id = ? LIMIT 1',
    [albumId],
  );
  if (!row) {
    throw new AppError('Không tìm thấy album', 404, 'ALBUM_NOT_FOUND');
  }
  if (row.couple_id !== coupleId) {
    throw new AppError('Bạn không có quyền truy cập album này', 403, 'FORBIDDEN');
  }
  return row;
}

async function verifyCoupleCheckinIds(
  db: D1Database,
  coupleId: string,
  checkinIds: string[],
): Promise<void> {
  if (checkinIds.length === 0) return;

  const byId = new Map<string, { id: string; couple_id: string; deleted_at: string | null }>();
  for (const chunk of chunkArray(checkinIds)) {
    const placeholders = chunk.map(() => '?').join(', ');
    const rows = await queryAll<{ id: string; couple_id: string; deleted_at: string | null }>(
      db,
      `SELECT id, couple_id, deleted_at FROM checkins WHERE id IN (${placeholders})`,
      chunk,
    );
    for (const row of rows) {
      byId.set(row.id, row);
    }
  }

  for (const id of checkinIds) {
    const found = byId.get(id);
    if (found && found.couple_id !== coupleId) {
      throw new AppError('Bạn không có quyền sử dụng ảnh của cặp đôi khác', 403, 'FORBIDDEN');
    }
    if (!found || found.deleted_at !== null) {
      throw new AppError('Không tìm thấy ảnh check-in', 404, 'CHECKIN_NOT_FOUND');
    }
  }
}

async function assertUniqueAlbumName(
  db: D1Database,
  coupleId: string,
  name: string,
  excludeAlbumId?: string,
): Promise<void> {
  const existing = await queryAll<{ id: string; name: string }>(
    db,
    'SELECT id, name FROM couple_albums WHERE couple_id = ?',
    [coupleId],
  );
  const targetKey = normalizeAlbumNameKey(name);
  const conflict = existing.some(
    (item) => item.id !== excludeAlbumId && normalizeAlbumNameKey(item.name) === targetKey,
  );
  if (conflict) {
    throw new AppError('Tên album này đã tồn tại', 409, 'ALBUM_NAME_EXISTS');
  }
}

async function hydrateAlbumDtos(
  db: D1Database,
  coupleId: string,
  albumRows: CoupleAlbumRow[],
  includeCheckinIds = true,
): Promise<AlbumDto[]> {
  if (albumRows.length === 0) return [];

  const albumIds = albumRows.map((a) => a.id);
  const itemRows: JoinedAlbumItemRow[] = [];
  for (const albumChunk of chunkArray(albumIds)) {
    const placeholders = albumChunk.map(() => '?').join(', ');
    const chunkRows = await queryAll<JoinedAlbumItemRow>(
      db,
      `SELECT
         cai.album_id,
         cai.checkin_id,
         cai.added_at,
         c.image_url,
         c.caption,
         c.created_at AS checkin_created_at
       FROM couple_album_items cai
       INNER JOIN checkins c ON c.id = cai.checkin_id
       WHERE cai.album_id IN (${placeholders})
         AND c.couple_id = ?
         AND c.deleted_at IS NULL
       ORDER BY cai.added_at DESC, c.created_at DESC, cai.checkin_id DESC`,
      [...albumChunk, coupleId],
    );
    itemRows.push(...chunkRows);
  }

  const itemsByAlbum = new Map<string, JoinedAlbumItemRow[]>();
  const coverLookup = new Map<string, AlbumCoverDto>();

  for (const row of itemRows) {
    const bucket = itemsByAlbum.get(row.album_id);
    if (bucket) {
      bucket.push(row);
    } else {
      itemsByAlbum.set(row.album_id, [row]);
    }
    if (row.image_url && !coverLookup.has(row.checkin_id)) {
      coverLookup.set(row.checkin_id, {
        checkinId: row.checkin_id,
        imageUrl: row.image_url,
        caption: row.caption ?? undefined,
        createdAt: row.checkin_created_at,
      });
    }
  }

  // Resolve any explicit cover_checkin_id that isn't already in couple_album_items
  const missingCoverIds = Array.from(
    new Set(
      albumRows
        .map((a) => a.cover_checkin_id)
        .filter((id): id is string => Boolean(id) && !coverLookup.has(id!)),
    ),
  );
  if (missingCoverIds.length > 0) {
    for (const coverChunk of chunkArray(missingCoverIds)) {
      const coverPlaceholders = coverChunk.map(() => '?').join(', ');
      const explicitRows = await queryAll<{
        id: string;
        image_url: string | null;
        caption: string | null;
        created_at: string;
      }>(
        db,
        `SELECT id, image_url, caption, created_at
         FROM checkins
         WHERE id IN (${coverPlaceholders})
           AND couple_id = ?
           AND deleted_at IS NULL`,
        [...coverChunk, coupleId],
      );
      for (const row of explicitRows) {
        if (row.image_url) {
          coverLookup.set(row.id, {
            checkinId: row.id,
            imageUrl: row.image_url,
            caption: row.caption ?? undefined,
            createdAt: row.created_at,
          });
        }
      }
    }
  }

  return albumRows.map((album) => {
    const items = itemsByAlbum.get(album.id) ?? [];
    let cover: AlbumCoverDto | null = null;
    if (album.cover_checkin_id && coverLookup.has(album.cover_checkin_id)) {
      cover = coverLookup.get(album.cover_checkin_id)!;
    } else {
      const firstPhotoItem = items.find((item) => Boolean(item.image_url));
      if (firstPhotoItem && firstPhotoItem.image_url) {
        cover = {
          checkinId: firstPhotoItem.checkin_id,
          imageUrl: firstPhotoItem.image_url,
          caption: firstPhotoItem.caption ?? undefined,
          createdAt: firstPhotoItem.checkin_created_at,
        };
      }
    }

    const dto: AlbumDto = {
      id: album.id,
      coupleId: album.couple_id,
      name: album.name,
      iconId: album.icon_id ?? null,
      icon_id: album.icon_id ?? null,
      coverCheckinId: cover?.checkinId ?? null,
      coverImageUrl: cover?.imageUrl ?? null,
      cover,
      itemCount: items.length,
      createdBy: album.created_by,
      createdAt: album.created_at,
      updatedAt: album.updated_at,
    };

    if (includeCheckinIds) {
      dto.checkinIds = items.map((item) => item.checkin_id);
    }

    return dto;
  });
}

async function notifyPartnerAlbumsChanged(
  env: HonoAppEnv['Bindings'],
  coupleId: string,
  senderId: string,
): Promise<void> {
  const partner = await findPartnerUser(env.DB, coupleId, senderId);
  if (!partner) return;
  await emitRealtimeEvent(env, partner.id, {
    type: 'albums.updated',
    senderId,
    title: '',
    body: '',
    targetUrl: '/app/memories',
  });
}

albumRoutes.get('/albums', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }
  await ensureAlbumsSchema(c.env.DB);

  const includeParam = c.req.query('includeCheckinIds')?.trim().toLowerCase();
  const includeCheckinIds = includeParam !== '0' && includeParam !== 'false';

  const rows = await queryAll<CoupleAlbumRow>(
    c.env.DB,
    `SELECT * FROM couple_albums
     WHERE couple_id = ?
     ORDER BY updated_at DESC, created_at DESC`,
    [auth.coupleId],
  );

  const albums = await hydrateAlbumDtos(c.env.DB, auth.coupleId, rows, includeCheckinIds);
  return c.json({ albums });
});

albumRoutes.get('/albums/:id', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }
  await ensureAlbumsSchema(c.env.DB);

  const albumId = c.req.param('id')?.trim() || '';
  const row = await requireAlbumForCouple(c.env.DB, albumId, auth.coupleId);
  const [album] = await hydrateAlbumDtos(c.env.DB, auth.coupleId, [row], true);

  const checkinRows = await queryAll<CheckinRow>(
    c.env.DB,
    `SELECT c.*
     FROM couple_album_items cai
     INNER JOIN checkins c ON c.id = cai.checkin_id
     WHERE cai.album_id = ?
       AND c.couple_id = ?
       AND c.deleted_at IS NULL
     ORDER BY cai.added_at DESC, c.created_at DESC, c.id DESC`,
    [row.id, auth.coupleId],
  );

  const checkins = await hydrateCheckinDtosWithVenues(
    c.env.DB,
    checkinRows.map((checkinRow) => toCheckinDto(checkinRow)),
  );

  return c.json({
    album,
    checkins,
  });
});

albumRoutes.post('/albums', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }
  await ensureAlbumsSchema(c.env.DB);

  const body = await c.req.json().catch(() => null);
  const parsed = createAlbumSchema.safeParse(body);
  if (!parsed.success) {
    throw new AppError(
      parsed.error.issues[0]?.message || 'Dữ liệu album không hợp lệ',
      400,
      'VALIDATION_ERROR',
    );
  }

  const { name, iconId, coverCheckinId } = parsed.data;
  await assertUniqueAlbumName(c.env.DB, auth.coupleId, name);
  if (coverCheckinId) {
    await verifyCoupleCheckinIds(c.env.DB, auth.coupleId, [coverCheckinId]);
  }

  const albumId = generateId();
  const nowIso = new Date().toISOString();
  try {
    await execute(
      c.env.DB,
      `INSERT INTO couple_albums (
        id, couple_id, name, cover_checkin_id, icon_id, created_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        albumId,
        auth.coupleId,
        name,
        coverCheckinId ?? null,
        iconId ?? null,
        auth.id,
        nowIso,
        nowIso,
      ],
    );
  } catch (err) {
    if (err instanceof Error && /UNIQUE constraint failed/i.test(err.message)) {
      throw new AppError('Tên album này đã tồn tại', 409, 'ALBUM_NAME_EXISTS');
    }
    throw err;
  }

  const created = (await queryOne<CoupleAlbumRow>(
    c.env.DB,
    'SELECT * FROM couple_albums WHERE id = ? LIMIT 1',
    [albumId],
  ))!;
  const [album] = await hydrateAlbumDtos(c.env.DB, auth.coupleId, [created], true);

  await notifyPartnerAlbumsChanged(c.env, auth.coupleId, auth.id);
  return c.json({ album }, 201);
});

albumRoutes.patch('/albums/:id', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }
  await ensureAlbumsSchema(c.env.DB);

  const albumId = c.req.param('id')?.trim() || '';
  const existing = await requireAlbumForCouple(c.env.DB, albumId, auth.coupleId);

  const body = await c.req.json().catch(() => null);
  const parsed = updateAlbumSchema.safeParse(body);
  if (!parsed.success) {
    throw new AppError(
      parsed.error.issues[0]?.message || 'Dữ liệu cập nhật album không hợp lệ',
      400,
      'VALIDATION_ERROR',
    );
  }

  const data = parsed.data;
  if (data.name !== undefined) {
    await assertUniqueAlbumName(c.env.DB, auth.coupleId, data.name, existing.id);
  }
  if (typeof data.coverCheckinId === 'string') {
    await verifyCoupleCheckinIds(c.env.DB, auth.coupleId, [data.coverCheckinId]);
  }

  const nextName = data.name !== undefined ? data.name : existing.name;
  const nextCoverId =
    data.coverCheckinId !== undefined ? data.coverCheckinId : existing.cover_checkin_id;
  const nextIconId = data.iconId !== undefined ? data.iconId : existing.icon_id;
  const nowIso = new Date().toISOString();

  try {
    await execute(
      c.env.DB,
      `UPDATE couple_albums
       SET name = ?, cover_checkin_id = ?, icon_id = ?, updated_at = ?
       WHERE id = ?`,
      [nextName, nextCoverId, nextIconId, nowIso, existing.id],
    );
  } catch (err) {
    if (err instanceof Error && /UNIQUE constraint failed/i.test(err.message)) {
      throw new AppError('Tên album này đã tồn tại', 409, 'ALBUM_NAME_EXISTS');
    }
    throw err;
  }

  const saved = (await queryOne<CoupleAlbumRow>(
    c.env.DB,
    'SELECT * FROM couple_albums WHERE id = ? LIMIT 1',
    [existing.id],
  ))!;
  const [album] = await hydrateAlbumDtos(c.env.DB, auth.coupleId, [saved], true);

  await notifyPartnerAlbumsChanged(c.env, auth.coupleId, auth.id);
  return c.json({ album });
});

albumRoutes.delete('/albums/:id', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }
  await ensureAlbumsSchema(c.env.DB);

  const albumId = c.req.param('id')?.trim() || '';
  const existing = await requireAlbumForCouple(c.env.DB, albumId, auth.coupleId);

  // Never deletes rows from `checkins` — only removes album links and the album record.
  await execute(c.env.DB, 'DELETE FROM couple_album_items WHERE album_id = ?', [existing.id]);
  await execute(c.env.DB, 'DELETE FROM couple_albums WHERE id = ?', [existing.id]);

  await notifyPartnerAlbumsChanged(c.env, auth.coupleId, auth.id);
  return c.json({ deleted: true, id: existing.id });
});

albumRoutes.post('/albums/:id/items', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }
  await ensureAlbumsSchema(c.env.DB);

  const albumId = c.req.param('id')?.trim() || '';
  const existing = await requireAlbumForCouple(c.env.DB, albumId, auth.coupleId);

  const body = await c.req.json().catch(() => null);
  const parsed = addAlbumItemsSchema.safeParse(body);
  if (!parsed.success) {
    throw new AppError(
      parsed.error.issues[0]?.message || 'Danh sách ảnh thêm vào album không hợp lệ',
      400,
      'VALIDATION_ERROR',
    );
  }

  const uniqueCheckinIds = Array.from(new Set(parsed.data.checkinIds));
  await verifyCoupleCheckinIds(c.env.DB, auth.coupleId, uniqueCheckinIds);

  const nowIso = new Date().toISOString();
  let addedCount = 0;
  for (const checkinId of uniqueCheckinIds) {
    const res = await execute(
      c.env.DB,
      `INSERT OR IGNORE INTO couple_album_items (album_id, checkin_id, added_by, added_at)
       VALUES (?, ?, ?, ?)`,
      [existing.id, checkinId, auth.id, nowIso],
    );
    addedCount += res.meta?.changes ?? 0;
  }

  await execute(
    c.env.DB,
    'UPDATE couple_albums SET updated_at = ? WHERE id = ?',
    [nowIso, existing.id],
  );

  const updated = (await queryOne<CoupleAlbumRow>(
    c.env.DB,
    'SELECT * FROM couple_albums WHERE id = ? LIMIT 1',
    [existing.id],
  ))!;
  const [album] = await hydrateAlbumDtos(c.env.DB, auth.coupleId, [updated], true);

  await notifyPartnerAlbumsChanged(c.env, auth.coupleId, auth.id);
  return c.json({ album, addedCount });
});

albumRoutes.delete('/albums/:id/items/:checkinId', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }
  await ensureAlbumsSchema(c.env.DB);

  const albumId = c.req.param('id')?.trim() || '';
  const rawCheckinId = c.req.param('checkinId') ?? '';
  const parsedCheckinId = checkinIdParamSchema.safeParse(rawCheckinId);
  if (!parsedCheckinId.success) {
    throw new AppError('Mã ảnh không hợp lệ', 400, 'VALIDATION_ERROR');
  }
  const checkinId = parsedCheckinId.data;

  const existing = await requireAlbumForCouple(c.env.DB, albumId, auth.coupleId);

  const checkinOwner = await queryOne<{ couple_id: string }>(
    c.env.DB,
    'SELECT couple_id FROM checkins WHERE id = ? LIMIT 1',
    [checkinId],
  );
  if (checkinOwner && checkinOwner.couple_id !== auth.coupleId) {
    throw new AppError('Bạn không có quyền thao tác ảnh của cặp đôi khác', 403, 'FORBIDDEN');
  }

  // Never deletes the underlying check-in; only unlinks it from this album.
  const delRes = await execute(
    c.env.DB,
    'DELETE FROM couple_album_items WHERE album_id = ? AND checkin_id = ?',
    [existing.id, checkinId],
  );
  const removed = (delRes.meta?.changes ?? 0) > 0;
  const nowIso = new Date().toISOString();

  if (existing.cover_checkin_id === checkinId) {
    await execute(
      c.env.DB,
      'UPDATE couple_albums SET cover_checkin_id = NULL, updated_at = ? WHERE id = ?',
      [nowIso, existing.id],
    );
  } else if (removed) {
    await execute(
      c.env.DB,
      'UPDATE couple_albums SET updated_at = ? WHERE id = ?',
      [nowIso, existing.id],
    );
  }

  const updated = (await queryOne<CoupleAlbumRow>(
    c.env.DB,
    'SELECT * FROM couple_albums WHERE id = ? LIMIT 1',
    [existing.id],
  ))!;
  const [album] = await hydrateAlbumDtos(c.env.DB, auth.coupleId, [updated], true);

  if (removed) {
    await notifyPartnerAlbumsChanged(c.env, auth.coupleId, auth.id);
  }
  return c.json({ album, removed });
});

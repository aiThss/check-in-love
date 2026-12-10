import { Hono } from 'hono';
import { z } from 'zod';
import type { AppConfig, WorkerEnv } from '../config/env';
import { execute, findPartnerUser, queryAll, queryOne } from '../db/d1';
import { authenticate } from '../middleware/auth';
import { sendPushToUser } from '../services/push';
import { emitRealtimeEvent } from '../services/realtime';
import { getVNDateKey } from '../services/streak';
import type { HonoAppEnv } from '../types/hono';
import { runInBackground } from '../utils/background';
import { AppError } from '../utils/errors';
import { generateId } from '../utils/id';

export const countdownRoutes = new Hono<HonoAppEnv>();

const D1_IN_CHUNK_SIZE = 80;

export interface CountdownRow {
  id: string;
  couple_id: string;
  created_by: string;
  title: string;
  target_date: string;
  target_time: string | null;
  icon_emoji: string;
  vn_place_id: string | null;
  note: string | null;
  reminded_d1_at: string | null;
  reminded_d0_at: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface ChecklistItemRow {
  id: string;
  countdown_id: string;
  couple_id: string;
  title: string;
  done: number;
  done_by: string | null;
  done_at: string | null;
  sort_order: number;
  created_by: string;
  created_at: string;
}

export interface CountdownChecklistItemDto {
  id: string;
  countdownId: string;
  title: string;
  done: boolean;
  doneBy: string | null;
  doneAt: string | null;
  sortOrder: number;
  createdBy: string;
  createdAt: string;
}

export interface CountdownDto {
  id: string;
  coupleId: string;
  createdBy: string;
  title: string;
  targetDate: string;
  targetTime: string | null;
  iconEmoji: string;
  vnPlaceId: string | null;
  note: string | null;
  daysRemaining: number;
  isPast: boolean;
  checklist: CountdownChecklistItemDto[];
  doneCount: number;
  totalCount: number;
  createdAt: string;
  updatedAt: string;
}

const bootstrappedDbs = new WeakSet<D1Database>();

export async function ensureCountdownsSchema(db: D1Database): Promise<void> {
  if (bootstrappedDbs.has(db)) return;
  await execute(
    db,
    `CREATE TABLE IF NOT EXISTS couple_countdowns (
      id TEXT PRIMARY KEY,
      couple_id TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
      created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      target_date TEXT NOT NULL,
      target_time TEXT,
      icon_emoji TEXT NOT NULL DEFAULT '🗓️',
      vn_place_id TEXT,
      note TEXT,
      reminded_d1_at TEXT,
      reminded_d0_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    )`,
  );
  await execute(
    db,
    `CREATE INDEX IF NOT EXISTS idx_couple_countdowns_couple_date
     ON couple_countdowns(couple_id, target_date)`,
  );
  await execute(
    db,
    `CREATE TABLE IF NOT EXISTS countdown_checklist_items (
      id TEXT PRIMARY KEY,
      countdown_id TEXT NOT NULL REFERENCES couple_countdowns(id) ON DELETE CASCADE,
      couple_id TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      done INTEGER NOT NULL DEFAULT 0,
      done_by TEXT,
      done_at TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL
    )`,
  );
  await execute(
    db,
    `CREATE INDEX IF NOT EXISTS idx_countdown_checklist_countdown
     ON countdown_checklist_items(countdown_id, sort_order)`,
  );
  bootstrappedDbs.add(db);
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const HH_MM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function parseDateKeyToUtcDay(dateKey: string): number {
  const [y, m, d] = dateKey.split('-').map((part) => Number.parseInt(part, 10));
  return Math.floor(Date.UTC(y, (m || 1) - 1, d || 1) / 86_400_000);
}

export function computeVnDaysRemaining(targetDate: string, now: Date = new Date()): number {
  const todayKey = getVNDateKey(now);
  return parseDateKeyToUtcDay(targetDate) - parseDateKeyToUtcDay(todayKey);
}

function toChecklistDto(row: ChecklistItemRow): CountdownChecklistItemDto {
  return {
    id: row.id,
    countdownId: row.countdown_id,
    title: row.title,
    done: Boolean(row.done),
    doneBy: row.done_by,
    doneAt: row.done_at,
    sortOrder: row.sort_order,
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}

function toCountdownDto(row: CountdownRow, items: CountdownChecklistItemDto[], now: Date): CountdownDto {
  const daysRemaining = computeVnDaysRemaining(row.target_date, now);
  const doneCount = items.filter((item) => item.done).length;
  return {
    id: row.id,
    coupleId: row.couple_id,
    createdBy: row.created_by,
    title: row.title,
    targetDate: row.target_date,
    targetTime: row.target_time,
    iconEmoji: row.icon_emoji || '🗓️',
    vnPlaceId: row.vn_place_id,
    note: row.note,
    daysRemaining,
    isPast: daysRemaining < 0,
    checklist: items,
    doneCount,
    totalCount: items.length,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function fetchChecklistByCountdownIds(
  db: D1Database,
  coupleId: string,
  countdownIds: string[],
): Promise<Map<string, CountdownChecklistItemDto[]>> {
  const grouped = new Map<string, CountdownChecklistItemDto[]>();
  if (countdownIds.length === 0) return grouped;

  for (let i = 0; i < countdownIds.length; i += D1_IN_CHUNK_SIZE) {
    const chunk = countdownIds.slice(i, i + D1_IN_CHUNK_SIZE);
    const placeholders = chunk.map(() => '?').join(', ');
    const rows = await queryAll<ChecklistItemRow>(
      db,
      `SELECT * FROM countdown_checklist_items
       WHERE couple_id = ? AND countdown_id IN (${placeholders})
       ORDER BY sort_order ASC, created_at ASC`,
      [coupleId, ...chunk],
    );
    for (const row of rows) {
      const list = grouped.get(row.countdown_id) ?? [];
      list.push(toChecklistDto(row));
      grouped.set(row.countdown_id, list);
    }
  }
  return grouped;
}

function sortCountdowns(list: CountdownDto[]): CountdownDto[] {
  const upcoming = list
    .filter((c) => !c.isPast)
    .sort((a, b) => a.targetDate.localeCompare(b.targetDate) || (a.targetTime ?? '').localeCompare(b.targetTime ?? ''));
  const past = list
    .filter((c) => c.isPast)
    .sort((a, b) => b.targetDate.localeCompare(a.targetDate));
  return [...upcoming, ...past];
}

const createCountdownSchema = z.object({
  title: z.string().trim().min(1, 'Nhập tên sự kiện hẹn hò nhé').max(80, 'Tên sự kiện tối đa 80 ký tự'),
  targetDate: z.string().regex(ISO_DATE_RE, 'Ngày hẹn không hợp lệ (YYYY-MM-DD)'),
  targetTime: z.string().regex(HH_MM_RE, 'Giờ hẹn không hợp lệ (HH:MM)').nullable().optional(),
  iconEmoji: z.string().trim().min(1).max(16).optional(),
  vnPlaceId: z.string().trim().max(80).nullable().optional(),
  note: z.string().trim().max(240).nullable().optional(),
  checklist: z.array(z.string().trim().min(1).max(120)).max(30).optional(),
});

const updateCountdownSchema = z.object({
  title: z.string().trim().min(1).max(80).optional(),
  targetDate: z.string().regex(ISO_DATE_RE).optional(),
  targetTime: z.string().regex(HH_MM_RE).nullable().optional(),
  iconEmoji: z.string().trim().min(1).max(16).optional(),
  vnPlaceId: z.string().trim().max(80).nullable().optional(),
  note: z.string().trim().max(240).nullable().optional(),
});

const createChecklistSchema = z.object({
  title: z.string().trim().min(1, 'Nhập nội dung việc cần chuẩn bị').max(120, 'Tối đa 120 ký tự'),
});

const updateChecklistSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  done: z.boolean().optional(),
});

async function notifyPartnerCountdownUpdate(
  env: WorkerEnv,
  config: AppConfig,
  coupleId: string,
  actorId: string,
  actorName: string,
  countdownId: string,
  pushPayload?: { title: string; body: string },
): Promise<void> {
  const partner = await findPartnerUser(env.DB, coupleId, actorId);
  if (!partner) return;

  await emitRealtimeEvent(env, partner.id, {
    type: 'countdown.updated',
    countdownId,
    senderId: actorId,
    senderName: actorName,
    targetUrl: '/app/countdowns',
  });

  if (pushPayload) {
    await sendPushToUser(env, config, partner.id, {
      title: pushPayload.title,
      body: pushPayload.body,
      url: '/app/countdowns',
      targetUrl: '/app/countdowns',
      tag: `countdown-${countdownId}`,
      kind: 'reminder',
      actionType: 'reminder',
      type: 'countdown',
      senderName: actorName,
    });
  }
}

countdownRoutes.get('/countdowns', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }
  await ensureCountdownsSchema(c.env.DB);

  const rows = await queryAll<CountdownRow>(
    c.env.DB,
    `SELECT * FROM couple_countdowns
     WHERE couple_id = ? AND deleted_at IS NULL
     ORDER BY target_date ASC`,
    [auth.coupleId],
  );
  const checklistMap = await fetchChecklistByCountdownIds(
    c.env.DB,
    auth.coupleId,
    rows.map((r) => r.id),
  );
  const now = new Date();
  const countdowns = sortCountdowns(
    rows.map((row) => toCountdownDto(row, checklistMap.get(row.id) ?? [], now)),
  );
  const nextUpcoming = countdowns.find((item) => !item.isPast) ?? null;

  return c.json({ countdowns, nextUpcoming });
});

countdownRoutes.post('/countdowns', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }
  await ensureCountdownsSchema(c.env.DB);

  const rawBody = await c.req.json().catch(() => null);
  const parsed = createCountdownSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new AppError(parsed.error.issues[0]?.message || 'Dữ liệu đếm ngược không hợp lệ', 400, 'VALIDATION_ERROR');
  }

  const nowIso = new Date().toISOString();
  const id = generateId();
  const data = parsed.data;
  const emoji = data.iconEmoji || '🗓️';

  await execute(
    c.env.DB,
    `INSERT INTO couple_countdowns (
      id, couple_id, created_by, title, target_date, target_time,
      icon_emoji, vn_place_id, note, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      auth.coupleId,
      auth.id,
      data.title,
      data.targetDate,
      data.targetTime ?? null,
      emoji,
      data.vnPlaceId ?? null,
      data.note ?? null,
      nowIso,
      nowIso,
    ],
  );

  const checklistDtos: CountdownChecklistItemDto[] = [];
  if (data.checklist && data.checklist.length > 0) {
    for (let idx = 0; idx < data.checklist.length; idx += 1) {
      const itemId = generateId();
      const itemTitle = data.checklist[idx]!;
      await execute(
        c.env.DB,
        `INSERT INTO countdown_checklist_items (
          id, countdown_id, couple_id, title, done, sort_order, created_by, created_at
        ) VALUES (?, ?, ?, ?, 0, ?, ?, ?)`,
        [itemId, id, auth.coupleId, itemTitle, idx, auth.id, nowIso],
      );
      checklistDtos.push({
        id: itemId,
        countdownId: id,
        title: itemTitle,
        done: false,
        doneBy: null,
        doneAt: null,
        sortOrder: idx,
        createdBy: auth.id,
        createdAt: nowIso,
      });
    }
  }

  const row: CountdownRow = {
    id,
    couple_id: auth.coupleId,
    created_by: auth.id,
    title: data.title,
    target_date: data.targetDate,
    target_time: data.targetTime ?? null,
    icon_emoji: emoji,
    vn_place_id: data.vnPlaceId ?? null,
    note: data.note ?? null,
    reminded_d1_at: null,
    reminded_d0_at: null,
    created_at: nowIso,
    updated_at: nowIso,
    deleted_at: null,
  };
  const dto = toCountdownDto(row, checklistDtos, new Date());

  const actorName = auth.displayName || 'Người ấy';
  const dayCopy = dto.daysRemaining > 0
    ? `còn ${dto.daysRemaining} ngày nữa`
    : dto.daysRemaining === 0
      ? 'diễn ra hôm nay'
      : `vào ${dto.targetDate}`;

  runInBackground(
    c,
    notifyPartnerCountdownUpdate(c.env, c.get('config'), auth.coupleId, auth.id, actorName, id, {
      title: `${emoji} Đếm ngược mới từ ${actorName}`,
      body: `"${data.title}" (${dayCopy}) — vào xem checklist chuẩn bị nhé!`,
    }),
  );

  return c.json({ countdown: dto }, 201);
});

countdownRoutes.patch('/countdowns/:id', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  await ensureCountdownsSchema(c.env.DB);

  const id = c.req.param('id');
  const existing = await queryOne<CountdownRow>(
    c.env.DB,
    'SELECT * FROM couple_countdowns WHERE id = ? AND couple_id = ? AND deleted_at IS NULL LIMIT 1',
    [id, auth.coupleId],
  );
  if (!existing) throw new AppError('Không tìm thấy sự kiện đếm ngược', 404, 'NOT_FOUND');

  const rawBody = await c.req.json().catch(() => null);
  const parsed = updateCountdownSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new AppError(parsed.error.issues[0]?.message || 'Dữ liệu cập nhật không hợp lệ', 400, 'VALIDATION_ERROR');
  }

  const data = parsed.data;
  const nextTitle = data.title ?? existing.title;
  const nextDate = data.targetDate ?? existing.target_date;
  const dateChanged = nextDate !== existing.target_date;
  const nextTime = data.targetTime !== undefined ? data.targetTime : existing.target_time;
  const nextEmoji = data.iconEmoji ?? existing.icon_emoji;
  const nextVnPlace = data.vnPlaceId !== undefined ? data.vnPlaceId : existing.vn_place_id;
  const nextNote = data.note !== undefined ? data.note : existing.note;
  const nowIso = new Date().toISOString();

  await execute(
    c.env.DB,
    `UPDATE couple_countdowns
     SET title = ?, target_date = ?, target_time = ?, icon_emoji = ?,
         vn_place_id = ?, note = ?,
         reminded_d1_at = CASE WHEN ? = 1 THEN NULL ELSE reminded_d1_at END,
         reminded_d0_at = CASE WHEN ? = 1 THEN NULL ELSE reminded_d0_at END,
         updated_at = ?
     WHERE id = ? AND couple_id = ?`,
    [
      nextTitle,
      nextDate,
      nextTime,
      nextEmoji,
      nextVnPlace,
      nextNote,
      dateChanged ? 1 : 0,
      dateChanged ? 1 : 0,
      nowIso,
      id,
      auth.coupleId,
    ],
  );

  const checklistMap = await fetchChecklistByCountdownIds(c.env.DB, auth.coupleId, [id]);
  const updated: CountdownRow = {
    ...existing,
    title: nextTitle,
    target_date: nextDate,
    target_time: nextTime,
    icon_emoji: nextEmoji,
    vn_place_id: nextVnPlace,
    note: nextNote,
    updated_at: nowIso,
  };

  runInBackground(
    c,
    notifyPartnerCountdownUpdate(c.env, c.get('config'), auth.coupleId, auth.id, auth.displayName || 'Người ấy', id),
  );

  return c.json({ countdown: toCountdownDto(updated, checklistMap.get(id) ?? [], new Date()) });
});

countdownRoutes.delete('/countdowns/:id', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  await ensureCountdownsSchema(c.env.DB);

  const id = c.req.param('id');
  const existing = await queryOne<CountdownRow>(
    c.env.DB,
    'SELECT id FROM couple_countdowns WHERE id = ? AND couple_id = ? AND deleted_at IS NULL LIMIT 1',
    [id, auth.coupleId],
  );
  if (!existing) throw new AppError('Không tìm thấy sự kiện đếm ngược', 404, 'NOT_FOUND');

  const nowIso = new Date().toISOString();
  await execute(
    c.env.DB,
    'UPDATE couple_countdowns SET deleted_at = ?, updated_at = ? WHERE id = ? AND couple_id = ?',
    [nowIso, nowIso, id, auth.coupleId],
  );

  runInBackground(
    c,
    notifyPartnerCountdownUpdate(c.env, c.get('config'), auth.coupleId, auth.id, auth.displayName || 'Người ấy', id),
  );

  return c.json({ ok: true });
});

countdownRoutes.post('/countdowns/:id/checklist', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  await ensureCountdownsSchema(c.env.DB);

  const countdownId = c.req.param('id');
  const parent = await queryOne<CountdownRow>(
    c.env.DB,
    'SELECT id FROM couple_countdowns WHERE id = ? AND couple_id = ? AND deleted_at IS NULL LIMIT 1',
    [countdownId, auth.coupleId],
  );
  if (!parent) throw new AppError('Không tìm thấy sự kiện đếm ngược', 404, 'NOT_FOUND');

  const rawBody = await c.req.json().catch(() => null);
  const parsed = createChecklistSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new AppError(parsed.error.issues[0]?.message || 'Nội dung checklist không hợp lệ', 400, 'VALIDATION_ERROR');
  }

  const countRow = await queryOne<{ cnt: number; max_order: number | null }>(
    c.env.DB,
    'SELECT COUNT(*) as cnt, MAX(sort_order) as max_order FROM countdown_checklist_items WHERE countdown_id = ? AND couple_id = ?',
    [countdownId, auth.coupleId],
  );
  if ((countRow?.cnt ?? 0) >= 50) {
    throw new AppError('Mỗi sự kiện chỉ hỗ trợ tối đa 50 mục checklist', 400, 'CHECKLIST_LIMIT');
  }

  const id = generateId();
  const nowIso = new Date().toISOString();
  const sortOrder = (countRow?.max_order ?? -1) + 1;

  await execute(
    c.env.DB,
    `INSERT INTO countdown_checklist_items (
      id, countdown_id, couple_id, title, done, sort_order, created_by, created_at
    ) VALUES (?, ?, ?, ?, 0, ?, ?, ?)`,
    [id, countdownId, auth.coupleId, parsed.data.title, sortOrder, auth.id, nowIso],
  );

  runInBackground(
    c,
    notifyPartnerCountdownUpdate(c.env, c.get('config'), auth.coupleId, auth.id, auth.displayName || 'Người ấy', countdownId),
  );

  return c.json(
    {
      item: {
        id,
        countdownId,
        title: parsed.data.title,
        done: false,
        doneBy: null,
        doneAt: null,
        sortOrder,
        createdBy: auth.id,
        createdAt: nowIso,
      },
    },
    201,
  );
});

countdownRoutes.patch('/countdowns/:id/checklist/:itemId', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  await ensureCountdownsSchema(c.env.DB);

  const countdownId = c.req.param('id');
  const itemId = c.req.param('itemId');

  const existing = await queryOne<ChecklistItemRow>(
    c.env.DB,
    'SELECT * FROM countdown_checklist_items WHERE id = ? AND countdown_id = ? AND couple_id = ? LIMIT 1',
    [itemId, countdownId, auth.coupleId],
  );
  if (!existing) throw new AppError('Không tìm thấy mục checklist', 404, 'NOT_FOUND');

  const rawBody = await c.req.json().catch(() => null);
  const parsed = updateChecklistSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new AppError(parsed.error.issues[0]?.message || 'Dữ liệu không hợp lệ', 400, 'VALIDATION_ERROR');
  }

  const nextTitle = parsed.data.title ?? existing.title;
  const nextDone = parsed.data.done !== undefined ? parsed.data.done : Boolean(existing.done);
  const nowIso = new Date().toISOString();
  const nextDoneBy = nextDone ? (existing.done ? existing.done_by : auth.id) : null;
  const nextDoneAt = nextDone ? (existing.done ? existing.done_at : nowIso) : null;

  await execute(
    c.env.DB,
    `UPDATE countdown_checklist_items
     SET title = ?, done = ?, done_by = ?, done_at = ?
     WHERE id = ? AND countdown_id = ? AND couple_id = ?`,
    [nextTitle, nextDone ? 1 : 0, nextDoneBy, nextDoneAt, itemId, countdownId, auth.coupleId],
  );

  // If transitioning to done, check if entire checklist is now 100% complete
  let celebratePush: { title: string; body: string } | undefined;
  if (!existing.done && nextDone) {
    const [stats, countdown] = await Promise.all([
      queryOne<{ total: number; done: number }>(
        c.env.DB,
        'SELECT COUNT(*) as total, SUM(CASE WHEN done = 1 THEN 1 ELSE 0 END) as done FROM countdown_checklist_items WHERE countdown_id = ? AND couple_id = ?',
        [countdownId, auth.coupleId],
      ),
      queryOne<CountdownRow>(
        c.env.DB,
        'SELECT title, icon_emoji FROM couple_countdowns WHERE id = ? AND couple_id = ? LIMIT 1',
        [countdownId, auth.coupleId],
      ),
    ]);
    if (stats && stats.total > 0 && stats.done === stats.total && countdown) {
      celebratePush = {
        title: `${countdown.icon_emoji} Sẵn sàng cho "${countdown.title}"!`,
        body: `${auth.displayName || 'Người ấy'} vừa tick xong mục cuối cùng (${stats.total}/${stats.total}) 🎉`,
      };
    }
  }

  runInBackground(
    c,
    notifyPartnerCountdownUpdate(
      c.env,
      c.get('config'),
      auth.coupleId,
      auth.id,
      auth.displayName || 'Người ấy',
      countdownId,
      celebratePush,
    ),
  );

  return c.json({
    item: {
      id: existing.id,
      countdownId: existing.countdown_id,
      title: nextTitle,
      done: nextDone,
      doneBy: nextDoneBy,
      doneAt: nextDoneAt,
      sortOrder: existing.sort_order,
      createdBy: existing.created_by,
      createdAt: existing.created_at,
    },
  });
});

countdownRoutes.delete('/countdowns/:id/checklist/:itemId', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  await ensureCountdownsSchema(c.env.DB);

  const countdownId = c.req.param('id');
  const itemId = c.req.param('itemId');
  const existing = await queryOne<{ id: string }>(
    c.env.DB,
    'SELECT id FROM countdown_checklist_items WHERE id = ? AND countdown_id = ? AND couple_id = ? LIMIT 1',
    [itemId, countdownId, auth.coupleId],
  );
  if (!existing) throw new AppError('Không tìm thấy mục checklist', 404, 'NOT_FOUND');

  await execute(
    c.env.DB,
    'DELETE FROM countdown_checklist_items WHERE id = ? AND countdown_id = ? AND couple_id = ?',
    [itemId, countdownId, auth.coupleId],
  );

  runInBackground(
    c,
    notifyPartnerCountdownUpdate(c.env, c.get('config'), auth.coupleId, auth.id, auth.displayName || 'Người ấy', countdownId),
  );

  return c.json({ ok: true });
});

/**
 * Daily 08:00 VN cron job: sends 1-day-before (D-1) and morning-of (D-0)
 * reminders to both partners for upcoming countdown events without duplicates.
 */
export async function runCountdownReminders(
  env: WorkerEnv,
  config: AppConfig,
  now: Date,
): Promise<{ sentD1: number; sentD0: number }> {
  await ensureCountdownsSchema(env.DB);
  const todayKey = getVNDateKey(now);
  const tomorrowKey = getVNDateKey(new Date(now.getTime() + 24 * 60 * 60 * 1000));
  const nowIso = now.toISOString();

  const dueRows = await queryAll<CountdownRow>(
    env.DB,
    `SELECT * FROM couple_countdowns
     WHERE deleted_at IS NULL
       AND (
         (target_date = ? AND reminded_d1_at IS NULL)
         OR (target_date = ? AND reminded_d0_at IS NULL)
       )`,
    [tomorrowKey, todayKey],
  );

  let sentD1 = 0;
  let sentD0 = 0;

  for (const row of dueRows) {
    const isToday = row.target_date === todayKey;
    const members = await queryAll<{ id: string }>(
      env.DB,
      `SELECT id FROM users WHERE couple_id = ? AND status = 'active'`,
      [row.couple_id],
    );
    if (members.length === 0) continue;

    const checklistStats = await queryOne<{ total: number; done: number }>(
      env.DB,
      `SELECT COUNT(*) as total, SUM(CASE WHEN done = 1 THEN 1 ELSE 0 END) as done
       FROM countdown_checklist_items WHERE countdown_id = ? AND couple_id = ?`,
      [row.id, row.couple_id],
    );
    const total = checklistStats?.total ?? 0;
    const done = checklistStats?.done ?? 0;
    const remaining = Math.max(0, total - done);

    const emoji = row.icon_emoji || '🗓️';
    const title = isToday
      ? `${emoji} Hôm nay là "${row.title}" rồi!`
      : `${emoji} Ngày mai là "${row.title}"!`;
    const body = isToday
      ? row.target_time
        ? `Hẹn lúc ${row.target_time} — chúc hai đứa một ngày thật trọn vẹn 💕`
        : 'Chúc hai đứa một ngày hẹn hò thật trọn vẹn 💕'
      : remaining > 0
        ? `Còn 1 ngày nữa (còn ${remaining}/${total} mục checklist cần chuẩn bị).`
        : 'Còn 1 ngày nữa thôi, mọi thứ đã sẵn sàng rồi nè 💕';

    for (const member of members) {
      await sendPushToUser(env, config, member.id, {
        title,
        body,
        url: '/app/countdowns',
        targetUrl: '/app/countdowns',
        tag: `countdown-${isToday ? 'd0' : 'd1'}-${row.id}`,
        kind: 'reminder',
        actionType: 'reminder',
        type: 'countdown',
        senderName: 'Check IN Love',
      });
    }

    if (isToday) {
      await execute(
        env.DB,
        'UPDATE couple_countdowns SET reminded_d0_at = ? WHERE id = ?',
        [nowIso, row.id],
      );
      sentD0 += 1;
    } else {
      await execute(
        env.DB,
        'UPDATE couple_countdowns SET reminded_d1_at = ? WHERE id = ?',
        [nowIso, row.id],
      );
      sentD1 += 1;
    }
  }

  return { sentD1, sentD0 };
}

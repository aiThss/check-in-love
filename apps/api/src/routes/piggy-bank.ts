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
import { normalizeMomoShareUrl } from '../utils/momo-link';

export const piggyBankRoutes = new Hono<HonoAppEnv>();

const D1_IN_CHUNK_SIZE = 80;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

interface PiggyJarRow {
  id: string;
  couple_id: string;
  created_by: string;
  title: string;
  emoji: string;
  target_amount: number;
  countdown_id: string | null;
  note: string | null;
  momo_url?: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface PiggyContributionRow {
  id: string;
  jar_id: string;
  couple_id: string;
  user_id: string;
  amount: number;
  note: string | null;
  source?: string | null;
  created_at: string;
}

interface PiggyExpenseRow {
  id: string;
  couple_id: string;
  paid_by: string;
  title: string;
  venue_id: string | null;
  venue_name: string | null;
  amount: number;
  mode: string;
  expense_date: string;
  note: string | null;
  created_by: string;
  created_at: string;
  deleted_at: string | null;
}

export interface PiggyContributionDto {
  id: string;
  jarId: string;
  userId: string;
  contributorRole: 'me' | 'partner';
  contributorName: string;
  amount: number;
  note: string | null;
  source: 'manual' | 'momo';
  createdAt: string;
}

export interface PiggyJarDto {
  id: string;
  coupleId: string;
  createdBy: string;
  title: string;
  emoji: string;
  targetAmount: number;
  countdownId: string | null;
  note: string | null;
  momoUrl: string | null;
  mySaved: number;
  partnerSaved: number;
  totalSaved: number;
  percent: number;
  isCompleted: boolean;
  lastContribution: PiggyContributionDto | null;
  recentContributions: PiggyContributionDto[];
  createdAt: string;
  updatedAt: string;
}

export interface PiggyExpenseDto {
  id: string;
  coupleId: string;
  paidBy: string;
  payerRole: 'me' | 'partner';
  payerName: string;
  title: string;
  venueId: string | null;
  venueName: string | null;
  amount: number;
  mode: 'treat' | 'split';
  expenseDate: string;
  note: string | null;
  createdBy: string;
  createdAt: string;
}

export interface PiggyBankSummaryDto {
  totalSaved: number;
  myTotalSaved: number;
  partnerTotalSaved: number;
  jarCount: number;
  completedJarCount: number;
  myTreatCount: number;
  partnerTreatCount: number;
  /** Positive = current user fronted more on split expenses; negative = partner fronted more. */
  splitBalanceForMe: number;
  expenseCount: number;
}

const bootstrappedDbs = new WeakSet<D1Database>();

export async function ensurePiggyBankSchema(db: D1Database): Promise<void> {
  if (bootstrappedDbs.has(db)) return;
  await execute(
    db,
    `CREATE TABLE IF NOT EXISTS piggy_jars (
      id TEXT PRIMARY KEY,
      couple_id TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
      created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      emoji TEXT NOT NULL DEFAULT '🐷',
      target_amount INTEGER NOT NULL,
      countdown_id TEXT,
      note TEXT,
      momo_url TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    )`,
  );
  await execute(
    db,
    `CREATE INDEX IF NOT EXISTS idx_piggy_jars_couple
     ON piggy_jars(couple_id, updated_at DESC)`,
  );
  await execute(
    db,
    `CREATE TABLE IF NOT EXISTS piggy_contributions (
      id TEXT PRIMARY KEY,
      jar_id TEXT NOT NULL REFERENCES piggy_jars(id) ON DELETE CASCADE,
      couple_id TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL,
      amount INTEGER NOT NULL,
      note TEXT,
      source TEXT NOT NULL DEFAULT 'manual',
      created_at TEXT NOT NULL
    )`,
  );
  await execute(
    db,
    `CREATE INDEX IF NOT EXISTS idx_piggy_contributions_jar
     ON piggy_contributions(jar_id, created_at DESC)`,
  );
  await execute(
    db,
    `CREATE TABLE IF NOT EXISTS piggy_expenses (
      id TEXT PRIMARY KEY,
      couple_id TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
      paid_by TEXT NOT NULL,
      title TEXT NOT NULL,
      venue_id TEXT,
      venue_name TEXT,
      amount INTEGER NOT NULL,
      mode TEXT NOT NULL DEFAULT 'treat',
      expense_date TEXT NOT NULL,
      note TEXT,
      created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      deleted_at TEXT
    )`,
  );
  await execute(
    db,
    `CREATE INDEX IF NOT EXISTS idx_piggy_expenses_couple_date
     ON piggy_expenses(couple_id, created_at DESC)`,
  );

  // Backfill new columns on existing databases before migration 0010 is applied.
  const jarCols = await queryAll<{ name: string }>(db, `PRAGMA table_info(piggy_jars)`);
  if (!jarCols.some((col) => col.name === 'momo_url')) {
    await execute(db, `ALTER TABLE piggy_jars ADD COLUMN momo_url TEXT`);
  }
  const contribCols = await queryAll<{ name: string }>(db, `PRAGMA table_info(piggy_contributions)`);
  if (!contribCols.some((col) => col.name === 'source')) {
    await execute(db, `ALTER TABLE piggy_contributions ADD COLUMN source TEXT NOT NULL DEFAULT 'manual'`);
  }

  bootstrappedDbs.add(db);
}

const createJarSchema = z.object({
  title: z.string().trim().min(1, 'Nhập tên mục tiêu ống heo nhé').max(80, 'Tên mục tiêu tối đa 80 ký tự'),
  emoji: z.string().trim().min(1).max(16).optional(),
  targetAmount: z.coerce
    .number()
    .int('Số tiền mục tiêu phải là số nguyên')
    .min(10_000, 'Mục tiêu tối thiểu 10.000 ₫')
    .max(2_000_000_000, 'Số tiền mục tiêu quá lớn'),
  countdownId: z.string().trim().max(80).nullable().optional(),
  note: z.string().trim().max(200).nullable().optional(),
  momoUrl: z.string().trim().max(1000).nullable().optional(),
});

const updateJarSchema = z.object({
  title: z.string().trim().min(1, 'Nhập tên mục tiêu ống heo nhé').max(80, 'Tên mục tiêu tối đa 80 ký tự').optional(),
  emoji: z.string().trim().min(1).max(16).optional(),
  targetAmount: z.coerce
    .number()
    .int('Số tiền mục tiêu phải là số nguyên')
    .min(10_000, 'Mục tiêu tối thiểu 10.000 ₫')
    .max(2_000_000_000, 'Số tiền mục tiêu quá lớn')
    .optional(),
  note: z.string().trim().max(200).nullable().optional(),
  momoUrl: z.string().trim().max(1000).nullable().optional(),
});

const createContributionSchema = z.object({
  amount: z.coerce
    .number()
    .int('Số tiền bỏ ống phải là số nguyên')
    .min(1_000, 'Số tiền bỏ ống tối thiểu 1.000 ₫')
    .max(500_000_000, 'Số tiền bỏ ống quá lớn'),
  contributor: z.enum(['me', 'partner']).optional(),
  note: z.string().trim().max(140).nullable().optional(),
  source: z.enum(['manual', 'momo']).default('manual'),
});

const createExpenseSchema = z.object({
  title: z.string().trim().min(1, 'Nhập tên món hoặc buổi hẹn nhé').max(100, 'Tối đa 100 ký tự'),
  amount: z.coerce
    .number()
    .int('Số tiền phải là số nguyên')
    .min(1_000, 'Số tiền tối thiểu 1.000 ₫')
    .max(500_000_000, 'Số tiền quá lớn'),
  mode: z.enum(['treat', 'split']).default('treat'),
  payer: z.enum(['me', 'partner']).optional(),
  venueId: z.string().trim().max(80).nullable().optional(),
  venueName: z.string().trim().max(80).nullable().optional(),
  expenseDate: z.string().regex(ISO_DATE_RE, 'Ngày chi không hợp lệ').optional(),
  note: z.string().trim().max(180).nullable().optional(),
});

function formatVndSimple(amount: number): string {
  return `${Math.round(amount).toLocaleString('vi-VN')} ₫`;
}

async function resolveMemberNames(
  db: D1Database,
  coupleId: string,
  myId: string,
  fallbackMyName: string,
): Promise<{ myName: string; partnerId: string | null; partnerName: string }> {
  const members = await queryAll<{ id: string; display_name: string | null; partner_name: string | null }>(
    db,
    `SELECT id, display_name, partner_name FROM users WHERE couple_id = ?`,
    [coupleId],
  );
  const me = members.find((m) => m.id === myId);
  const partner = members.find((m) => m.id !== myId);
  return {
    myName: (me?.display_name || fallbackMyName || 'Bạn').trim(),
    partnerId: partner?.id ?? null,
    partnerName: (partner?.display_name || me?.partner_name || 'Người ấy').trim(),
  };
}

async function fetchContributionsByJarIds(
  db: D1Database,
  coupleId: string,
  jarIds: string[],
): Promise<Map<string, PiggyContributionRow[]>> {
  const grouped = new Map<string, PiggyContributionRow[]>();
  if (jarIds.length === 0) return grouped;

  for (let i = 0; i < jarIds.length; i += D1_IN_CHUNK_SIZE) {
    const chunk = jarIds.slice(i, i + D1_IN_CHUNK_SIZE);
    const placeholders = chunk.map(() => '?').join(', ');
    const rows = await queryAll<PiggyContributionRow>(
      db,
      `SELECT * FROM piggy_contributions
       WHERE couple_id = ? AND jar_id IN (${placeholders})
       ORDER BY created_at DESC`,
      [coupleId, ...chunk],
    );
    for (const row of rows) {
      const list = grouped.get(row.jar_id) ?? [];
      list.push(row);
      grouped.set(row.jar_id, list);
    }
  }
  return grouped;
}

function buildJarDto(
  row: PiggyJarRow,
  contributions: PiggyContributionRow[],
  myId: string,
  myName: string,
  partnerName: string,
): PiggyJarDto {
  let mySaved = 0;
  let partnerSaved = 0;
  const dtos: PiggyContributionDto[] = contributions.map((item) => {
    const isMe = item.user_id === myId;
    if (isMe) mySaved += item.amount;
    else partnerSaved += item.amount;
    return {
      id: item.id,
      jarId: item.jar_id,
      userId: item.user_id,
      contributorRole: isMe ? 'me' : 'partner',
      contributorName: isMe ? myName : partnerName,
      amount: item.amount,
      note: item.note,
      source: item.source === 'momo' ? 'momo' : 'manual',
      createdAt: item.created_at,
    };
  });

  const totalSaved = mySaved + partnerSaved;
  const percent = row.target_amount > 0 ? Math.min(100, Math.round((totalSaved / row.target_amount) * 100)) : 0;

  return {
    id: row.id,
    coupleId: row.couple_id,
    createdBy: row.created_by,
    title: row.title,
    emoji: row.emoji || '🐷',
    targetAmount: row.target_amount,
    countdownId: row.countdown_id,
    note: row.note,
    momoUrl: row.momo_url ?? null,
    mySaved,
    partnerSaved,
    totalSaved,
    percent,
    isCompleted: totalSaved >= row.target_amount,
    lastContribution: dtos[0] ?? null,
    recentContributions: dtos.slice(0, 8),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function notifyPartnerPiggyUpdate(
  env: WorkerEnv,
  config: AppConfig,
  coupleId: string,
  actorId: string,
  actorName: string,
  pushPayload?: { title: string; body: string },
): Promise<void> {
  const partner = await findPartnerUser(env.DB, coupleId, actorId);
  if (!partner) return;

  await emitRealtimeEvent(env, partner.id, {
    type: 'piggy.updated',
    senderId: actorId,
    senderName: actorName,
    targetUrl: '/app/piggy-bank',
  });

  if (pushPayload) {
    await sendPushToUser(env, config, partner.id, {
      title: pushPayload.title,
      body: pushPayload.body,
      url: '/app/piggy-bank',
      targetUrl: '/app/piggy-bank',
      tag: `piggy-${coupleId}`,
      kind: 'reminder',
      actionType: 'reminder',
      type: 'piggy',
      senderName: actorName,
    });
  }
}

piggyBankRoutes.get('/piggy-bank', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }
  await ensurePiggyBankSchema(c.env.DB);

  const [members, jarRows, expenseRows] = await Promise.all([
    resolveMemberNames(c.env.DB, auth.coupleId, auth.id, auth.displayName || 'Bạn'),
    queryAll<PiggyJarRow>(
      c.env.DB,
      `SELECT * FROM piggy_jars
       WHERE couple_id = ? AND deleted_at IS NULL
       ORDER BY updated_at DESC`,
      [auth.coupleId],
    ),
    queryAll<PiggyExpenseRow>(
      c.env.DB,
      `SELECT * FROM piggy_expenses
       WHERE couple_id = ? AND deleted_at IS NULL
       ORDER BY created_at DESC
       LIMIT 60`,
      [auth.coupleId],
    ),
  ]);

  const contribMap = await fetchContributionsByJarIds(
    c.env.DB,
    auth.coupleId,
    jarRows.map((j) => j.id),
  );

  const jars = jarRows
    .map((row) => buildJarDto(row, contribMap.get(row.id) ?? [], auth.id, members.myName, members.partnerName))
    .sort((a, b) => Number(a.isCompleted) - Number(b.isCompleted) || b.updatedAt.localeCompare(a.updatedAt));

  let myTreatCount = 0;
  let partnerTreatCount = 0;
  let splitBalanceForMe = 0;

  const expenses: PiggyExpenseDto[] = expenseRows.map((row) => {
    const isMe = row.paid_by === auth.id;
    const mode: 'treat' | 'split' = row.mode === 'split' ? 'split' : 'treat';
    if (mode === 'treat') {
      if (isMe) myTreatCount += 1;
      else partnerTreatCount += 1;
    } else {
      splitBalanceForMe += isMe ? row.amount / 2 : -row.amount / 2;
    }
    return {
      id: row.id,
      coupleId: row.couple_id,
      paidBy: row.paid_by,
      payerRole: isMe ? 'me' : 'partner',
      payerName: isMe ? members.myName : members.partnerName,
      title: row.title,
      venueId: row.venue_id,
      venueName: row.venue_name,
      amount: row.amount,
      mode,
      expenseDate: row.expense_date,
      note: row.note,
      createdBy: row.created_by,
      createdAt: row.created_at,
    };
  });

  const myTotalSaved = jars.reduce((sum, j) => sum + j.mySaved, 0);
  const partnerTotalSaved = jars.reduce((sum, j) => sum + j.partnerSaved, 0);
  const summary: PiggyBankSummaryDto = {
    totalSaved: myTotalSaved + partnerTotalSaved,
    myTotalSaved,
    partnerTotalSaved,
    jarCount: jars.length,
    completedJarCount: jars.filter((j) => j.isCompleted).length,
    myTreatCount,
    partnerTreatCount,
    splitBalanceForMe: Math.round(splitBalanceForMe),
    expenseCount: expenses.length,
  };

  return c.json({ jars, expenses, summary });
});

piggyBankRoutes.post('/piggy-bank/jars', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }
  await ensurePiggyBankSchema(c.env.DB);

  const rawBody = await c.req.json().catch(() => ({}));
  const parsed = createJarSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new AppError(parsed.error.issues[0]?.message || 'Dữ liệu ống heo không hợp lệ', 400, 'VALIDATION_ERROR');
  }

  const now = new Date().toISOString();
  const id = generateId();
  const emoji = parsed.data.emoji || '🐷';
  const countdownId = parsed.data.countdownId?.trim() || null;
  const note = parsed.data.note?.trim() || null;
  const momoResult = normalizeMomoShareUrl(parsed.data.momoUrl);
  if (momoResult.error) {
    throw new AppError(momoResult.error, 400, 'VALIDATION_ERROR');
  }
  const momoUrl = momoResult.url;

  await execute(
    c.env.DB,
    `INSERT INTO piggy_jars
      (id, couple_id, created_by, title, emoji, target_amount, countdown_id, note, momo_url, created_at, updated_at, deleted_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
    [
      id,
      auth.coupleId,
      auth.id,
      parsed.data.title,
      emoji,
      parsed.data.targetAmount,
      countdownId,
      note,
      momoUrl,
      now,
      now,
    ],
  );

  const members = await resolveMemberNames(c.env.DB, auth.coupleId, auth.id, auth.displayName || 'Bạn');
  const row: PiggyJarRow = {
    id,
    couple_id: auth.coupleId,
    created_by: auth.id,
    title: parsed.data.title,
    emoji,
    target_amount: parsed.data.targetAmount,
    countdown_id: countdownId,
    note,
    momo_url: momoUrl,
    created_at: now,
    updated_at: now,
    deleted_at: null,
  };
  const jar = buildJarDto(row, [], auth.id, members.myName, members.partnerName);

  const config = c.get('config');
  void runInBackground(
    c,
    notifyPartnerPiggyUpdate(c.env, config, auth.coupleId!, auth.id, members.myName, {
      title: `${emoji} ${members.myName} vừa tạo ống heo mới`,
      body: `"${jar.title}" · mục tiêu ${formatVndSimple(jar.targetAmount)}${momoUrl ? ' · 💜 Đã gắn Quỹ MoMo' : ''}`,
    }),
  );

  return c.json({ jar }, 201);
});

piggyBankRoutes.patch('/piggy-bank/jars/:id', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }
  await ensurePiggyBankSchema(c.env.DB);

  const jarId = c.req.param('id');
  const existing = await queryOne<PiggyJarRow>(
    c.env.DB,
    `SELECT * FROM piggy_jars WHERE id = ? AND couple_id = ? AND deleted_at IS NULL`,
    [jarId, auth.coupleId],
  );
  if (!existing) {
    throw new AppError('Không tìm thấy ống heo này', 404, 'NOT_FOUND');
  }

  const rawBody = await c.req.json().catch(() => ({}));
  const parsed = updateJarSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new AppError(parsed.error.issues[0]?.message || 'Dữ liệu ống heo không hợp lệ', 400, 'VALIDATION_ERROR');
  }

  let nextMomoUrl: string | null = existing.momo_url ?? null;
  if (parsed.data.momoUrl !== undefined) {
    const momoResult = normalizeMomoShareUrl(parsed.data.momoUrl);
    if (momoResult.error) {
      throw new AppError(momoResult.error, 400, 'VALIDATION_ERROR');
    }
    nextMomoUrl = momoResult.url;
  }

  const nextTitle = parsed.data.title ?? existing.title;
  const nextEmoji = parsed.data.emoji ?? existing.emoji;
  const nextTarget = parsed.data.targetAmount ?? existing.target_amount;
  const nextNote = parsed.data.note !== undefined ? parsed.data.note?.trim() || null : existing.note;
  const now = new Date().toISOString();
  const newlyAttachedMomo = Boolean(!existing.momo_url && nextMomoUrl);

  await execute(
    c.env.DB,
    `UPDATE piggy_jars
     SET title = ?, emoji = ?, target_amount = ?, note = ?, momo_url = ?, updated_at = ?
     WHERE id = ? AND couple_id = ?`,
    [nextTitle, nextEmoji, nextTarget, nextNote, nextMomoUrl, now, jarId, auth.coupleId],
  );

  const [members, rows] = await Promise.all([
    resolveMemberNames(c.env.DB, auth.coupleId, auth.id, auth.displayName || 'Bạn'),
    queryAll<PiggyContributionRow>(
      c.env.DB,
      `SELECT * FROM piggy_contributions WHERE jar_id = ? AND couple_id = ? ORDER BY created_at DESC`,
      [jarId, auth.coupleId],
    ),
  ]);

  const updatedRow: PiggyJarRow = {
    ...existing,
    title: nextTitle,
    emoji: nextEmoji,
    target_amount: nextTarget,
    note: nextNote,
    momo_url: nextMomoUrl,
    updated_at: now,
  };
  const jar = buildJarDto(updatedRow, rows, auth.id, members.myName, members.partnerName);

  const config = c.get('config');
  void runInBackground(
    c,
    notifyPartnerPiggyUpdate(
      c.env,
      config,
      auth.coupleId!,
      auth.id,
      members.myName,
      newlyAttachedMomo
        ? {
            title: `💜 ${members.myName} vừa gắn Quỹ MoMo`,
            body: `Ống heo "${jar.title}" giờ có thể mở MoMo chuyển tiền thật ngay!`,
          }
        : undefined,
    ),
  );

  return c.json({ jar });
});

piggyBankRoutes.post('/piggy-bank/jars/:id/contributions', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }
  await ensurePiggyBankSchema(c.env.DB);

  const jarId = c.req.param('id');
  const existing = await queryOne<PiggyJarRow>(
    c.env.DB,
    `SELECT * FROM piggy_jars WHERE id = ? AND couple_id = ? AND deleted_at IS NULL`,
    [jarId, auth.coupleId],
  );
  if (!existing) {
    throw new AppError('Không tìm thấy ống heo này', 404, 'NOT_FOUND');
  }

  const rawBody = await c.req.json().catch(() => ({}));
  const parsed = createContributionSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new AppError(parsed.error.issues[0]?.message || 'Số tiền bỏ ống không hợp lệ', 400, 'VALIDATION_ERROR');
  }

  const members = await resolveMemberNames(c.env.DB, auth.coupleId, auth.id, auth.displayName || 'Bạn');
  const contributorId =
    parsed.data.contributor === 'partner' ? members.partnerId || `partner:${auth.coupleId}` : auth.id;
  const now = new Date().toISOString();
  const contribId = generateId();
  const note = parsed.data.note?.trim() || null;
  const source = parsed.data.source;

  await execute(
    c.env.DB,
    `INSERT INTO piggy_contributions (id, jar_id, couple_id, user_id, amount, note, source, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [contribId, jarId, auth.coupleId, contributorId, parsed.data.amount, note, source, now],
  );
  await execute(c.env.DB, `UPDATE piggy_jars SET updated_at = ? WHERE id = ? AND couple_id = ?`, [
    now,
    jarId,
    auth.coupleId,
  ]);

  const rows = await queryAll<PiggyContributionRow>(
    c.env.DB,
    `SELECT * FROM piggy_contributions WHERE jar_id = ? AND couple_id = ? ORDER BY created_at DESC`,
    [jarId, auth.coupleId],
  );
  const updatedJar = buildJarDto(
    { ...existing, updated_at: now },
    rows,
    auth.id,
    members.myName,
    members.partnerName,
  );

  const actorLabel = contributorId === auth.id ? members.myName : members.partnerName;
  const config = c.get('config');
  void runInBackground(
    c,
    notifyPartnerPiggyUpdate(c.env, config, auth.coupleId!, auth.id, members.myName, {
      title: updatedJar.isCompleted
        ? `🎉 Đủ 100% quỹ "${updatedJar.title}" rồi!`
        : source === 'momo'
          ? `💜 ${actorLabel} vừa chuyển MoMo +${formatVndSimple(parsed.data.amount)}`
          : `🐷 ${actorLabel} vừa bỏ ống +${formatVndSimple(parsed.data.amount)}`,
      body: note
        ? `"${note}" · Đã đạt ${updatedJar.percent}% (${formatVndSimple(updatedJar.totalSaved)})`
        : `"${updatedJar.title}" đã đạt ${updatedJar.percent}% (${formatVndSimple(updatedJar.totalSaved)})`,
    }),
  );

  return c.json({ jar: updatedJar }, 201);
});

piggyBankRoutes.delete('/piggy-bank/jars/:id/contributions/:contribId', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }
  await ensurePiggyBankSchema(c.env.DB);

  const jarId = c.req.param('id');
  const contribId = c.req.param('contribId');
  const existingJar = await queryOne<PiggyJarRow>(
    c.env.DB,
    `SELECT * FROM piggy_jars WHERE id = ? AND couple_id = ? AND deleted_at IS NULL`,
    [jarId, auth.coupleId],
  );
  if (!existingJar) {
    throw new AppError('Không tìm thấy ống heo này', 404, 'NOT_FOUND');
  }

  const existingContrib = await queryOne<PiggyContributionRow>(
    c.env.DB,
    `SELECT * FROM piggy_contributions WHERE id = ? AND jar_id = ? AND couple_id = ?`,
    [contribId, jarId, auth.coupleId],
  );
  if (!existingContrib) {
    throw new AppError('Không tìm thấy lượt bỏ ống này', 404, 'NOT_FOUND');
  }

  const now = new Date().toISOString();
  await execute(
    c.env.DB,
    `DELETE FROM piggy_contributions WHERE id = ? AND jar_id = ? AND couple_id = ?`,
    [contribId, jarId, auth.coupleId],
  );
  await execute(c.env.DB, `UPDATE piggy_jars SET updated_at = ? WHERE id = ? AND couple_id = ?`, [
    now,
    jarId,
    auth.coupleId,
  ]);

  const [members, rows] = await Promise.all([
    resolveMemberNames(c.env.DB, auth.coupleId, auth.id, auth.displayName || 'Bạn'),
    queryAll<PiggyContributionRow>(
      c.env.DB,
      `SELECT * FROM piggy_contributions WHERE jar_id = ? AND couple_id = ? ORDER BY created_at DESC`,
      [jarId, auth.coupleId],
    ),
  ]);

  const updatedJar = buildJarDto(
    { ...existingJar, updated_at: now },
    rows,
    auth.id,
    members.myName,
    members.partnerName,
  );

  const config = c.get('config');
  void runInBackground(c, notifyPartnerPiggyUpdate(c.env, config, auth.coupleId!, auth.id, members.myName));
  return c.json({ jar: updatedJar });
});

piggyBankRoutes.delete('/piggy-bank/jars/:id', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }
  await ensurePiggyBankSchema(c.env.DB);

  const jarId = c.req.param('id');
  const existing = await queryOne<PiggyJarRow>(
    c.env.DB,
    `SELECT * FROM piggy_jars WHERE id = ? AND couple_id = ? AND deleted_at IS NULL`,
    [jarId, auth.coupleId],
  );
  if (!existing) {
    throw new AppError('Không tìm thấy ống heo này', 404, 'NOT_FOUND');
  }

  const now = new Date().toISOString();
  await execute(
    c.env.DB,
    `UPDATE piggy_jars SET deleted_at = ?, updated_at = ? WHERE id = ? AND couple_id = ?`,
    [now, now, jarId, auth.coupleId],
  );

  const config = c.get('config');
  void runInBackground(c, notifyPartnerPiggyUpdate(c.env, config, auth.coupleId!, auth.id, auth.displayName || 'Bạn'));
  return c.json({ ok: true });
});

piggyBankRoutes.post('/piggy-bank/expenses', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }
  await ensurePiggyBankSchema(c.env.DB);

  const rawBody = await c.req.json().catch(() => ({}));
  const parsed = createExpenseSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new AppError(parsed.error.issues[0]?.message || 'Dữ liệu buổi hẹn không hợp lệ', 400, 'VALIDATION_ERROR');
  }

  const members = await resolveMemberNames(c.env.DB, auth.coupleId, auth.id, auth.displayName || 'Bạn');
  const paidBy = parsed.data.payer === 'partner' ? members.partnerId || `partner:${auth.coupleId}` : auth.id;
  const now = new Date().toISOString();
  const id = generateId();
  const expenseDate = parsed.data.expenseDate || getVNDateKey(new Date());
  const venueId = parsed.data.venueId?.trim() || null;
  const venueName = parsed.data.venueName?.trim() || null;
  const note = parsed.data.note?.trim() || null;

  await execute(
    c.env.DB,
    `INSERT INTO piggy_expenses
      (id, couple_id, paid_by, title, venue_id, venue_name, amount, mode, expense_date, note, created_by, created_at, deleted_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
    [
      id,
      auth.coupleId,
      paidBy,
      parsed.data.title,
      venueId,
      venueName,
      parsed.data.amount,
      parsed.data.mode,
      expenseDate,
      note,
      auth.id,
      now,
    ],
  );

  const isMe = paidBy === auth.id;
  const expense: PiggyExpenseDto = {
    id,
    coupleId: auth.coupleId,
    paidBy,
    payerRole: isMe ? 'me' : 'partner',
    payerName: isMe ? members.myName : members.partnerName,
    title: parsed.data.title,
    venueId,
    venueName,
    amount: parsed.data.amount,
    mode: parsed.data.mode,
    expenseDate,
    note,
    createdBy: auth.id,
    createdAt: now,
  };

  const config = c.get('config');
  void runInBackground(
    c,
    notifyPartnerPiggyUpdate(c.env, config, auth.coupleId!, auth.id, members.myName, {
      title:
        expense.mode === 'treat'
          ? `♥ ${expense.payerName} vừa khao buổi hẹn mới`
          : `⚖️ ${members.myName} vừa ghi buổi hẹn góp đôi`,
      body: `${expense.title}${venueName ? ` (${venueName})` : ''} · ${formatVndSimple(expense.amount)}`,
    }),
  );

  return c.json({ expense }, 201);
});

piggyBankRoutes.delete('/piggy-bank/expenses/:id', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }
  await ensurePiggyBankSchema(c.env.DB);

  const expenseId = c.req.param('id');
  const existing = await queryOne<PiggyExpenseRow>(
    c.env.DB,
    `SELECT * FROM piggy_expenses WHERE id = ? AND couple_id = ? AND deleted_at IS NULL`,
    [expenseId, auth.coupleId],
  );
  if (!existing) {
    throw new AppError('Không tìm thấy khoản chi này', 404, 'NOT_FOUND');
  }

  await execute(
    c.env.DB,
    `UPDATE piggy_expenses SET deleted_at = ? WHERE id = ? AND couple_id = ?`,
    [new Date().toISOString(), expenseId, auth.coupleId],
  );

  const config = c.get('config');
  void runInBackground(c, notifyPartnerPiggyUpdate(c.env, config, auth.coupleId!, auth.id, auth.displayName || 'Bạn'));
  return c.json({ ok: true });
});

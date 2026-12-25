import { Hono } from 'hono';
import { z } from 'zod';
import type { AppConfig, WorkerEnv } from '../config/env';
import { execute, findPartnerUser, queryAll, queryOne } from '../db/d1';
import { authenticate } from '../middleware/auth';
import {
  extractWebhookTransactions,
  ingestAutoTransaction,
  parseMemberHintsJson,
  parseVietnameseBankText,
  resolveOrderedCoupleMembers,
  type AutoSyncProvider,
  type CoupleMemberInfo,
  type PiggySettingsRow,
  type PiggySyncEventDto,
  type SyncEventStatus,
} from '../services/piggy-auto-sync';
import { sendPushToUser } from '../services/push';
import { emitRealtimeEvent } from '../services/realtime';
import { getVNDateKey } from '../services/streak';
import type { HonoAppEnv } from '../types/hono';
import { runInBackground } from '../utils/background';
import { safeEqualStrings } from '../utils/crypto';
import { AppError } from '../utils/errors';
import { generateId } from '../utils/id';
import { enforceMemoryRateLimit } from '../utils/rate-limit';
import {
  normalizeJarCode,
  normalizeTransferPrefix,
  stripVietnameseAccents,
  validateBankAccountInput,
} from '../utils/vietqr-banks';

export const piggyBankRoutes = new Hono<HonoAppEnv>();

const D1_IN_CHUNK_SIZE = 80;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export type PiggyContributionSource = 'manual' | 'vietqr' | 'webhook' | 'android_noti' | 'momo';

export interface PiggyBankAccountDto {
  bankBin: string;
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
}

export interface PiggyBankSettingsDto {
  bankAccount: PiggyBankAccountDto | null;
  transferPrefix: string;
  strictPrefix: boolean;
  defaultJarId: string | null;
  myMemberTag: 'A' | 'B';
  partnerMemberTag: 'A' | 'B';
  mySenderHints: string[];
  partnerSenderHints: string[];
  webhookEnabled: boolean;
  webhookUrl: string | null;
  webhookSecret: string | null;
  androidNotiEnabled: boolean;
}

interface PiggyJarRow {
  id: string;
  couple_id: string;
  created_by: string;
  title: string;
  emoji: string;
  target_amount: number;
  countdown_id: string | null;
  note: string | null;
  jar_code?: string | null;
  bank_bin?: string | null;
  bank_code?: string | null;
  bank_name?: string | null;
  account_number?: string | null;
  account_name?: string | null;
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
  external_tx_id?: string | null;
  transfer_ref?: string | null;
  raw_bank_gateway?: string | null;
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

interface PiggySyncEventRow {
  id: string;
  provider: string;
  amount: number | null;
  memo_preview: string | null;
  status: string;
  jar_id: string | null;
  contribution_id: string | null;
  created_at: string;
}

export interface PiggyContributionDto {
  id: string;
  jarId: string;
  userId: string;
  contributorRole: 'me' | 'partner';
  contributorName: string;
  amount: number;
  note: string | null;
  source: PiggyContributionSource;
  transferRef: string | null;
  gateway: string | null;
  createdAt: string;
}

export interface PiggyJarDto {
  id: string;
  coupleId: string;
  createdBy: string;
  title: string;
  emoji: string;
  jarCode: string;
  /** Null when jar is open-ended ("Góp tự do" without fixed target). */
  targetAmount: number | null;
  countdownId: string | null;
  note: string | null;
  bankAccountOverride: PiggyBankAccountDto | null;
  mySaved: number;
  partnerSaved: number;
  totalSaved: number;
  percent: number | null;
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
      jar_code TEXT,
      bank_bin TEXT,
      bank_code TEXT,
      bank_name TEXT,
      account_number TEXT,
      account_name TEXT,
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
      external_tx_id TEXT,
      transfer_ref TEXT,
      raw_bank_gateway TEXT,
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
  await execute(
    db,
    `CREATE TABLE IF NOT EXISTS piggy_bank_settings (
      couple_id TEXT PRIMARY KEY REFERENCES couples(id) ON DELETE CASCADE,
      bank_bin TEXT,
      bank_code TEXT,
      bank_name TEXT,
      account_number TEXT,
      account_name TEXT,
      transfer_prefix TEXT NOT NULL DEFAULT 'HEO',
      strict_prefix INTEGER NOT NULL DEFAULT 1,
      default_jar_id TEXT,
      member_hints_json TEXT,
      webhook_enabled INTEGER NOT NULL DEFAULT 0,
      webhook_token TEXT UNIQUE,
      webhook_secret TEXT,
      android_noti_enabled INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    )`,
  );
  await execute(
    db,
    `CREATE INDEX IF NOT EXISTS idx_piggy_bank_settings_webhook_token
     ON piggy_bank_settings(webhook_token)`,
  );
  await execute(
    db,
    `CREATE TABLE IF NOT EXISTS piggy_sync_events (
      id TEXT PRIMARY KEY,
      couple_id TEXT NOT NULL REFERENCES couples(id) ON DELETE CASCADE,
      provider TEXT NOT NULL,
      external_tx_id TEXT,
      amount INTEGER,
      memo_preview TEXT,
      status TEXT NOT NULL,
      jar_id TEXT,
      contribution_id TEXT,
      created_at TEXT NOT NULL
    )`,
  );
  await execute(
    db,
    `CREATE INDEX IF NOT EXISTS idx_piggy_sync_events_couple
     ON piggy_sync_events(couple_id, created_at DESC)`,
  );

  // Backfill new columns on existing databases before migration 0011 is applied.
  const jarCols = await queryAll<{ name: string }>(db, `PRAGMA table_info(piggy_jars)`);
  const jarColNames = new Set(jarCols.map((col) => col.name));
  const jarMigrations: Array<[string, string]> = [
    ['jar_code', 'TEXT'],
    ['bank_bin', 'TEXT'],
    ['bank_code', 'TEXT'],
    ['bank_name', 'TEXT'],
    ['account_number', 'TEXT'],
    ['account_name', 'TEXT'],
  ];
  for (const [col, def] of jarMigrations) {
    if (!jarColNames.has(col)) {
      await execute(db, `ALTER TABLE piggy_jars ADD COLUMN ${col} ${def}`);
    }
  }

  const contribCols = await queryAll<{ name: string }>(db, `PRAGMA table_info(piggy_contributions)`);
  const contribColNames = new Set(contribCols.map((col) => col.name));
  const contribMigrations: Array<[string, string]> = [
    ['source', "TEXT NOT NULL DEFAULT 'manual'"],
    ['external_tx_id', 'TEXT'],
    ['transfer_ref', 'TEXT'],
    ['raw_bank_gateway', 'TEXT'],
  ];
  for (const [col, def] of contribMigrations) {
    if (!contribColNames.has(col)) {
      await execute(db, `ALTER TABLE piggy_contributions ADD COLUMN ${col} ${def}`);
    }
  }
  await execute(
    db,
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_piggy_contrib_dedup
     ON piggy_contributions(couple_id, external_tx_id)
     WHERE external_tx_id IS NOT NULL`,
  );

  bootstrappedDbs.add(db);
}

const bankAccountSchema = z
  .object({
    bankBin: z.string().trim().max(12).nullable().optional(),
    bankCode: z.string().trim().max(20).nullable().optional(),
    bankName: z.string().trim().max(60).nullable().optional(),
    accountNumber: z.string().trim().max(32).nullable().optional(),
    accountName: z.string().trim().max(80).nullable().optional(),
  })
  .nullable()
  .optional();

const optionalTargetAmountSchema = z
  .union([z.null(), z.literal(''), z.coerce.number().int('Số tiền mục tiêu phải là số nguyên')])
  .optional()
  .refine(
    (val) => val === undefined || val === null || val === '' || val === 0 || (val >= 10_000 && val <= 2_000_000_000),
    'Mục tiêu tối thiểu 10.000 ₫ (hoặc để trống để góp tự do)',
  );

const createJarSchema = z.object({
  title: z.string().trim().min(1, 'Nhập tên mục tiêu ống heo nhé').max(80, 'Tên mục tiêu tối đa 80 ký tự'),
  emoji: z.string().trim().min(1).max(16).optional(),
  targetAmount: optionalTargetAmountSchema,
  countdownId: z.string().trim().max(80).nullable().optional(),
  note: z.string().trim().max(200).nullable().optional(),
  jarCode: z.string().trim().max(16).nullable().optional(),
  bankAccountOverride: bankAccountSchema,
});

const updateJarSchema = z.object({
  title: z.string().trim().min(1, 'Nhập tên mục tiêu ống heo nhé').max(80, 'Tên mục tiêu tối đa 80 ký tự').optional(),
  emoji: z.string().trim().min(1).max(16).optional(),
  targetAmount: optionalTargetAmountSchema,
  note: z.string().trim().max(200).nullable().optional(),
  jarCode: z.string().trim().max(16).nullable().optional(),
  bankAccountOverride: bankAccountSchema,
});

const createContributionSchema = z.object({
  amount: z.coerce
    .number()
    .int('Số tiền bỏ ống phải là số nguyên')
    .min(1_000, 'Số tiền bỏ ống tối thiểu 1.000 ₫')
    .max(500_000_000, 'Số tiền bỏ ống quá lớn'),
  contributor: z.enum(['me', 'partner']).optional(),
  note: z.string().trim().max(140).nullable().optional(),
  source: z.enum(['manual', 'vietqr', 'webhook', 'android_noti', 'momo']).default('manual'),
  transferRef: z.string().trim().max(32).nullable().optional(),
});

const updateContributionSchema = z.object({
  contributor: z.enum(['me', 'partner']).optional(),
  targetJarId: z.string().trim().min(1).max(80).optional(),
  note: z.string().trim().max(140).nullable().optional(),
});

const updateSettingsSchema = z.object({
  bankAccount: bankAccountSchema,
  transferPrefix: z.string().trim().max(16).optional(),
  strictPrefix: z.boolean().optional(),
  defaultJarId: z.string().trim().max(80).nullable().optional(),
  mySenderHints: z.array(z.string().trim().max(60)).max(6).optional(),
  partnerSenderHints: z.array(z.string().trim().max(60)).max(6).optional(),
  webhookEnabled: z.boolean().optional(),
  webhookSecret: z.string().trim().max(80).nullable().optional(),
  androidNotiEnabled: z.boolean().optional(),
});

const androidNotificationSchema = z.object({
  packageName: z.string().trim().min(2).max(120),
  bankName: z.string().trim().min(1).max(60),
  amount: z.coerce.number().int().min(1_000).max(500_000_000),
  content: z.string().trim().max(300).default(''),
  senderName: z.string().trim().max(80).nullable().optional(),
  rawHash: z.string().trim().min(8).max(128),
});

const testAutoSyncSchema = z.object({
  rawText: z.string().trim().min(3, 'Nhập nội dung thông báo mẫu để kiểm thử').max(500),
  gateway: z.string().trim().max(60).optional(),
  apply: z.boolean().default(false),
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

function generateRandomHex(byteCount: number): string {
  const bytes = new Uint8Array(byteCount);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function normalizeSource(raw: string | null | undefined): PiggyContributionSource {
  if (raw === 'vietqr' || raw === 'webhook' || raw === 'android_noti' || raw === 'momo') return raw;
  return 'manual';
}

function extractBankAccountDto(row: {
  bank_bin?: string | null;
  bank_code?: string | null;
  bank_name?: string | null;
  account_number?: string | null;
  account_name?: string | null;
}): PiggyBankAccountDto | null {
  if (!row.bank_bin || !row.bank_code || !row.account_number) return null;
  return {
    bankBin: row.bank_bin,
    bankCode: row.bank_code,
    bankName: row.bank_name || row.bank_code,
    accountNumber: row.account_number,
    accountName: row.account_name || '',
  };
}

function normalizeTargetAmountForDb(val: number | '' | null | undefined): number {
  if (val === undefined || val === null || val === '' || val <= 0) return 0;
  return Math.round(val);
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

async function getOrCreateCoupleSettings(db: D1Database, coupleId: string): Promise<PiggySettingsRow> {
  const existing = await queryOne<PiggySettingsRow>(
    db,
    `SELECT * FROM piggy_bank_settings WHERE couple_id = ? LIMIT 1`,
    [coupleId],
  );
  if (existing) return existing;
  const now = new Date().toISOString();
  const webhookToken = generateRandomHex(16);
  const webhookSecret = generateRandomHex(12);
  await execute(
    db,
    `INSERT OR IGNORE INTO piggy_bank_settings
      (couple_id, transfer_prefix, strict_prefix, webhook_enabled, webhook_token, webhook_secret, android_noti_enabled, updated_at)
     VALUES (?, 'HEO', 1, 0, ?, ?, 0, ?)`,
    [coupleId, webhookToken, webhookSecret, now],
  );
  const created = await queryOne<PiggySettingsRow>(
    db,
    `SELECT * FROM piggy_bank_settings WHERE couple_id = ? LIMIT 1`,
    [coupleId],
  );
  return (
    created ?? {
      couple_id: coupleId,
      bank_bin: null,
      bank_code: null,
      bank_name: null,
      account_number: null,
      account_name: null,
      transfer_prefix: 'HEO',
      strict_prefix: 1,
      default_jar_id: null,
      member_hints_json: null,
      webhook_enabled: 0,
      webhook_token: webhookToken,
      webhook_secret: webhookSecret,
      android_noti_enabled: 0,
      updated_at: now,
    }
  );
}

function buildSettingsDto(
  row: PiggySettingsRow,
  orderedMembers: CoupleMemberInfo[],
  myId: string,
  partnerId: string | null,
  requestOrigin: string,
): PiggyBankSettingsDto {
  const meMember = orderedMembers.find((m) => m.id === myId);
  const partnerMember = orderedMembers.find((m) => m.id !== myId);
  const myTag: 'A' | 'B' = meMember?.tag ?? 'A';
  const partnerTag: 'A' | 'B' = partnerMember?.tag ?? (myTag === 'A' ? 'B' : 'A');
  const rawHints = parseMemberHintsJson(row.member_hints_json);
  const mySenderHints = rawHints[myId] ?? [];
  const partnerSenderHints = partnerId ? rawHints[partnerId] ?? [] : [];
  const baseOrigin = requestOrigin.replace(/\/+$/, '');
  const webhookUrl = row.webhook_token ? `${baseOrigin}/api/webhooks/piggy/${row.webhook_token}` : null;

  return {
    bankAccount: extractBankAccountDto(row),
    transferPrefix: row.transfer_prefix || 'HEO',
    strictPrefix: row.strict_prefix !== 0,
    defaultJarId: row.default_jar_id ?? null,
    myMemberTag: myTag,
    partnerMemberTag: partnerTag,
    mySenderHints,
    partnerSenderHints,
    webhookEnabled: row.webhook_enabled === 1,
    webhookUrl,
    webhookSecret: row.webhook_secret ?? null,
    androidNotiEnabled: row.android_noti_enabled === 1,
  };
}

async function allocateUniqueJarCode(
  db: D1Database,
  coupleId: string,
  requestedCode: string | null | undefined,
  excludeJarId?: string,
): Promise<string> {
  const existing = await queryAll<{ id: string; jar_code: string | null }>(
    db,
    `SELECT id, jar_code FROM piggy_jars WHERE couple_id = ? AND deleted_at IS NULL`,
    [coupleId],
  );
  const taken = new Set(
    existing
      .filter((r) => r.id !== excludeJarId && r.jar_code)
      .map((r) => r.jar_code!.toUpperCase()),
  );

  const custom = normalizeJarCode(requestedCode);
  if (custom) {
    if (taken.has(custom)) {
      throw new AppError(`Mã ống "${custom}" đã được dùng cho ống heo khác`, 400, 'VALIDATION_ERROR');
    }
    return custom;
  }

  for (let i = 1; i <= 999; i += 1) {
    const candidate = `H${i}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `H${Date.now().toString(36).slice(-4).toUpperCase()}`;
}

async function backfillMissingJarCodes(
  db: D1Database,
  coupleId: string,
  jarRows: PiggyJarRow[],
): Promise<void> {
  const missing = jarRows.filter((row) => !row.jar_code);
  if (missing.length === 0) return;

  const taken = new Set(jarRows.filter((r) => r.jar_code).map((r) => r.jar_code!.toUpperCase()));
  let seq = 1;
  for (const row of missing) {
    while (taken.has(`H${seq}`)) seq += 1;
    const code = `H${seq}`;
    taken.add(code);
    row.jar_code = code;
    await execute(db, `UPDATE piggy_jars SET jar_code = ? WHERE id = ? AND couple_id = ?`, [
      code,
      row.id,
      coupleId,
    ]);
  }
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
      source: normalizeSource(item.source),
      transferRef: item.transfer_ref ?? null,
      gateway: item.raw_bank_gateway ?? null,
      createdAt: item.created_at,
    };
  });

  const totalSaved = mySaved + partnerSaved;
  const targetAmount = row.target_amount > 0 ? row.target_amount : null;
  const percent =
    targetAmount !== null ? Math.min(100, Math.round((totalSaved / targetAmount) * 100)) : null;

  return {
    id: row.id,
    coupleId: row.couple_id,
    createdBy: row.created_by,
    title: row.title,
    emoji: row.emoji || '🐷',
    jarCode: (row.jar_code || 'H1').toUpperCase(),
    targetAmount,
    countdownId: row.countdown_id,
    note: row.note,
    bankAccountOverride: extractBankAccountDto(row),
    mySaved,
    partnerSaved,
    totalSaved,
    percent,
    isCompleted: targetAmount !== null && totalSaved >= targetAmount,
    lastContribution: dtos[0] ?? null,
    recentContributions: dtos.slice(0, 10),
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

function getRequestOrigin(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return 'https://api.couple.io.vn';
  }
}

piggyBankRoutes.get('/piggy-bank', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }
  await ensurePiggyBankSchema(c.env.DB);

  const [members, settingsRow, jarRows, expenseRows, syncRows] = await Promise.all([
    resolveMemberNames(c.env.DB, auth.coupleId, auth.id, auth.displayName || 'Bạn'),
    getOrCreateCoupleSettings(c.env.DB, auth.coupleId),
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
    queryAll<PiggySyncEventRow>(
      c.env.DB,
      `SELECT id, provider, amount, memo_preview, status, jar_id, contribution_id, created_at
       FROM piggy_sync_events
       WHERE couple_id = ?
       ORDER BY created_at DESC
       LIMIT 15`,
      [auth.coupleId],
    ),
  ]);

  await backfillMissingJarCodes(c.env.DB, auth.coupleId, jarRows);

  const [orderedMembers, contribMap] = await Promise.all([
    resolveOrderedCoupleMembers(c.env.DB, auth.coupleId, settingsRow.member_hints_json),
    fetchContributionsByJarIds(
      c.env.DB,
      auth.coupleId,
      jarRows.map((j) => j.id),
    ),
  ]);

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

  const settings = buildSettingsDto(
    settingsRow,
    orderedMembers,
    auth.id,
    members.partnerId,
    getRequestOrigin(c.req.url),
  );

  const recentSyncEvents: PiggySyncEventDto[] = syncRows.map((r) => ({
    id: r.id,
    provider: (r.provider as AutoSyncProvider) || 'generic',
    amount: r.amount,
    memoPreview: r.memo_preview,
    status: r.status as SyncEventStatus,
    jarId: r.jar_id,
    contributionId: r.contribution_id,
    createdAt: r.created_at,
  }));

  return c.json({ jars, expenses, summary, settings, recentSyncEvents });
});

piggyBankRoutes.put('/piggy-bank/settings', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }
  await ensurePiggyBankSchema(c.env.DB);

  const rawBody = await c.req.json().catch(() => ({}));
  const parsed = updateSettingsSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new AppError(parsed.error.issues[0]?.message || 'Cài đặt quỹ chưa hợp lệ', 400, 'VALIDATION_ERROR');
  }

  const existing = await getOrCreateCoupleSettings(c.env.DB, auth.coupleId);
  const members = await resolveMemberNames(c.env.DB, auth.coupleId, auth.id, auth.displayName || 'Bạn');

  let nextBank = extractBankAccountDto(existing);
  if (parsed.data.bankAccount !== undefined) {
    const validated = validateBankAccountInput(parsed.data.bankAccount);
    if (validated.error) {
      throw new AppError(validated.error, 400, 'VALIDATION_ERROR');
    }
    nextBank = validated.account;
  }

  const nextPrefix =
    parsed.data.transferPrefix !== undefined
      ? normalizeTransferPrefix(parsed.data.transferPrefix)
      : existing.transfer_prefix || 'HEO';
  const nextStrict =
    parsed.data.strictPrefix !== undefined ? (parsed.data.strictPrefix ? 1 : 0) : existing.strict_prefix;

  let nextDefaultJarId = existing.default_jar_id;
  if (parsed.data.defaultJarId !== undefined) {
    const candidateId = parsed.data.defaultJarId?.trim() || null;
    if (candidateId) {
      const jarExists = await queryOne<{ id: string }>(
        c.env.DB,
        `SELECT id FROM piggy_jars WHERE id = ? AND couple_id = ? AND deleted_at IS NULL`,
        [candidateId, auth.coupleId],
      );
      if (!jarExists) {
        throw new AppError('Ống heo mặc định không tồn tại', 400, 'VALIDATION_ERROR');
      }
      nextDefaultJarId = jarExists.id;
    } else {
      nextDefaultJarId = null;
    }
  }

  const hintsMap = parseMemberHintsJson(existing.member_hints_json);
  const sanitizeHints = (list: string[]): string[] =>
    Array.from(
      new Set(
        list
          .map((item) => stripVietnameseAccents(item).toUpperCase().trim())
          .filter((item) => item.length >= 2),
      ),
    ).slice(0, 6);

  if (parsed.data.mySenderHints !== undefined) {
    hintsMap[auth.id] = sanitizeHints(parsed.data.mySenderHints);
  }
  if (parsed.data.partnerSenderHints !== undefined && members.partnerId) {
    hintsMap[members.partnerId] = sanitizeHints(parsed.data.partnerSenderHints);
  }

  const nextWebhookEnabled =
    parsed.data.webhookEnabled !== undefined ? (parsed.data.webhookEnabled ? 1 : 0) : existing.webhook_enabled;
  const nextAndroidNotiEnabled =
    parsed.data.androidNotiEnabled !== undefined
      ? parsed.data.androidNotiEnabled
        ? 1
        : 0
      : existing.android_noti_enabled;
  const nextWebhookSecret =
    parsed.data.webhookSecret !== undefined
      ? parsed.data.webhookSecret?.trim() || null
      : existing.webhook_secret;
  const nextWebhookToken = existing.webhook_token || generateRandomHex(16);
  const now = new Date().toISOString();

  await execute(
    c.env.DB,
    `UPDATE piggy_bank_settings
     SET bank_bin = ?, bank_code = ?, bank_name = ?, account_number = ?, account_name = ?,
         transfer_prefix = ?, strict_prefix = ?, default_jar_id = ?, member_hints_json = ?,
         webhook_enabled = ?, webhook_token = ?, webhook_secret = ?, android_noti_enabled = ?,
         updated_at = ?
     WHERE couple_id = ?`,
    [
      nextBank?.bankBin ?? null,
      nextBank?.bankCode ?? null,
      nextBank?.bankName ?? null,
      nextBank?.accountNumber ?? null,
      nextBank?.accountName ?? null,
      nextPrefix,
      nextStrict,
      nextDefaultJarId,
      JSON.stringify(hintsMap),
      nextWebhookEnabled,
      nextWebhookToken,
      nextWebhookSecret,
      nextAndroidNotiEnabled,
      now,
      auth.coupleId,
    ],
  );

  const updatedRow: PiggySettingsRow = {
    couple_id: auth.coupleId,
    bank_bin: nextBank?.bankBin ?? null,
    bank_code: nextBank?.bankCode ?? null,
    bank_name: nextBank?.bankName ?? null,
    account_number: nextBank?.accountNumber ?? null,
    account_name: nextBank?.accountName ?? null,
    transfer_prefix: nextPrefix,
    strict_prefix: nextStrict,
    default_jar_id: nextDefaultJarId,
    member_hints_json: JSON.stringify(hintsMap),
    webhook_enabled: nextWebhookEnabled,
    webhook_token: nextWebhookToken,
    webhook_secret: nextWebhookSecret,
    android_noti_enabled: nextAndroidNotiEnabled,
    updated_at: now,
  };
  const orderedMembers = await resolveOrderedCoupleMembers(c.env.DB, auth.coupleId, updatedRow.member_hints_json);
  const settings = buildSettingsDto(
    updatedRow,
    orderedMembers,
    auth.id,
    members.partnerId,
    getRequestOrigin(c.req.url),
  );

  const config = c.get('config');
  void runInBackground(c, notifyPartnerPiggyUpdate(c.env, config, auth.coupleId!, auth.id, members.myName));

  return c.json({ settings });
});

piggyBankRoutes.post('/piggy-bank/settings/rotate-webhook', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }
  await ensurePiggyBankSchema(c.env.DB);
  const existing = await getOrCreateCoupleSettings(c.env.DB, auth.coupleId);
  const members = await resolveMemberNames(c.env.DB, auth.coupleId, auth.id, auth.displayName || 'Bạn');
  const nextToken = generateRandomHex(16);
  const nextSecret = generateRandomHex(12);
  const now = new Date().toISOString();

  await execute(
    c.env.DB,
    `UPDATE piggy_bank_settings SET webhook_token = ?, webhook_secret = ?, updated_at = ? WHERE couple_id = ?`,
    [nextToken, nextSecret, now, auth.coupleId],
  );

  const updatedRow: PiggySettingsRow = {
    ...existing,
    webhook_token: nextToken,
    webhook_secret: nextSecret,
    updated_at: now,
  };
  const orderedMembers = await resolveOrderedCoupleMembers(c.env.DB, auth.coupleId, updatedRow.member_hints_json);
  const settings = buildSettingsDto(
    updatedRow,
    orderedMembers,
    auth.id,
    members.partnerId,
    getRequestOrigin(c.req.url),
  );
  return c.json({ settings });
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

  const overrideRes = validateBankAccountInput(parsed.data.bankAccountOverride);
  if (overrideRes.error) {
    throw new AppError(overrideRes.error, 400, 'VALIDATION_ERROR');
  }

  const now = new Date().toISOString();
  const id = generateId();
  const emoji = parsed.data.emoji || '🐷';
  const countdownId = parsed.data.countdownId?.trim() || null;
  const note = parsed.data.note?.trim() || null;
  const targetForDb = normalizeTargetAmountForDb(parsed.data.targetAmount);
  const jarCode = await allocateUniqueJarCode(c.env.DB, auth.coupleId, parsed.data.jarCode);

  await execute(
    c.env.DB,
    `INSERT INTO piggy_jars
      (id, couple_id, created_by, title, emoji, target_amount, countdown_id, note, jar_code,
       bank_bin, bank_code, bank_name, account_number, account_name, created_at, updated_at, deleted_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
    [
      id,
      auth.coupleId,
      auth.id,
      parsed.data.title,
      emoji,
      targetForDb,
      countdownId,
      note,
      jarCode,
      overrideRes.account?.bankBin ?? null,
      overrideRes.account?.bankCode ?? null,
      overrideRes.account?.bankName ?? null,
      overrideRes.account?.accountNumber ?? null,
      overrideRes.account?.accountName ?? null,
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
    target_amount: targetForDb,
    countdown_id: countdownId,
    note,
    jar_code: jarCode,
    bank_bin: overrideRes.account?.bankBin ?? null,
    bank_code: overrideRes.account?.bankCode ?? null,
    bank_name: overrideRes.account?.bankName ?? null,
    account_number: overrideRes.account?.accountNumber ?? null,
    account_name: overrideRes.account?.accountName ?? null,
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
      body:
        jar.targetAmount !== null
          ? `"${jar.title}" · mục tiêu ${formatVndSimple(jar.targetAmount)}`
          : `"${jar.title}" · Góp tự do cùng nhau`,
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

  let nextOverride = extractBankAccountDto(existing);
  if (parsed.data.bankAccountOverride !== undefined) {
    const validated = validateBankAccountInput(parsed.data.bankAccountOverride);
    if (validated.error) {
      throw new AppError(validated.error, 400, 'VALIDATION_ERROR');
    }
    nextOverride = validated.account;
  }

  let nextJarCode = existing.jar_code || (await allocateUniqueJarCode(c.env.DB, auth.coupleId, null, jarId));
  if (parsed.data.jarCode !== undefined && parsed.data.jarCode !== null && parsed.data.jarCode.trim()) {
    nextJarCode = await allocateUniqueJarCode(c.env.DB, auth.coupleId, parsed.data.jarCode, jarId);
  }

  const nextTitle = parsed.data.title ?? existing.title;
  const nextEmoji = parsed.data.emoji ?? existing.emoji;
  const nextTarget =
    parsed.data.targetAmount !== undefined
      ? normalizeTargetAmountForDb(parsed.data.targetAmount)
      : existing.target_amount;
  const nextNote = parsed.data.note !== undefined ? parsed.data.note?.trim() || null : existing.note;
  const now = new Date().toISOString();

  await execute(
    c.env.DB,
    `UPDATE piggy_jars
     SET title = ?, emoji = ?, target_amount = ?, note = ?, jar_code = ?,
         bank_bin = ?, bank_code = ?, bank_name = ?, account_number = ?, account_name = ?,
         updated_at = ?
     WHERE id = ? AND couple_id = ?`,
    [
      nextTitle,
      nextEmoji,
      nextTarget,
      nextNote,
      nextJarCode,
      nextOverride?.bankBin ?? null,
      nextOverride?.bankCode ?? null,
      nextOverride?.bankName ?? null,
      nextOverride?.accountNumber ?? null,
      nextOverride?.accountName ?? null,
      now,
      jarId,
      auth.coupleId,
    ],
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
    jar_code: nextJarCode,
    bank_bin: nextOverride?.bankBin ?? null,
    bank_code: nextOverride?.bankCode ?? null,
    bank_name: nextOverride?.bankName ?? null,
    account_number: nextOverride?.accountNumber ?? null,
    account_name: nextOverride?.accountName ?? null,
    updated_at: now,
  };
  const jar = buildJarDto(updatedRow, rows, auth.id, members.myName, members.partnerName);

  const config = c.get('config');
  void runInBackground(c, notifyPartnerPiggyUpdate(c.env, config, auth.coupleId!, auth.id, members.myName));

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
  const transferRef = parsed.data.transferRef?.trim().toUpperCase().slice(0, 32) || null;

  // Anti-duplicate guard: if auto-sync already recorded this exact transferRef, avoid double-crediting.
  if (transferRef) {
    const existingAuto = await queryOne<{ id: string }>(
      c.env.DB,
      `SELECT id FROM piggy_contributions WHERE couple_id = ? AND transfer_ref = ? LIMIT 1`,
      [auth.coupleId, transferRef],
    );
    if (existingAuto) {
      const rows = await queryAll<PiggyContributionRow>(
        c.env.DB,
        `SELECT * FROM piggy_contributions WHERE jar_id = ? AND couple_id = ? ORDER BY created_at DESC`,
        [jarId, auth.coupleId],
      );
      const existingJar = buildJarDto(existing, rows, auth.id, members.myName, members.partnerName);
      return c.json({ jar: existingJar, deduplicated: true }, 200);
    }
  }

  await execute(
    c.env.DB,
    `INSERT INTO piggy_contributions (id, jar_id, couple_id, user_id, amount, note, source, transfer_ref, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [contribId, jarId, auth.coupleId, contributorId, parsed.data.amount, note, source, transferRef, now],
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
  const progressText =
    updatedJar.percent !== null
      ? `Đã đạt ${updatedJar.percent}% (${formatVndSimple(updatedJar.totalSaved)})`
      : `Tổng quỹ hiện có ${formatVndSimple(updatedJar.totalSaved)}`;

  const config = c.get('config');
  void runInBackground(
    c,
    notifyPartnerPiggyUpdate(c.env, config, auth.coupleId!, auth.id, members.myName, {
      title: updatedJar.isCompleted
        ? `🎉 Đủ 100% quỹ "${updatedJar.title}" rồi!`
        : source === 'vietqr'
          ? `🏦 ${actorLabel} vừa chuyển khoản +${formatVndSimple(parsed.data.amount)}`
          : `🐷 ${actorLabel} vừa bỏ ống +${formatVndSimple(parsed.data.amount)}`,
      body: note ? `"${note}" · ${progressText}` : `"${updatedJar.title}" · ${progressText}`,
    }),
  );

  return c.json({ jar: updatedJar }, 201);
});

piggyBankRoutes.patch('/piggy-bank/jars/:id/contributions/:contribId', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }
  await ensurePiggyBankSchema(c.env.DB);

  const jarId = c.req.param('id');
  const contribId = c.req.param('contribId');
  const existingContrib = await queryOne<PiggyContributionRow>(
    c.env.DB,
    `SELECT * FROM piggy_contributions WHERE id = ? AND jar_id = ? AND couple_id = ?`,
    [contribId, jarId, auth.coupleId],
  );
  if (!existingContrib) {
    throw new AppError('Không tìm thấy lượt bỏ ống này', 404, 'NOT_FOUND');
  }

  const rawBody = await c.req.json().catch(() => ({}));
  const parsed = updateContributionSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new AppError(parsed.error.issues[0]?.message || 'Dữ liệu cập nhật không hợp lệ', 400, 'VALIDATION_ERROR');
  }

  const members = await resolveMemberNames(c.env.DB, auth.coupleId, auth.id, auth.displayName || 'Bạn');
  let nextUserId = existingContrib.user_id;
  if (parsed.data.contributor) {
    nextUserId =
      parsed.data.contributor === 'partner' ? members.partnerId || `partner:${auth.coupleId}` : auth.id;
  }

  let nextJarId = jarId;
  if (parsed.data.targetJarId && parsed.data.targetJarId !== jarId) {
    const dest = await queryOne<{ id: string }>(
      c.env.DB,
      `SELECT id FROM piggy_jars WHERE id = ? AND couple_id = ? AND deleted_at IS NULL`,
      [parsed.data.targetJarId, auth.coupleId],
    );
    if (!dest) {
      throw new AppError('Không tìm thấy ống heo đích', 404, 'NOT_FOUND');
    }
    nextJarId = dest.id;
  }

  const nextNote = parsed.data.note !== undefined ? parsed.data.note?.trim() || null : existingContrib.note;
  const now = new Date().toISOString();

  await execute(
    c.env.DB,
    `UPDATE piggy_contributions SET user_id = ?, jar_id = ?, note = ? WHERE id = ? AND couple_id = ?`,
    [nextUserId, nextJarId, nextNote, contribId, auth.coupleId],
  );
  await execute(c.env.DB, `UPDATE piggy_jars SET updated_at = ? WHERE id = ? AND couple_id = ?`, [
    now,
    nextJarId,
    auth.coupleId,
  ]);
  if (nextJarId !== jarId) {
    await execute(c.env.DB, `UPDATE piggy_jars SET updated_at = ? WHERE id = ? AND couple_id = ?`, [
      now,
      jarId,
      auth.coupleId,
    ]);
  }

  const targetJarRow = await queryOne<PiggyJarRow>(
    c.env.DB,
    `SELECT * FROM piggy_jars WHERE id = ? AND couple_id = ?`,
    [nextJarId, auth.coupleId],
  );
  const rows = await queryAll<PiggyContributionRow>(
    c.env.DB,
    `SELECT * FROM piggy_contributions WHERE jar_id = ? AND couple_id = ? ORDER BY created_at DESC`,
    [nextJarId, auth.coupleId],
  );

  const jar = buildJarDto(targetJarRow!, rows, auth.id, members.myName, members.partnerName);
  const config = c.get('config');
  void runInBackground(c, notifyPartnerPiggyUpdate(c.env, config, auth.coupleId!, auth.id, members.myName));
  return c.json({ jar });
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

/**
 * Authenticated ingestion endpoint called by Android BankNotificationListenerService / BankSyncWorker.
 */
piggyBankRoutes.post('/piggy-bank/auto-sync/android-notification', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }
  await ensurePiggyBankSchema(c.env.DB);
  enforceMemoryRateLimit(`piggy-android-noti:${auth.coupleId}`, 60, 60_000);

  const settings = await getOrCreateCoupleSettings(c.env.DB, auth.coupleId);
  if (settings.android_noti_enabled !== 1) {
    return c.json({ ok: true, skipped: true, reason: 'Tính năng đọc thông báo Android đang tắt.' });
  }

  const rawBody = await c.req.json().catch(() => ({}));
  const parsed = androidNotificationSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new AppError(parsed.error.issues[0]?.message || 'Dữ liệu thông báo không hợp lệ', 400, 'VALIDATION_ERROR');
  }

  const result = await ingestAutoTransaction({
    env: c.env,
    config: c.get('config'),
    coupleId: auth.coupleId,
    settings,
    fallbackUserId: auth.id,
    tx: {
      provider: 'android_noti',
      externalTxId: `noti:${parsed.data.rawHash}`,
      amount: parsed.data.amount,
      direction: 'in',
      content: parsed.data.content,
      senderName: parsed.data.senderName ?? null,
      gateway: parsed.data.bankName,
    },
  });

  return c.json({ ok: true, result });
});

/**
 * Dry-run (default) or live test parser for bank notification text / webhook preview.
 */
piggyBankRoutes.post('/piggy-bank/auto-sync/test', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) {
    throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');
  }
  await ensurePiggyBankSchema(c.env.DB);
  enforceMemoryRateLimit(`piggy-test:${auth.coupleId}`, 30, 60_000);

  const rawBody = await c.req.json().catch(() => ({}));
  const parsed = testAutoSyncSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new AppError(parsed.error.issues[0]?.message || 'Nội dung kiểm thử chưa hợp lệ', 400, 'VALIDATION_ERROR');
  }

  const settings = await getOrCreateCoupleSettings(c.env.DB, auth.coupleId);
  const textParsed = parseVietnameseBankText(parsed.data.rawText);

  if (!textParsed.isIncoming || !textParsed.amount) {
    return c.json({
      parsed: textParsed,
      result: {
        status: 'ignored_outgoing' as SyncEventStatus,
        amount: null,
        jarId: null,
        jarTitle: null,
        contributionId: null,
        contributorUserId: null,
        contributorName: null,
        transferRef: null,
        reason: textParsed.isOtpOrNoise
          ? 'Đã chặn tự động: nội dung giống OTP / khuyến mãi.'
          : 'Không nhận diện được biến động tiền VÀO (+) hợp lệ.',
      },
    });
  }

  const result = await ingestAutoTransaction({
    env: c.env,
    config: c.get('config'),
    coupleId: auth.coupleId,
    settings,
    fallbackUserId: auth.id,
    dryRun: !parsed.data.apply,
    tx: {
      provider: 'generic',
      externalTxId: `test:${Date.now()}:${generateRandomHex(4)}`,
      amount: textParsed.amount,
      direction: 'in',
      content: textParsed.memo,
      senderName: textParsed.senderName,
      gateway: parsed.data.gateway || 'Kiểm thử',
    },
  });

  return c.json({ parsed: textParsed, result });
});

/**
 * Public Webhook receiver for SePay, Casso, iOS Shortcuts, MacroDroid & Tasker.
 * Authenticated by 128-bit random webhook_token in path + optional webhook_secret header.
 */
piggyBankRoutes.post('/webhooks/piggy/:webhookToken', async (c) => {
  await ensurePiggyBankSchema(c.env.DB);
  const token = (c.req.param('webhookToken') || '').trim();
  if (!token || token.length < 16 || token.length > 128) {
    throw new AppError('Webhook không hợp lệ', 404, 'NOT_FOUND');
  }
  enforceMemoryRateLimit(`piggy-webhook:${token}`, 60, 60_000);

  const settings = await queryOne<PiggySettingsRow>(
    c.env.DB,
    `SELECT * FROM piggy_bank_settings WHERE webhook_token = ? LIMIT 1`,
    [token],
  );
  if (!settings) {
    throw new AppError('Webhook không tồn tại', 404, 'NOT_FOUND');
  }
  if (settings.webhook_enabled !== 1) {
    return c.json({ success: true, error: 0, message: 'webhook_disabled', processed: 0 });
  }

  // Optional secret verification (supports SePay `Authorization: Apikey <secret>`, Casso `secure-token`, or `X-Webhook-Secret`)
  if (settings.webhook_secret) {
    const authHeader = (c.req.header('authorization') || '').trim();
    const bearerOrApiKey = authHeader.replace(/^(?:Apikey|Bearer)\s+/i, '').trim();
    const cassoHeader = (c.req.header('secure-token') || '').trim();
    const customHeader = (c.req.header('x-webhook-secret') || '').trim();
    const provided = bearerOrApiKey || cassoHeader || customHeader;

    const valid = provided ? await safeEqualStrings(provided, settings.webhook_secret) : false;
    if (!valid) {
      throw new AppError('Mã xác thực webhook không khớp', 401, 'UNAUTHORIZED');
    }
  }

  const rawBody = await c.req.json().catch(() => null);
  const { provider, transactions } = extractWebhookTransactions(rawBody);
  const results = [];
  for (const tx of transactions.slice(0, 25)) {
    const res = await ingestAutoTransaction({
      env: c.env,
      config: c.get('config'),
      coupleId: settings.couple_id,
      settings,
      tx,
    });
    results.push(res);
  }

  // Response shape satisfies both SePay ({ success: true }) and Casso ({ error: 0, message: 'success' })
  return c.json({
    success: true,
    error: 0,
    message: 'success',
    provider,
    processed: results.length,
    results,
  });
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

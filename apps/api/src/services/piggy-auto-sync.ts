import type { AppConfig, WorkerEnv } from '../config/env';
import { execute, queryAll, queryOne } from '../db/d1';
import { sendPushToUser } from './push';
import { emitRealtimeEvent } from './realtime';
import { generateId } from '../utils/id';
import { normalizeTransferPrefix, stripVietnameseAccents } from '../utils/vietqr-banks';

export type AutoSyncProvider = 'sepay' | 'casso' | 'generic' | 'android_noti';

export type SyncEventStatus =
  | 'credited'
  | 'merged'
  | 'duplicate'
  | 'ignored_no_prefix'
  | 'ignored_outgoing'
  | 'ignored_no_jar';

export interface NormalizedIncomingTx {
  provider: AutoSyncProvider;
  externalTxId: string;
  amount: number;
  direction: 'in' | 'out';
  content: string;
  senderName: string | null;
  gateway: string | null;
}

export interface PiggySettingsRow {
  couple_id: string;
  bank_bin: string | null;
  bank_code: string | null;
  bank_name: string | null;
  account_number: string | null;
  account_name: string | null;
  transfer_prefix: string;
  strict_prefix: number;
  default_jar_id: string | null;
  member_hints_json: string | null;
  webhook_enabled: number;
  webhook_token: string | null;
  webhook_secret: string | null;
  android_noti_enabled: number;
  updated_at: string;
}

export interface CoupleMemberInfo {
  id: string;
  displayName: string;
  tag: 'A' | 'B';
  hints: string[];
}

export interface PiggySyncEventDto {
  id: string;
  provider: AutoSyncProvider;
  amount: number | null;
  memoPreview: string | null;
  status: SyncEventStatus;
  jarId: string | null;
  contributionId: string | null;
  createdAt: string;
}

export interface ParsedBankTextResult {
  isIncoming: boolean;
  isOtpOrNoise: boolean;
  amount: number | null;
  memo: string;
  senderName: string | null;
}

export interface ParsedMemoMatch {
  hasPrefix: boolean;
  jarCode: string | null;
  memberTag: 'A' | 'B' | null;
  transferRef: string | null;
  cleanNote: string | null;
}

export interface AutoSyncIngestResult {
  status: SyncEventStatus;
  amount: number | null;
  jarId: string | null;
  jarTitle: string | null;
  contributionId: string | null;
  contributorUserId: string | null;
  contributorName: string | null;
  transferRef: string | null;
  reason: string;
}

const OTP_OR_NOISE_RE =
  /\b(otp|ma xac thuc|ma bao mat|xac nhan giao dich|smart\s*otp|khuyen mai|uu dai|quang cao|voucher|hoan tien quang cao|han muc the|nhac no)\b/i;

const OUTGOING_HINT_RE =
  /(?:\B-\s*\d|\bgiam\b|\btru\b|\brut tien\b|\bthanh toan thanh cong\b|\bchuyen tien thanh cong\b|\bchuyen khoan thanh cong\b|\bchi tieu\b|\bdebit\b)/i;

const INCOMING_HINT_RE =
  /(?:\+\s*\d|\bcong\s+\d|\bnhan duoc\b|\bnhan tien\b|\btien vao\b|\bcredit\b|\bbd:\s*\+|\bso du tang\b|\bvua chuyen cho ban\b|\bchuyen cho ban\b|\bda chuyen\b)/i;

const SIGNED_PLUS_AMOUNT_RE =
  /\+\s*([0-9]{1,3}(?:[.,][0-9]{3})+|[0-9]{4,12})(?:\s*(?:vnd|vnđ|đ|d\b))?/i;

const LABELED_INCOMING_AMOUNT_RE =
  /(?:cong|nhan duoc|nhan tien|so tien|giao dich|bien dong|chuyen cho ban|da nhan)\s*[:-]?\s*\+?\s*([0-9]{1,3}(?:[.,][0-9]{3})+|[0-9]{4,12})\s*(?:vnd|vnđ|đ|d\b)?/i;

const FALLBACK_VND_AMOUNT_RE =
  /([0-9]{1,3}(?:[.,][0-9]{3})+)\s*(?:vnd|vnđ|đ)\b/i;

function parseVndNumber(raw: string): number | null {
  const digits = raw.replace(/[^0-9]/g, '');
  if (!digits) return null;
  const parsed = Number.parseInt(digits, 10);
  if (!Number.isFinite(parsed) || parsed < 1_000 || parsed > 500_000_000) return null;
  return parsed;
}

/**
 * Parses Vietnamese bank SMS/Notification text (MB, VCB, TCB, BIDV, VietinBank, ACB,
 * TPBank, VPBank, VIB, Sacombank, Timo, Cake, MoMo, ZaloPay, Viettel Money...).
 * Strictly accepts ONLY incoming money (+) and rejects OTPs/ads/outgoing transfers.
 */
export function parseVietnameseBankText(rawText: string): ParsedBankTextResult {
  const normalizedSpace = rawText.replace(/\s+/g, ' ').trim();
  const ascii = stripVietnameseAccents(normalizedSpace);

  if (!normalizedSpace || OTP_OR_NOISE_RE.test(ascii)) {
    return { isIncoming: false, isOtpOrNoise: true, amount: null, memo: '', senderName: null };
  }

  const plusMatch = ascii.match(SIGNED_PLUS_AMOUNT_RE);
  const hasExplicitPlus = Boolean(plusMatch);
  const hasIncomingWord = INCOMING_HINT_RE.test(ascii);
  const hasOutgoingWord = OUTGOING_HINT_RE.test(ascii);

  // Reject clear outgoing messages unless an explicit "+amount" incoming token is present.
  if (hasOutgoingWord && !hasExplicitPlus) {
    return { isIncoming: false, isOtpOrNoise: false, amount: null, memo: normalizedSpace.slice(0, 140), senderName: null };
  }

  if (!hasExplicitPlus && !hasIncomingWord) {
    return { isIncoming: false, isOtpOrNoise: false, amount: null, memo: normalizedSpace.slice(0, 140), senderName: null };
  }

  const amountStr =
    plusMatch?.[1] ??
    ascii.match(LABELED_INCOMING_AMOUNT_RE)?.[1] ??
    ascii.match(FALLBACK_VND_AMOUNT_RE)?.[1] ??
    null;

  const amount = amountStr ? parseVndNumber(amountStr) : null;
  if (!amount) {
    return { isIncoming: false, isOtpOrNoise: false, amount: null, memo: normalizedSpace.slice(0, 140), senderName: null };
  }

  // Extract transfer description after common labels (ND:, Noi dung:, Content:, Loi nhan:, Mo ta:)
  const memoLabelMatch = normalizedSpace.match(
    /(?:ND|N\.D|N[oộ]i\s*dung|Content|L[oờ]i\s*nh[aắ]n|M[oô]\s*t[aả]|Remark|Ref)\s*[:-]\s*(.+)$/i,
  );
  const memo = (memoLabelMatch?.[1] ?? normalizedSpace)
    .replace(/\s*(?:So\s*du|SD|Balance|Thoi\s*gian|Luc|Ma\s*GD|FT\d{6,}).*$/i, '')
    .trim()
    .slice(0, 180);

  // Best-effort sender extraction ("tu NGUYEN VAN A", "NGUYEN VAN A da chuyen...")
  let senderName: string | null = null;
  const fromMatch = ascii.match(/(?:\btu\b|\bfrom\b)\s+([A-Z][A-Z\s]{2,40})(?:\s+(?:chuyen|gui|toi|den|nd|noi dung)|[.,;-]|$)/);
  const leadSenderMatch = ascii.match(/^([A-Z][A-Z\s]{2,40})\s+(?:vua\s+)?(?:da\s+)?chuyen\b/);
  if (fromMatch?.[1]) senderName = fromMatch[1].trim();
  else if (leadSenderMatch?.[1]) senderName = leadSenderMatch[1].trim();

  return {
    isIncoming: true,
    isOtpOrNoise: false,
    amount,
    memo: memo || normalizedSpace.slice(0, 140),
    senderName,
  };
}

/**
 * Extracts `<PREFIX> <JAR_CODE> <A|B><NONCE> [note]` from a transfer description.
 * Tolerates bank formatting quirks (extra spaces, hyphens, bank reference prefixes like "MBVCB...").
 */
export function parsePiggyMemo(rawMemo: string, rawPrefix: string): ParsedMemoMatch {
  const prefix = normalizeTransferPrefix(rawPrefix);
  const ascii = stripVietnameseAccents(rawMemo).replace(/\s+/g, ' ').trim();
  if (!ascii) {
    return { hasPrefix: false, jarCode: null, memberTag: null, transferRef: null, cleanNote: null };
  }

  const escapedPrefix = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Match standalone prefix token (or prefix glued to numeric jar code like HEO1)
  const prefixRe = new RegExp(`(?:^|[\\s.,;:/\\-_|(])${escapedPrefix}(?=$|[\\s.,;:/\\-_0-9])`, 'i');
  const match = prefixRe.exec(ascii);
  if (!match) {
    return { hasPrefix: false, jarCode: null, memberTag: null, transferRef: null, cleanNote: null };
  }

  const startIdx = match.index + match[0].length;
  const tail = ascii.slice(startIdx).replace(/^[\s\-_:/.]+/, '').trim();
  if (!tail) {
    return { hasPrefix: true, jarCode: null, memberTag: null, transferRef: null, cleanNote: null };
  }

  const tokens = tail.split(/[\s\-_]+/).filter(Boolean);
  let jarCode: string | null = null;
  let memberTag: 'A' | 'B' | null = null;
  let nonce: string | null = null;
  let consumed = 0;

  if (tokens[0] && /^[A-Z0-9]{1,10}$/i.test(tokens[0])) {
    jarCode = tokens[0].toUpperCase();
    consumed = 1;
  }

  // Second token can be "A", "B", or "A4K" / "B9M" (member tag + 2-char alphanumeric nonce)
  if (tokens[1]) {
    const tagMatch = tokens[1].toUpperCase().match(/^([AB])([A-Z0-9]{2})?$/);
    if (tagMatch) {
      memberTag = tagMatch[1] as 'A' | 'B';
      nonce = tagMatch[2] ?? null;
      consumed = 2;
    }
  }

  const remainingNote = tokens
    .slice(consumed)
    .join(' ')
    .replace(/\b(?:CT\s*TU|IBFT|NAPAS|QR|FT\d{6,}|TRACE\d+|GD\d{6,}).*$/i, '')
    .trim()
    .slice(0, 120);

  const transferRef = jarCode && memberTag && nonce ? `${jarCode}-${memberTag}${nonce}` : null;

  return {
    hasPrefix: true,
    jarCode,
    memberTag,
    transferRef,
    cleanNote: remainingNote || null,
  };
}

export function extractWebhookTransactions(body: unknown): {
  provider: AutoSyncProvider;
  transactions: NormalizedIncomingTx[];
} {
  if (!body || typeof body !== 'object') {
    return { provider: 'generic', transactions: [] };
  }
  const obj = body as Record<string, unknown>;

  // 1. Casso format: { error: 0, data: [...] }
  if (Array.isArray(obj.data) && (obj.error === 0 || obj.data.some((x) => x && typeof x === 'object' && 'tid' in x))) {
    const txs: NormalizedIncomingTx[] = [];
    for (const item of obj.data) {
      if (!item || typeof item !== 'object') continue;
      const row = item as Record<string, unknown>;
      const rawAmount = Number(row.amount ?? 0);
      const id = String(row.id ?? row.tid ?? '').trim();
      const desc = String(row.description ?? '').trim();
      const sender = typeof row.corresponsiveName === 'string' && row.corresponsiveName.trim()
        ? row.corresponsiveName.trim()
        : null;
      const gateway = typeof row.bankName === 'string' && row.bankName.trim()
        ? row.bankName.trim()
        : typeof row.bankAbbreviation === 'string'
          ? row.bankAbbreviation.trim()
          : 'Casso';
      txs.push({
        provider: 'casso',
        externalTxId: id ? `casso:${id}` : `casso:${Math.abs(Math.round(rawAmount))}:${desc.slice(0, 40)}`,
        amount: Math.round(Math.abs(rawAmount)),
        direction: rawAmount > 0 ? 'in' : 'out',
        content: desc,
        senderName: sender,
        gateway,
      });
    }
    return { provider: 'casso', transactions: txs };
  }

  // 2. SePay format: { id, gateway, transferType, transferAmount, content, description, referenceCode }
  if (
    'transferAmount' in obj ||
    ('transferType' in obj && ('gateway' in obj || 'referenceCode' in obj || 'accountNumber' in obj))
  ) {
    const amount = Math.round(Number(obj.transferAmount ?? 0));
    const direction = String(obj.transferType ?? '').toLowerCase() === 'in' ? 'in' : 'out';
    const content = String(obj.content ?? obj.description ?? '').trim();
    const idVal = obj.id ?? obj.referenceCode ?? '';
    const externalTxId = String(idVal).trim()
      ? `sepay:${String(idVal).trim()}`
      : `sepay:${amount}:${content.slice(0, 40)}`;
    return {
      provider: 'sepay',
      transactions: [
        {
          provider: 'sepay',
          externalTxId,
          amount: Number.isFinite(amount) ? Math.abs(amount) : 0,
          direction,
          content,
          senderName: null,
          gateway: typeof obj.gateway === 'string' && obj.gateway.trim() ? obj.gateway.trim() : 'SePay',
        },
      ],
    };
  }

  // 3. Generic JSON or Raw Notification Text (iOS Shortcuts / MacroDroid / Tasker)
  const rawText = typeof obj.rawText === 'string'
    ? obj.rawText
    : typeof obj.text === 'string' && !('amount' in obj)
      ? obj.text
      : null;

  if (rawText) {
    const parsed = parseVietnameseBankText(rawText);
    const gateway = typeof obj.gateway === 'string'
      ? obj.gateway.trim()
      : typeof obj.bank === 'string'
        ? obj.bank.trim()
        : 'Shortcut';
    const extBase = typeof obj.externalId === 'string' && obj.externalId.trim()
      ? obj.externalId.trim()
      : `${parsed.amount ?? 0}:${stripVietnameseAccents(parsed.memo).slice(0, 48)}`;
    return {
      provider: 'generic',
      transactions: [
        {
          provider: 'generic',
          externalTxId: `generic:${extBase}`,
          amount: parsed.amount ?? 0,
          direction: parsed.isIncoming ? 'in' : 'out',
          content: parsed.memo,
          senderName: parsed.senderName,
          gateway,
        },
      ],
    };
  }

  const amount = Math.round(Number(obj.amount ?? 0));
  const dirRaw = String(obj.transferType ?? obj.direction ?? 'in').toLowerCase();
  const direction: 'in' | 'out' = dirRaw === 'out' || amount < 0 ? 'out' : 'in';
  const content = String(obj.content ?? obj.memo ?? obj.description ?? obj.text ?? '').trim();
  const extId = typeof obj.externalId === 'string' && obj.externalId.trim()
    ? `generic:${obj.externalId.trim()}`
    : `generic:${Math.abs(amount)}:${stripVietnameseAccents(content).slice(0, 48)}`;

  return {
    provider: 'generic',
    transactions: [
      {
        provider: 'generic',
        externalTxId: extId,
        amount: Number.isFinite(amount) ? Math.abs(amount) : 0,
        direction,
        content,
        senderName: typeof obj.senderName === 'string' && obj.senderName.trim() ? obj.senderName.trim() : null,
        gateway: typeof obj.gateway === 'string' && obj.gateway.trim()
          ? obj.gateway.trim()
          : typeof obj.bank === 'string' && obj.bank.trim()
            ? obj.bank.trim()
            : 'Webhook',
      },
    ],
  };
}

export function parseMemberHintsJson(raw: string | null | undefined): Record<string, string[]> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (Array.isArray(v)) {
        out[k] = v
          .map((item) => stripVietnameseAccents(String(item ?? '')).toUpperCase().trim())
          .filter((item) => item.length >= 2)
          .slice(0, 6);
      }
    }
    return out;
  } catch {
    return {};
  }
}

export async function resolveOrderedCoupleMembers(
  db: D1Database,
  coupleId: string,
  hintsJson?: string | null,
): Promise<CoupleMemberInfo[]> {
  const rows = await queryAll<{ id: string; display_name: string | null }>(
    db,
    `SELECT id, display_name FROM users WHERE couple_id = ? ORDER BY created_at ASC, id ASC`,
    [coupleId],
  );
  const customHints = parseMemberHintsJson(hintsJson);
  return rows.slice(0, 2).map((row, idx) => {
    const displayName = (row.display_name || (idx === 0 ? 'Bạn A' : 'Bạn B')).trim();
    const autoNameHint = stripVietnameseAccents(displayName).toUpperCase().trim();
    const hints = Array.from(
      new Set([
        ...(customHints[row.id] ?? []),
        ...(autoNameHint.length >= 3 ? [autoNameHint] : []),
      ]),
    );
    return {
      id: row.id,
      displayName,
      tag: idx === 0 ? 'A' : 'B',
      hints,
    };
  });
}

function resolveContributor(
  members: CoupleMemberInfo[],
  memoTag: 'A' | 'B' | null,
  senderName: string | null,
  fullContent: string,
  fallbackUserId?: string,
): CoupleMemberInfo | null {
  if (members.length === 0) return null;
  if (memoTag) {
    const byTag = members.find((m) => m.tag === memoTag);
    if (byTag) return byTag;
  }

  const haystack = stripVietnameseAccents(`${senderName ?? ''} ${fullContent}`).toUpperCase();
  if (haystack.trim()) {
    const matched = members.filter((m) => m.hints.some((hint) => hint.length >= 3 && haystack.includes(hint)));
    if (matched.length === 1) return matched[0];
  }

  if (fallbackUserId) {
    const byFallback = members.find((m) => m.id === fallbackUserId);
    if (byFallback) return byFallback;
  }
  return members[0];
}

function formatVndSimple(amount: number): string {
  return `${Math.round(amount).toLocaleString('vi-VN')} ₫`;
}

function maskMemoPreview(content: string): string {
  const cleaned = content.replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  // Mask any 6+ consecutive digits that might look like an account or reference number
  return cleaned.replace(/\b\d{6,}\b/g, (m) => `${m.slice(0, 2)}***${m.slice(-2)}`).slice(0, 120);
}

async function recordSyncEvent(
  db: D1Database,
  coupleId: string,
  tx: NormalizedIncomingTx,
  status: SyncEventStatus,
  jarId: string | null,
  contributionId: string | null,
): Promise<void> {
  const now = new Date().toISOString();
  await execute(
    db,
    `INSERT INTO piggy_sync_events
      (id, couple_id, provider, external_tx_id, amount, memo_preview, status, jar_id, contribution_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      generateId(),
      coupleId,
      tx.provider,
      tx.externalTxId.slice(0, 120),
      tx.amount > 0 ? tx.amount : null,
      maskMemoPreview(tx.content),
      status,
      jarId,
      contributionId,
      now,
    ],
  );
  // Keep latest 20 sync events per couple
  await execute(
    db,
    `DELETE FROM piggy_sync_events
     WHERE couple_id = ?
       AND id NOT IN (
         SELECT id FROM piggy_sync_events
         WHERE couple_id = ?
         ORDER BY created_at DESC
         LIMIT 20
       )`,
    [coupleId, coupleId],
  );
}

interface JarLookupRow {
  id: string;
  title: string;
  jar_code: string | null;
  target_amount: number;
}

export async function ingestAutoTransaction(params: {
  env: WorkerEnv;
  config: AppConfig;
  coupleId: string;
  settings: PiggySettingsRow;
  tx: NormalizedIncomingTx;
  fallbackUserId?: string;
  dryRun?: boolean;
}): Promise<AutoSyncIngestResult> {
  const { env, config, coupleId, settings, tx, fallbackUserId, dryRun = false } = params;
  const db = env.DB;

  if (tx.direction !== 'in' || !Number.isFinite(tx.amount) || tx.amount < 1_000 || tx.amount > 500_000_000) {
    if (!dryRun) await recordSyncEvent(db, coupleId, tx, 'ignored_outgoing', null, null);
    return {
      status: 'ignored_outgoing',
      amount: tx.amount || null,
      jarId: null,
      jarTitle: null,
      contributionId: null,
      contributorUserId: null,
      contributorName: null,
      transferRef: null,
      reason: 'Bỏ qua giao dịch tiền ra hoặc số tiền không hợp lệ (< 1.000 ₫).',
    };
  }

  // 1. Idempotency check by external_tx_id
  if (!dryRun && tx.externalTxId) {
    const existingDup = await queryOne<{ id: string; jar_id: string }>(
      db,
      `SELECT id, jar_id FROM piggy_contributions WHERE couple_id = ? AND external_tx_id = ? LIMIT 1`,
      [coupleId, tx.externalTxId],
    );
    if (existingDup) {
      await recordSyncEvent(db, coupleId, tx, 'duplicate', existingDup.jar_id, existingDup.id);
      return {
        status: 'duplicate',
        amount: tx.amount,
        jarId: existingDup.jar_id,
        jarTitle: null,
        contributionId: existingDup.id,
        contributorUserId: null,
        contributorName: null,
        transferRef: null,
        reason: 'Giao dịch đã được ghi nhận trước đó (chống trùng).',
      };
    }
  }

  const parsedMemo = parsePiggyMemo(tx.content, settings.transfer_prefix);
  const strictPrefix = settings.strict_prefix !== 0;

  if (!parsedMemo.hasPrefix && strictPrefix) {
    if (!dryRun) await recordSyncEvent(db, coupleId, tx, 'ignored_no_prefix', null, null);
    return {
      status: 'ignored_no_prefix',
      amount: tx.amount,
      jarId: null,
      jarTitle: null,
      contributionId: null,
      contributorUserId: null,
      contributorName: null,
      transferRef: null,
      reason: `Chế độ An toàn đang bật: bỏ qua vì nội dung chưa có tiền tố "${settings.transfer_prefix}".`,
    };
  }

  const activeJars = await queryAll<JarLookupRow>(
    db,
    `SELECT id, title, jar_code, target_amount FROM piggy_jars
     WHERE couple_id = ? AND deleted_at IS NULL
     ORDER BY updated_at DESC`,
    [coupleId],
  );

  if (activeJars.length === 0) {
    if (!dryRun) await recordSyncEvent(db, coupleId, tx, 'ignored_no_jar', null, null);
    return {
      status: 'ignored_no_jar',
      amount: tx.amount,
      jarId: null,
      jarTitle: null,
      contributionId: null,
      contributorUserId: null,
      contributorName: null,
      transferRef: parsedMemo.transferRef,
      reason: 'Chưa có ống heo nào đang hoạt động để cộng tiền.',
    };
  }

  let targetJar: JarLookupRow | undefined;
  if (parsedMemo.jarCode) {
    targetJar = activeJars.find((j) => (j.jar_code ?? '').toUpperCase() === parsedMemo.jarCode);
  }
  if (!targetJar && settings.default_jar_id) {
    targetJar = activeJars.find((j) => j.id === settings.default_jar_id);
  }
  if (!targetJar) {
    targetJar = activeJars[0];
  }

  const members = await resolveOrderedCoupleMembers(db, coupleId, settings.member_hints_json);
  const contributor = resolveContributor(
    members,
    parsedMemo.memberTag,
    tx.senderName,
    tx.content,
    fallbackUserId,
  );
  const contributorId = contributor?.id ?? fallbackUserId ?? `couple:${coupleId}`;
  const contributorName = contributor?.displayName ?? 'Cặp đôi';
  const sourceValue = tx.provider === 'android_noti' ? 'android_noti' : 'webhook';

  if (dryRun) {
    return {
      status: 'credited',
      amount: tx.amount,
      jarId: targetJar.id,
      jarTitle: targetJar.title,
      contributionId: null,
      contributorUserId: contributorId,
      contributorName,
      transferRef: parsedMemo.transferRef,
      reason: `Khớp ống "${targetJar.title}" · Người góp: ${contributorName} · +${formatVndSimple(tx.amount)}`,
    };
  }

  // 2. Smart anti-double-credit merge: if user manually tapped "Ghi tay ngay" within last 10 mins
  const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  let mergeTarget: { id: string; jar_id: string } | null = null;
  if (parsedMemo.transferRef) {
    mergeTarget = await queryOne<{ id: string; jar_id: string }>(
      db,
      `SELECT id, jar_id FROM piggy_contributions
       WHERE couple_id = ? AND transfer_ref = ? AND external_tx_id IS NULL
       ORDER BY created_at DESC LIMIT 1`,
      [coupleId, parsedMemo.transferRef],
    );
  }
  if (!mergeTarget) {
    mergeTarget = await queryOne<{ id: string; jar_id: string }>(
      db,
      `SELECT id, jar_id FROM piggy_contributions
       WHERE couple_id = ? AND jar_id = ? AND amount = ?
         AND source IN ('manual', 'vietqr')
         AND external_tx_id IS NULL
         AND created_at >= ?
       ORDER BY created_at DESC LIMIT 1`,
      [coupleId, targetJar.id, tx.amount, tenMinutesAgo],
    );
  }

  const now = new Date().toISOString();
  if (mergeTarget) {
    await execute(
      db,
      `UPDATE piggy_contributions
       SET source = ?, external_tx_id = ?, raw_bank_gateway = ?, transfer_ref = COALESCE(transfer_ref, ?)
       WHERE id = ? AND couple_id = ?`,
      [sourceValue, tx.externalTxId, tx.gateway, parsedMemo.transferRef, mergeTarget.id, coupleId],
    );
    await execute(db, `UPDATE piggy_jars SET updated_at = ? WHERE id = ? AND couple_id = ?`, [
      now,
      mergeTarget.jar_id,
      coupleId,
    ]);
    await recordSyncEvent(db, coupleId, tx, 'merged', mergeTarget.jar_id, mergeTarget.id);

    await Promise.allSettled(
      members.map((m) =>
        emitRealtimeEvent(env, m.id, {
          type: 'piggy.updated',
          senderId: contributorId,
          senderName: contributorName,
          jarId: mergeTarget.jar_id,
          contributionId: mergeTarget.id,
          amount: tx.amount,
          transferRef: parsedMemo.transferRef ?? undefined,
          autoSynced: true,
          targetUrl: '/app/piggy-bank',
        }),
      ),
    );

    return {
      status: 'merged',
      amount: tx.amount,
      jarId: mergeTarget.jar_id,
      jarTitle: targetJar.title,
      contributionId: mergeTarget.id,
      contributorUserId: contributorId,
      contributorName,
      transferRef: parsedMemo.transferRef,
      reason: 'Đã khớp & nâng cấp lượt ghi tay gần nhất (không cộng đúp).',
    };
  }

  // 3. Insert new auto-credited contribution
  const contribId = generateId();
  const note = parsedMemo.cleanNote || (tx.gateway ? `Tự động từ ${tx.gateway}` : null);
  await execute(
    db,
    `INSERT INTO piggy_contributions
      (id, jar_id, couple_id, user_id, amount, note, source, external_tx_id, transfer_ref, raw_bank_gateway, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      contribId,
      targetJar.id,
      coupleId,
      contributorId,
      tx.amount,
      note,
      sourceValue,
      tx.externalTxId,
      parsedMemo.transferRef,
      tx.gateway,
      now,
    ],
  );
  await execute(db, `UPDATE piggy_jars SET updated_at = ? WHERE id = ? AND couple_id = ?`, [
    now,
    targetJar.id,
    coupleId,
  ]);
  await recordSyncEvent(db, coupleId, tx, 'credited', targetJar.id, contribId);

  // Realtime SSE + Push to BOTH members so waiting banners resolve instantly!
  const totalsRow = await queryOne<{ total: number | null }>(
    db,
    `SELECT SUM(amount) AS total FROM piggy_contributions WHERE couple_id = ? AND jar_id = ?`,
    [coupleId, targetJar.id],
  );
  const totalSaved = Number(totalsRow?.total ?? tx.amount);
  const completedNow = targetJar.target_amount > 0 && totalSaved >= targetJar.target_amount;

  const pushTitle = completedNow
    ? `🎉 Đủ 100% quỹ "${targetJar.title}" rồi!`
    : `🏦 Tự động cộng +${formatVndSimple(tx.amount)}`;
  const pushBody = `${contributorName} góp vào "${targetJar.title}"${tx.gateway ? ` qua ${tx.gateway}` : ''} · Tổng ${formatVndSimple(totalSaved)}`;

  await Promise.allSettled(
    members.map(async (m) => {
      await emitRealtimeEvent(env, m.id, {
        type: 'piggy.updated',
        senderId: contributorId,
        senderName: contributorName,
        jarId: targetJar.id,
        contributionId: contribId,
        amount: tx.amount,
        transferRef: parsedMemo.transferRef ?? undefined,
        autoSynced: true,
        targetUrl: '/app/piggy-bank',
      });
      await sendPushToUser(env, config, m.id, {
        title: pushTitle,
        body: pushBody,
        url: '/app/piggy-bank',
        targetUrl: '/app/piggy-bank',
        tag: `piggy-auto-${coupleId}`,
        kind: 'reminder',
        actionType: 'reminder',
        type: 'piggy',
        senderName: contributorName,
      });
    }),
  );

  return {
    status: 'credited',
    amount: tx.amount,
    jarId: targetJar.id,
    jarTitle: targetJar.title,
    contributionId: contribId,
    contributorUserId: contributorId,
    contributorName,
    transferRef: parsedMemo.transferRef,
    reason: `Đã tự động cộng +${formatVndSimple(tx.amount)} vào "${targetJar.title}".`,
  };
}

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import type { WorkerEnv } from '../config/env';
import { createTestD1Database, MemoryR2Bucket } from '../db/sqlite-test-d1';
import { signJwt } from '../utils/crypto';
import { resetMemoryRateLimits } from '../utils/rate-limit';
import type {
  PiggyBankSettingsDto,
  PiggyBankSummaryDto,
  PiggyExpenseDto,
  PiggyJarDto,
} from './piggy-bank';

describe('Piggy Bank VietQR & Auto-Sync API (/api/piggy-bank)', () => {
  const secret = 'test-jwt-secret-key-min-32-chars!!';
  let db: D1Database;
  let env: WorkerEnv;
  let tokenA1: string;
  let tokenA2: string;
  let tokenB1: string;

  beforeEach(async () => {
    vi.restoreAllMocks();
    resetMemoryRateLimits();
    db = createTestD1Database();
    env = {
      DB: db,
      STORAGE: new MemoryR2Bucket() as unknown as R2Bucket,
      NODE_ENV: 'test',
      JWT_SECRET: secret,
    } as unknown as WorkerEnv;

    const now = '2026-12-25T10:00:00.000Z';
    await db
      .prepare('INSERT INTO couples (id, code, streak, created_at, updated_at) VALUES (?, ?, 12, ?, ?)')
      .bind('couple_a', 'PB0001', now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO users (id, display_name, partner_name, email, role, status, couple_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'user', 'active', ?, ?, ?)`,
      )
      .bind('user_a1', 'Đức Thiện', 'Thúy Hà', 'thien@example.com', 'couple_a', now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO users (id, display_name, partner_name, email, role, status, couple_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'user', 'active', ?, ?, ?)`,
      )
      .bind('user_a2', 'Thúy Hà', 'Đức Thiện', 'ha@example.com', 'couple_a', now, now)
      .run();

    await db
      .prepare('INSERT INTO couples (id, code, streak, created_at, updated_at) VALUES (?, ?, 2, ?, ?)')
      .bind('couple_b', 'PB0002', now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO users (id, display_name, partner_name, email, role, status, couple_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'user', 'active', ?, ?, ?)`,
      )
      .bind('user_b1', 'Nam', 'Mai', 'nam@example.com', 'couple_b', now, now)
      .run();

    tokenA1 = await signJwt({ sub: 'user_a1', role: 'user' }, secret, 3600);
    tokenA2 = await signJwt({ sub: 'user_a2', role: 'user' }, secret, 3600);
    tokenB1 = await signJwt({ sub: 'user_b1', role: 'user' }, secret, 3600);
  });

  const authed = (token: string, method: string, path: string, body?: unknown) =>
    createApp().fetch(
      new Request(`https://api.couple.io.vn${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }),
      env,
    );

  const postWebhook = (webhookUrl: string, body: unknown, headers: Record<string, string> = {}) =>
    createApp().fetch(
      new Request(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...headers,
        },
        body: JSON.stringify(body),
      }),
      env,
    );

  it('supports open-ended jars (targetAmount: null), dual contributions, treat/split expenses, and strict couple isolation', async () => {
    // Open-ended jar without fixed target
    const openJarRes = await authed(tokenA1, 'POST', '/api/piggy-bank/jars', {
      title: 'Quỹ tiết kiệm tự do',
      emoji: '🐷',
      targetAmount: null,
    });
    expect(openJarRes.status).toBe(201);
    const { jar: openJar } = (await openJarRes.json()) as { jar: PiggyJarDto };
    expect(openJar.targetAmount).toBeNull();
    expect(openJar.percent).toBeNull();
    expect(openJar.isCompleted).toBe(false);
    expect(openJar.jarCode).toBe('H1');

    // Targeted jar
    const createJarRes = await authed(tokenA1, 'POST', '/api/piggy-bank/jars', {
      title: 'Đà Lạt săn mây 3N2Đ',
      emoji: '🌲',
      targetAmount: 5_000_000,
      jarCode: 'DALAT',
    });
    expect(createJarRes.status).toBe(201);
    const { jar } = (await createJarRes.json()) as { jar: PiggyJarDto };
    expect(jar.jarCode).toBe('DALAT');
    expect(jar.percent).toBe(0);

    const c1Res = await authed(tokenA1, 'POST', `/api/piggy-bank/jars/${jar.id}/contributions`, {
      amount: 2_000_000,
      note: 'Góp vé xe',
      source: 'vietqr',
    });
    expect(c1Res.status).toBe(201);

    const c2Res = await authed(tokenA2, 'POST', `/api/piggy-bank/jars/${jar.id}/contributions`, {
      amount: 3_000_000,
      note: 'Thưởng cuối năm',
    });
    expect(c2Res.status).toBe(201);
    const { jar: doneJar } = (await c2Res.json()) as { jar: PiggyJarDto };
    expect(doneJar.totalSaved).toBe(5_000_000);
    expect(doneJar.percent).toBe(100);
    expect(doneJar.isCompleted).toBe(true);

    // Expenses
    await authed(tokenA2, 'POST', '/api/piggy-bank/expenses', {
      title: 'Bạc xỉu sáng sớm',
      amount: 118_000,
      mode: 'treat',
      venueId: 'phe-la',
      venueName: 'Phê La',
    });
    await authed(tokenA1, 'POST', '/api/piggy-bank/expenses', {
      title: '2 vé xem phim tối',
      amount: 300_000,
      mode: 'split',
      venueId: 'cgv',
      venueName: 'CGV Cinemas',
    });

    const getRes = await authed(tokenA1, 'GET', '/api/piggy-bank');
    const data = (await getRes.json()) as {
      jars: PiggyJarDto[];
      expenses: PiggyExpenseDto[];
      summary: PiggyBankSummaryDto;
      settings: PiggyBankSettingsDto;
    };
    expect(data.jars).toHaveLength(2);
    expect(data.summary.totalSaved).toBe(5_000_000);
    expect(data.summary.splitBalanceForMe).toBe(150_000);
    expect(data.settings.transferPrefix).toBe('HEO');
    expect(data.settings.strictPrefix).toBe(true);
    expect(data.settings.myMemberTag).toBe('A');
    expect(data.settings.partnerMemberTag).toBe('B');

    // Couple B isolation
    const otherGet = await authed(tokenB1, 'GET', '/api/piggy-bank');
    const otherData = (await otherGet.json()) as { jars: PiggyJarDto[] };
    expect(otherData.jars).toHaveLength(0);
    expect((await authed(tokenB1, 'DELETE', `/api/piggy-bank/jars/${jar.id}`)).status).toBe(404);
  });

  it('handles couple bank settings, SePay/Casso/Generic webhooks, Safe Mode vs Dedicated mode, dedup & manual merge', async () => {
    const jar1 = (
      (await (
        await authed(tokenA1, 'POST', '/api/piggy-bank/jars', {
          title: 'Ống chung',
          targetAmount: null,
          jarCode: 'H1',
        })
      ).json()) as { jar: PiggyJarDto }
    ).jar;
    const jar2 = (
      (await (
        await authed(tokenA1, 'POST', '/api/piggy-bank/jars', {
          title: 'Đi Phú Quốc',
          targetAmount: 4_000_000,
          jarCode: 'PQ',
        })
      ).json()) as { jar: PiggyJarDto }
    ).jar;

    // Configure shared real bank account + enable webhook + strict Safe Mode
    const settingsRes = await authed(tokenA1, 'PUT', '/api/piggy-bank/settings', {
      bankAccount: {
        bankBin: '970422',
        bankCode: 'MB',
        bankName: 'MB Bank',
        accountNumber: '0987654321',
        accountName: 'Nguyễn Đức Thiện',
      },
      transferPrefix: 'HEO',
      strictPrefix: true,
      defaultJarId: jar1.id,
      webhookEnabled: true,
      androidNotiEnabled: true,
    });
    expect(settingsRes.status).toBe(200);
    const { settings } = (await settingsRes.json()) as { settings: PiggyBankSettingsDto };
    expect(settings.bankAccount?.accountName).toBe('NGUYEN DUC THIEN');
    expect(settings.webhookUrl).toContain('/api/webhooks/piggy/');
    expect(settings.webhookSecret).toBeTruthy();

    // Unauthorized webhook rejected when secret doesn't match
    const badAuth = await postWebhook(settings.webhookUrl!, {
      id: 1,
      transferType: 'in',
      transferAmount: 100_000,
      content: 'HEO PQ B4K',
    });
    expect(badAuth.status).toBe(401);

    // 1. SePay incoming with HEO PQ B4K -> credits jar2 as partner (user_a2 = tag B)
    const sepayRes = await postWebhook(
      settings.webhookUrl!,
      {
        id: 92704,
        gateway: 'MBBank',
        transferType: 'in',
        transferAmount: 250_000,
        content: 'MBVCB.123 HEO PQ B4K ve may bay',
        referenceCode: 'FT2401',
      },
      { Authorization: `Apikey ${settings.webhookSecret}` },
    );
    expect(sepayRes.status).toBe(200);
    const sepayJson = (await sepayRes.json()) as { success: boolean; results: Array<{ status: string; jarId: string; contributorUserId: string }> };
    expect(sepayJson.success).toBe(true);
    expect(sepayJson.results[0].status).toBe('credited');
    expect(sepayJson.results[0].jarId).toBe(jar2.id);
    expect(sepayJson.results[0].contributorUserId).toBe('user_a2');

    // Duplicate SePay replay -> idempotent duplicate, balance unchanged
    const dupRes = await postWebhook(
      settings.webhookUrl!,
      {
        id: 92704,
        gateway: 'MBBank',
        transferType: 'in',
        transferAmount: 250_000,
        content: 'MBVCB.123 HEO PQ B4K ve may bay',
      },
      { Authorization: `Apikey ${settings.webhookSecret}` },
    );
    const dupJson = (await dupRes.json()) as { results: Array<{ status: string }> };
    expect(dupJson.results[0].status).toBe('duplicate');

    // 2. Personal salary transfer WITHOUT HEO prefix -> ignored in Safe Mode
    const personalRes = await postWebhook(
      settings.webhookUrl!,
      {
        id: 92705,
        gateway: 'MBBank',
        transferType: 'in',
        transferAmount: 15_000_000,
        content: 'CONG TY THANH TOAN LUONG THANG 12',
      },
      { Authorization: `Apikey ${settings.webhookSecret}` },
    );
    const personalJson = (await personalRes.json()) as { results: Array<{ status: string }> };
    expect(personalJson.results[0].status).toBe('ignored_no_prefix');

    // 3. Outgoing transfer -> always ignored
    const outRes = await postWebhook(
      settings.webhookUrl!,
      {
        id: 92706,
        gateway: 'MBBank',
        transferType: 'out',
        transferAmount: 500_000,
        content: 'HEO H1 A9Z',
      },
      { Authorization: `Apikey ${settings.webhookSecret}` },
    );
    const outJson = (await outRes.json()) as { results: Array<{ status: string }> };
    expect(outJson.results[0].status).toBe('ignored_outgoing');

    // 4. Anti-double-credit merge: user manually logs vietqr with transferRef H1-A7P, then Casso webhook arrives
    const manualRes = await authed(tokenA1, 'POST', `/api/piggy-bank/jars/${jar1.id}/contributions`, {
      amount: 150_000,
      note: 'Cafe sang',
      source: 'vietqr',
      transferRef: 'H1-A7P',
    });
    expect(manualRes.status).toBe(201);

    const cassoRes = await postWebhook(
      settings.webhookUrl!,
      {
        error: 0,
        data: [
          {
            id: 6785,
            tid: 'FT9988',
            amount: 150_000,
            description: 'HEO H1 A7P Cafe sang',
            bankName: 'Vietcombank',
            corresponsiveName: 'NGUYEN DUC THIEN',
          },
        ],
      },
      { 'secure-token': settings.webhookSecret! },
    );
    const cassoJson = (await cassoRes.json()) as { error: number; results: Array<{ status: string }> };
    expect(cassoJson.error).toBe(0);
    expect(cassoJson.results[0].status).toBe('merged');

    // Verify jar1 only has 150_000 (not 300_000!) and source upgraded to webhook
    const afterMerge = (await (await authed(tokenA1, 'GET', '/api/piggy-bank')).json()) as {
      jars: PiggyJarDto[];
    };
    const updatedJar1 = afterMerge.jars.find((j) => j.id === jar1.id)!;
    expect(updatedJar1.totalSaved).toBe(150_000);
    expect(updatedJar1.lastContribution?.source).toBe('webhook');

    // 5. Switch to Dedicated Fund Account mode (strictPrefix = false) -> accepts incoming without prefix into defaultJarId
    await authed(tokenA1, 'PUT', '/api/piggy-bank/settings', { strictPrefix: false });
    const rawShortcutRes = await postWebhook(
      settings.webhookUrl!,
      {
        rawText: 'TK 0987654321 +300,000 VND luc 12:30. ND: THUY HA chuyen tien an uong',
        bank: 'MB Bank',
        externalId: 'sc-1',
      },
      { 'x-webhook-secret': settings.webhookSecret! },
    );
    const rawJson = (await rawShortcutRes.json()) as { results: Array<{ status: string; jarId: string; contributorUserId: string }> };
    expect(rawJson.results[0].status).toBe('credited');
    expect(rawJson.results[0].jarId).toBe(jar1.id);
    expect(rawJson.results[0].contributorUserId).toBe('user_a2');

    // 6. Android NotificationListener endpoint & reassign contribution contributor
    const androidRes = await authed(tokenA1, 'POST', '/api/piggy-bank/auto-sync/android-notification', {
      packageName: 'com.mbmobile',
      bankName: 'MB Bank',
      amount: 200_000,
      content: 'HEO PQ A2M gop di choi',
      rawHash: 'sha256-hash-android-001',
    });
    expect(androidRes.status).toBe(200);
    const androidJson = (await androidRes.json()) as { result: { status: string; contributionId: string; jarId: string } };
    expect(androidJson.result.status).toBe('credited');
    expect(androidJson.result.jarId).toBe(jar2.id);

    // Reassign that contribution to partner
    const reassignRes = await authed(
      tokenA1,
      'PATCH',
      `/api/piggy-bank/jars/${jar2.id}/contributions/${androidJson.result.contributionId}`,
      { contributor: 'partner' },
    );
    expect(reassignRes.status).toBe(200);
    const { jar: reassignedJar } = (await reassignRes.json()) as { jar: PiggyJarDto };
    expect(reassignedJar.partnerSaved).toBe(450_000);

    // Dry-run test endpoint blocks OTP and parses real notification cleanly
    const otpTest = await authed(tokenA1, 'POST', '/api/piggy-bank/auto-sync/test', {
      rawText: 'Ma OTP xac thuc giao dich +500,000 VND la 123456',
    });
    expect(((await otpTest.json()) as { result: { status: string } }).result.status).toBe('ignored_outgoing');

    const okTest = await authed(tokenA1, 'POST', '/api/piggy-bank/auto-sync/test', {
      rawText: 'MB Bank: TK 9999 +100,000 VND. ND: HEO PQ A1B test',
    });
    const okTestJson = (await okTest.json()) as { result: { status: string; jarId: string; amount: number } };
    expect(okTestJson.result.status).toBe('credited');
    expect(okTestJson.result.jarId).toBe(jar2.id);
    expect(okTestJson.result.amount).toBe(100_000);
  });
});

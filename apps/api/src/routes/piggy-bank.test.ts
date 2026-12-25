import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import type { WorkerEnv } from '../config/env';
import { createTestD1Database, MemoryR2Bucket } from '../db/sqlite-test-d1';
import { signJwt } from '../utils/crypto';
import type { PiggyBankSummaryDto, PiggyExpenseDto, PiggyJarDto } from './piggy-bank';

describe('Piggy Bank & Date Fund API (/api/piggy-bank)', () => {
  const secret = 'test-jwt-secret-key-min-32-chars!!';
  let db: D1Database;
  let env: WorkerEnv;
  let tokenA1: string;
  let tokenA2: string;
  let tokenB1: string;

  beforeEach(async () => {
    vi.restoreAllMocks();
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

  it('supports jar CRUD, dual contributions, treat/split expenses, and strict couple isolation', async () => {
    const createJarRes = await authed(tokenA1, 'POST', '/api/piggy-bank/jars', {
      title: 'Đà Lạt săn mây 3N2Đ',
      emoji: '🌲',
      targetAmount: 5_000_000,
    });
    expect(createJarRes.status).toBe(201);
    const { jar } = (await createJarRes.json()) as { jar: PiggyJarDto };
    expect(jar.title).toBe('Đà Lạt săn mây 3N2Đ');
    expect(jar.percent).toBe(0);

    // Couple A1 contributes 2,000,000 and Couple A2 contributes 3,000,000 -> reaches 100%
    const c1Res = await authed(tokenA1, 'POST', `/api/piggy-bank/jars/${jar.id}/contributions`, {
      amount: 2_000_000,
      note: 'Góp vé xe',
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

    // Record 1 treat expense (by A2) and 1 split expense (fronted by A1)
    const exp1Res = await authed(tokenA2, 'POST', '/api/piggy-bank/expenses', {
      title: 'Bạc xỉu sáng sớm',
      amount: 118_000,
      mode: 'treat',
      venueId: 'phe-la',
      venueName: 'Phê La',
    });
    expect(exp1Res.status).toBe(201);

    const exp2Res = await authed(tokenA1, 'POST', '/api/piggy-bank/expenses', {
      title: '2 vé xem phim tối',
      amount: 300_000,
      mode: 'split',
      venueId: 'cgv',
      venueName: 'CGV Cinemas',
    });
    expect(exp2Res.status).toBe(201);

    // Inspect summary from A1 perspective
    const getRes = await authed(tokenA1, 'GET', '/api/piggy-bank');
    expect(getRes.status).toBe(200);
    const data = (await getRes.json()) as {
      jars: PiggyJarDto[];
      expenses: PiggyExpenseDto[];
      summary: PiggyBankSummaryDto;
    };
    expect(data.jars).toHaveLength(1);
    expect(data.summary.totalSaved).toBe(5_000_000);
    expect(data.summary.myTotalSaved).toBe(2_000_000);
    expect(data.summary.partnerTotalSaved).toBe(3_000_000);
    expect(data.summary.completedJarCount).toBe(1);
    expect(data.summary.myTreatCount).toBe(0);
    expect(data.summary.partnerTreatCount).toBe(1);
    expect(data.summary.splitBalanceForMe).toBe(150_000);

    // Couple B cannot see or mutate Couple A's jars/expenses
    const otherGet = await authed(tokenB1, 'GET', '/api/piggy-bank');
    const otherData = (await otherGet.json()) as { jars: PiggyJarDto[]; expenses: PiggyExpenseDto[] };
    expect(otherData.jars).toHaveLength(0);
    expect(otherData.expenses).toHaveLength(0);

    const forbiddenContrib = await authed(tokenB1, 'POST', `/api/piggy-bank/jars/${jar.id}/contributions`, {
      amount: 50_000,
    });
    expect(forbiddenContrib.status).toBe(404);

    const forbiddenDelete = await authed(tokenB1, 'DELETE', `/api/piggy-bank/jars/${jar.id}`);
    expect(forbiddenDelete.status).toBe(404);

    // Owner soft-deletes jar
    const delRes = await authed(tokenA1, 'DELETE', `/api/piggy-bank/jars/${jar.id}`);
    expect(delRes.status).toBe(200);
    const afterDel = (await (await authed(tokenA1, 'GET', '/api/piggy-bank')).json()) as { jars: PiggyJarDto[] };
    expect(afterDel.jars).toHaveLength(0);
  });

  it('validates and stores MoMo share links, supports PATCH jar, momo contribution source, and undo delete', async () => {
    // Reject non-MoMo phishing URL
    const badRes = await authed(tokenA1, 'POST', '/api/piggy-bank/jars', {
      title: 'Quỹ giả',
      targetAmount: 500_000,
      momoUrl: 'https://momo.vn.evil.com/fake',
    });
    expect(badRes.status).toBe(400);

    // Extract & normalize URL from pasted MoMo share message
    const createRes = await authed(tokenA1, 'POST', '/api/piggy-bank/jars', {
      title: 'Phú Quốc 2026',
      emoji: '🏝️',
      targetAmount: 4_000_000,
      momoUrl: 'Mời bạn tham gia Quỹ nhóm "Phú Quốc 2026" trên MoMo: http://link.momo.vn/pq2026.',
    });
    expect(createRes.status).toBe(201);
    const { jar } = (await createRes.json()) as { jar: PiggyJarDto };
    expect(jar.momoUrl).toBe('https://link.momo.vn/pq2026');

    // Couple A2 records a MoMo-sourced contribution
    const contribRes = await authed(tokenA2, 'POST', `/api/piggy-bank/jars/${jar.id}/contributions`, {
      amount: 1_000_000,
      note: 'Chuyển qua Quỹ nhóm',
      source: 'momo',
    });
    expect(contribRes.status).toBe(201);
    const { jar: afterContrib } = (await contribRes.json()) as { jar: PiggyJarDto };
    expect(afterContrib.lastContribution?.source).toBe('momo');
    expect(afterContrib.totalSaved).toBe(1_000_000);
    const contribId = afterContrib.lastContribution!.id;

    // PATCH jar updates title, target, and clears momoUrl
    const patchRes = await authed(tokenA1, 'PATCH', `/api/piggy-bank/jars/${jar.id}`, {
      title: 'Phú Quốc 4N3Đ',
      targetAmount: 5_000_000,
      momoUrl: '',
    });
    expect(patchRes.status).toBe(200);
    const { jar: patched } = (await patchRes.json()) as { jar: PiggyJarDto };
    expect(patched.title).toBe('Phú Quốc 4N3Đ');
    expect(patched.targetAmount).toBe(5_000_000);
    expect(patched.momoUrl).toBeNull();

    // Couple B cannot PATCH or delete Couple A's contribution
    const forbiddenPatch = await authed(tokenB1, 'PATCH', `/api/piggy-bank/jars/${jar.id}`, {
      title: 'Hack',
    });
    expect(forbiddenPatch.status).toBe(404);
    const forbiddenUndo = await authed(
      tokenB1,
      'DELETE',
      `/api/piggy-bank/jars/${jar.id}/contributions/${contribId}`,
    );
    expect(forbiddenUndo.status).toBe(404);

    // Couple A1 undoes the contribution and totals recalculate
    const undoRes = await authed(
      tokenA1,
      'DELETE',
      `/api/piggy-bank/jars/${jar.id}/contributions/${contribId}`,
    );
    expect(undoRes.status).toBe(200);
    const { jar: afterUndo } = (await undoRes.json()) as { jar: PiggyJarDto };
    expect(afterUndo.totalSaved).toBe(0);
    expect(afterUndo.percent).toBe(0);
    expect(afterUndo.recentContributions).toHaveLength(0);
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import { resolveConfig, type WorkerEnv, type WorkersAiBinding } from '../config/env';
import { createTestD1Database, MemoryR2Bucket } from '../db/sqlite-test-d1';
import type { ChatMessageRow, UserRow } from '../db/types';
import { signJwt } from '../utils/crypto';
import {
  BOI_BOT_USER_ID,
  ensureBoiBotUser,
  handleBoiReply,
  isImageGenerationRequest,
  runBoiHealthCheck,
  shouldInvokeBoi,
} from './gemini-boi';

describe('@boi Hybrid AI Assistant (Gemini 3.x + Cloudflare Workers AI)', () => {
  const secret = 'test-jwt-secret-key-min-32-chars!!';
  let db: D1Database;
  let env: WorkerEnv;
  let token1: string;
  let token2: string;
  let user1: UserRow;
  let user2: UserRow;

  const makeTrigger = (id: string, text = '@boi tối nay hai đứa ăn gì ở Sài Gòn?'): ChatMessageRow => {
    const now = new Date().toISOString();
    return {
      id,
      couple_id: 'couple_ai',
      sender_id: 'u_minh',
      sender_name: 'Minh',
      type: 'text',
      text,
      image_url: null,
      storage_path: null,
      attachments_json: '[]',
      reply_to_message_id: null,
      reply_to_json: null,
      referenced_checkin_id: null,
      referenced_checkin_json: null,
      system_event_json: null,
      reactions_json: '[]',
      read_by_json: '["u_minh"]',
      edited_at: null,
      edit_history_json: '[]',
      deleted_at: null,
      client_mutation_id: null,
      created_at: now,
      updated_at: now,
    };
  };

  beforeEach(async () => {
    db = createTestD1Database();
    env = {
      DB: db,
      STORAGE: new MemoryR2Bucket() as unknown as R2Bucket,
      NODE_ENV: 'test',
      JWT_SECRET: secret,
      ADMIN_JWT_SECRET: 'test-admin-hub-secret-key-min-32-chars!',
      ADMIN_EMAIL: 'admin@couple.io.vn',
      ADMIN_PASSWORD: 'StrongAdminPassword123',
      GEMINI_API_KEY: 'test-gemini-key',
      GEMINI_MODEL: 'gemini-4-hydrogen',
      GEMINI_FALLBACK_MODEL: 'gemini-3.5-flash-lite',
      WORKERS_AI_MODEL: '@cf/aisingapore/gemma-sea-lion-v4-27b-it',
      GEMINI_DAILY_LIMIT: '3',
    } as unknown as WorkerEnv;

    const now = new Date().toISOString();
    await db
      .prepare('INSERT INTO couples (id, code, streak, love_start_date, created_at, updated_at) VALUES (?, ?, 7, ?, ?, ?)')
      .bind('couple_ai', 'BOI999', '2025-02-14', now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO users (id, display_name, partner_name, email, role, status, couple_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'user', 'active', ?, ?, ?)`,
      )
      .bind('u_minh', 'Minh', 'Lan', 'minh@example.com', 'couple_ai', now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO users (id, display_name, partner_name, email, role, status, couple_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'user', 'active', ?, ?, ?)`,
      )
      .bind('u_lan', 'Lan', 'Minh', 'lan@example.com', 'couple_ai', now, now)
      .run();

    user1 = (await db.prepare('SELECT * FROM users WHERE id = ?').bind('u_minh').first<UserRow>())!;
    user2 = (await db.prepare('SELECT * FROM users WHERE id = ?').bind('u_lan').first<UserRow>())!;
    token1 = await signJwt({ userId: 'u_minh', coupleId: 'couple_ai', role: 'user' }, secret);
    token2 = await signJwt({ userId: 'u_lan', coupleId: 'couple_ai', role: 'user' }, secret);
  });

  it('detects boi/@boi mentions, direct replies, and smart auto-assist questions without interrupting partner chat', () => {
    // Explicit mentions (both compact "boi" and legacy "@boi")
    expect(shouldInvokeBoi('boi tối nay ăn gì?')).toBe(true);
    expect(shouldInvokeBoi('Ê BOI gợi ý quán cafe đi')).toBe(true);
    expect(shouldInvokeBoi('@boi tối nay ăn gì?')).toBe(true);
    expect(shouldInvokeBoi('Gọi boi!')).toBe(true);
    expect(shouldInvokeBoi('Còn món nào khác không?', BOI_BOT_USER_ID)).toBe(true);
    expect(shouldInvokeBoi('   ', BOI_BOT_USER_ID)).toBe(false);

    // Smart auto-assist WITHOUT mentioning "boi"
    expect(shouldInvokeBoi('hôm nay thời tiết thế nào')).toBe(true);
    expect(shouldInvokeBoi('mai có mưa không?')).toBe(true);
    expect(shouldInvokeBoi('tối nay ăn gì nhỉ')).toBe(true);
    expect(shouldInvokeBoi('gợi ý quán cafe đẹp gần đây')).toBe(true);
    expect(shouldInvokeBoi('giải thích hộ định lý Pythagoras')).toBe(true);

    // Must NOT false-positive on Vietnamese words or partner-to-partner chat
    expect(shouldInvokeBoi('email@boil.com không phải bot')).toBe(false);
    expect(shouldInvokeBoi('Chiều nay đi bơi không?')).toBe(false);
    expect(shouldInvokeBoi('Nhớ bôi kem chống nắng nhé')).toBe(false);
    expect(shouldInvokeBoi('Xin chào em yêu')).toBe(false);
    expect(shouldInvokeBoi('Anh ơi tối nay ăn gì')).toBe(false);
    expect(shouldInvokeBoi('Em ơi hôm nay trời có mưa không')).toBe(false);
    expect(shouldInvokeBoi('Hôm nay trời mưa buồn quá')).toBe(false);
  });

  it('sends x-goog-api-key header + thinkingLevel minimal, strips leading model turns, filters thought parts, falls back to tier 2, and allows both partners to delete', async () => {
    const triggerMsg = makeTrigger('msg_ask_1');

    // Oldest message is from Boi (model) -> must be stripped so Gemini contents begins with user
    await ensureBoiBotUser(db);
    await db
      .prepare(
        `INSERT INTO chat_messages (id, couple_id, sender_id, sender_name, type, text, read_by_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'text', ?, '["u_minh"]', ?, ?)`,
      )
      .bind('msg_00_bot', 'couple_ai', BOI_BOT_USER_ID, 'Boi', 'Tin cũ của Boi ở đầu cửa sổ', '2026-12-01T09:00:00.000Z', '2026-12-01T09:00:00.000Z')
      .run();
    await db
      .prepare(
        `INSERT INTO chat_messages (id, couple_id, sender_id, sender_name, type, text, read_by_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'text', ?, '["u_minh"]', ?, ?)`,
      )
      .bind('msg_01_prev', 'couple_ai', 'u_lan', 'Lan', 'Hôm nay trời mưa mát quá', '2026-12-01T10:00:00.000Z', '2026-12-01T10:00:00.000Z')
      .run();
    await db
      .prepare(
        `INSERT INTO chat_messages (id, couple_id, sender_id, sender_name, type, text, read_by_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'text', ?, '["u_minh"]', ?, ?)`,
      )
      .bind(triggerMsg.id, 'couple_ai', 'u_minh', 'Minh', triggerMsg.text, triggerMsg.created_at, triggerMsg.updated_at)
      .run();

    const calledUrls: string[] = [];
    const calledHeaders: Array<Record<string, string>> = [];
    const requestBodies: Array<Record<string, unknown>> = [];
    let lastRequestBody: Record<string, unknown> = {};
    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('api.open-meteo.com')) {
        return new Response(JSON.stringify({ current: { temperature_2m: 28, weather_code: 2 } }), { status: 200 });
      }
      calledUrls.push(url);
      calledHeaders.push((init?.headers ?? {}) as Record<string, string>);
      lastRequestBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      requestBodies.push(lastRequestBody);
      if (url.includes('gemini-4-hydrogen:')) {
        return new Response('Rate limited', { status: 429 });
      }
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  { text: 'Suy nghĩ nội bộ không được hiển thị', thought: true },
                  { text: 'Trời mưa mát thế này Minh với Lan đi ăn lẩu bò hoặc bánh tráng nướng là hết sảy nha!' },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    const reply = await handleBoiReply({
      env,
      config: resolveConfig(env),
      coupleId: 'couple_ai',
      triggerMessage: triggerMsg,
      triggerUser: user1,
      partner: user2,
      fetcher: mockFetch,
    });

    expect(reply).not.toBeNull();
    expect(reply!.sender_id).toBe(BOI_BOT_USER_ID);
    expect(reply!.text).toContain('lẩu bò');
    expect(reply!.text).not.toContain('Suy nghĩ nội bộ');

    // Verify URL has no raw API key query param & uses x-goog-api-key header (search tool off by default on Free Tier)
    expect(calledUrls).toHaveLength(2);
    expect(calledUrls[0]).toContain('gemini-4-hydrogen:generateContent');
    expect(calledUrls[0]).not.toContain('key=');
    expect(calledUrls[1]).toContain('gemini-3.5-flash-lite:generateContent');
    expect(calledHeaders[0]['x-goog-api-key']).toBe('test-gemini-key');
    expect(requestBodies[0].tools).toBeUndefined();

    // Verify thinkingConfig (gemini-4-hydrogen -> low without temperature/topP, flash-lite -> minimal), VN timestamp & leading model message stripped
    const tier1GenCfg = requestBodies[0].generationConfig as {
      thinkingConfig?: { thinkingLevel?: string };
      maxOutputTokens?: number;
      temperature?: number;
      topP?: number;
    };
    expect(tier1GenCfg.thinkingConfig?.thinkingLevel).toBe('low');
    expect(tier1GenCfg.maxOutputTokens).toBe(8192);
    expect(tier1GenCfg.temperature).toBeUndefined();
    expect(tier1GenCfg.topP).toBeUndefined();
    const genCfg = lastRequestBody.generationConfig as { thinkingConfig?: { thinkingLevel?: string }; maxOutputTokens?: number };
    expect(genCfg.thinkingConfig?.thinkingLevel).toBe('minimal');
    expect(genCfg.maxOutputTokens).toBe(2560);
    expect(JSON.stringify(requestBodies[0].systemInstruction)).toContain('giờ Việt Nam UTC+7');
    expect(JSON.stringify(requestBodies[0].systemInstruction)).toContain('sơ đồ tư duy');
    const contents = lastRequestBody.contents as Array<{ role: string; parts: Array<{ text: string }> }>;
    expect(contents[0].role).toBe('user');
    expect(JSON.stringify(contents)).not.toContain('Tin cũ của Boi ở đầu cửa sổ');
    expect(JSON.stringify(lastRequestBody)).toContain('trời mưa mát quá');

    const sysEvent = JSON.parse(reply!.system_event_json ?? '{}') as { provider?: string; model?: string };
    expect(sysEvent.provider).toBe('gemini');
    expect(sysEvent.model).toBe('gemini-3.5-flash-lite');

    // Partner (Lan, not the trigger user) MUST also be allowed to delete @boi's message
    const app = createApp();
    const delRes = await app.request(
      `http://localhost/api/messages/${reply!.id}`,
      { method: 'DELETE', headers: { Authorization: `Bearer ${token2}` } },
      env,
    );
    expect(delRes.status).toBe(200);

    // Ensure system_bot_boi is excluded from admin user list
    const adminToken = await signJwt(
      {
        sub: 'admin',
        role: 'admin',
        email: 'duongdanh245@gmail.com',
        iss: 'admin.aiths.cloud',
        aud: 'check-in-love',
      },
      env.ADMIN_JWT_SECRET!,
      60,
    );
    const adminRes = await app.request('http://localhost/api/admin/users', {
      headers: { Authorization: `Bearer ${adminToken}` },
    }, env);
    expect(adminRes.status).toBe(200);
    const adminJson = (await adminRes.json()) as { users: Array<{ id: string }> };
    expect(adminJson.users.map((u) => u.id)).not.toContain(BOI_BOT_USER_ID);
    expect(adminJson.users).toHaveLength(2);
    expect(token1).toBeTruthy();
  });

  it('falls back to Cloudflare Workers AI (tier 3) when Gemini tier 1 & 2 fail, and skips tier 2 on 400 geo-block', async () => {
    const aiRunMock = vi.fn(async (_model: string, _inputs: Record<string, unknown>) => ({
      response: '<think>reasoning</think>Hai đứa ra quán ốc nóng ở quận 4 ăn cho ấm bụng nha!',
    }));
    const envWithAi: WorkerEnv = {
      ...env,
      AI: { run: aiRunMock } as WorkersAiBinding,
    };

    // Case A: Tier 1 (429) -> Tier 2 (503) -> Tier 3 Workers AI
    const fetchAllFail = vi.fn(async () => new Response('Upstream busy', { status: 503 })) as unknown as typeof fetch;
    const replyA = await handleBoiReply({
      env: envWithAi,
      config: resolveConfig(envWithAi),
      coupleId: 'couple_ai',
      triggerMessage: makeTrigger('msg_w1', '@boi ăn gì giờ?'),
      triggerUser: user1,
      partner: user2,
      fetcher: fetchAllFail,
    });
    expect(fetchAllFail).toHaveBeenCalledTimes(2);
    expect(aiRunMock).toHaveBeenCalledTimes(1);
    expect(aiRunMock.mock.calls[0][0]).toBe('@cf/aisingapore/gemma-sea-lion-v4-27b-it');
    expect(replyA!.text).toBe('Hai đứa ra quán ốc nóng ở quận 4 ăn cho ấm bụng nha!');
    expect(JSON.parse(replyA!.system_event_json ?? '{}')).toMatchObject({
      provider: 'workers_ai',
      model: '@cf/aisingapore/gemma-sea-lion-v4-27b-it',
    });

    // Case B: Tier 1 returns 400 geo-block -> jump straight to Tier 3 without calling Tier 2
    aiRunMock.mockClear();
    const fetchGeoBlocked = vi.fn(async () =>
      new Response(JSON.stringify({ error: { code: 400, status: 'FAILED_PRECONDITION', message: 'User location is not supported for the API use.' } }), { status: 400 }),
    ) as unknown as typeof fetch;

    const replyB = await handleBoiReply({
      env: envWithAi,
      config: resolveConfig(envWithAi),
      coupleId: 'couple_ai',
      triggerMessage: makeTrigger('msg_w2', '@boi kể chuyện vui'),
      triggerUser: user1,
      partner: user2,
      fetcher: fetchGeoBlocked,
    });
    expect(fetchGeoBlocked).toHaveBeenCalledTimes(1);
    expect(aiRunMock).toHaveBeenCalledTimes(1);
    expect(replyB!.text).toContain('quán ốc nóng');
  });

  it('does not burn daily quota when all providers fail, and enforces quota once replies succeed', async () => {
    const envLimit1 = { ...env, GEMINI_DAILY_LIMIT: '1' };
    const failFetch = vi.fn(async () => new Response('Service down', { status: 503 })) as unknown as typeof fetch;

    // All tiers fail -> returns friendly fallback message AND does NOT consume the 1 daily quota
    const failedReply = await handleBoiReply({
      env: envLimit1,
      config: resolveConfig(envLimit1),
      coupleId: 'couple_ai',
      triggerMessage: makeTrigger('msg_fail_1', '@boi ơi'),
      triggerUser: user1,
      partner: user2,
      fetcher: failFetch,
    });
    expect(failedReply?.text).toContain('hơi lag mạng');
    expect(JSON.parse(failedReply!.system_event_json ?? '{}').provider).toBe('error');

    // Now provider recovers -> quota should still allow 1 successful reply
    const okFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Chuyện vui số 1!' }] } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    ) as unknown as typeof fetch;

    const firstOk = await handleBoiReply({
      env: envLimit1,
      config: resolveConfig(envLimit1),
      coupleId: 'couple_ai',
      triggerMessage: makeTrigger('msg_ok_1', '@boi kể chuyện vui'),
      triggerUser: user1,
      partner: user2,
      fetcher: okFetch,
    });
    expect(firstOk?.text).toBe('Chuyện vui số 1!');

    // Next call hits daily quota limit = 1
    const overQuota = await handleBoiReply({
      env: envLimit1,
      config: resolveConfig(envLimit1),
      coupleId: 'couple_ai',
      triggerMessage: makeTrigger('msg_ok_2', '@boi kể tiếp'),
      triggerUser: user1,
      partner: user2,
      fetcher: okFetch,
    });
    expect(overQuota?.text).toContain('cạn pin');
    expect(okFetch).toHaveBeenCalledTimes(1);

    // Missing BOTH GEMINI_API_KEY and env.AI -> graceful setup message
    const envNoAi = { ...env, GEMINI_API_KEY: '', AI: undefined };
    const noAiReply = await handleBoiReply({
      env: envNoAi,
      config: resolveConfig(envNoAi),
      coupleId: 'couple_ai',
      triggerMessage: makeTrigger('msg_no_key', '@boi test'),
      triggerUser: user1,
      partner: user2,
    });
    expect(noAiReply?.text).toContain('GEMINI_API_KEY');
  });

  it('exposes admin-only POST /api/admin/boi/health diagnostics without leaking GEMINI_API_KEY', async () => {
    const aiMock: WorkersAiBinding = {
      run: vi.fn(async () => ({ choices: [{ message: { content: 'Boi sẵn sàng!' } }] })),
    };
    const report = await runBoiHealthCheck(
      { ...env, AI: aiMock },
      resolveConfig(env),
      {
        cfColo: 'SIN',
        cfCountry: 'VN',
        fetcher: vi.fn(async (input: RequestInfo | URL) => {
          const url = String(input);
          if (url.includes('/v1beta/models?')) {
            return new Response(JSON.stringify({ models: [{ name: 'models/gemini-4-hydrogen', supportedGenerationMethods: ['generateContent'] }] }), { status: 200 });
          }
          if (url.includes('gemini-4-hydrogen')) {
            return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Chào hai bạn!' }] } }] }), { status: 200 });
          }
          return new Response('Quota exceeded', { status: 429 });
        }) as unknown as typeof fetch,
      },
    );

    expect(report.ok).toBe(true);
    expect(report.cfColo).toBe('SIN');
    expect(report.geminiApiKeyConfigured).toBe(true);
    expect(report.workersAiBindingConfigured).toBe(true);
    expect(report.availableGeminiModels).toContain('gemini-4-hydrogen');
    expect(report.tiers).toHaveLength(3);
    expect(report.tiers[0]).toMatchObject({ tier: 1, provider: 'gemini', model: 'gemini-4-hydrogen', ok: true, status: 200 });
    expect(report.tiers[1]).toMatchObject({ tier: 2, provider: 'gemini', model: 'gemini-3.5-flash-lite', ok: false, status: 429 });
    expect(report.tiers[2]).toMatchObject({ tier: 3, provider: 'workers_ai', model: '@cf/aisingapore/gemma-sea-lion-v4-27b-it', ok: true, status: 200 });
    expect(JSON.stringify(report)).not.toContain('test-gemini-key');

    // Weather question automatically fetches live Open-Meteo forecast and injects into system prompt
    let weatherSystemPrompt = '';
    const weatherFetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('api.open-meteo.com')) {
        return new Response(
          JSON.stringify({
            current: { temperature_2m: 19.2, apparent_temperature: 18.5, relative_humidity_2m: 72, weather_code: 2 },
            daily: {
              time: ['2026-12-06', '2026-12-07'],
              weather_code: [2, 61],
              temperature_2m_min: [15.4, 14.1],
              temperature_2m_max: [23.6, 20.8],
              precipitation_probability_max: [15, 70],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      const parsedBody = JSON.parse(String(init?.body ?? '{}')) as { systemInstruction?: { parts?: Array<{ text?: string }> } };
      weatherSystemPrompt = parsedBody.systemInstruction?.parts?.[0]?.text ?? '';
      return new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Hà Nội hôm nay 15-24°C ít mưa, ngày mai 14-21°C có khả năng mưa 70% nha!' }] } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    const weatherReply = await handleBoiReply({
      env,
      config: resolveConfig(env),
      coupleId: 'couple_ai',
      triggerMessage: makeTrigger('msg_weather', '@boi thời tiết Hà Nội hôm nay và ngày mai thế nào?'),
      triggerUser: user1,
      partner: user2,
      fetcher: weatherFetcher,
    });
    expect(weatherSystemPrompt).toContain('Open-Meteo');
    expect(weatherSystemPrompt).toContain('Hà Nội');
    expect(weatherSystemPrompt).toContain('15–24°C');
    expect(weatherSystemPrompt).toContain('xác suất mưa 70%');
    expect(weatherReply?.text).toContain('70%');

    // Route rejects non-admin user
    const app = createApp();
    const forbiddenRes = await app.request(
      'http://localhost/api/admin/boi/health',
      { method: 'POST', headers: { Authorization: `Bearer ${token1}` } },
      env,
    );
    expect([401, 403]).toContain(forbiddenRes.status);
  });

  it('saves user location via PATCH /api/me and uses it in @boi weather & dining recommendations', async () => {
    const app = createApp();
    const patchRes = await app.request(
      'http://localhost/api/me',
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token1}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          locationName: 'Quận Hải Châu, Đà Nẵng',
          locationLat: 16.0678,
          locationLon: 108.2208,
        }),
      },
      env,
    );
    expect(patchRes.status).toBe(200);
    const patchJson = (await patchRes.json()) as { user: { locationName?: string; locationLat?: number; locationLon?: number } };
    expect(patchJson.user.locationName).toBe('Quận Hải Châu, Đà Nẵng');
    expect(patchJson.user.locationLat).toBe(16.0678);

    const updatedUser1 = (await db.prepare('SELECT * FROM users WHERE id = ?').bind('u_minh').first<UserRow>())!;
    let capturedWeatherUrl = '';
    let capturedSysPrompt = '';
    const locFetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('api.open-meteo.com')) {
        capturedWeatherUrl = url;
        return new Response(
          JSON.stringify({
            current: { temperature_2m: 26, weather_code: 1 },
            daily: {
              time: ['2026-12-13'],
              weather_code: [1],
              temperature_2m_min: [22],
              temperature_2m_max: [28],
              precipitation_probability_max: [10],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      const body = JSON.parse(String(init?.body ?? '{}')) as { systemInstruction?: { parts?: Array<{ text?: string }> } };
      capturedSysPrompt = body.systemInstruction?.parts?.[0]?.text ?? '';
      return new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Ở Hải Châu Đà Nẵng tối nay trời mát 26°C, hai bạn đi ăn mì Quảng hoặc bánh tráng cuốn thịt heo nhé!' }] } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    const reply = await handleBoiReply({
      env,
      config: resolveConfig(env),
      coupleId: 'couple_ai',
      triggerMessage: makeTrigger('msg_loc_food', '@boi tối nay ăn gì ngon nhỉ?'),
      triggerUser: updatedUser1,
      partner: user2,
      fetcher: locFetcher,
    });

    expect(capturedWeatherUrl).toContain('latitude=16.0678&longitude=108.2208');
    expect(capturedSysPrompt).toContain('Quận Hải Châu, Đà Nẵng');
    expect(reply?.text).toContain('Đà Nẵng');
  });

  it('retries without thinkingConfig when Gemini rejects Thinking level with a space-separated 400 error', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const retryFetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const parsed = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      bodies.push(parsed);
      if (bodies.length === 1) {
        return new Response(
          JSON.stringify({
            error: {
              code: 400,
              message: 'Thinking level MINIMAL is not supported for this model. Please retry with other thinking level.',
              status: 'INVALID_ARGUMENT',
            },
          }),
          { status: 400, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Chào hai bạn trẻ nha!' }] } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    const reply = await handleBoiReply({
      env,
      config: resolveConfig(env),
      coupleId: 'couple_ai',
      triggerMessage: makeTrigger('msg_retry_think', '@boi chào một câu'),
      triggerUser: user1,
      partner: user2,
      fetcher: retryFetch,
    });

    expect(bodies).toHaveLength(2);
    expect((bodies[0].generationConfig as { thinkingConfig?: unknown }).thinkingConfig).toEqual({ thinkingLevel: 'low' });
    expect((bodies[1].generationConfig as { thinkingConfig?: unknown }).thinkingConfig).toBeUndefined();
    expect(reply?.text).toBe('Chào hai bạn trẻ nha!');
  });

  it('detects image generation requests accurately without colliding with text mindmaps or partner chat', () => {
    expect(isImageGenerationRequest('boi vẽ ảnh hai đứa uống trà sữa')).toBe(true);
    expect(isImageGenerationRequest('@boi tạo ảnh mèo đội vương miện')).toBe(true);
    expect(isImageGenerationRequest('vẽ ảnh cặp đôi dưới mưa hoa anh đào')).toBe(true);
    expect(isImageGenerationRequest('tạo hình chibi hai đứa ôm nhau')).toBe(true);
    expect(shouldInvokeBoi('vẽ ảnh cặp đôi dưới mưa hoa anh đào')).toBe(true);

    // Must NOT treat text mindmaps or direct partner chat as image generation
    expect(isImageGenerationRequest('boi vẽ sơ đồ tư duy về du lịch Đà Lạt')).toBe(false);
    expect(isImageGenerationRequest('anh ơi vẽ ảnh đi')).toBe(false);
    expect(isImageGenerationRequest('hôm nay em vừa vẽ bức tranh đẹp lắm')).toBe(false);
    expect(isImageGenerationRequest('boi thời tiết Hà Nội hôm nay sao?')).toBe(false);
  });

  it('generates images via Gemini image tier and falls back to Cloudflare Workers AI Flux when Gemini image tiers fail', async () => {
    // Minimal valid 1x1 PNG bytes (base64)
    const tinyPngB64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

    // Case 1: Gemini Image Tier 1 succeeds -> saves to R2 and inserts type='image' chat_message
    const calledUrls: string[] = [];
    const geminiImageFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calledUrls.push(url);
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        generationConfig?: { responseModalities?: string[]; maxOutputTokens?: number };
      };
      expect(body.generationConfig?.responseModalities).toEqual(['TEXT', 'IMAGE']);
      expect(body.generationConfig?.maxOutputTokens).toBeUndefined();
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  { text: 'Ảnh hai bạn ở Đà Lạt đây nè!' },
                  { inlineData: { mimeType: 'image/png', data: tinyPngB64 } },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    const reply1 = await handleBoiReply({
      env,
      config: resolveConfig(env),
      coupleId: 'couple_ai',
      triggerMessage: makeTrigger('msg_img_1', 'boi vẽ ảnh hai đứa uống cà phê ở Đà Lạt'),
      triggerUser: user1,
      partner: user2,
      fetcher: geminiImageFetch,
    });

    expect(calledUrls).toHaveLength(1);
    expect(calledUrls[0]).toContain('gemini-3.1-flash-lite-image:generateContent');
    expect(reply1).not.toBeNull();
    expect(reply1!.type).toBe('image');
    expect(reply1!.image_url).toMatch(/\/uploads\/messages\/.+\.png$/);
    expect(reply1!.storage_path).toMatch(/^messages\/.+\.png$/);
    expect(reply1!.text).toContain('Đà Lạt');
    expect(JSON.parse(reply1!.system_event_json ?? '{}')).toMatchObject({
      kind: 'ai_boi',
      provider: 'gemini',
      model: 'gemini-3.1-flash-lite-image',
      mediaKind: 'image',
    });

    // Case 2: Both Gemini image tiers fail (429) -> falls back to Cloudflare Workers AI Flux
    const aiMock: WorkersAiBinding = {
      run: vi.fn(async (model: string) => {
        if (model.includes('flux')) {
          return { image: tinyPngB64 };
        }
        return { response: 'A cute pastel corgi wearing a crown' };
      }),
    };
    const envWithAi: WorkerEnv = { ...env, AI: aiMock };
    const failGeminiFetch = vi.fn(async () => new Response('Quota exceeded', { status: 429 })) as unknown as typeof fetch;

    const reply2 = await handleBoiReply({
      env: envWithAi,
      config: resolveConfig(envWithAi),
      coupleId: 'couple_ai',
      triggerMessage: makeTrigger('msg_img_2', 'boi tạo ảnh chú chó corgi đội vương miện'),
      triggerUser: user1,
      partner: user2,
      fetcher: failGeminiFetch,
    });

    expect(reply2).not.toBeNull();
    expect(reply2!.type).toBe('image');
    expect(reply2!.storage_path).toMatch(/^messages\/.+\.png$/);
    expect(JSON.parse(reply2!.system_event_json ?? '{}')).toMatchObject({
      kind: 'ai_boi',
      provider: 'workers_ai',
      model: '@cf/black-forest-labs/flux-1-schnell',
      mediaKind: 'image',
    });

    // Case 3: Health check with testImage: true probes image tiers
    const health = await runBoiHealthCheck(
      envWithAi,
      resolveConfig(envWithAi),
      {
        testImage: true,
        fetcher: vi.fn(async (input: RequestInfo | URL) => {
          const url = String(input);
          if (url.includes('/v1beta/models?')) {
            return new Response(
              JSON.stringify({
                models: [
                  { name: 'models/gemini-4-hydrogen', supportedGenerationMethods: ['generateContent'] },
                  { name: 'models/gemini-3.1-flash-lite-image', supportedGenerationMethods: ['generateContent'] },
                  { name: 'models/gemini-nano-banana-2.1', supportedGenerationMethods: ['generateContent'] },
                ],
              }),
              { status: 200 },
            );
          }
          if (url.includes('image') || url.includes('banana')) {
            return new Response(
              JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: tinyPngB64 } }] } }] }),
              { status: 200 },
            );
          }
          return new Response(
            JSON.stringify({ candidates: [{ content: { parts: [{ text: 'OK' }] } }] }),
            { status: 200 },
          );
        }) as unknown as typeof fetch,
      },
    );

    expect(health.availableImageModels).toEqual(['gemini-3.1-flash-lite-image', 'gemini-nano-banana-2.1']);
    expect(health.imageTiers).toHaveLength(3);
    expect(health.imageTiers?.every((t) => t.ok && (t.bytes ?? 0) > 0)).toBe(true);
  });
});

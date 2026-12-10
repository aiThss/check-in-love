import { createHmac, generateKeyPairSync } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import type { WorkerEnv } from '../config/env';
import { createTestD1Database, MemoryR2Bucket } from '../db/sqlite-test-d1';
import { computeSha256Hex } from '../services/app-update';

function makeFakeApkBytes(payload = 'hello-check-in-love-apk'): Uint8Array {
  const body = new TextEncoder().encode(payload);
  const out = new Uint8Array(4 + body.length);
  out[0] = 0x50; // P
  out[1] = 0x4b; // K
  out[2] = 0x03;
  out[3] = 0x04;
  out.set(body, 4);
  return out;
}

function signGithubPayload(secret: string, body: string): string {
  const hex = createHmac('sha256', secret).update(body).digest('hex');
  return `sha256=${hex}`;
}

describe('Real-time app-update API, R2 APK mirror & GitHub webhook', () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const fakeServiceAccount = JSON.stringify({
    project_id: 'check-in-love-test',
    client_email: 'fcm-test@check-in-love-test.iam.gserviceaccount.com',
    private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  });

  const WEBHOOK_SECRET = 'test-github-webhook-secret-32chars!';
  const PUBLISH_SECRET = 'test-release-publish-secret-32chars!';

  let db: D1Database;
  let storage: MemoryR2Bucket;
  let sseEvents: Array<{ userId: string; payload: Record<string, unknown> }>;
  let env: WorkerEnv;
  const app = createApp();

  beforeEach(async () => {
    db = createTestD1Database();
    storage = new MemoryR2Bucket();
    sseEvents = [];

    const mockHub = {
      idFromName: (name: string) => name as unknown as DurableObjectId,
      get: (id: DurableObjectId) => ({
        fetch: async (_url: string, init?: RequestInit) => {
          sseEvents.push({
            userId: String(id),
            payload: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
          });
          return new Response('ok', { status: 200 });
        },
      }),
    } as unknown as DurableObjectNamespace;

    env = {
      DB: db,
      STORAGE: storage as unknown as R2Bucket,
      REALTIME_HUB: mockHub,
      NODE_ENV: 'test',
      PUBLIC_BASE_URL: 'https://api.couple.io.vn',
      JWT_SECRET: 'test-jwt-secret-key-min-32-chars!!',
      ADMIN_JWT_SECRET: 'test-admin-jwt-secret-key-min-32-chars!',
      FCM_SERVICE_ACCOUNT_JSON: fakeServiceAccount,
      GITHUB_WEBHOOK_SECRET: WEBHOOK_SECRET,
      RELEASE_PUBLISH_SECRET: PUBLISH_SECRET,
    } as unknown as WorkerEnv;

    const now = new Date().toISOString();
    await db
      .prepare(
        `INSERT INTO users (id, display_name, partner_name, email, email_aliases_json, password_hash, avatar_url,
           trusted_devices_json, fcm_tokens_json, reminder_enabled, reminder_time, reminder_timezone, role, status,
           couple_id, created_at, updated_at)
         VALUES
           ('u1', 'Minh', 'Linh', 'm@test.vn', '[]', NULL, NULL, '[]', '["tok_1"]', 0, '20:30', 'Asia/Ho_Chi_Minh', 'user', 'active', NULL, ?, ?),
           ('u2', 'Linh', 'Minh', 'l@test.vn', '[]', NULL, NULL, '[]', '[]', 0, '20:30', 'Asia/Ho_Chi_Minh', 'user', 'active', NULL, ?, ?)`,
      )
      .bind(now, now, now, now)
      .run();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function mockFcmAndGithubApk(apkBytes: Uint8Array) {
    const fcmSent: Array<{ token: string; data: Record<string, string> }> = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('oauth2.googleapis.com/token')) {
        return new Response(JSON.stringify({ access_token: 'mock-access-token', expires_in: 3600 }), { status: 200 });
      }
      if (url.includes('fcm.googleapis.com/v1/projects/')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as {
          message: { token: string; data: Record<string, string> };
        };
        fcmSent.push(body.message);
        return new Response(JSON.stringify({ name: 'projects/test/messages/1' }), { status: 200 });
      }
      if (url.startsWith('https://github.com/aiThss/check-in-love/releases/download/')) {
        const copy = new Uint8Array(apkBytes.byteLength);
        copy.set(apkBytes);
        return new Response(copy, { status: 200 });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });
    return fcmSent;
  }

  it('publishes signed APK to R2, exposes /latest without GitHub, streams Range 206, and pushes FCM + SSE immediately', async () => {
    const apkBytes = makeFakeApkBytes('apk-v005-release-binary-content');
    const sha256 = await computeSha256Hex(apkBytes);
    const fcmSent = mockFcmAndGithubApk(apkBytes);

    // 1. Rejects unauthorized publish
    const unauth = await app.request('http://localhost/api/app-update/publish', { method: 'POST' }, env);
    expect(unauth.status).toBe(401);

    // 2. Rejects bad APK magic bytes
    const badForm = new FormData();
    badForm.set('version', '0.0.5');
    badForm.set('file', new File([new TextEncoder().encode('not-a-zip')], 'bad.apk'));
    const badRes = await app.request(
      'http://localhost/api/app-update/publish',
      { method: 'POST', headers: { Authorization: `Bearer ${PUBLISH_SECRET}` }, body: badForm },
      env,
    );
    expect(badRes.status).toBe(400);

    // 3. Rejects SHA-256 mismatch
    const mismatchForm = new FormData();
    mismatchForm.set('version', '0.0.5');
    mismatchForm.set('sha256', '0'.repeat(64));
    mismatchForm.set('file', new File([apkBytes], 'app-release.apk'));
    const mismatchRes = await app.request(
      'http://localhost/api/app-update/publish',
      { method: 'POST', headers: { Authorization: `Bearer ${PUBLISH_SECRET}` }, body: mismatchForm },
      env,
    );
    expect(mismatchRes.status).toBe(400);

    // 4. Valid publish stores APK in R2 & broadcasts FCM + SSE immediately
    const okForm = new FormData();
    okForm.set('version', '0.0.5');
    okForm.set('versionCode', '5');
    okForm.set('sha256', sha256);
    okForm.set('githubApkUrl', 'https://github.com/aiThss/check-in-love/releases/download/v0.0.5/app-release.apk');
    okForm.set('notes', 'Cập nhật real-time + tải siêu nhanh qua Cloudflare R2');
    okForm.set('file', new File([apkBytes], 'app-release.apk', { type: 'application/vnd.android.package-archive' }));

    const pubRes = await app.request(
      'http://localhost/api/app-update/publish',
      { method: 'POST', headers: { Authorization: `Bearer ${PUBLISH_SECRET}` }, body: okForm },
      env,
    );
    expect(pubRes.status).toBe(200);
    const pubJson = (await pubRes.json()) as {
      ok: boolean;
      notified: boolean;
      mirrorApkUrl: string;
      broadcast: { fcmSent: number; sseSent: number };
      release: { version: string; source: string; sha256: string; apkUrl: string };
    };
    expect(pubJson.ok).toBe(true);
    expect(pubJson.notified).toBe(true);
    expect(pubJson.release.version).toBe('0.0.5');
    expect(pubJson.release.source).toBe('r2');
    expect(pubJson.release.sha256).toBe(sha256);
    expect(pubJson.release.apkUrl).toBe('https://api.couple.io.vn/api/app-update/download/v0.0.5/app-release.apk');
    expect(pubJson.broadcast.fcmSent).toBe(1);
    expect(pubJson.broadcast.sseSent).toBe(2);
    expect(fcmSent).toHaveLength(1);
    expect(fcmSent[0].data.actionType).toBe('app_update');
    expect(fcmSent[0].data.version).toBe('0.0.5');
    expect(sseEvents.map((e) => e.userId).sort()).toEqual(['u1', 'u2']);
    expect(sseEvents[0].payload.type).toBe('app.update');

    // 5. GET /api/app-update/latest serves straight from D1 without calling GitHub
    const latestRes = await app.request('http://localhost/api/app-update/latest', { method: 'GET' }, env);
    expect(latestRes.status).toBe(200);
    expect(latestRes.headers.get('cache-control')).toContain('max-age=30');
    const latestJson = (await latestRes.json()) as { version: string; apkUrl: string; sha256: string; source: string };
    expect(latestJson).toMatchObject({
      version: '0.0.5',
      apkUrl: 'https://api.couple.io.vn/api/app-update/download/v0.0.5/app-release.apk',
      sha256,
      source: 'r2',
    });

    // 6. GET full APK download from R2
    const dlRes = await app.request(
      'http://localhost/api/app-update/download/v0.0.5/app-release.apk',
      { method: 'GET' },
      env,
    );
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers.get('content-type')).toBe('application/vnd.android.package-archive');
    expect(dlRes.headers.get('accept-ranges')).toBe('bytes');
    expect(new Uint8Array(await dlRes.arrayBuffer())).toEqual(apkBytes);

    // 7. HEAD & Range 206 support (for DownloadManager resume)
    const headRes = await app.request(
      'http://localhost/api/app-update/download/latest/app-release.apk',
      { method: 'HEAD' },
      env,
    );
    expect(headRes.status).toBe(200);
    expect(headRes.headers.get('content-length')).toBe(String(apkBytes.byteLength));

    const rangeRes = await app.request(
      'http://localhost/api/app-update/download/v0.0.5/app-release.apk',
      { method: 'GET', headers: { Range: 'bytes=0-7' } },
      env,
    );
    expect(rangeRes.status).toBe(206);
    expect(rangeRes.headers.get('content-range')).toBe(`bytes 0-7/${apkBytes.byteLength}`);
    expect(new Uint8Array(await rangeRes.arrayBuffer())).toEqual(apkBytes.slice(0, 8));

    // 8. Non-mirrored version falls back via 302 to GitHub Releases
    const fallbackRes = await app.request(
      'http://localhost/api/app-update/download/v0.0.3/app-release.apk',
      { method: 'GET' },
      env,
    );
    expect(fallbackRes.status).toBe(302);
    expect(fallbackRes.headers.get('location')).toBe(
      'https://github.com/aiThss/check-in-love/releases/download/v0.0.3/app-release.apk',
    );
  });

  it('verifies GitHub webhook HMAC-SHA256, mirrors APK into R2, and triggers instant push once', async () => {
    const apkBytes = makeFakeApkBytes('apk-v006-from-github-webhook');
    const sha256 = await computeSha256Hex(apkBytes);
    const fcmSent = mockFcmAndGithubApk(apkBytes);

    const payloadStr = JSON.stringify({
      action: 'published',
      release: {
        tag_name: 'v0.0.6',
        draft: false,
        prerelease: false,
        body: `Check IN Love v0.0.6\n\nSHA-256: ${sha256}`,
        published_at: '2026-12-11T01:00:00Z',
        assets: [
          {
            name: 'app-release.apk',
            browser_download_url: 'https://github.com/aiThss/check-in-love/releases/download/v0.0.6/app-release.apk',
            size: apkBytes.byteLength,
            digest: `sha256:${sha256}`,
          },
        ],
      },
    });

    // Rejects invalid signature
    const badSig = await app.request(
      'http://localhost/api/webhooks/github-release',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-GitHub-Event': 'release',
          'X-Hub-Signature-256': 'sha256=' + 'f'.repeat(64),
        },
        body: payloadStr,
      },
      env,
    );
    expect(badSig.status).toBe(401);

    // Accepts ping event
    const pingBody = JSON.stringify({ zen: 'Keep it logically awesome.' });
    const pingRes = await app.request(
      'http://localhost/api/webhooks/github-release',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-GitHub-Event': 'ping',
          'X-Hub-Signature-256': signGithubPayload(WEBHOOK_SECRET, pingBody),
        },
        body: pingBody,
      },
      env,
    );
    expect(pingRes.status).toBe(200);
    expect(await pingRes.json()).toEqual({ ok: true, pong: true });

    // Accepts valid release webhook -> mirrors to R2 + pushes immediately
    const okRes = await app.request(
      'http://localhost/api/webhooks/github-release',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-GitHub-Event': 'release',
          'X-Hub-Signature-256': signGithubPayload(WEBHOOK_SECRET, payloadStr),
        },
        body: payloadStr,
      },
      env,
    );
    expect(okRes.status).toBe(200);
    const okJson = (await okRes.json()) as {
      ok: boolean;
      version: string;
      mirroredToR2: boolean;
      notified: boolean;
      broadcast: { fcmSent: number };
    };
    expect(okJson).toMatchObject({
      ok: true,
      version: '0.0.6',
      mirroredToR2: true,
      notified: true,
      broadcast: { fcmSent: 1 },
    });
    expect(fcmSent).toHaveLength(1);

    // Duplicate webhook delivery for same version does NOT re-spam push
    const dupRes = await app.request(
      'http://localhost/api/webhooks/github-release',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-GitHub-Event': 'release',
          'X-Hub-Signature-256': signGithubPayload(WEBHOOK_SECRET, payloadStr),
        },
        body: payloadStr,
      },
      env,
    );
    expect(dupRes.status).toBe(200);
    const dupJson = (await dupRes.json()) as { notified: boolean };
    expect(dupJson.notified).toBe(false);
    expect(fcmSent).toHaveLength(1);
  });
});

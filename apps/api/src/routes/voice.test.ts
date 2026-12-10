import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import type { WorkerEnv } from '../config/env';
import { createTestD1Database, MemoryR2Bucket } from '../db/sqlite-test-d1';
import { signJwt } from '../utils/crypto';

function makeFakeWebmAudio(totalBytes = 128): File {
  const bytes = new Uint8Array(totalBytes);
  // EBML WebM magic bytes: 1A 45 DF A3
  bytes[0] = 0x1a;
  bytes[1] = 0x45;
  bytes[2] = 0xdf;
  bytes[3] = 0xa3;
  for (let i = 4; i < totalBytes; i += 1) bytes[i] = i & 0xff;
  return new File([bytes], 'voice.webm', { type: 'audio/webm' });
}

function makeFakeJpeg(): File {
  const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);
  return new File([bytes], 'photo.jpg', { type: 'image/jpeg' });
}

describe('Voice Whisper API (Chat 60s + Polaroid 15s + R2 Range 206)', () => {
  const secret = 'test-jwt-secret-key-min-32-chars!!';
  let db: D1Database;
  let env: WorkerEnv;
  let tokenA1: string;
  let tokenB1: string;

  beforeEach(async () => {
    db = createTestD1Database();
    env = {
      DB: db,
      STORAGE: new MemoryR2Bucket() as unknown as R2Bucket,
      NODE_ENV: 'test',
      JWT_SECRET: secret,
    } as unknown as WorkerEnv;

    const now = '2026-12-10T10:00:00.000Z';
    await db
      .prepare('INSERT INTO couples (id, code, streak, created_at, updated_at) VALUES (?, ?, 3, ?, ?)')
      .bind('couple_a', 'VC0001', now, now)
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
    await db
      .prepare('INSERT INTO couples (id, code, streak, created_at, updated_at) VALUES (?, ?, 1, ?, ?)')
      .bind('couple_b', 'VC0002', now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO users (id, display_name, partner_name, email, role, status, couple_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'user', 'active', ?, ?, ?)`,
      )
      .bind('user_b1', 'Nam', 'Mai', 'nam@example.com', 'couple_b', now, now)
      .run();

    tokenA1 = await signJwt({ sub: 'user_a1', role: 'user' }, secret, 3600);
    tokenB1 = await signJwt({ sub: 'user_b1', role: 'user' }, secret, 3600);
  });

  it('uploads Chat voice note, streams signed audio with HTTP 206 Range + 416 guard, and enforces ownership', async () => {
    const app = createApp();
    const form = new FormData();
    form.append('audio', makeFakeWebmAudio(128));
    form.append('durationMs', '14500');
    form.append('waveform', JSON.stringify([0.2, 0.8, 0.5, 0.9]));

    const res = await app.fetch(
      new Request('https://api.couple.io.vn/api/messages/voice', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA1}` },
        body: form,
      }),
      env,
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      message: { id: string; type: string; audioUrl: string; audioDurationMs: number; audioWaveform: number[] };
    };
    expect(body.message.type).toBe('voice');
    expect(body.message.audioDurationMs).toBe(14500);
    expect(body.message.audioWaveform).toEqual([0.2, 0.8, 0.5, 0.9]);
    expect(body.message.audioUrl).toContain('/api/media/s/');

    // Stream partial content (Range 0-15) -> 206 Partial Content
    const rangedRes = await app.fetch(
      new Request(body.message.audioUrl, { headers: { Range: 'bytes=0-15' } }),
      env,
    );
    expect(rangedRes.status).toBe(206);
    expect(rangedRes.headers.get('accept-ranges')).toBe('bytes');
    expect(rangedRes.headers.get('content-range')).toBe('bytes 0-15/128');
    expect(rangedRes.headers.get('content-length')).toBe('16');
    const chunkBytes = new Uint8Array(await rangedRes.arrayBuffer());
    expect(chunkBytes.length).toBe(16);
    expect(chunkBytes[0]).toBe(0x1a);

    // Out-of-bounds range -> 416
    const badRange = await app.fetch(
      new Request(body.message.audioUrl, { headers: { Range: 'bytes=500-600' } }),
      env,
    );
    expect(badRange.status).toBe(416);

    // Ownership check on /api/media/download: Couple B gets 403, Couple A gets 200
    const dlForbidden = await app.fetch(
      new Request(`https://api.couple.io.vn/api/media/download?url=${encodeURIComponent(body.message.audioUrl)}`, {
        headers: { Authorization: `Bearer ${tokenB1}` },
      }),
      env,
    );
    expect(dlForbidden.status).toBe(403);

    const dlAllowed = await app.fetch(
      new Request(`https://api.couple.io.vn/api/media/download?url=${encodeURIComponent(body.message.audioUrl)}`, {
        headers: { Authorization: `Bearer ${tokenA1}` },
      }),
      env,
    );
    expect(dlAllowed.status).toBe(200);
  });

  it('rejects non-audio uploads and attaches optional 15s ambient audio to Polaroid check-ins', async () => {
    const app = createApp();

    // Invalid file masquerading as audio -> 400
    const badForm = new FormData();
    badForm.append('audio', new File(['not-an-audio-file'], 'bad.txt', { type: 'text/plain' }));
    const badRes = await app.fetch(
      new Request('https://api.couple.io.vn/api/messages/voice', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA1}` },
        body: badForm,
      }),
      env,
    );
    expect(badRes.status).toBe(400);

    // Polaroid photo + 15s audio clip
    const ckForm = new FormData();
    ckForm.append('type', 'photo');
    ckForm.append('photo', makeFakeJpeg());
    ckForm.append('caption', 'Tiếng mưa Đà Lạt');
    ckForm.append('audio', makeFakeWebmAudio(96));
    ckForm.append('audioDurationMs', '12000');
    ckForm.append('audioWaveform', JSON.stringify([0.3, 0.7, 0.4]));

    const ckRes = await app.fetch(
      new Request('https://api.couple.io.vn/api/checkins', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenA1}` },
        body: ckForm,
      }),
      env,
    );
    expect(ckRes.status).toBe(201);
    const ckBody = (await ckRes.json()) as {
      checkIn: { id: string; audioUrl?: string; audioDurationMs?: number; audioWaveform?: number[] };
    };
    expect(ckBody.checkIn.audioUrl).toContain('/api/media/s/');
    expect(ckBody.checkIn.audioDurationMs).toBe(12000);
    expect(ckBody.checkIn.audioWaveform).toEqual([0.3, 0.7, 0.4]);
  });
});

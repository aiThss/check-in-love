export interface WorkersAiBinding {
  run(model: string, inputs: Record<string, unknown>): Promise<unknown>;
}

export interface WorkerEnv {
  DB: D1Database;
  STORAGE: R2Bucket;
  REALTIME_HUB?: DurableObjectNamespace;
  AI?: WorkersAiBinding;

  NODE_ENV?: string;
  JWT_SECRET?: string;
  ADMIN_JWT_SECRET?: string;
  ADMIN_EMAIL?: string;
  ADMIN_PASSWORD?: string;
  ADMIN_ENABLE_TEST_RESET?: string;
  PUBLIC_BASE_URL?: string;
  MAX_UPLOAD_MB?: string;
  ALLOWED_ORIGINS?: string;

  SMTP_HOST?: string;
  SMTP_PORT?: string;
  SMTP_SECURE?: string;
  SMTP_USER?: string;
  SMTP_PASS?: string;
  SMTP_FROM?: string;

  VAPID_EMAIL?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  GOOGLE_CLIENT_ID?: string;
  FCM_SERVICE_ACCOUNT_JSON?: string;

  R2_ACCOUNT_ID?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  R2_BUCKET_NAME?: string;
  R2_PUBLIC_URL?: string;

  MOCK_EMAIL?: string;

  GEMINI_API_KEY?: string;
  GEMINI_API_BASE_URL?: string;
  GEMINI_PROXY_SECRET?: string;
  GEMINI_MODEL?: string;
  GEMINI_FALLBACK_MODEL?: string;
  GEMINI_IMAGE_MODEL?: string;
  GEMINI_IMAGE_FALLBACK_MODEL?: string;
  WORKERS_AI_MODEL?: string;
  WORKERS_AI_IMAGE_MODEL?: string;
  GEMINI_DAILY_LIMIT?: string;

  GITHUB_WEBHOOK_SECRET?: string;
  RELEASE_PUBLISH_SECRET?: string;
  GITHUB_TOKEN?: string;
}

export interface AppConfig {
  NODE_ENV: 'development' | 'production' | 'test';
  JWT_SECRET: string;
  /** Separate signing key for admin tokens; never falls back to JWT_SECRET in production. */
  ADMIN_JWT_SECRET: string;
  ADMIN_EMAIL: string;
  ADMIN_PASSWORD: string;
  ADMIN_ENABLE_TEST_RESET: boolean;
  PUBLIC_BASE_URL: string;
  MAX_UPLOAD_MB: number;
  ALLOWED_ORIGINS: string[];

  SMTP_HOST: string;
  SMTP_PORT: number;
  SMTP_SECURE: boolean;
  SMTP_USER: string;
  SMTP_PASS: string;
  SMTP_FROM: string;

  VAPID_EMAIL: string;
  VAPID_PUBLIC_KEY: string;
  VAPID_PRIVATE_KEY: string;
  GOOGLE_CLIENT_ID: string;
  FCM_SERVICE_ACCOUNT_JSON: string;

  R2_ACCOUNT_ID: string;
  R2_BUCKET_NAME: string;
  R2_PUBLIC_URL: string;

  MOCK_EMAIL: boolean;

  GEMINI_API_KEY: string;
  GEMINI_API_BASE_URL: string;
  GEMINI_PROXY_SECRET: string;
  GEMINI_MODEL: string;
  GEMINI_FALLBACK_MODEL: string;
  GEMINI_IMAGE_MODEL: string;
  GEMINI_IMAGE_FALLBACK_MODEL: string;
  WORKERS_AI_MODEL: string;
  WORKERS_AI_IMAGE_MODEL: string;
  GEMINI_DAILY_LIMIT: number;

  GITHUB_WEBHOOK_SECRET: string;
  RELEASE_PUBLISH_SECRET: string;
  GITHUB_TOKEN: string;
}

function parseBool(value: string | undefined, fallback = false): boolean {
  if (value === undefined) return fallback;
  return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
}

function parseIntSafe(value: string | undefined, fallback: number): number {
  const num = Number.parseInt(value ?? '', 10);
  return Number.isFinite(num) && num > 0 ? num : fallback;
}

export function resolveConfig(raw?: Partial<WorkerEnv>): AppConfig {
  const proc = typeof process !== 'undefined' ? (process.env as Partial<WorkerEnv>) : {};
  const src = { ...proc, ...raw };

  const nodeEnvRaw = (src.NODE_ENV ?? 'production').trim();
  const nodeEnv: AppConfig['NODE_ENV'] =
    nodeEnvRaw === 'development' || nodeEnvRaw === 'test' ? nodeEnvRaw : 'production';

  const allowedOrigins = (src.ALLOWED_ORIGINS ?? 'https://couple.io.vn,https://admin.couple.io.vn')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return {
    NODE_ENV: nodeEnv,
    JWT_SECRET: (src.JWT_SECRET ?? '').trim() || (nodeEnv === 'test' ? 'test-jwt-secret-key-min-32-chars!!' : ''),
    ADMIN_JWT_SECRET:
      (src.ADMIN_JWT_SECRET ?? '').trim() || (nodeEnv === 'test' ? 'test-admin-jwt-secret-key-min-32-chars!' : ''),
    ADMIN_EMAIL: (src.ADMIN_EMAIL ?? '').trim().toLowerCase(),
    ADMIN_PASSWORD: src.ADMIN_PASSWORD ?? '',
    ADMIN_ENABLE_TEST_RESET: parseBool(src.ADMIN_ENABLE_TEST_RESET, false),
    PUBLIC_BASE_URL: (src.PUBLIC_BASE_URL ?? 'https://api.couple.io.vn').trim().replace(/\/+$/, ''),
    MAX_UPLOAD_MB: parseIntSafe(src.MAX_UPLOAD_MB, 20),
    ALLOWED_ORIGINS: allowedOrigins,

    SMTP_HOST: (src.SMTP_HOST ?? '').trim(),
    SMTP_PORT: parseIntSafe(src.SMTP_PORT, 587),
    SMTP_SECURE: parseBool(src.SMTP_SECURE, false),
    SMTP_USER: (src.SMTP_USER ?? '').trim(),
    SMTP_PASS: src.SMTP_PASS ?? '',
    SMTP_FROM: (src.SMTP_FROM ?? 'Check IN Love <support@couple.io.vn>').trim(),

    VAPID_EMAIL: (src.VAPID_EMAIL ?? 'admin@couple.io.vn').trim(),
    VAPID_PUBLIC_KEY: (src.VAPID_PUBLIC_KEY ?? '').trim(),
    VAPID_PRIVATE_KEY: (src.VAPID_PRIVATE_KEY ?? '').trim(),
    GOOGLE_CLIENT_ID: (src.GOOGLE_CLIENT_ID ?? '').trim(),
    FCM_SERVICE_ACCOUNT_JSON: (src.FCM_SERVICE_ACCOUNT_JSON ?? '').trim(),

    R2_ACCOUNT_ID: (src.R2_ACCOUNT_ID ?? '').trim(),
    R2_BUCKET_NAME: (src.R2_BUCKET_NAME ?? 'check-in-love-storage').trim(),
    R2_PUBLIC_URL: (src.R2_PUBLIC_URL ?? '').trim().replace(/\/+$/, ''),

    MOCK_EMAIL: parseBool(src.MOCK_EMAIL, nodeEnv === 'test'),

    GEMINI_API_KEY: (src.GEMINI_API_KEY ?? '').trim(),
    GEMINI_API_BASE_URL: (src.GEMINI_API_BASE_URL ?? 'https://generativelanguage.googleapis.com').trim().replace(/\/+$/, ''),
    GEMINI_PROXY_SECRET: (src.GEMINI_PROXY_SECRET ?? '').trim(),
    GEMINI_MODEL: (src.GEMINI_MODEL ?? 'gemini-4-hydrogen').trim() || 'gemini-4-hydrogen',
    GEMINI_FALLBACK_MODEL: (src.GEMINI_FALLBACK_MODEL ?? 'gemini-3.5-flash-lite').trim() || 'gemini-3.5-flash-lite',
    GEMINI_IMAGE_MODEL: (src.GEMINI_IMAGE_MODEL ?? 'gemini-3.1-flash-lite-image').trim() || 'gemini-3.1-flash-lite-image',
    GEMINI_IMAGE_FALLBACK_MODEL:
      (src.GEMINI_IMAGE_FALLBACK_MODEL ?? 'gemini-nano-banana-2.1').trim() || 'gemini-nano-banana-2.1',
    WORKERS_AI_MODEL: (src.WORKERS_AI_MODEL ?? '@cf/aisingapore/gemma-sea-lion-v4-27b-it').trim() || '@cf/aisingapore/gemma-sea-lion-v4-27b-it',
    WORKERS_AI_IMAGE_MODEL:
      (src.WORKERS_AI_IMAGE_MODEL ?? '@cf/black-forest-labs/flux-1-schnell').trim() || '@cf/black-forest-labs/flux-1-schnell',
    GEMINI_DAILY_LIMIT: parseIntSafe(src.GEMINI_DAILY_LIMIT, 60),

    GITHUB_WEBHOOK_SECRET: (src.GITHUB_WEBHOOK_SECRET ?? '').trim(),
    RELEASE_PUBLISH_SECRET: (src.RELEASE_PUBLISH_SECRET ?? '').trim(),
    GITHUB_TOKEN: (src.GITHUB_TOKEN ?? '').trim(),
  };
}

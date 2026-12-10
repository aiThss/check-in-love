import type { Context } from 'hono';
import type { HonoAppEnv } from '../types/hono';

/**
 * Runs non-blocking side effects (push notifications, SSE emits, AI replies) via
 * Cloudflare Workers `ExecutionContext.waitUntil` so API responses return immediately.
 * Falls back to awaiting in Vitest when no Workers ExecutionContext is attached.
 */
export async function runInBackground(
  c: Context<HonoAppEnv>,
  task: Promise<unknown>,
): Promise<void> {
  const safeTask = task.catch(() => null);
  try {
    c.executionCtx.waitUntil(safeTask);
    return;
  } catch {
    // No Cloudflare ExecutionContext in local Node / Vitest environments
  }
  if (c.get('config')?.NODE_ENV === 'test') {
    await safeTask;
  }
}

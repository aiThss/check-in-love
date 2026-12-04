import type { WorkerEnv } from '../config/env';

const encoder = new TextEncoder();
const LAST_SEEN_KEY = 'presence_last_seen_at';

interface ConnectedClient {
  writer: WritableStreamDefaultWriter<Uint8Array>;
  heartbeat: ReturnType<typeof setInterval>;
  partnerId?: string;
  userId?: string;
  userName?: string;
}

export class RealtimeHub {
  private readonly clients = new Set<ConnectedClient>();
  private readonly state: DurableObjectState;
  private readonly env: Partial<WorkerEnv>;
  private lastSeenAt: string | null = null;
  private lastSeenLoaded = false;

  constructor(state: DurableObjectState, env: Partial<WorkerEnv> = {}) {
    this.state = state;
    this.env = env;
  }

  private async ensureLastSeenLoaded(): Promise<string | null> {
    if (!this.lastSeenLoaded) {
      this.lastSeenLoaded = true;
      try {
        const stored = await this.state.storage?.get<string>(LAST_SEEN_KEY);
        if (typeof stored === 'string' && stored) {
          this.lastSeenAt = stored;
        }
      } catch {
        // Ignore storage errors in ephemeral environments
      }
    }
    return this.lastSeenAt;
  }

  private async saveLastSeen(iso: string): Promise<void> {
    this.lastSeenAt = iso;
    this.lastSeenLoaded = true;
    try {
      await this.state.storage?.put(LAST_SEEN_KEY, iso);
    } catch {
      // Non-fatal
    }
  }

  private async notifyPartnerPresence(
    partnerId: string | undefined,
    userId: string | undefined,
    userName: string | undefined,
    online: boolean,
    lastSeenAt: string | null,
  ): Promise<void> {
    if (!partnerId || !this.env?.REALTIME_HUB) return;
    try {
      const stub = this.env.REALTIME_HUB.get(this.env.REALTIME_HUB.idFromName(partnerId));
      await stub.fetch('https://realtime/emit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'message.presence',
          senderId: userId,
          senderName: userName,
          online,
          lastSeenAt,
          timestamp: Date.now(),
        }),
      });
    } catch {
      // Non-fatal
    }
  }

  private removeClient(client: ConnectedClient): void {
    if (!this.clients.has(client)) return;
    clearInterval(client.heartbeat);
    this.clients.delete(client);
    client.writer.close().catch(() => null);

    if (this.clients.size === 0) {
      const nowIso = new Date().toISOString();
      void this.saveLastSeen(nowIso);
      void this.notifyPartnerPresence(client.partnerId, client.userId, client.userName, false, nowIso);
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'GET' && url.pathname === '/status') {
      const storedLastSeen = await this.ensureLastSeenLoaded();
      const online = this.clients.size > 0;
      return new Response(
        JSON.stringify({
          online,
          activeConnections: this.clients.size,
          lastSeenAt: online ? new Date().toISOString() : storedLastSeen,
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      );
    }

    if (request.method === 'POST' && url.pathname === '/emit') {
      const payload = await request.text();
      const frame = encoder.encode(`data: ${payload}\n\n`);
      const stale: ConnectedClient[] = [];
      for (const client of this.clients) {
        try {
          await client.writer.write(frame);
        } catch {
          stale.push(client);
        }
      }
      for (const dead of stale) {
        this.removeClient(dead);
      }
      return new Response(JSON.stringify({ delivered: this.clients.size }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (request.method === 'GET' && url.pathname === '/connect') {
      const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
      const writer = writable.getWriter();
      const partnerId = url.searchParams.get('partnerId') || undefined;
      const userId = url.searchParams.get('userId') || undefined;
      const userName = url.searchParams.get('userName') || undefined;

      const wasOffline = this.clients.size === 0;
      const client: ConnectedClient = {
        writer,
        partnerId,
        userId,
        userName,
        heartbeat: setInterval(() => {
          writer.write(encoder.encode(': ping\n\n')).catch(() => {
            this.removeClient(client);
          });
        }, 25_000),
      };

      this.clients.add(client);
      const nowIso = new Date().toISOString();
      void this.saveLastSeen(nowIso);

      if (wasOffline && partnerId) {
        void this.notifyPartnerPresence(partnerId, userId, userName, true, nowIso);
      }

      const initial = encoder.encode(`data: ${JSON.stringify({ type: 'connected' })}\n\n`);
      writer.write(initial).catch(() => {
        this.removeClient(client);
      });

      request.signal.addEventListener('abort', () => {
        this.removeClient(client);
      });

      return new Response(readable, {
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        },
      });
    }

    return new Response('Not Found', { status: 404 });
  }
}

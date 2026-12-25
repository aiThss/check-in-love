import { store } from '../store';
import { logger } from '../utils/logger';
import { apiFetch, getApiUrl } from './client';
import type { ChatBackgroundSnapshot } from './types';

export interface RealtimeEventData {
  type:
    | 'message'
    | 'message.updated'
    | 'message.reaction'
    | 'message.read'
    | 'message.typing'
    | 'message.presence'
    | 'chat.background.updated'
    | 'checkin'
    | 'reaction'
    | 'reply'
    | 'reminder'
    | 'journey.updated'
    | 'countdown.updated'
    | 'piggy.updated'
    | 'app.update'
    | 'connected';
  version?: string;
  title?: string;
  body?: string;
  targetUrl?: string;
  photoUrl?: string;
  senderId?: string;
  senderName?: string;
  senderAvatar?: string;
  messageId?: string;
  countdownId?: string;
  deleted?: boolean;
  isTyping?: boolean;
  online?: boolean;
  lastSeenAt?: string | null;
  chatBackground?: ChatBackgroundSnapshot;
  journey?: {
    places: any[];
    bucketItems: any[];
  };
  timestamp?: number;
}

let eventSource: EventSource | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

function compareVersionStrings(left: string, right: string): number {
  const toParts = (v: string) =>
    v
      .trim()
      .replace(/^v/i, '')
      .split(/[._-]/)
      .map((p) => Number.parseInt(p, 10) || 0);
  const a = toParts(left);
  const b = toParts(right);
  const max = Math.max(a.length, b.length);
  for (let i = 0; i < max; i += 1) {
    const diff = (a[i] || 0) - (b[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function initRealtimeEvents(): void {
  const connect = async () => {
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }

    const token = store.getToken() || localStorage.getItem('lovecheck_token');
    if (!token) return;

    try {
      // EventSource cannot set headers: trade the access token for a 30s one-purpose ticket.
      const { ticket } = await apiFetch<{ ticket: string }>('/events/ticket', {
        method: 'POST',
        preserveSessionOnUnauthorized: true,
      });
      const base = getApiUrl().replace(/\/+$/, '');
      const url = `${base}/events?ticket=${encodeURIComponent(ticket)}`;
      eventSource = new EventSource(url);

      eventSource.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data) as RealtimeEventData;
          if (data.type === 'connected') {
            logger.info('[SSE] Connected to real-time events stream');
            return;
          }

          logger.info('[SSE] Real-time event received', data);

          // 1. Dispatch custom event for in-app UI listeners
          if (data.type === 'journey.updated' && data.journey) {
            try {
              if (Array.isArray(data.journey.places)) {
                localStorage.setItem('lovecheck_journey_places', JSON.stringify(data.journey.places));
              }
              if (Array.isArray(data.journey.bucketItems)) {
                localStorage.setItem('lovecheck_journey_bucket', JSON.stringify(data.journey.bucketItems));
              }
            } catch {
              // ignore quota
            }
          }

          window.dispatchEvent(
            new CustomEvent('lovecheck:realtime-event', { detail: data }),
          );

          // 2. Real-time Android APK update handling (0.1s SSE trigger)
          if (data.type === 'app.update') {
            const match = navigator.userAgent.match(/LoveCheckAndroidWrapper(?:\/([^\s;]+))?/i);
            const installed = match?.[1]?.trim().replace(/^v/i, '') || '';
            const incoming = (data.version || '').trim().replace(/^v/i, '');
            const needsUpdate = !installed || !incoming || compareVersionStrings(incoming, installed) > 0;
            if (!match && !window.LoveCheckAndroid) {
              return;
            }
            if (!needsUpdate) {
              return;
            }
            if (window.LoveCheckAndroid?.checkForUpdate) {
              window.LoveCheckAndroid.checkForUpdate();
              return;
            }
          }

          // 3. Trigger native Android notification if running inside APK
          if (data.title && data.body) {
            window.LoveCheckAndroid?.showLocalNotification?.(
              data.title,
              data.body,
              data.targetUrl || '/app/home',
              data.photoUrl || null,
              data.senderAvatar || null,
              data.messageId || null,
            );
          }
        } catch (err) {
          logger.warn('[SSE] Failed to parse event data', err);
        }
      };

      eventSource.onerror = () => {
        if (eventSource) {
          eventSource.close();
          eventSource = null;
        }
        if (!reconnectTimer) {
          reconnectTimer = setTimeout(() => {
            reconnectTimer = null;
            void connect();
          }, 5000);
        }
      };
    } catch (err) {
      logger.warn('[SSE] Connection error', err);
      if (!reconnectTimer) {
        reconnectTimer = setTimeout(() => {
          reconnectTimer = null;
          void connect();
        }, 5000);
      }
    }
  };

  void connect();

  // Access tokens rotate every ~15 min; only (re)connect when signing in/out, not on every refresh.
  store.subscribe((state, prev) => {
    if (Boolean(state.token) !== Boolean(prev.token)) {
      void connect();
    }
  });
}

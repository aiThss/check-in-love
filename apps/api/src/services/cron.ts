import type { WorkerEnv } from '../config/env';
import { resolveConfig } from '../config/env';
import { execute, findCoupleById, findPartnerUser, queryAll, queryOne } from '../db/d1';
import { type CheckinRow, type UserRow } from '../db/types';
import { ensureOccasionCardsSchema } from '../routes/occasion-cards';
import { runCountdownReminders } from '../routes/countdowns';
import { logger } from '../utils/logger';
import {
  BUILTIN_OCCASIONS,
  resolveRecipientCardForDate,
  type OccasionCardRow,
} from './occasion-schedule';
import { checkAndNotifyNewApkRelease, sendPushToUser } from './push';
import { deleteStoredFile } from './storage';
import { getVNDateKey } from './streak';

export type DailyScheduleTag =
  | 'daily-checkin-07'
  | 'daily-checkin-12'
  | 'daily-checkin-18'
  | 'daily-checkin-23';

export interface DailyReminderTemplate {
  title: string;
  body: (partnerName: string) => string;
}

export interface PickedDailyReminder {
  index: number;
  title: string;
  body: string;
  url: string;
}

export const DAILY_REMINDER_POOLS: Record<DailyScheduleTag, ReadonlyArray<DailyReminderTemplate>> = {
  'daily-checkin-07': [
    {
      title: 'Sáng rồi ☀️',
      body: (name) => `Gửi ${name} một tấm ảnh đầu ngày nhé.`,
    },
    {
      title: 'Dậy chưa đó? 🌤️',
      body: (name) => `${name} đang chờ xem khoảnh khắc sáng nay của bạn nè.`,
    },
    {
      title: 'Chào ngày mới ☀️',
      body: (name) => `Cho ${name} xem sáng nay bạn đang ở đâu nào.`,
    },
    {
      title: 'Bình minh gọi tên 🥐',
      body: (name) => `Chụp nhanh một tấm gửi ${name} lấy vía ngày vui nha.`,
    },
    {
      title: 'Sáng nay thế nào? ☕',
      body: (name) => `Cà phê hay còn ngái ngủ, khoe với ${name} một chút đi.`,
    },
    {
      title: 'Mở mắt nhớ nhau 💛',
      body: (name) => `Thả nhẹ một tấm ảnh chào buổi sáng cho ${name} nhé.`,
    },
    {
      title: 'Ngày mới bắt đầu rồi 🌱',
      body: (name) => `Gửi ${name} chút năng lượng đầu ngày nào.`,
    },
  ],
  'daily-checkin-12': [
    {
      title: 'Giờ nghỉ trưa tới rồi 🍜',
      body: (name) => `Trưa nay ăn gì đó? Chụp khoe ${name} một tấm đi!`,
    },
    {
      title: 'Nghỉ tay ăn trưa thôi 🍱',
      body: (name) => `Cho ${name} xem bữa trưa hôm nay của bạn có gì ngon nè.`,
    },
    {
      title: 'Trưa rồi, đói chưa? 🥢',
      body: (name) => `Đừng quên ăn đúng bữa rồi gửi ${name} một tấm ảnh nha.`,
    },
    {
      title: 'Nạp lại năng lượng nào 🧋',
      body: (name) => `Tranh thủ giờ nghỉ cập nhật tình hình cho ${name} yên tâm nhé.`,
    },
    {
      title: 'Giữa ngày nhớ nhau 🌤️',
      body: (name) => `Bận mấy cũng nhớ ăn trưa nha, ${name} đang ngóng tin bạn đó.`,
    },
    {
      title: 'Trưa nay đi đâu thế? 🥗',
      body: (name) => `Chụp nhẹ góc bàn ăn hay ly nước gửi ${name} xem chung với.`,
    },
    {
      title: 'Tạm gác việc chút nha 🍵',
      body: (name) => `Nghỉ ngơi xíu rồi thả một tấm ảnh trưa cho ${name} vui nè.`,
    },
  ],
  'daily-checkin-18': [
    {
      title: 'Chiều muộn rồi 🌅',
      body: (name) => `Hôm nay của bạn thế nào, kể cho ${name} nghe với.`,
    },
    {
      title: 'Tan làm chưa đó? 🌇',
      body: (name) => `Trên đường về nhớ chụp một tấm gửi ${name} nha.`,
    },
    {
      title: 'Hoàng hôn xuống rồi 🧡',
      body: (name) => `Khép lại giờ làm, chia sẻ một khoảnh khắc chiều nay với ${name} nhé.`,
    },
    {
      title: 'Chiều êm đềm 🌿',
      body: (name) => `Cho ${name} biết tối nay bạn định ăn gì hay đi đâu nào.`,
    },
    {
      title: 'Hết giờ bận rộn chưa? 🛵',
      body: (name) => `Gửi ${name} một tấm ảnh báo bình an cuối chiều nha.`,
    },
    {
      title: 'Chiều nay ổn không? 💬',
      body: (name) => `Dù vui hay mệt, thả một tấm ảnh để ${name} ở cạnh bạn nhé.`,
    },
    {
      title: 'Gió chiều mát chưa 🌤️',
      body: (name) => `Cập nhật nhẹ một tấm hình chiều muộn cho ${name} đỡ nhớ nào.`,
    },
  ],
  'daily-checkin-23': [
    {
      title: 'Khuya rồi đó 🌙',
      body: (name) => `Gửi ${name} một tấm ảnh cuối ngày rồi mình đi ngủ nhé.`,
    },
    {
      title: 'Chúc ngủ ngon nha ✨',
      body: (name) => `Đừng để đứt chuỗi ngày bên ${name}, thả nhẹ một tấm trước khi ngủ nào.`,
    },
    {
      title: 'Sắp hết ngày rồi 🌙',
      body: (name) => `Còn kịp lưu lại một khoảnh khắc hôm nay cùng ${name} đó.`,
    },
    {
      title: 'Lên giường chưa? 🛌',
      body: (name) => `Nhắn nhẹ bằng một tấm ảnh chúc ${name} ngủ ngon nhé 💕`,
    },
    {
      title: 'Đêm yên tĩnh rồi ⭐',
      body: (name) => `Hôm nay chưa kịp gửi ảnh cho ${name} kìa, chụp nhanh một tấm nha.`,
    },
    {
      title: 'Trước khi nhắm mắt 🌙',
      body: (name) => `Giữ lửa chuỗi ngày với ${name} bằng một tấm hình khuya nhé.`,
    },
    {
      title: 'Một ngày dài khép lại 💤',
      body: (name) => `Gửi ${name} chút hơi ấm cuối ngày rồi ngủ thật ngon nha.`,
    },
  ],
};

const DAILY_SCHEDULES: ReadonlyArray<{
  hour: number;
  minute: number;
  tag: DailyScheduleTag;
}> = [
  { hour: 7, minute: 0, tag: 'daily-checkin-07' },
  { hour: 12, minute: 0, tag: 'daily-checkin-12' },
  { hour: 18, minute: 0, tag: 'daily-checkin-18' },
  { hour: 23, minute: 0, tag: 'daily-checkin-23' },
];

function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function nextPrng(state: number): number {
  let x = (state + 0x6d2b79f5) | 0;
  x = Math.imul(x ^ (x >>> 15), x | 1);
  x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
  return (x ^ (x >>> 14)) >>> 0;
}

function parseDateKeyToEpochDay(dateKey: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!match) return null;
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  const utcMs = Date.UTC(year, month - 1, day);
  if (Number.isNaN(utcMs)) return null;
  return Math.floor(utcMs / 86_400_000);
}

function buildBlockPermutation(size: number, seedPrefix: string, block: number): number[] {
  const arr = Array.from({ length: size }, (_, i) => i);
  let state = fnv1a32(`${seedPrefix}#block:${block}`);
  for (let i = size - 1; i > 0; i -= 1) {
    state = nextPrng(state);
    const j = state % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Deterministically picks an index in `0..poolSize-1` from `(userId, dateKey, slotTag)`
 * using shuffled `poolSize`-day blocks with boundary de-duplication so the same user
 * never gets the same variant on two consecutive calendar days.
 */
export function pickReminderVariantIndex(
  poolSize: number,
  userId: string,
  dateKey: string,
  slotTag = 'default',
): number {
  if (poolSize <= 1) return 0;

  const seedPrefix = `${slotTag}:${userId}`;
  const epochDay = parseDateKeyToEpochDay(dateKey);
  if (epochDay === null) {
    return fnv1a32(`${seedPrefix}:${dateKey}`) % poolSize;
  }

  if (poolSize === 2) {
    const offset = fnv1a32(seedPrefix) & 1;
    return (((epochDay + offset) % 2) + 2) % 2;
  }

  const block = Math.floor(epochDay / poolSize);
  const pos = ((epochDay % poolSize) + poolSize) % poolSize;
  const currentPerm = buildBlockPermutation(poolSize, seedPrefix, block);

  // `prevPerm[poolSize - 1]` is untouched by any boundary swap in `block - 1` because `poolSize >= 3`.
  const prevPerm = buildBlockPermutation(poolSize, seedPrefix, block - 1);
  if (currentPerm[0] === prevPerm[poolSize - 1]) {
    const tmp = currentPerm[0];
    currentPerm[0] = currentPerm[1];
    currentPerm[1] = tmp;
  }

  return currentPerm[pos];
}

export function pickDailyReminderMessage(
  tag: DailyScheduleTag,
  userId: string,
  dateKey: string,
  partnerName?: string | null,
): PickedDailyReminder {
  const pool = DAILY_REMINDER_POOLS[tag];
  const index = pickReminderVariantIndex(pool.length, userId, dateKey, tag);
  const template = pool[index];
  const displayPartner = partnerName?.trim() || 'người ấy';
  return {
    index,
    title: template.title,
    body: template.body(displayPartner),
    url: '/app/checkin',
  };
}

function getZoneClock(date: Date, timeZone: string): { dateKey: string; timeHHMM: string; hour: number; minute: number } {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = formatter.formatToParts(date);
    const map = new Map(parts.map((p) => [p.type, p.value]));
    const year = map.get('year') ?? '1970';
    const month = map.get('month') ?? '01';
    const day = map.get('day') ?? '01';
    const hourStr = (map.get('hour') === '24' ? '00' : map.get('hour')) ?? '00';
    const minStr = map.get('minute') ?? '00';
    return {
      dateKey: `${year}-${month}-${day}`,
      timeHHMM: `${hourStr}:${minStr}`,
      hour: Number.parseInt(hourStr, 10),
      minute: Number.parseInt(minStr, 10),
    };
  } catch {
    return getZoneClock(date, 'Asia/Ho_Chi_Minh');
  }
}

async function claimDailyCronLock(db: D1Database, lockKey: string, dateKey: string): Promise<boolean> {
  const existing = await queryOne<{ value: string }>(
    db,
    'SELECT value FROM system_kv WHERE key = ? LIMIT 1',
    [lockKey],
  );
  if (existing?.value === dateKey) return false;

  const nowIso = new Date().toISOString();
  const res = await execute(
    db,
    `INSERT INTO system_kv (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
     WHERE system_kv.value != excluded.value`,
    [lockKey, dateKey, nowIso],
  );
  return (res.meta?.changes ?? 0) > 0;
}

export async function runScheduledTasks(env: WorkerEnv, now: Date = new Date()): Promise<void> {
  const config = resolveConfig(env);
  const vnClock = getZoneClock(now, 'Asia/Ho_Chi_Minh');

  // 1) Per-user custom reminder check is intentionally disabled.
  //    `reminder_*` columns in `users` and `/api/me/reminder` remain intact for backward compatibility,
  //    while notifications now only fire on the fixed Vietnam daily slots below.

  // 2) Fixed VN daily broadcasts (07:00, 12:00, 18:00, 23:00)
  for (const schedule of DAILY_SCHEDULES) {
    if (vnClock.hour !== schedule.hour || vnClock.minute !== schedule.minute) continue;
    const locked = await claimDailyCronLock(env.DB, `cron:${schedule.tag}`, vnClock.dateKey);
    if (!locked) continue;

    const users = await queryAll<UserRow>(
      env.DB,
      `SELECT * FROM users
       WHERE status = 'active'
         AND couple_id IS NOT NULL
         AND (
           fcm_tokens_json != '[]'
           OR EXISTS (SELECT 1 FROM push_subscriptions ps WHERE ps.user_id = users.id)
         )`,
    );

    const vnToday = getVNDateKey(now);
    for (const user of users) {
      const latest = await queryOne<{ created_at: string }>(
        env.DB,
        'SELECT created_at FROM checkins WHERE owner_id = ? AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 1',
        [user.id],
      );
      if (latest && getVNDateKey(new Date(latest.created_at)) === vnToday) continue;

      let partnerName = user.partner_name?.trim() || '';
      if (!partnerName) {
        const partner = await findPartnerUser(env.DB, user.couple_id, user.id);
        partnerName = partner?.display_name?.trim() || 'người ấy';
      }

      const msg = pickDailyReminderMessage(schedule.tag, user.id, vnClock.dateKey, partnerName);
      await sendPushToUser(env, config, user.id, {
        title: msg.title,
        body: msg.body,
        url: msg.url,
        targetUrl: msg.url,
        tag: schedule.tag,
        kind: 'reminder',
        actionType: 'reminder',
        type: 'reminder',
        senderName: 'Check IN Love',
      });
    }
  }

  // 2.5) 08:00 VN: Shared Countdown D-1 (tomorrow) & D-0 (today) reminders
  if (vnClock.hour === 8 && vnClock.minute === 0) {
    const locked = await claimDailyCronLock(env.DB, 'cron:countdown-08', vnClock.dateKey);
    if (locked) {
      try {
        await runCountdownReminders(env, config, now);
      } catch (err) {
        logger.error('Cron countdown reminder error', err);
      }
    }
  }

  // 3) 09:00 VN: 3-day advance private reminder to prepare secret occasion cards for partner
  if (vnClock.hour === 9 && vnClock.minute === 0) {
    const locked = await claimDailyCronLock(env.DB, 'cron:occasion-prep-09', vnClock.dateKey);
    if (locked) {
      try {
        await ensureOccasionCardsSchema(env.DB);
        const threeDaysAhead = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
        const activeUsers = await queryAll<UserRow>(
          env.DB,
          `SELECT * FROM users
           WHERE status = 'active'
             AND couple_id IS NOT NULL
             AND (
               fcm_tokens_json != '[]'
               OR EXISTS (SELECT 1 FROM push_subscriptions ps WHERE ps.user_id = users.id)
             )`,
        );

        for (const sender of activeUsers) {
          const partner = await findPartnerUser(env.DB, sender.couple_id, sender.id);
          if (!partner || !sender.couple_id) continue;
          const couple = await findCoupleById(env.DB, sender.couple_id);
          const authored = await queryAll<OccasionCardRow>(
            env.DB,
            `SELECT * FROM couple_occasion_cards WHERE couple_id = ? AND author_id = ?`,
            [sender.couple_id, sender.id],
          );

          const upcoming = resolveRecipientCardForDate({
            recipient: partner,
            sender,
            couple,
            senderCards: authored,
            now: threeDaysAhead,
          });
          const meta = upcoming
            ? BUILTIN_OCCASIONS.find((m) => m.key === upcoming.occasionKey)
            : undefined;
          if (upcoming && !upcoming.isCustomized && (!meta || meta.prepRemindable !== false)) {
            const partnerDisplay = partner.display_name || sender.partner_name || 'người ấy';
            await sendPushToUser(env, config, sender.id, {
              title: `Sắp tới ngày đặc biệt của ${partnerDisplay} rồi 🎴`,
              body: `Còn 3 ngày nữa là tới "${upcoming.occasionLabel}". Ghé Xưởng thiệp chuẩn bị bất ngờ riêng nhé!`,
              url: '/app/cards?tab=studio',
              targetUrl: '/app/cards?tab=studio',
              tag: `occasion-prep-${vnClock.dateKey}-${upcoming.occasionKey}`,
              kind: 'occasion_prep',
              actionType: 'occasion_prep',
              type: 'occasion_prep',
              senderName: 'Check IN Love',
            });
          }
        }
      } catch (err) {
        logger.error('Cron occasion prep error', err);
      }
    }
  }

  // 4) 03:00 VN: Purge expired OTPs & soft-deleted check-ins older than 30 days
  if (vnClock.hour === 3 && vnClock.minute === 0) {
    const locked = await claimDailyCronLock(env.DB, 'cron:cleanup-03', vnClock.dateKey);
    if (!locked) return;

    try {
      await execute(env.DB, 'DELETE FROM otp_codes WHERE expires_at < ?', [now.toISOString()]);

      const cutoff = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
      const staleCheckins = await queryAll<CheckinRow>(
        env.DB,
        'SELECT * FROM checkins WHERE deleted_at IS NOT NULL AND deleted_at < ? LIMIT 200',
        [cutoff],
      );

      for (const item of staleCheckins) {
        if (item.storage_path) {
          await deleteStoredFile(env.STORAGE, item.storage_path, config.R2_PUBLIC_URL);
        }
        if (item.audio_storage_path) {
          await deleteStoredFile(env.STORAGE, item.audio_storage_path, config.R2_PUBLIC_URL);
        }
        await execute(env.DB, 'DELETE FROM checkins WHERE id = ?', [item.id]);
      }
    } catch (err) {
      logger.error('Cron cleanup error', err);
    }
  }

  // 5) Every 15 minutes: detect newly published GitHub APK release and push FCM to Android devices
  if (vnClock.minute % 15 === 0) {
    const bucketKey = `${vnClock.dateKey}-${String(vnClock.hour).padStart(2, '0')}:${String(vnClock.minute).padStart(2, '0')}`;
    const locked = await claimDailyCronLock(env.DB, 'cron:apk-update-check', bucketKey);
    if (locked) {
      try {
        await checkAndNotifyNewApkRelease(env, config);
      } catch (err) {
        logger.error('Cron APK update check error', err);
      }
    }
  }
}

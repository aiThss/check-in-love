import { Hono } from 'hono';
import { execute, findCoupleById, queryAll, queryOne } from '../db/d1';
import {
  parseJsonSafe,
  type ChatReactionGroup,
  type CheckinReactionItem,
  type CheckinReplyItem,
  type JourneyRow,
} from '../db/types';
import { authenticate } from '../middleware/auth';
import { getVNDateKey } from '../services/streak';
import type { HonoAppEnv } from '../types/hono';
import { AppError } from '../utils/errors';

export const recapRoutes = new Hono<HonoAppEnv>();

const D1_IN_CHUNK_SIZE = 80;
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export interface RecapTopPhoto {
  id: string;
  photoUrl: string;
  caption?: string;
  ownerName: string;
  createdAt: string;
  reactionCount: number;
  replyCount: number;
}

export interface RecapTimeSlot {
  key: 'morning' | 'afternoon' | 'evening' | 'night';
  label: string;
  emoji: string;
  count: number;
}

export interface RecapMonthStat {
  month: number;
  count: number;
}

export interface SavedYearlyRecapItem {
  year: string;
  completedAt: string;
  awardEmoji?: string;
  awardTitle?: string;
  totalCheckins?: number;
  totalMessages?: number;
}

export interface RecapDto {
  period: string;
  kind: 'month' | 'year';
  label: string;
  couple: {
    myName: string;
    partnerName: string;
    myAvatarUrl?: string;
    partnerAvatarUrl?: string;
    daysTogether: number;
    currentStreak: number;
  };
  checkins: {
    total: number;
    photos: number;
    texts: number;
    myCount: number;
    partnerCount: number;
    busiestDay: { date: string; count: number } | null;
    activeDays?: number;
    favoriteTimeSlot?: RecapTimeSlot | null;
  };
  messages: {
    total: number;
    myCount: number;
    partnerCount: number;
    voiceCount: number;
    voiceTotalSeconds: number;
  };
  totalReactions?: number;
  monthlyBreakdown?: RecapMonthStat[];
  peakMonth?: RecapMonthStat | null;
  topEmojis: Array<{ emoji: string; count: number }>;
  topVenues: Array<{ venueId: string; venueName: string; count: number }>;
  journey: {
    visitedCount: number;
    totalPlaces: number;
    highlights: Array<{ name: string; vnIconId?: string }>;
  };
  topPhotos: RecapTopPhoto[];
  award: {
    emoji: string;
    title: string;
    subtitle: string;
  };
}

interface RawCheckinSummary {
  id: string;
  owner_id: string;
  owner_name: string;
  type: string;
  image_url: string | null;
  caption: string | null;
  reactions_json: string;
  replies_json: string;
  created_at: string;
}

interface RawMessageSummary {
  id: string;
  sender_id: string;
  type: string;
  reactions_json: string;
  created_at: string;
  audio_url?: string | null;
  audio_duration_ms?: number | null;
}

interface RawVenueRow {
  checkin_id: string;
  venue_id: string;
  venue_name: string;
}

export function resolveRecapRange(rawPeriod?: string, now: Date = new Date()): {
  period: string;
  kind: 'month' | 'year';
  label: string;
  startUtc: string;
  endUtc: string;
} {
  const vnToday = getVNDateKey(now);
  const input = (rawPeriod || vnToday.slice(0, 7)).trim();

  const monthMatch = input.match(/^(\d{4})-(0[1-9]|1[0-2])$/);
  if (monthMatch) {
    const year = Number.parseInt(monthMatch[1]!, 10);
    const month = Number.parseInt(monthMatch[2]!, 10);
    const startMs = Date.UTC(year, month - 1, 1, 0, 0, 0) - VN_OFFSET_MS;
    const endMs = Date.UTC(year, month, 1, 0, 0, 0) - VN_OFFSET_MS;
    return {
      period: `${year}-${String(month).padStart(2, '0')}`,
      kind: 'month',
      label: `Tháng ${month}/${year}`,
      startUtc: new Date(startMs).toISOString(),
      endUtc: new Date(endMs).toISOString(),
    };
  }

  const yearMatch = input.match(/^(\d{4})$/);
  if (yearMatch) {
    const year = Number.parseInt(yearMatch[1]!, 10);
    const startMs = Date.UTC(year, 0, 1, 0, 0, 0) - VN_OFFSET_MS;
    const endMs = Date.UTC(year + 1, 0, 1, 0, 0, 0) - VN_OFFSET_MS;
    return {
      period: String(year),
      kind: 'year',
      label: `Năm ${year}`,
      startUtc: new Date(startMs).toISOString(),
      endUtc: new Date(endMs).toISOString(),
    };
  }

  throw new AppError('Chu kỳ nhìn lại không hợp lệ (dùng YYYY-MM hoặc YYYY)', 400, 'INVALID_PERIOD');
}

function isoToVnDateKey(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso.slice(0, 10);
  return getVNDateKey(new Date(ts));
}

function isoToVnHour(iso: string): number | null {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return null;
  return new Date(ts + VN_OFFSET_MS).getUTCHours();
}

const TIME_SLOTS: ReadonlyArray<{
  key: RecapTimeSlot['key'];
  label: string;
  emoji: string;
  match: (hour: number) => boolean;
}> = [
  { key: 'morning', label: 'Buổi sáng', emoji: '🌅', match: (h) => h >= 5 && h < 11 },
  { key: 'afternoon', label: 'Buổi chiều', emoji: '☀️', match: (h) => h >= 11 && h < 17 },
  { key: 'evening', label: 'Chiều tối', emoji: '🌇', match: (h) => h >= 17 && h < 22 },
  { key: 'night', label: 'Đêm muộn', emoji: '🌙', match: (h) => h >= 22 || h < 5 },
];

function pickCoupleAward(stats: {
  totalCheckins: number;
  totalMessages: number;
  voiceCount: number;
  topVenueName?: string;
  topVenueCount?: number;
  topEmoji?: string;
  topEmojiCount?: number;
  streak: number;
}): { emoji: string; title: string; subtitle: string } {
  if (stats.voiceCount >= 8) {
    return {
      emoji: '🎙️',
      title: 'Cặp đôi thích nghe giọng nhau',
      subtitle: `${stats.voiceCount} lời nhắn giọng nói gửi trao trong kỳ`,
    };
  }
  if (stats.topVenueName && (stats.topVenueCount ?? 0) >= 3) {
    return {
      emoji: '🧋',
      title: `Khách ruột ${stats.topVenueName}`,
      subtitle: `Check-in chung tới ${stats.topVenueCount} lần tại đây`,
    };
  }
  if (stats.totalMessages >= 200) {
    return {
      emoji: '💬',
      title: 'Cặp đôi tám chuyện không nghỉ',
      subtitle: `${stats.totalMessages} tin nhắn lưu giữ nhịp sống hằng ngày`,
    };
  }
  if (stats.streak >= 14) {
    return {
      emoji: '🔥',
      title: 'Cặp đôi giữ lửa bền bỉ',
      subtitle: `Chuỗi ${stats.streak} ngày bên nhau không đứt quãng`,
    };
  }
  if (stats.topEmoji && (stats.topEmojiCount ?? 0) >= 5) {
    return {
      emoji: stats.topEmoji,
      title: 'Cặp đôi giàu cảm xúc',
      subtitle: `Thả ${stats.topEmoji} tới ${stats.topEmojiCount} lần cho nhau`,
    };
  }
  if (stats.totalCheckins >= 10) {
    return {
      emoji: '📸',
      title: 'Nhiếp ảnh gia của riêng nhau',
      subtitle: `${stats.totalCheckins} khoảnh khắc Polaroid đã được lưu giữ`,
    };
  }
  return {
    emoji: '💕',
    title: 'Nhịp yêu dịu dàng',
    subtitle: 'Mỗi khoảnh khắc nhỏ đều đáng nhớ khi có nhau',
  };
}

function savedRecapsKvKey(coupleId: string, userId: string): string {
  return `recap:saved:${coupleId}:${userId}`;
}

function normalizeSavedRecaps(raw: unknown): SavedYearlyRecapItem[] {
  if (!Array.isArray(raw)) return [];
  const byYear = new Map<string, SavedYearlyRecapItem>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<SavedYearlyRecapItem>;
    const year = typeof obj.year === 'string' ? obj.year.trim() : '';
    if (!/^\d{4}$/.test(year)) continue;
    byYear.set(year, {
      year,
      completedAt: typeof obj.completedAt === 'string' && obj.completedAt ? obj.completedAt : new Date().toISOString(),
      ...(typeof obj.awardEmoji === 'string' && obj.awardEmoji ? { awardEmoji: obj.awardEmoji.slice(0, 12) } : {}),
      ...(typeof obj.awardTitle === 'string' && obj.awardTitle ? { awardTitle: obj.awardTitle.slice(0, 80) } : {}),
      ...(typeof obj.totalCheckins === 'number' && Number.isFinite(obj.totalCheckins)
        ? { totalCheckins: Math.max(0, Math.round(obj.totalCheckins)) }
        : {}),
      ...(typeof obj.totalMessages === 'number' && Number.isFinite(obj.totalMessages)
        ? { totalMessages: Math.max(0, Math.round(obj.totalMessages)) }
        : {}),
    });
  }
  return Array.from(byYear.values()).sort((a, b) => b.year.localeCompare(a.year));
}

recapRoutes.get('/recap/saved', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');

  try {
    const row = await queryOne<{ value: string }>(
      c.env.DB,
      'SELECT value FROM system_kv WHERE key = ? LIMIT 1',
      [savedRecapsKvKey(auth.coupleId, auth.id)],
    );
    const saved = normalizeSavedRecaps(parseJsonSafe<unknown>(row?.value, []));
    return c.json({ saved });
  } catch {
    return c.json({ saved: [] });
  }
});

recapRoutes.post('/recap/saved', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');

  const body = (await c.req.json().catch(() => null)) as Partial<SavedYearlyRecapItem> | null;
  const year = typeof body?.year === 'string' ? body.year.trim() : '';
  if (!/^\d{4}$/.test(year)) {
    throw new AppError('Năm Recap không hợp lệ (dùng YYYY)', 400, 'INVALID_YEAR');
  }

  const kvKey = savedRecapsKvKey(auth.coupleId, auth.id);
  const existingRow = await queryOne<{ value: string }>(
    c.env.DB,
    'SELECT value FROM system_kv WHERE key = ? LIMIT 1',
    [kvKey],
  ).catch(() => null);

  const current = normalizeSavedRecaps(parseJsonSafe<unknown>(existingRow?.value, []));
  const prev = current.find((item) => item.year === year);
  const isNew = !prev;
  const nextEntry: SavedYearlyRecapItem = {
    year,
    completedAt: prev?.completedAt || new Date().toISOString(),
    ...(typeof body?.awardEmoji === 'string' && body.awardEmoji
      ? { awardEmoji: body.awardEmoji.slice(0, 12) }
      : prev?.awardEmoji
        ? { awardEmoji: prev.awardEmoji }
        : {}),
    ...(typeof body?.awardTitle === 'string' && body.awardTitle
      ? { awardTitle: body.awardTitle.slice(0, 80) }
      : prev?.awardTitle
        ? { awardTitle: prev.awardTitle }
        : {}),
    ...(typeof body?.totalCheckins === 'number' && Number.isFinite(body.totalCheckins)
      ? { totalCheckins: Math.max(0, Math.round(body.totalCheckins)) }
      : prev?.totalCheckins !== undefined
        ? { totalCheckins: prev.totalCheckins }
        : {}),
    ...(typeof body?.totalMessages === 'number' && Number.isFinite(body.totalMessages)
      ? { totalMessages: Math.max(0, Math.round(body.totalMessages)) }
      : prev?.totalMessages !== undefined
        ? { totalMessages: prev.totalMessages }
        : {}),
  };

  const merged = normalizeSavedRecaps([...current.filter((item) => item.year !== year), nextEntry]);
  await execute(
    c.env.DB,
    `INSERT INTO system_kv (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    [kvKey, JSON.stringify(merged), new Date().toISOString()],
  );

  return c.json({ saved: merged, isNew });
});

recapRoutes.get('/recap/periods', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');

  const [checkinDates, msgDates] = await Promise.all([
    queryAll<{ created_at: string }>(
      c.env.DB,
      'SELECT created_at FROM checkins WHERE couple_id = ? AND deleted_at IS NULL',
      [auth.coupleId],
    ),
    queryAll<{ created_at: string }>(
      c.env.DB,
      `SELECT created_at FROM chat_messages
       WHERE couple_id = ? AND deleted_at IS NULL AND sender_id != 'system_bot_boi'`,
      [auth.coupleId],
    ),
  ]);

  const monthSet = new Set<string>();
  const yearSet = new Set<string>();
  const currentMonth = getVNDateKey(new Date()).slice(0, 7);
  monthSet.add(currentMonth);
  yearSet.add(currentMonth.slice(0, 4));

  for (const row of [...checkinDates, ...msgDates]) {
    const vnDate = isoToVnDateKey(row.created_at);
    if (vnDate.length >= 7) {
      monthSet.add(vnDate.slice(0, 7));
      yearSet.add(vnDate.slice(0, 4));
    }
  }

  const months = Array.from(monthSet).sort((a, b) => b.localeCompare(a));
  const years = Array.from(yearSet).sort((a, b) => b.localeCompare(a));

  return c.json({
    months,
    years,
    latestMonth: months[0] ?? currentMonth,
  });
});

recapRoutes.get('/recap', authenticate, async (c) => {
  const auth = c.get('user')!;
  if (!auth.coupleId) throw new AppError('Bạn chưa tham gia nhóm cặp đôi', 400, 'NO_COUPLE');

  const range = resolveRecapRange(c.req.query('period'));

  const [couple, members, checkins, journeyRow] = await Promise.all([
    findCoupleById(c.env.DB, auth.coupleId),
    queryAll<{ id: string; display_name: string; partner_name: string; avatar_url?: string | null }>(
      c.env.DB,
      'SELECT id, display_name, partner_name, avatar_url FROM users WHERE couple_id = ?',
      [auth.coupleId],
    ),
    queryAll<RawCheckinSummary>(
      c.env.DB,
      `SELECT id, owner_id, owner_name, type, image_url, caption, reactions_json, replies_json, created_at
       FROM checkins
       WHERE couple_id = ? AND deleted_at IS NULL AND created_at >= ? AND created_at < ?
       ORDER BY created_at DESC`,
      [auth.coupleId, range.startUtc, range.endUtc],
    ),
    queryOne<JourneyRow>(
      c.env.DB,
      'SELECT places_json FROM couple_journeys WHERE couple_id = ? LIMIT 1',
      [auth.coupleId],
    ),
  ]);

  // Query chat messages (tolerates both pre- and post-0007_voice_media schema)
  let messages: RawMessageSummary[];
  try {
    messages = await queryAll<RawMessageSummary>(
      c.env.DB,
      `SELECT id, sender_id, type, reactions_json, created_at, audio_url, audio_duration_ms
       FROM chat_messages
       WHERE couple_id = ? AND deleted_at IS NULL AND sender_id != 'system_bot_boi'
         AND created_at >= ? AND created_at < ?`,
      [auth.coupleId, range.startUtc, range.endUtc],
    );
  } catch {
    messages = await queryAll<RawMessageSummary>(
      c.env.DB,
      `SELECT id, sender_id, type, reactions_json, created_at
       FROM chat_messages
       WHERE couple_id = ? AND deleted_at IS NULL AND sender_id != 'system_bot_boi'
         AND created_at >= ? AND created_at < ?`,
      [auth.coupleId, range.startUtc, range.endUtc],
    );
  }

  const meMember = members.find((m) => m.id === auth.id);
  const partnerMember = members.find((m) => m.id !== auth.id);
  const myName = meMember?.display_name || auth.displayName || 'Bạn';
  const partnerName = partnerMember?.display_name || meMember?.partner_name || 'Người ấy';
  const myAvatarUrl = meMember?.avatar_url || undefined;
  const partnerAvatarUrl = partnerMember?.avatar_url || undefined;
  const nameByUserId = new Map<string, string>(members.map((m) => [m.id, m.display_name]));

  // Check-in metrics & reactions
  let photos = 0;
  let texts = 0;
  let myCheckins = 0;
  let partnerCheckins = 0;
  let totalReactions = 0;
  const dayCounts = new Map<string, number>();
  const monthCounts = new Array<number>(12).fill(0);
  const activeDaySet = new Set<string>();
  const slotCounts = new Map<RecapTimeSlot['key'], number>();
  const emojiCounts = new Map<string, number>();
  const photoCandidates: Array<RecapTopPhoto & { score: number }> = [];

  for (const row of checkins) {
    if (row.type === 'photo' && row.image_url) photos += 1;
    else texts += 1;

    if (row.owner_id === auth.id) myCheckins += 1;
    else partnerCheckins += 1;

    const vnDay = isoToVnDateKey(row.created_at);
    dayCounts.set(vnDay, (dayCounts.get(vnDay) ?? 0) + 1);
    activeDaySet.add(vnDay);
    if (range.kind === 'year') {
      const mIdx = Number.parseInt(vnDay.slice(5, 7), 10) - 1;
      if (mIdx >= 0 && mIdx < 12) monthCounts[mIdx] = (monthCounts[mIdx] ?? 0) + 1;
    }

    const vnHour = isoToVnHour(row.created_at);
    if (vnHour !== null) {
      const slot = TIME_SLOTS.find((s) => s.match(vnHour));
      if (slot) slotCounts.set(slot.key, (slotCounts.get(slot.key) ?? 0) + 1);
    }

    const reactions = parseJsonSafe<CheckinReactionItem[]>(row.reactions_json, []);
    for (const r of reactions) {
      if (r && typeof r.type === 'string' && r.type.trim()) {
        const key = r.type.trim();
        emojiCounts.set(key, (emojiCounts.get(key) ?? 0) + 1);
        totalReactions += 1;
      }
    }

    const replies = parseJsonSafe<CheckinReplyItem[]>(row.replies_json, []);
    if (row.type === 'photo' && row.image_url) {
      const score = reactions.length * 2 + replies.length;
      photoCandidates.push({
        id: row.id,
        photoUrl: row.image_url,
        caption: row.caption ?? undefined,
        ownerName: row.owner_name || nameByUserId.get(row.owner_id) || (row.owner_id === auth.id ? myName : partnerName),
        createdAt: row.created_at,
        reactionCount: reactions.length,
        replyCount: replies.length,
        score,
      });
    }
  }

  let busiestDay: { date: string; count: number } | null = null;
  for (const [date, count] of dayCounts.entries()) {
    if (!busiestDay || count > busiestDay.count || (count === busiestDay.count && date > busiestDay.date)) {
      busiestDay = { date, count };
    }
  }

  // Message metrics & reactions
  let myMessages = 0;
  let partnerMessages = 0;
  let voiceCount = 0;
  let voiceTotalMs = 0;

  for (const msg of messages) {
    activeDaySet.add(isoToVnDateKey(msg.created_at));
    if (msg.sender_id === auth.id) myMessages += 1;
    else partnerMessages += 1;

    if (msg.type === 'voice' || Boolean(msg.audio_url)) {
      voiceCount += 1;
      if (typeof msg.audio_duration_ms === 'number' && msg.audio_duration_ms > 0) {
        voiceTotalMs += msg.audio_duration_ms;
      }
    }

    const msgReacts = parseJsonSafe<ChatReactionGroup[]>(msg.reactions_json, []);
    for (const group of msgReacts) {
      if (group && typeof group.type === 'string' && group.type.trim()) {
        const count = Array.isArray(group.userIds) ? group.userIds.length : 1;
        if (count > 0) {
          const key = group.type.trim();
          emojiCounts.set(key, (emojiCounts.get(key) ?? 0) + count);
          totalReactions += count;
        }
      }
    }
  }

  let favoriteTimeSlot: RecapTimeSlot | null = null;
  for (const def of TIME_SLOTS) {
    const count = slotCounts.get(def.key) ?? 0;
    if (count > 0 && (!favoriteTimeSlot || count > favoriteTimeSlot.count)) {
      favoriteTimeSlot = { key: def.key, label: def.label, emoji: def.emoji, count };
    }
  }

  // Top venues from checkin_venues (chunked <= 80)
  const venueStats = new Map<string, { venueId: string; venueName: string; count: number }>();
  if (checkins.length > 0) {
    try {
      const checkinIds = checkins.map((item) => item.id);
      for (let i = 0; i < checkinIds.length; i += D1_IN_CHUNK_SIZE) {
        const chunk = checkinIds.slice(i, i + D1_IN_CHUNK_SIZE);
        const placeholders = chunk.map(() => '?').join(', ');
        const rows = await queryAll<RawVenueRow>(
          c.env.DB,
          `SELECT checkin_id, venue_id, venue_name FROM checkin_venues
           WHERE couple_id = ? AND checkin_id IN (${placeholders})`,
          [auth.coupleId, ...chunk],
        );
        for (const v of rows) {
          const prev = venueStats.get(v.venue_id);
          if (prev) prev.count += 1;
          else venueStats.set(v.venue_id, { venueId: v.venue_id, venueName: v.venue_name, count: 1 });
        }
      }
    } catch {
      // checkin_venues may not be present in minimal unit-test DBs
    }
  }

  const topVenues = Array.from(venueStats.values())
    .sort((a, b) => b.count - a.count || a.venueName.localeCompare(b.venueName))
    .slice(0, 4);

  const topEmojis = Array.from(emojiCounts.entries())
    .map(([emoji, count]) => ({ emoji, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const topPhotos: RecapTopPhoto[] = photoCandidates
    .sort((a, b) => b.score - a.score || b.createdAt.localeCompare(a.createdAt))
    .slice(0, 3)
    .map(({ score: _score, ...rest }) => rest);

  // Journey highlights
  const rawPlaces = parseJsonSafe<Array<{ name?: string; title?: string; status?: string; visited?: boolean; iconId?: string }>>(
    journeyRow?.places_json,
    [],
  );
  const visitedPlaces = rawPlaces.filter((p) => p && (p.visited === true || p.status === 'visited'));
  const journeyHighlights = visitedPlaces
    .map((p) => ({
      name: (p.name || p.title || '').trim(),
      vnIconId: typeof p.iconId === 'string' && p.iconId ? p.iconId : undefined,
    }))
    .filter((p) => p.name.length > 0)
    .slice(0, 5);

  const daysTogether = couple?.love_start_date
    ? Math.max(0, Math.floor((Date.now() - Date.parse(couple.love_start_date)) / 86_400_000))
    : 0;
  const currentStreak = couple?.streak ?? 0;

  const award = pickCoupleAward({
    totalCheckins: checkins.length,
    totalMessages: messages.length,
    voiceCount,
    topVenueName: topVenues[0]?.venueName,
    topVenueCount: topVenues[0]?.count,
    topEmoji: topEmojis[0]?.emoji,
    topEmojiCount: topEmojis[0]?.count,
    streak: currentStreak,
  });

  const monthlyBreakdown: RecapMonthStat[] | undefined =
    range.kind === 'year'
      ? monthCounts.map((count, idx) => ({ month: idx + 1, count }))
      : undefined;
  let peakMonth: RecapMonthStat | null | undefined;
  if (monthlyBreakdown) {
    peakMonth = null;
    for (const stat of monthlyBreakdown) {
      if (stat.count > 0 && (!peakMonth || stat.count >= peakMonth.count)) {
        peakMonth = stat;
      }
    }
  }

  const payload: RecapDto = {
    period: range.period,
    kind: range.kind,
    label: range.label,
    couple: {
      myName,
      partnerName,
      ...(myAvatarUrl ? { myAvatarUrl } : {}),
      ...(partnerAvatarUrl ? { partnerAvatarUrl } : {}),
      daysTogether,
      currentStreak,
    },
    checkins: {
      total: checkins.length,
      photos,
      texts,
      myCount: myCheckins,
      partnerCount: partnerCheckins,
      busiestDay,
      activeDays: activeDaySet.size,
      favoriteTimeSlot,
    },
    messages: {
      total: messages.length,
      myCount: myMessages,
      partnerCount: partnerMessages,
      voiceCount,
      voiceTotalSeconds: Math.round(voiceTotalMs / 1000),
    },
    totalReactions,
    ...(monthlyBreakdown ? { monthlyBreakdown, peakMonth } : {}),
    topEmojis,
    topVenues,
    journey: {
      visitedCount: visitedPlaces.length,
      totalPlaces: rawPlaces.length,
      highlights: journeyHighlights,
    },
    topPhotos,
    award,
  };

  return c.json({ recap: payload });
});

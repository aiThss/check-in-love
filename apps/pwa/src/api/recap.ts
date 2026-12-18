import { apiFetch } from './client';
import { isMockPreviewMode } from '../dev/mock-data';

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

export interface RecapPeriodsResponse {
  months: string[];
  years: string[];
  latestMonth: string;
}

function buildMockRecap(period: string): RecapDto {
  const isYear = /^\d{4}$/.test(period);
  const label = isYear
    ? `Năm ${period}`
    : `Tháng ${Number.parseInt(period.slice(5, 7), 10)}/${period.slice(0, 4)}`;
  return {
    period,
    kind: isYear ? 'year' : 'month',
    label,
    couple: {
      myName: 'Thái',
      partnerName: 'Hà',
      daysTogether: 365,
      currentStreak: 24,
    },
    checkins: {
      total: 32,
      photos: 26,
      texts: 6,
      myCount: 17,
      partnerCount: 15,
      busiestDay: { date: `${period.slice(0, 7)}-14`, count: 5 },
    },
    messages: {
      total: isYear ? 3420 : 418,
      myCount: isYear ? 1710 : 210,
      partnerCount: isYear ? 1710 : 208,
      voiceCount: isYear ? 64 : 9,
      voiceTotalSeconds: isYear ? 1820 : 185,
    },
    ...(isYear
      ? {
          monthlyBreakdown: [
            { month: 1, count: 14 },
            { month: 2, count: 22 },
            { month: 3, count: 18 },
            { month: 4, count: 25 },
            { month: 5, count: 21 },
            { month: 6, count: 29 },
            { month: 7, count: 24 },
            { month: 8, count: 27 },
            { month: 9, count: 19 },
            { month: 10, count: 31 },
            { month: 11, count: 28 },
            { month: 12, count: 36 },
          ],
          peakMonth: { month: 12, count: 36 },
        }
      : {}),
    topEmojis: [
      { emoji: '❤️', count: 42 },
      { emoji: '🥹', count: 19 },
      { emoji: '😂', count: 14 },
      { emoji: '🫶', count: 11 },
      { emoji: '🔥', count: 8 },
    ],
    topVenues: [
      { venueId: 'phuc-long', venueName: 'Phúc Long', count: 4 },
      { venueId: 'highlands', venueName: 'Highlands Coffee', count: 3 },
    ],
    journey: {
      visitedCount: 4,
      totalPlaces: 9,
      highlights: [
        { name: 'Đà Lạt', vnIconId: 'ga-da-lat' },
        { name: 'Hội An', vnIconId: 'chua-cau-hoi-an' },
      ],
    },
    topPhotos: [],
    award: {
      emoji: '🔥',
      title: 'Cặp đôi giữ lửa bền bỉ',
      subtitle: 'Chuỗi 24 ngày bên nhau không đứt quãng',
    },
  };
}

export async function getRecapPeriods(): Promise<RecapPeriodsResponse> {
  if (isMockPreviewMode()) {
    const now = new Date();
    const cur = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prev = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;
    return { months: [cur, prev], years: [String(now.getFullYear())], latestMonth: cur };
  }
  return apiFetch<RecapPeriodsResponse>('/recap/periods');
}

export async function getRecap(period?: string): Promise<RecapDto> {
  if (isMockPreviewMode()) {
    const now = new Date();
    const fallback = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    return buildMockRecap(period || fallback);
  }
  const qs = period ? `?period=${encodeURIComponent(period)}` : '';
  const res = await apiFetch<{ recap: RecapDto }>(`/recap${qs}`);
  return res.recap;
}

export async function getSavedYearlyRecaps(): Promise<SavedYearlyRecapItem[]> {
  if (isMockPreviewMode()) {
    return [];
  }
  const res = await apiFetch<{ saved: SavedYearlyRecapItem[] }>('/recap/saved');
  return Array.isArray(res.saved) ? res.saved : [];
}

export async function saveYearlyRecap(payload: {
  year: string;
  awardEmoji?: string;
  awardTitle?: string;
  totalCheckins?: number;
  totalMessages?: number;
}): Promise<{ saved: SavedYearlyRecapItem[]; isNew: boolean }> {
  if (isMockPreviewMode()) {
    return {
      saved: [{ ...payload, completedAt: new Date().toISOString() }],
      isNew: true,
    };
  }
  return apiFetch<{ saved: SavedYearlyRecapItem[]; isNew: boolean }>('/recap/saved', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

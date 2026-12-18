/**
 * utils/yearly-recap.ts — Check-in-Love 1-Year Recap Schedule & Saved Archive
 *
 * Schedule (Asia/Ho_Chi_Minh, UTC+7):
 * - Year 2026: visible from 19/12/2026 through 31/12/2026 ("hiển thị vào ngày mai").
 * - Year 2027+: visible from 15/12 through 31/12 each year.
 *
 * Completion persistence:
 * - After finishing a yearly recap (reaching the final slide), it is saved immediately
 *   in localStorage (`lovecheck_ui_v2_saved_yearly_recaps`) and synced to D1 via
 *   `POST /api/recap/saved`, then displayed permanently in Memories -> Recap (Recap 20xx)
 *   right next to "+ Tạo album".
 */

import {
  getSavedYearlyRecaps,
  saveYearlyRecap,
  type RecapDto,
  type SavedYearlyRecapItem,
} from '../api/recap';
import { store } from '../store/index';

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
export const SAVED_YEARLY_RECAPS_STORAGE_KEY = 'lovecheck_ui_v2_saved_yearly_recaps';
export const YEARLY_RECAP_SAVED_EVENT = 'lovecheck:yearly-recap-saved';

export interface YearlyRecapWindow {
  year: string;
  startDay: number;
  endDay: number;
}

export function getVnCalendarParts(now: Date = new Date()): {
  year: number;
  month: number;
  day: number;
} {
  const vn = new Date(now.getTime() + VN_OFFSET_MS);
  return {
    year: vn.getUTCFullYear(),
    month: vn.getUTCMonth() + 1,
    day: vn.getUTCDate(),
  };
}

/**
 * Returns the active Yearly Recap seasonal window in Vietnam timezone (UTC+7):
 * - 2026: 19/12/2026 – 31/12/2026
 * - 2027+: 15/12 – 31/12 of that year
 */
export function getActiveYearlyRecapWindow(now: Date = new Date()): YearlyRecapWindow | null {
  const { year, month, day } = getVnCalendarParts(now);
  if (month !== 12) return null;
  if (year === 2026) {
    return day >= 19 && day <= 31 ? { year: '2026', startDay: 19, endDay: 31 } : null;
  }
  if (year >= 2027) {
    return day >= 15 && day <= 31 ? { year: String(year), startDay: 15, endDay: 31 } : null;
  }
  return null;
}

function resolveScopeKey(explicitUserId?: string): string {
  const uid = explicitUserId ?? store.get().user?.id;
  return uid ? String(uid) : 'guest';
}

function normalizeItems(items: SavedYearlyRecapItem[]): SavedYearlyRecapItem[] {
  const map = new Map<string, SavedYearlyRecapItem>();
  for (const item of items) {
    if (!item || typeof item.year !== 'string' || !/^\d{4}$/.test(item.year.trim())) continue;
    const year = item.year.trim();
    const prev = map.get(year);
    map.set(year, {
      year,
      completedAt: prev?.completedAt || item.completedAt || new Date().toISOString(),
      awardEmoji: item.awardEmoji ?? prev?.awardEmoji,
      awardTitle: item.awardTitle ?? prev?.awardTitle,
      totalCheckins: item.totalCheckins ?? prev?.totalCheckins,
      totalMessages: item.totalMessages ?? prev?.totalMessages,
    });
  }
  return Array.from(map.values()).sort((a, b) => b.year.localeCompare(a.year));
}

function readStorageMap(): Record<string, SavedYearlyRecapItem[]> {
  try {
    const raw = localStorage.getItem(SAVED_YEARLY_RECAPS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, SavedYearlyRecapItem[]>;
  } catch {
    return {};
  }
}

function writeScopedItems(scopeKey: string, items: SavedYearlyRecapItem[]): SavedYearlyRecapItem[] {
  const normalized = normalizeItems(items);
  try {
    const map = readStorageMap();
    map[scopeKey] = normalized;
    localStorage.setItem(SAVED_YEARLY_RECAPS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors (private mode / quota)
  }
  return normalized;
}

export function getCachedSavedYearlyRecaps(userId?: string): SavedYearlyRecapItem[] {
  const scopeKey = resolveScopeKey(userId);
  const map = readStorageMap();
  return normalizeItems(map[scopeKey] ?? []);
}

export function hasSavedYearlyRecap(year: string, userId?: string): boolean {
  return getCachedSavedYearlyRecaps(userId).some((item) => item.year === year);
}

export function clearSavedYearlyRecapsCache(): void {
  try {
    localStorage.removeItem(SAVED_YEARLY_RECAPS_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export async function syncSavedYearlyRecaps(): Promise<SavedYearlyRecapItem[]> {
  const scopeKey = resolveScopeKey();
  const localItems = getCachedSavedYearlyRecaps();
  if (!store.isAuthenticated()) return localItems;
  try {
    const remoteItems = await getSavedYearlyRecaps();
    return writeScopedItems(scopeKey, [...localItems, ...remoteItems]);
  } catch {
    return localItems;
  }
}

/**
 * Records that the user has watched a Yearly Recap all the way to the final slide.
 * Updates localStorage immediately (0ms) and syncs to the server in the background.
 */
export function markYearlyRecapCompleted(recap: RecapDto): {
  isNew: boolean;
  saved: SavedYearlyRecapItem[];
} {
  if (recap.kind !== 'year' || !/^\d{4}$/.test(recap.period)) {
    return { isNew: false, saved: getCachedSavedYearlyRecaps() };
  }

  const scopeKey = resolveScopeKey();
  const current = getCachedSavedYearlyRecaps();
  const isNew = !current.some((item) => item.year === recap.period);

  const entry: SavedYearlyRecapItem = {
    year: recap.period,
    completedAt: new Date().toISOString(),
    awardEmoji: recap.award.emoji,
    awardTitle: recap.award.title,
    totalCheckins: recap.checkins.total,
    totalMessages: recap.messages.total,
  };

  const saved = writeScopedItems(scopeKey, [...current, entry]);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(YEARLY_RECAP_SAVED_EVENT, { detail: { year: recap.period, saved } }),
    );
  }

  if (store.isAuthenticated()) {
    void saveYearlyRecap({
      year: recap.period,
      awardEmoji: recap.award.emoji,
      awardTitle: recap.award.title,
      totalCheckins: recap.checkins.total,
      totalMessages: recap.messages.total,
    })
      .then((res) => {
        if (Array.isArray(res.saved)) {
          writeScopedItems(scopeKey, res.saved);
        }
      })
      .catch(() => {
        // Local cache already updated; server sync is best-effort
      });
  }

  return { isNew, saved };
}

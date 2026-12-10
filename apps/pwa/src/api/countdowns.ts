import { apiFetch } from './client';
import { isMockPreviewMode } from '../dev/mock-data';

export interface CountdownChecklistItemDto {
  id: string;
  countdownId: string;
  title: string;
  done: boolean;
  doneBy: string | null;
  doneAt: string | null;
  sortOrder: number;
  createdBy: string;
  createdAt: string;
}

export interface CountdownDto {
  id: string;
  coupleId: string;
  createdBy: string;
  title: string;
  targetDate: string;
  targetTime: string | null;
  iconEmoji: string;
  vnPlaceId: string | null;
  note: string | null;
  daysRemaining: number;
  isPast: boolean;
  checklist: CountdownChecklistItemDto[];
  doneCount: number;
  totalCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface CountdownsResponse {
  countdowns: CountdownDto[];
  nextUpcoming: CountdownDto | null;
}

export interface CreateCountdownPayload {
  title: string;
  targetDate: string;
  targetTime?: string | null;
  iconEmoji?: string;
  vnPlaceId?: string | null;
  note?: string | null;
  checklist?: string[];
}

export interface UpdateCountdownPayload {
  title?: string;
  targetDate?: string;
  targetTime?: string | null;
  iconEmoji?: string;
  vnPlaceId?: string | null;
  note?: string | null;
}

let mockCountdowns: CountdownDto[] = [];

function computeLocalDaysRemaining(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map((n) => Number.parseInt(n, 10));
  const now = new Date();
  const targetDay = Date.UTC(y || now.getFullYear(), (m || 1) - 1, d || 1);
  const todayDay = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((targetDay - todayDay) / 86_400_000);
}

function recomputeMockStats(item: CountdownDto): CountdownDto {
  const daysRemaining = computeLocalDaysRemaining(item.targetDate);
  const doneCount = item.checklist.filter((c) => c.done).length;
  return {
    ...item,
    daysRemaining,
    isPast: daysRemaining < 0,
    doneCount,
    totalCount: item.checklist.length,
  };
}

export async function listCountdowns(): Promise<CountdownsResponse> {
  if (isMockPreviewMode()) {
    mockCountdowns = mockCountdowns.map(recomputeMockStats);
    const upcoming = mockCountdowns.filter((c) => !c.isPast).sort((a, b) => a.targetDate.localeCompare(b.targetDate));
    const past = mockCountdowns.filter((c) => c.isPast).sort((a, b) => b.targetDate.localeCompare(a.targetDate));
    const countdowns = [...upcoming, ...past];
    return { countdowns, nextUpcoming: upcoming[0] ?? null };
  }
  return apiFetch<CountdownsResponse>('/countdowns');
}

export async function createCountdown(payload: CreateCountdownPayload): Promise<CountdownDto> {
  if (isMockPreviewMode()) {
    const id = `mock-cd-${Date.now()}`;
    const nowIso = new Date().toISOString();
    const checklist: CountdownChecklistItemDto[] = (payload.checklist ?? []).map((title, idx) => ({
      id: `${id}-item-${idx}`,
      countdownId: id,
      title,
      done: false,
      doneBy: null,
      doneAt: null,
      sortOrder: idx,
      createdBy: 'me',
      createdAt: nowIso,
    }));
    const created = recomputeMockStats({
      id,
      coupleId: 'mock-couple',
      createdBy: 'me',
      title: payload.title,
      targetDate: payload.targetDate,
      targetTime: payload.targetTime ?? null,
      iconEmoji: payload.iconEmoji || '🗓️',
      vnPlaceId: payload.vnPlaceId ?? null,
      note: payload.note ?? null,
      daysRemaining: 0,
      isPast: false,
      checklist,
      doneCount: 0,
      totalCount: checklist.length,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    mockCountdowns = [...mockCountdowns, created];
    return created;
  }
  const res = await apiFetch<{ countdown: CountdownDto }>('/countdowns', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.countdown;
}

export async function updateCountdown(id: string, payload: UpdateCountdownPayload): Promise<CountdownDto> {
  if (isMockPreviewMode()) {
    const idx = mockCountdowns.findIndex((c) => c.id === id);
    if (idx < 0) throw new Error('Không tìm thấy sự kiện');
    const updated = recomputeMockStats({
      ...mockCountdowns[idx]!,
      ...payload,
      updatedAt: new Date().toISOString(),
    });
    mockCountdowns[idx] = updated;
    return updated;
  }
  const res = await apiFetch<{ countdown: CountdownDto }>(`/countdowns/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  return res.countdown;
}

export async function deleteCountdown(id: string): Promise<void> {
  if (isMockPreviewMode()) {
    mockCountdowns = mockCountdowns.filter((c) => c.id !== id);
    return;
  }
  await apiFetch<{ ok: boolean }>(`/countdowns/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function addChecklistItem(countdownId: string, title: string): Promise<CountdownChecklistItemDto> {
  if (isMockPreviewMode()) {
    const parent = mockCountdowns.find((c) => c.id === countdownId);
    if (!parent) throw new Error('Không tìm thấy sự kiện');
    const item: CountdownChecklistItemDto = {
      id: `mock-cl-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
      countdownId,
      title,
      done: false,
      doneBy: null,
      doneAt: null,
      sortOrder: parent.checklist.length,
      createdBy: 'me',
      createdAt: new Date().toISOString(),
    };
    parent.checklist = [...parent.checklist, item];
    parent.totalCount = parent.checklist.length;
    return item;
  }
  const res = await apiFetch<{ item: CountdownChecklistItemDto }>(
    `/countdowns/${encodeURIComponent(countdownId)}/checklist`,
    { method: 'POST', body: JSON.stringify({ title }) },
  );
  return res.item;
}

export async function updateChecklistItem(
  countdownId: string,
  itemId: string,
  payload: { title?: string; done?: boolean },
): Promise<CountdownChecklistItemDto> {
  if (isMockPreviewMode()) {
    const parent = mockCountdowns.find((c) => c.id === countdownId);
    const target = parent?.checklist.find((i) => i.id === itemId);
    if (!parent || !target) throw new Error('Không tìm thấy mục checklist');
    if (payload.title !== undefined) target.title = payload.title;
    if (payload.done !== undefined) {
      target.done = payload.done;
      target.doneBy = payload.done ? 'me' : null;
      target.doneAt = payload.done ? new Date().toISOString() : null;
    }
    parent.doneCount = parent.checklist.filter((i) => i.done).length;
    return { ...target };
  }
  const res = await apiFetch<{ item: CountdownChecklistItemDto }>(
    `/countdowns/${encodeURIComponent(countdownId)}/checklist/${encodeURIComponent(itemId)}`,
    { method: 'PATCH', body: JSON.stringify(payload) },
  );
  return res.item;
}

export async function deleteChecklistItem(countdownId: string, itemId: string): Promise<void> {
  if (isMockPreviewMode()) {
    const parent = mockCountdowns.find((c) => c.id === countdownId);
    if (!parent) return;
    parent.checklist = parent.checklist.filter((i) => i.id !== itemId);
    parent.doneCount = parent.checklist.filter((i) => i.done).length;
    parent.totalCount = parent.checklist.length;
    return;
  }
  await apiFetch<{ ok: boolean }>(
    `/countdowns/${encodeURIComponent(countdownId)}/checklist/${encodeURIComponent(itemId)}`,
    { method: 'DELETE' },
  );
}

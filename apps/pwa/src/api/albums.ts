import { ApiError, apiFetch } from './client';
import { isMockPreviewMode, loadMockPreviewData } from '../dev/mock-data';
import { store } from '../store/index';
import type { CheckIn } from './types';

export const MOCK_ALBUMS_STORAGE_KEY = 'lovecheck_ui_v2_mock_albums';

export interface AlbumCoverDto {
  checkinId: string;
  imageUrl: string;
  caption?: string;
  createdAt: string;
}

export interface AlbumDto {
  id: string;
  coupleId: string;
  name: string;
  iconId: string | null;
  icon_id: string | null;
  coverCheckinId: string | null;
  coverImageUrl: string | null;
  cover: AlbumCoverDto | null;
  itemCount: number;
  checkinIds?: string[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateAlbumPayload {
  name: string;
  iconId?: string | null;
  coverCheckinId?: string | null;
}

export interface UpdateAlbumPayload {
  name?: string;
  coverCheckinId?: string | null;
  iconId?: string | null;
}

export interface AlbumDetailResponse {
  album: AlbumDto;
  checkins: CheckIn[];
}

interface StoredMockAlbum {
  id: string;
  coupleId: string;
  name: string;
  iconId: string | null;
  explicitCoverCheckinId: string | null;
  checkinIds: string[];
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

function normalizeAlbumName(raw: string): string {
  return (raw ?? '').normalize('NFC').trim();
}

function normalizeAlbumNameKey(raw: string): string {
  return normalizeAlbumName(raw).toLocaleLowerCase('vi');
}

function validateAlbumName(raw: string): string {
  const name = normalizeAlbumName(raw);
  if (name.length < 1 || name.length > 40) {
    throw new ApiError('Tên album phải từ 1 đến 40 ký tự', 'VALIDATION_ERROR', 400);
  }
  return name;
}

function readStoredMockAlbums(): StoredMockAlbum[] {
  try {
    const raw = localStorage.getItem(MOCK_ALBUMS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (entry): entry is StoredMockAlbum =>
        Boolean(entry && typeof entry === 'object' && typeof entry.id === 'string' && typeof entry.name === 'string'),
    );
  } catch {
    return [];
  }
}

function writeStoredMockAlbums(items: StoredMockAlbum[]): void {
  try {
    localStorage.setItem(MOCK_ALBUMS_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors in preview mode.
  }
}

function getMockCheckinImageUrl(checkin: CheckIn): string | null {
  const candidate = checkin as CheckIn & { imageUrl?: string; cardUrl?: string; thumbnailUrl?: string };
  return candidate.photoUrl || candidate.imageUrl || candidate.cardUrl || candidate.thumbnailUrl || null;
}

function hydrateMockAlbum(
  stored: StoredMockAlbum,
  allCheckins: CheckIn[],
  includeCheckinIds = true,
): AlbumDto {
  const byId = new Map(allCheckins.map((c) => [c.id, c]));
  const activeIds = stored.checkinIds.filter((id) => byId.has(id));

  let resolvedCoverCheckin: CheckIn | undefined;
  if (stored.explicitCoverCheckinId && byId.has(stored.explicitCoverCheckinId)) {
    const explicit = byId.get(stored.explicitCoverCheckinId)!;
    if (getMockCheckinImageUrl(explicit)) {
      resolvedCoverCheckin = explicit;
    }
  }
  if (!resolvedCoverCheckin) {
    for (const id of activeIds) {
      const candidate = byId.get(id);
      if (candidate && getMockCheckinImageUrl(candidate)) {
        resolvedCoverCheckin = candidate;
        break;
      }
    }
  }

  const coverImageUrl = resolvedCoverCheckin ? getMockCheckinImageUrl(resolvedCoverCheckin) : null;
  const cover: AlbumCoverDto | null =
    resolvedCoverCheckin && coverImageUrl
      ? {
          checkinId: resolvedCoverCheckin.id,
          imageUrl: coverImageUrl,
          ...(resolvedCoverCheckin.caption ? { caption: resolvedCoverCheckin.caption } : {}),
          createdAt: resolvedCoverCheckin.createdAt,
        }
      : null;

  const iconId = stored.iconId ?? null;
  return {
    id: stored.id,
    coupleId: stored.coupleId,
    name: stored.name,
    iconId,
    icon_id: iconId,
    coverCheckinId: cover ? cover.checkinId : null,
    coverImageUrl,
    cover,
    itemCount: activeIds.length,
    ...(includeCheckinIds ? { checkinIds: activeIds } : {}),
    createdBy: stored.createdBy,
    createdAt: stored.createdAt,
    updatedAt: stored.updatedAt,
  };
}

function mapRawAlbumCheckin(raw: CheckIn & { _id?: string; ownerId?: string; imageUrl?: string }): CheckIn {
  const myId = store.get().user?.id;
  const id = String(raw.id ?? raw._id ?? '');
  const userId = String(raw.userId ?? raw.ownerId ?? '');
  return {
    ...raw,
    id,
    userId,
    photoUrl: raw.photoUrl ?? raw.imageUrl,
    reactions: Array.isArray(raw.reactions) ? raw.reactions : [],
    replies: Array.isArray(raw.replies) ? raw.replies : [],
    isOwn: typeof raw.isOwn === 'boolean' ? raw.isOwn : Boolean(myId && userId === myId),
  };
}

export async function listAlbums(options?: { includeCheckinIds?: boolean }): Promise<AlbumDto[]> {
  const includeCheckinIds = options?.includeCheckinIds !== false;
  if (isMockPreviewMode()) {
    const preview = loadMockPreviewData();
    const stored = readStoredMockAlbums().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return stored.map((item) => hydrateMockAlbum(item, preview.checkins, includeCheckinIds));
  }
  const query = includeCheckinIds ? '' : '?includeCheckinIds=0';
  const res = await apiFetch<{ albums: AlbumDto[] }>(`/albums${query}`, {
    preserveSessionOnUnauthorized: true,
  });
  return Array.isArray(res.albums) ? res.albums : [];
}

export async function getAlbum(albumId: string): Promise<AlbumDetailResponse> {
  const cleanId = albumId.trim();
  if (isMockPreviewMode()) {
    const preview = loadMockPreviewData();
    const found = readStoredMockAlbums().find((item) => item.id === cleanId);
    if (!found) {
      throw new ApiError('Không tìm thấy album', 'ALBUM_NOT_FOUND', 404);
    }
    const album = hydrateMockAlbum(found, preview.checkins, true);
    const byId = new Map(preview.checkins.map((c) => [c.id, c]));
    const checkins = (album.checkinIds ?? [])
      .map((id) => byId.get(id))
      .filter((c): c is CheckIn => Boolean(c));
    return { album, checkins };
  }
  const res = await apiFetch<{
    album: AlbumDto;
    checkins: Array<CheckIn & { _id?: string; ownerId?: string; imageUrl?: string }>;
  }>(`/albums/${encodeURIComponent(cleanId)}`);
  return {
    album: res.album,
    checkins: Array.isArray(res.checkins) ? res.checkins.map(mapRawAlbumCheckin) : [],
  };
}

export async function createAlbum(payload: CreateAlbumPayload): Promise<AlbumDto> {
  const name = validateAlbumName(payload.name);
  if (isMockPreviewMode()) {
    const preview = loadMockPreviewData();
    const current = readStoredMockAlbums();
    const targetKey = normalizeAlbumNameKey(name);
    if (current.some((item) => normalizeAlbumNameKey(item.name) === targetKey)) {
      throw new ApiError('Tên album này đã tồn tại', 'ALBUM_NAME_EXISTS', 409);
    }
    const nowIso = new Date().toISOString();
    const created: StoredMockAlbum = {
      id: `mock-album-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      coupleId: preview.couple.id,
      name,
      iconId: payload.iconId?.trim() ? payload.iconId.trim() : null,
      explicitCoverCheckinId: payload.coverCheckinId?.trim() ? payload.coverCheckinId.trim() : null,
      checkinIds: [],
      createdBy: preview.user.id,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    current.unshift(created);
    writeStoredMockAlbums(current);
    return hydrateMockAlbum(created, preview.checkins, true);
  }
  const res = await apiFetch<{ album: AlbumDto }>('/albums', {
    method: 'POST',
    body: JSON.stringify({
      name,
      ...(payload.iconId !== undefined ? { iconId: payload.iconId } : {}),
      ...(payload.coverCheckinId !== undefined ? { coverCheckinId: payload.coverCheckinId } : {}),
    }),
  });
  return res.album;
}

export async function updateAlbum(albumId: string, payload: UpdateAlbumPayload): Promise<AlbumDto> {
  const cleanId = albumId.trim();
  const nextName = payload.name !== undefined ? validateAlbumName(payload.name) : undefined;
  if (isMockPreviewMode()) {
    const preview = loadMockPreviewData();
    const current = readStoredMockAlbums();
    const target = current.find((item) => item.id === cleanId);
    if (!target) {
      throw new ApiError('Không tìm thấy album', 'ALBUM_NOT_FOUND', 404);
    }
    if (nextName !== undefined) {
      const targetKey = normalizeAlbumNameKey(nextName);
      if (current.some((item) => item.id !== cleanId && normalizeAlbumNameKey(item.name) === targetKey)) {
        throw new ApiError('Tên album này đã tồn tại', 'ALBUM_NAME_EXISTS', 409);
      }
      target.name = nextName;
    }
    if (payload.coverCheckinId !== undefined) {
      target.explicitCoverCheckinId = payload.coverCheckinId?.trim() ? payload.coverCheckinId.trim() : null;
    }
    if (payload.iconId !== undefined) {
      target.iconId = payload.iconId?.trim() ? payload.iconId.trim() : null;
    }
    target.updatedAt = new Date().toISOString();
    writeStoredMockAlbums(current);
    return hydrateMockAlbum(target, preview.checkins, true);
  }
  const res = await apiFetch<{ album: AlbumDto }>(`/albums/${encodeURIComponent(cleanId)}`, {
    method: 'PATCH',
    body: JSON.stringify({
      ...(nextName !== undefined ? { name: nextName } : {}),
      ...(payload.coverCheckinId !== undefined ? { coverCheckinId: payload.coverCheckinId } : {}),
      ...(payload.iconId !== undefined ? { iconId: payload.iconId } : {}),
    }),
  });
  return res.album;
}

export async function deleteAlbum(albumId: string): Promise<{ deleted: true; id: string }> {
  const cleanId = albumId.trim();
  if (isMockPreviewMode()) {
    const current = readStoredMockAlbums();
    const idx = current.findIndex((item) => item.id === cleanId);
    if (idx === -1) {
      throw new ApiError('Không tìm thấy album', 'ALBUM_NOT_FOUND', 404);
    }
    current.splice(idx, 1);
    writeStoredMockAlbums(current);
    return { deleted: true, id: cleanId };
  }
  return apiFetch<{ deleted: true; id: string }>(`/albums/${encodeURIComponent(cleanId)}`, {
    method: 'DELETE',
  });
}

export async function addAlbumItems(
  albumId: string,
  checkinIds: string[],
): Promise<{ album: AlbumDto; addedCount: number }> {
  const cleanId = albumId.trim();
  const uniqueIds = Array.from(new Set(checkinIds.map((id) => id.trim()).filter(Boolean)));
  if (uniqueIds.length === 0) {
    throw new ApiError('Vui lòng chọn ít nhất một ảnh', 'VALIDATION_ERROR', 400);
  }
  if (isMockPreviewMode()) {
    const preview = loadMockPreviewData();
    const current = readStoredMockAlbums();
    const target = current.find((item) => item.id === cleanId);
    if (!target) {
      throw new ApiError('Không tìm thấy album', 'ALBUM_NOT_FOUND', 404);
    }
    const existingSet = new Set(target.checkinIds);
    const newlyAdded = uniqueIds.filter((id) => !existingSet.has(id));
    if (newlyAdded.length > 0) {
      target.checkinIds = [...newlyAdded, ...target.checkinIds];
      target.updatedAt = new Date().toISOString();
      writeStoredMockAlbums(current);
    }
    return {
      album: hydrateMockAlbum(target, preview.checkins, true),
      addedCount: newlyAdded.length,
    };
  }
  return apiFetch<{ album: AlbumDto; addedCount: number }>(
    `/albums/${encodeURIComponent(cleanId)}/items`,
    {
      method: 'POST',
      body: JSON.stringify({ checkinIds: uniqueIds }),
    },
  );
}

export async function removeAlbumItem(
  albumId: string,
  checkinId: string,
): Promise<{ album: AlbumDto; removed: boolean }> {
  const cleanAlbumId = albumId.trim();
  const cleanCheckinId = checkinId.trim();
  if (isMockPreviewMode()) {
    const preview = loadMockPreviewData();
    const current = readStoredMockAlbums();
    const target = current.find((item) => item.id === cleanAlbumId);
    if (!target) {
      throw new ApiError('Không tìm thấy album', 'ALBUM_NOT_FOUND', 404);
    }
    const beforeLen = target.checkinIds.length;
    target.checkinIds = target.checkinIds.filter((id) => id !== cleanCheckinId);
    const removed = target.checkinIds.length < beforeLen;
    if (removed) {
      if (target.explicitCoverCheckinId === cleanCheckinId) {
        target.explicitCoverCheckinId = null;
      }
      target.updatedAt = new Date().toISOString();
      writeStoredMockAlbums(current);
    }
    return {
      album: hydrateMockAlbum(target, preview.checkins, true),
      removed,
    };
  }
  return apiFetch<{ album: AlbumDto; removed: boolean }>(
    `/albums/${encodeURIComponent(cleanAlbumId)}/items/${encodeURIComponent(cleanCheckinId)}`,
    {
      method: 'DELETE',
    },
  );
}

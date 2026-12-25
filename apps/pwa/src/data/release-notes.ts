/**
 * data/release-notes.ts — nội dung mục "Có gì mới" trên Trang chủ.
 *
 * Nội dung được tự động đồng bộ từ các commit thay đổi tính năng/giao diện
 * qua `scripts/sync-release-notes.mjs` -> `release-notes.generated.ts`.
 */
import type { IconName } from '../ui/icons/icons';
import { GENERATED_RELEASE_NOTES } from './release-notes.generated';

export interface ReleaseItem {
  id?: string;
  icon: IconName;
  title: string;
  body: string;
  /** Dòng chữ nhỏ: tìm ở đâu, hoặc cần gì để dùng. */
  note?: string;
  cta?: { label: string; route: string; focus?: 'skin' };
  /** Chỉ hiện trên máy Android (app hoặc trình duyệt). */
  androidOnly?: boolean;
  /** Phân loại tự động: tính năng mới hoặc tinh chỉnh giao diện. */
  category?: 'feature' | 'ui';
  commitHash?: string;
  publishedAt?: string;
}

export interface ReleaseNotes {
  id: string;
  dateLabel: string;
  /** Tài khoản tạo sau mốc này không có "bản cũ" để so, nên không báo. */
  publishedAt: string;
  /** Vài chữ trên thẻ nhỏ; phải vừa một dòng ở màn hình 360px. */
  teaser: string;
  items: ReleaseItem[];
}

export const RELEASE_NOTES: ReleaseNotes = GENERATED_RELEASE_NOTES;

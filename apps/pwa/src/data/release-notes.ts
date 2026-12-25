/**
 * data/release-notes.ts — nội dung mục "Có gì mới" trên Trang chủ.
 *
 * Khi có đợt cập nhật người dùng cần biết: đổi `id`, `dateLabel`, `publishedAt`, `teaser`, `items`.
 * `id` mới làm chấm đỏ và thẻ nhỏ hiện lại một lần cho mọi người.
 */
import type { IconName } from '../ui/icons/icons';

export interface ReleaseItem {
  icon: IconName;
  title: string;
  body: string;
  /** Dòng chữ nhỏ: tìm ở đâu, hoặc cần gì để dùng. */
  note?: string;
  cta?: { label: string; route: string; focus?: 'skin' };
  /** Chỉ hiện trên máy Android (app hoặc trình duyệt). */
  androidOnly?: boolean;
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

export const RELEASE_NOTES: ReleaseNotes = {
  id: '2026-12-25',
  dateLabel: '25/12/2026',
  publishedAt: '2026-12-25T00:00:00+07:00',
  teaser: 'Giao diện, ảnh, bản đồ',
  items: [
    {
      icon: 'palette',
      title: 'Thêm giao diện kính Liquid Glass',
      body: 'Nút và thanh dưới trong như kính. App vẫn y như cũ cho tới khi bạn tự bật.',
      note: 'Hồ sơ → Giao diện → Kiểu giao diện',
      cta: { label: 'Bật thử', route: '/app/profile', focus: 'skin' },
    },
    {
      icon: 'polaroid',
      title: 'Ảnh mở to giờ vuông vắn',
      body: 'Chạm một kỷ niệm, ảnh hiện trong khung vuông. Ảnh trong Chat vẫn giữ nguyên khổ.',
    },
    {
      icon: 'map',
      title: 'Xem địa điểm trên bản đồ dễ hơn',
      body: 'Chạm một nơi, bản đồ tự trượt để thẻ không che mất ghim.',
      cta: { label: 'Xem bản đồ', route: '/app/journey' },
    },
    {
      icon: 'camera',
      title: 'Android: đỡ mất ảnh khi chụp',
      body: 'Máy lỡ đóng app khi đang mở camera? Bạn vẫn quay lại đúng màn gửi, ảnh còn nguyên.',
      note: 'Cần cập nhật app Android lên 0.0.8',
      androidOnly: true,
    },
  ],
};

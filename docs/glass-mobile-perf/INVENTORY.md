# Kiểm kê `backdrop-filter` — Liquid Glass Mobile Perf (P-A)

Ngày kiểm kê: 2026-12-17 · Quét toàn bộ `apps/pwa/src/styles/**/*.css`

## 1. Tổng quan Token vs Hardcode

- Tổng số dòng chứa `backdrop-filter` (gồm `-webkit-backdrop-filter` + comment + `@supports`): **80 dòng** (37 cặp quy tắc CSS thực tế).
- **Hardcode `blur(<số>px)` ngoài `00-tokens.css`:** **0 chỗ** (đã có test bảo vệ trong `apps/pwa/src/ui/glass.test.ts`).
- Tất cả quy tắc đang dùng:
  - `var(--glass-blur-scrim | thin | regular | thick)`
  - `var(--_blur)` (trỏ tới `--glass-blur-*`)
  - `var(--liquid-glass-blur)` (alias của `--glass-blur` → `--glass-blur-regular`)
  - `none` (đã tắt sẵn)
- **Hệ quả:** `data-glass='lite'` hiện tắt được 100% blur, **nhưng** ở `full` (và `mid` sau P-D), có quá nhiều phần tử lặp trong danh sách cuộn đang bật `backdrop-filter` đồng thời (đặc biệt `.chat-bubble`, `.card`, `.history-item`, `.reaction-pill`, `.chip`).

## 2. Phân loại chi tiết & kế hoạch P-B

| Nhóm | File:Dòng | Selector | Token hiện tại | Hành động P-B |
|---|---|---|---|---|
| **BỎ (List/Chat)** | `components.css:5177-5178` | `.chat-bubble` | `--glass-blur-thick` | **Bỏ blur** → nền tint bán trong suốt (nguồn giật #1 khi cuộn Chat) |
| **BỎ (List/Card)** | `components.css:3476, 3650-3665, 3920-3944` | `.card`, `.card-solid`, `.history-item`, `.install-step`, `.mood-btn`, `.photo-drop-area`, `.checkin-card`, `.reply-preview`, `.push-permission-card` | `--glass-blur-thick` | **Bỏ blur** cho các item/card lặp trong danh sách cuộn; giữ blur chỉ cho `.modal`, `.glass-modal`, `.bottom-nav-inner`, `.reaction-picker` |
| **BỎ (Pills/Chips)** | `components.css:3494-3515, 3675-3693` | `.chip`, `.btn-icon`, `.btn-ghost`, `.mem-icon-btn`, `.reply-button`, `.reaction-pill`, `.memory-reaction-summary`, `.memory-react-detail-btn`, `.memory-reply-count`, `.reaction-option`, `.theme-choice`, `.reaction-detail-row`, `.reply-detail-item`, `.reaction-custom-form input`, `.glass-pill`, `.glass-action`, `.tab-pills`, `.memories-search-inner` | `--glass-blur-regular` | **Bỏ blur** → nền tint đặc/bán trong suốt (xuất hiện hàng chục lần trong Memories/Home/Chat) |
| **BỎ (Map/Detail)** | `love-journey.css:84, 191, 281, 1141` | `.journey-stat-card`, `.journey-map-panel`, `.journey-sea-label-text`, `.maplibregl-ctrl-attrib` | `--glass-blur-regular / scrim / thin` | `.journey-stat-card` & `.journey-map-panel` đã bị `journey.css` tắt; bỏ thêm ở `.journey-sea-label-text` & `.maplibregl-ctrl-attrib` |
| **GIỮ (Chrome/Nav)** | `10-components/glass.css:38-39, 149-150` | `.glass`, `.c-nav__bar`, `.c-sheet`, `.c-dialog`, `.c-toast`, `.c-popover`, `.c-btn--glass`, `.modal.c-modal-v2`, `.toast.c-toast-v2`, `.messages-page > .messages-composer` | `--_blur` (+ `--_lens` chỉ ở `full`) | **Giữ** (giảm bán kính blur trên `mid` / `(pointer: coarse)` qua `00-tokens.css`) |
| **GIỮ (Nav/Composer)** | `components.css:339, 3859, 5277, 5389, 5661, 5684` | `.bottom-nav-inner`, `.messages-composer`, `.messages-attach-menu` | `--liquid-glass-blur` / `--glass-blur-thick` | **Giữ** (1 thanh nav / 1 composer / 1 menu nổi) |
| **GIỮ (Modal/Overlay)** | `components.css:2252, 3832, 3841, 4868` | `.love-date-picker-card`, `.modal-overlay`, `.modal`, `.messages-new-indicator` | `--glass-blur-thin / thick / regular` | **Giữ** (bề mặt nổi đơn lẻ) |
| **GIỮ (Overlay/Sheet)** | `10-components/shell.css:264`, `love-journey.css:381, 595, 888`, `memories-albums.css:271`, `checkin.css:202`, `polaroid-cover.css:14, 147, 163, 212, 332` | `.c-modal-overlay-v2`, `.journey-map-filter-group`, `.journey-place-detail-card`, `.journey-modal-backdrop`, `.p-album-sheet-backdrop`, `.p-checkin-polaroid .photo-icon-button`, `.polaroid-*` | `--glass-blur-*` | **Giữ** (overlay / nút nổi đơn lẻ; lưu ý `polaroid-cover.css:407` đã tắt trên `html.android-wrapper`) |
| **ĐÃ TẮT (`none`)** | `emoji-picker.css:93`, `chat-bubbles.css:167`, `home.css:299`, `journey.css:35, 98`, `polaroid-cover.css:407` | Sticker bubbles, reaction drawer, journey stat/map, emoji picker, android polaroid | `none` | Giữ nguyên |

## 3. Snippet đếm phần tử `backdrop-filter` đang hiển thị trong viewport

Dán vào Chrome DevTools Console (hoặc WebView inspect) trên từng trang để ghi số liệu vào `BASELINE.md`:

```js
(() => {
  const vh = window.innerHeight, vw = window.innerWidth;
  const active = [];
  for (const el of document.querySelectorAll('*')) {
    const cs = getComputedStyle(el);
    const bf = cs.backdropFilter || cs.webkitBackdropFilter;
    if (!bf || bf === 'none') continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    if (r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) continue;
    active.push({ tag: el.tagName.toLowerCase(), cls: String(el.className).slice(0, 60), bf });
  }
  console.table(active);
  console.log('Total active backdrop-filter in viewport:', active.length);
  return active.length;
})();
```

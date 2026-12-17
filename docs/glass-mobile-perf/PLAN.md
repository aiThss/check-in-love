# Plan — Liquid Glass: dùng skill `liquid-glass` + tối ưu cho mobile

Ngày lập: 2026-12-17 · Người thực thi dự kiến: Antigravity (model rẻ/nhanh) · Người duyệt: Claude Code

## 0. Kết luận ngắn

- Skill `liquid-glass` (`.agents/skills/liquid-glass`) là bộ component **React 19 + Tailwind v4 + WebGL2** (~350KB, engine 180KB). PWA này là **TypeScript thuần**. **KHÔNG cài các component đó vào PWA** (thêm React + WebGL2 sẽ nặng hơn trên mobile, ngược mục tiêu).
- Dùng skill như **tài liệu tham chiếu thiết kế** (độ dày rim, tint, motion, cách đặt tên "một động từ - một thành phần") cho kính CSS đã có: `ui/glass.ts`, `ui/glass-lens.ts`, `styles/10-components/glass.css`, token trong `00-tokens.css`.
- Việc chính là **tối ưu hiệu năng mobile** của hệ kính hiện có. Phần "đẹp hơn" chỉ làm sau khi đo xong.
- Skill `android-widget-builder` **không áp dụng** (dành cho widget của app Claude). Widget Android của dự án đã có, xem `docs/android-16-app-widget-guide.md`.

## 1. Hiện trạng (đã khảo sát)

| Thành phần | Vị trí | Ghi chú |
|---|---|---|
| Phân hạng máy `full`/`lite` | `ui/glass.ts` `detectGlassTier` | Chỉ dựa RAM ≤3GB, nhân ≤2 (hoặc ≤4 kèm RAM ≤4GB), Save-Data, reduced-transparency. Chưa đo FPS thật |
| Khúc xạ mép `feDisplacementMap` | `ui/glass-lens.ts` | Chỉ Chromium. Tạo canvas displacement map **trên main thread** (`computeLensMap` quét từng pixel) cho mỗi phần tử; dùng ở `components/nav.ts:176` và `/preview/ui` |
| Vệt sáng theo nghiêng máy | `ui/glass.ts` `initGlassTilt` | Lặp `querySelectorAll` + `setProperty` mỗi frame khi nghiêng |
| `backdrop-filter` | 80 chỗ trong `styles/` | Mỗi lớp là một lần blur toàn vùng sau nó. Chồng nhiều lớp (nav + header + modal + bong bóng chat) là nguồn giật chính trên mobile |
| Đo FPS | `utils/fps-probe.ts`, nút trong Dev Helper | Dùng để lấy baseline / so sánh |

## 2. Nguyên tắc

1. **Đo trước, sửa sau.** Mỗi phase phải có số FPS/jank trước và sau (dùng `measureFps`).
2. Thiết bị mục tiêu: Android tầm trung (RAM 4-6GB) và máy yếu; Android WebView trong APK cũng phải mượt.
3. Không đổi dữ liệu, logic, màu thương hiệu. Giữ giao diện trên máy mạnh, chỉ giảm chi phí.
4. Mọi thay đổi có test (`npm test` phải xanh) và không phá `glass.test.ts`, `p9-acceptance.test.ts`.

## 3. Các phase

### P-A. Baseline (không sửa code ngoài tooling)
- Chạy `measureFps(5000)` khi cuộn Home, Chat dài, Memories, mở modal, ở cả `data-glass=full` và `lite`, trên 1 máy Android thật (hoặc Chrome DevTools throttle CPU 4x + mobile emulation).
- Ghi bảng vào `docs/glass-mobile-perf/BASELINE.md`.
- Đếm số phần tử có `backdrop-filter` cùng lúc hiển thị trên mỗi trang (script `document.querySelectorAll('*')` + `getComputedStyle`).

### P-B. Ngân sách blur (hiệu quả cao nhất)
- Quy định: tối đa **2 lớp `backdrop-filter` chồng nhau** trong khung nhìn; bong bóng chat, thẻ trong danh sách cuộn **không** dùng backdrop-filter (dùng nền tint đặc/bán trong suốt).
- Rà 80 chỗ trong `styles/`, phân loại: giữ (nav, header, modal, sheet) / bỏ (item lặp trong list) / thay bằng tint.
- Giảm bán kính blur trên mobile (token trong `00-tokens.css`, ví dụ 24px → 12-16px khi `(pointer: coarse)`); blur cost tăng theo bán kính.
- Tắt blur của phần tử nằm ngoài khung nhìn hoặc đang cuộn nhanh (tuỳ chọn: class `is-scrolling` ở root, bỏ blur trong lúc cuộn).

### P-C. Lens (khúc xạ) nhẹ hơn
- Mặc định **chỉ bật lens trên `data-glass=full` + desktop hoặc máy mạnh**; mobile tầm trung dùng blur thường.
- Cache displacement map theo `(w,h,radius,bezel)`; tính trong `OffscreenCanvas`/Worker hoặc `requestIdleCallback`, không chặn khung đầu.
- Không tạo lại filter khi `ResizeObserver` bắn liên tục (debounce / chỉ khi đổi kích thước > 2px).
- Giới hạn tối đa 1-2 phần tử có lens cùng lúc (hiện: nav).

### P-D. Phân hạng máy bằng đo thực tế
- Thêm tầng `mid`: blur nhẹ, không lens, không tilt.
- Tự hạ tầng khi `measureFps` ngắn (1-2s sau khi load, hoặc khi mở trang nặng) thấy p95 frame > 24ms; lưu kết quả vào `lovecheck_ui_v2_glass_auto` để không đo lại mỗi lần. Người dùng vẫn ghi đè được ở Profile/Settings.
- Cập nhật `detectGlassTier` + test.

### P-E. Tilt & hiệu ứng liên tục
- Tilt: chỉ chạy khi tab visible, màn hình bật, và chỉ cập nhật phần tử đang trong khung nhìn; cache danh sách phần tử thay vì `querySelectorAll` mỗi frame; throttle ~30Hz.
- Animation dùng `transform`/`opacity`; thêm `will-change` có chọn lọc (chỉ phần tử đang animate, gỡ sau khi xong).
- Tôn trọng `prefers-reduced-motion` / `prefers-reduced-transparency` (đã có, giữ nguyên).

### P-F. Android WebView
- Kiểm tra `apps/android` (WebView settings, hardware acceleration, `setLayerType`) có cản trở compositing không.
- Đo lại trong APK, không chỉ trong Chrome.

### P-G. (Tuỳ chọn, sau khi xong P-A..F) Tham chiếu skill để chỉnh thẩm mỹ
- Đọc `.agents/skills/liquid-glass/references/components.md` để lấy thông số rim, tint, spring motion, rồi chỉnh token CSS tương ứng. Không import code React/WebGL.

## 4. Tiêu chí hoàn thành

- Cuộn Chat/Home trên máy tầm trung: p95 frame ≤ 20ms, jank ≤ 5% (số liệu trong `BASELINE.md` bản "after").
- `data-glass=lite` không có `backdrop-filter` nào; `mid` tối đa 2 lớp.
- `npm test` xanh; build `npm run build` trong `apps/pwa` thành công; không tăng bundle đáng kể.
- Cập nhật `HANDOFF.md` + `docs/redesign-v2/PROGRESS.md`; `git add .` → `git commit` → `git push` (xem AGENTS.md mục 1, PowerShell, không dùng `&&`).

## 5. Câu dán cho Antigravity

> Đọc `AGENTS.md`, `HANDOFF.md` và `docs/glass-mobile-perf/PLAN.md`. Thực hiện tuần tự phase P-A → P-F (bỏ P-G). Mỗi phase: đo trước/sau bằng `utils/fps-probe.ts`, sửa tối thiểu trong `apps/pwa/src/ui/glass*.ts` và `apps/pwa/src/styles/`, chạy `npm test`, rồi commit + push. Không cài component React của skill `liquid-glass` vào PWA. Hết quota thì cập nhật `HANDOFF.md`, commit, push và báo lại.

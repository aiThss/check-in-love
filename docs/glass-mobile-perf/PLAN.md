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

## 2. Quyết định đã chốt (v2, 2026-12-17)

| # | Quyết định |
|---|---|
| D1 | Thêm tier `mid`. Heuristic: RAM ≤6GB **hoặc** ≤6 nhân → `mid`; `full` chỉ cho máy mạnh; `lite` giữ ngưỡng cũ. Tự đo FPS chỉ để **hạ** tầng thêm, không bao giờ nâng. |
| D2 | Lens chỉ bật ở `full` (+ Chromium). `mid`/`lite` dùng blur thường/tint. Chỉ 1 phần tử có lens (nav). Cache + debounce; **không** dùng Worker/OffscreenCanvas. |
| D3 | Tiêu chí tương đối, cùng thiết bị: p95 frame giảm ≥25% so với baseline, jank ≤5%; bundle ≤ +2KB gzip. |
| D4 | Số đo do **user đo tay trên máy thật**. Model chỉ điền số user đưa, **cấm ước lượng**; chưa có số thì ghi "chưa đo". Các phase sửa code chạy trước, đo sau. |

## 3. Nguyên tắc

1. Thay đổi phải đo được before/after bằng `measureFps` (số do user cung cấp, xem D4).
2. Thiết bị mục tiêu: Android tầm trung (RAM 4-6GB) và máy yếu; Android WebView trong APK cũng phải mượt.
3. Không đổi dữ liệu, logic, màu thương hiệu. Giữ giao diện trên máy mạnh, chỉ giảm chi phí.
4. `npm test` xanh, không phá `glass.test.ts`, `p9-acceptance.test.ts`.
5. Sau mỗi phase: cập nhật `HANDOFF.md`, commit + push (PowerShell, không dùng `&&`).

## 4. Các phase (thứ tự: A → B → C → D → E → F)

### P-A. Kiểm kê tĩnh + công cụ đo (không đổi hành vi)
- Phân loại 80 chỗ `backdrop-filter` trong `apps/pwa/src/styles/`: (1) dùng token `--glass-blur-*` (lite tự tắt được), (2) **hardcode** `blur(...)` (lite KHÔNG tắt) → danh sách cần xử lý. Ghi vào `docs/glass-mobile-perf/INVENTORY.md`.
- Đếm số phần tử có `backdrop-filter` hiển thị cùng lúc trên Home / Chat / Memories / modal (snippet console).
- Tạo `BASELINE.md` (bảng trống) + hướng dẫn user đo: `measureFps(5000)` khi cuộn Home, Chat dài, Memories, mở modal; với `data-glass` = `full`/`lite`; trên máy thật (APK + Chrome). User điền số trước khi làm P-F so sánh.

### P-B. Ngân sách blur (hiệu quả cao nhất)
- Chuyển mọi chỗ hardcode (từ INVENTORY) sang token `--glass-blur-*` để `lite`/`mid` điều khiển được.
- Quy định: tối đa 2 lớp blur chồng trong khung nhìn; bong bóng chat và item lặp trong list **không** blur (dùng tint).
- Giảm bán kính blur theo tier qua token (ví dụ `mid` = 12px, `full` giữ nguyên).
- Thêm test CSS (trong `p9-acceptance.test.ts` hoặc test mới): không còn `backdrop-filter: blur(<số>)` hardcode ngoài file token.
- "Tắt blur khi đang cuộn" là **tuỳ chọn**, chỉ làm nếu số đo cho thấy cần (nguy cơ nhấp nháy nền).

### P-C. Lens nhẹ hơn
- Cache displacement map theo `(w,h,radius,bezel)` trong `glass-lens.ts`.
- Debounce `ResizeObserver`, chỉ rebuild khi đổi kích thước >2px.
- Lens chỉ bật khi `data-glass='full'` (CSS đã có ở `glass.css:148`; kiểm tra thêm phía JS `attachGlassLens` để không tạo filter vô ích ở `mid`/`lite`).
- Không Worker/OffscreenCanvas.

### P-D. Tier `mid` + tự hạ tầng
- `GlassTier = 'full' | 'mid' | 'lite'`. Files ảnh hưởng: `ui/glass.ts`, `styles/00-tokens.css` (khối `data-glass`), `styles/10-components/glass.css`, `utils/fps-probe.ts`, `glass.test.ts`, và nơi hiển thị lựa chọn Profile/Settings (nếu có).
- `detectGlassTier`: heuristic D1. `GlassPreference` thêm `'mid'`.
- `mid`: blur nhẹ, không lens, không tilt, tối đa 2 lớp blur.
- Tự hạ tầng: đo idle (không đo lúc đang tải/hydrate), lấy ≥2 mẫu, p95 >24ms → hạ một bậc; lưu `lovecheck_ui_v2_glass_auto` kèm thời điểm + UA; hết hạn sau 7 ngày hoặc khi đổi UA/WebView. `pref` thủ công của user luôn thắng.
- Test cho `detectGlassTier` (các ngưỡng) và logic hết hạn/hạ tầng.

### P-E. Tilt & hiệu ứng liên tục
- Tilt chỉ ở `full`; chỉ chạy khi tab visible; cache danh sách phần tử (không `querySelectorAll` mỗi frame, làm mới khi DOM đổi/route đổi); throttle ~30Hz; bỏ phần tử ngoài khung nhìn.
- Animation dùng `transform`/`opacity`; `will-change` chọn lọc, gỡ sau khi xong.
- Giữ `prefers-reduced-motion` / `prefers-reduced-transparency`.

### P-F. Android WebView + đo sau
- Rà `apps/android` (`MainActivity.kt` WebView settings). Hiện chỉ thấy `cacheMode`, không có `setLayerType`/`hardwareAccelerated` → mặc định WebView đã tăng tốc phần cứng; phase này chủ yếu **đo trong APK**, ít khả năng sửa code. Chỉ sửa nếu có bằng chứng.
- User đo lại (cột "after" trong `BASELINE.md`), kiểm tra tiêu chí mục 5.

### P-G. (Tuỳ chọn) Thẩm mỹ theo skill `liquid-glass`
- Đọc `.agents/skills/liquid-glass/references/components.md` lấy thông số rim/tint/motion để chỉnh token CSS. Không import code React/WebGL. Chỉ làm sau khi P-F đạt.

## 5. Tiêu chí hoàn thành

- Cuộn Chat/Home trên máy tầm trung: p95 frame giảm ≥25% so với baseline cùng thiết bị, jank ≤5% (số do user đo, điền trong `BASELINE.md`).
- `lite`: không còn `backdrop-filter` blur nào hoạt động (đảm bảo bằng test CSS ở P-B). `mid`: tối đa 2 lớp.
- `npm test` xanh; `npm run build` trong `apps/pwa` thành công; bundle ≤ +2KB gzip.
- Cập nhật `HANDOFF.md` + `docs/redesign-v2/PROGRESS.md`; `git add .` → `git commit` → `git push`.

## 6. Câu dán cho Antigravity

> Đọc `AGENTS.md`, `HANDOFF.md` và `docs/glass-mobile-perf/PLAN.md` (mục 2 là quyết định đã chốt). Thực hiện tuần tự P-A → P-F (bỏ P-G). Không ước lượng số đo: để trống và nhờ user điền. Mỗi phase: sửa tối thiểu trong `apps/pwa/src/ui/glass*.ts` và `apps/pwa/src/styles/`, chạy `npm test`, commit + push. Không cài component React của skill `liquid-glass` vào PWA. Hết quota thì cập nhật `HANDOFF.md`, commit, push và báo lại.

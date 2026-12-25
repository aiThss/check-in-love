# PROGRESS — Redesign v2 (chỉ THÊM cuối, không sửa dòng cũ)

Mẫu mỗi mục:
## <ngày giờ> — <phase> (<model/agent>)
- Làm: ...
- Commit: <hash> "<msg>"
- Kiểm: lint / test / build / `git diff --stat -- apps/api packages` rỗng
- Dở: <file + lý do>
- Bước tiếp: ...

---

## 2026-11-25 23:58 — Chuẩn bị (Claude Sonnet 5.5)
- Làm: khảo sát repo, chốt phạm vi và hướng làm với user, viết master prompt, tạo hệ thống log bàn giao.
- Kiểm: chưa chạy baseline test/build (việc đầu tiên của P0).
- Dở: chưa có.
- Bước tiếp: P0 theo HANDOFF.md mục 3.

### Snapshot tự động 2026-11-25 23:56
- Nhánh: main
- Commit cuối: 65924d3 fix(api,pwa): restore full NoSQL parity for messages, photo checkins, push/SSE, and optimize D1 queries
- File thay đổi chưa commit:
   M .agents/AGENTS.md
   M AGENTS.md
  ?? HANDOFF.md
  ?? docs/redesign-v2/
  ?? scripts/
- Diff apps/api + packages (phải rỗng): rỗng (OK)

## 2026-11-26 00:05 — P0 (Claude Sonnet 5.5)
- Làm: baseline test/lint/build; audit (audit.md); metrics (metrics.md); 3 mock HTML A/B/C + trang so sánh (DIRECTIONS.md, build-mocks.mjs, shots/ light+dark bằng Chrome headless). Đã sửa các lỗi layout phát hiện khi chụp (seg/dots xếp dọc, tile trống ở A, emoji trong UI thay bằng icon SVG).
- Kiểm: test 26 file/128 pass; build pass; git diff apps/api packages rỗng.
- Dở: chưa chụp screenshot baseline app thật, chưa chạy Lighthouse (làm đầu P1).
- Bước tiếp: CHỜ user chọn hướng thẩm mỹ rồi mới bắt đầu P1.

### Snapshot tự động 2026-11-26 00:03
- Nhánh: main
- Commit cuối: 8bf5388 docs: add AI handoff log system for Redesign v2
- File thay đổi chưa commit:
   M HANDOFF.md
   M docs/redesign-v2/PROGRESS.md
  ?? design/redesign-v2/
- Diff apps/api + packages (phải rỗng): rỗng (OK)

## 2026-11-26 00:10 — Chốt hướng (Claude Sonnet 5.5)
- Làm: user chọn MIX (A + kính B ở nav/sheet + nhãn vàng/micro-animation C + chat C). Thêm mock-mix.html + shots/mix-*.png vào build-mocks.mjs; bỏ animation vào khung tĩnh để ảnh chụp không bị mờ giữa chừng.
- Bước tiếp: P1 (tokens + alias, font tự host, theme/accent engine, icon system, component lib, /preview/ui).

## 2026-11-26 00:30 — P1 Nền tảng Design System v2 (Gemini)
- Làm:
  - Chụp 44 ảnh baseline WebP (`design/redesign-v2/baseline/`) + đo Web Vitals mobile (4x CPU, Fast 3G) ghi vào `metrics.md`.
  - Tự host 18 file `.woff2` (`Be Vietnam Pro` 400/500/600/700 + `Fraunces Variable` normal/italic, đủ tiếng Việt); bỏ Google Fonts & `unpkg lottie-player` trong `index.html`; thêm inline script chống nháy theme trước first paint.
  - Xây dựng kiến trúc CSS `@layer` (`00-fonts`, `00-tokens` + toàn bộ alias tương thích ngược, `01-base`, `02-utilities`, `10-components/*`, `20-pages/preview-ui`), mỗi file <= 350 dòng, 0 `!important` ngoài reduced-motion.
  - Xây dựng `src/ui/theme` (6 preset accent đạt WCAG AA >= 4.5:1 cả sáng/tối, đồng bộ `store` + `<meta name="theme-color">`), `src/ui/icons` (78 icon SVG "Nét Yêu" riêng + `icon-spec.md`), thư viện `src/ui/{primitives,forms,feedback,overlays}.ts`, trang `/preview/ui` và `ui.test.ts`.
- Kiểm: lint ✅ · test ✅ (27 file / 133 test) · build ✅ (`index` gzip 46,18 kB < baseline 46,40 kB) · `git diff apps/api packages apps/admin` rỗng ✅.
- Dở: không có.
- Bước tiếp: P2 (Shell: bottom nav v2, modal/toast/sheet/loader toàn cục, haptics, view transitions, thanh SWR).

### Snapshot tự động 2026-11-26 00:30
- Nhánh: main
- Commit cuối: 75f21eb docs(design): lock MIX direction and add mock-mix
- File thay đổi chưa commit:
   M HANDOFF.md
   M apps/pwa/index.html
   M apps/pwa/src/main.ts
   M apps/pwa/src/styles/tokens.css
   M design/redesign-v2/metrics.md
   M docs/redesign-v2/DECISIONS.md
   M docs/redesign-v2/PROGRESS.md
  ?? apps/pwa/public/fonts/
  ?? apps/pwa/src/pages/ui-preview.ts
  ?? apps/pwa/src/styles/00-fonts.css
  ?? apps/pwa/src/styles/00-tokens.css
  ?? apps/pwa/src/styles/01-base.css
  ?? apps/pwa/src/styles/02-utilities.css
  ?? apps/pwa/src/styles/10-components/
  ?? apps/pwa/src/styles/20-pages/
  ?? apps/pwa/src/styles/index.css
  ?? apps/pwa/src/ui/
  ?? design/redesign-v2/baseline/
  ?? design/redesign-v2/decisions.md
  ?? design/redesign-v2/icon-spec.md
- Diff apps/api + packages (phải rỗng): rỗng (OK)

## 2026-11-26 00:38 — P2 App Shell & Bottom Nav v2 (Gemini)
- Làm:
  - Bọc toàn bộ CSS cũ vào `@layer legacy` trong `styles/index.css` để `@layer components` v2 tự thắng độ ưu tiên mà không dùng `!important`.
  - Viết `src/ui/haptics.ts`, `src/ui/view-transitions.ts` (tích hợp vào `router.ts` với suy luận hướng `tab/forward/back` và fallback đồng bộ an toàn cho WebView cũ/JSDOM), `src/ui/swr-bar.ts` + hook sự kiện nền trong `api/query-cache.ts` (không đổi chữ ký hàm).
  - Thiết kế lại `components/nav.ts` + `10-components/shell.css`: 5 tab dùng icon SVG "Nét Yêu" (outline -> filled + pop), nút Check-in ống kính tim (`checkin-lens`) có vòng glow + shutter micro-animation + haptic, thanh trượt indicator `transform`, huy hiệu tin chưa đọc + đồng bộ `navigator.setAppBadge`, preload chunk khi `pointerdown`/`pointerenter`, tự ẩn khi bàn phím ảo mở.
  - Đồng bộ `components/modal.ts` (thêm focus trap bàn phím), `components/toast.ts`, `components/theme-toggle.ts` (icon SVG `sun`/`moon`), `refresh-icon.ts`, `smile-plus-icon.ts`.
  - Tách lazy `dev-helper` & `anniversary-cards` khỏi `main.ts` giúp chunk `index` giảm từ `46,40 kB` xuống **`34,46 kB` gzip (-25,7%)**.
  - Thêm unit test `src/ui/shell.test.ts` và mở rộng `components/nav.test.ts`.
- Kiểm: lint ✅ · test ✅ (28 file / 139 test) · build ✅ (`index` gzip 34,46 kB) · `git diff apps/api packages apps/admin` rỗng ✅.
- Dở: không có.
- Bước tiếp: P3 (Chat `messages` làm lại toàn diện theo hướng MIX).

### Snapshot tự động 2026-11-26 00:38
- Nhánh: main
- Commit cuối: 81bf01e feat(pwa): P1 design system v2 tokens, self-hosted fonts, 78 custom icons and UI library
- File thay đổi chưa commit:
   M HANDOFF.md
   M apps/pwa/src/api/query-cache.ts
   M apps/pwa/src/components/modal.ts
   M apps/pwa/src/components/nav.test.ts
   M apps/pwa/src/components/nav.ts
   M apps/pwa/src/components/refresh-icon.ts
   M apps/pwa/src/components/smile-plus-icon.ts
   M apps/pwa/src/components/theme-toggle.ts
   M apps/pwa/src/components/toast.ts
   M apps/pwa/src/main.ts
   M apps/pwa/src/router.ts
   M apps/pwa/src/styles/index.css
   M apps/pwa/src/ui/icons/icons.ts
   M apps/pwa/src/ui/index.ts
   M design/redesign-v2/decisions.md
   M docs/redesign-v2/DECISIONS.md
   M docs/redesign-v2/PROGRESS.md
  ?? apps/pwa/src/styles/10-components/shell.css
  ?? apps/pwa/src/ui/haptics.ts
  ?? apps/pwa/src/ui/shell.test.ts
  ?? apps/pwa/src/ui/swr-bar.ts
  ?? apps/pwa/src/ui/view-transitions.ts
- Diff apps/api + packages (phải rỗng): rỗng (OK)

## 2026-11-26 00:59 — P3 Chat MIX & Hợp nhất Module (Gemini)
- Làm:
  - Tách `pages/messages.ts` (79 KB) thành bộ module sạch `pages/messages/{index,bubble,format,typing,wallpaper}.ts` (vẫn re-export `renderMessagesPage`, `formatMessageTime` từ `pages/messages.ts`).
  - Thiết kế lại toàn diện giao diện Chat theo hướng **MIX** trong `styles/20-pages/{chat-layout,chat-bubbles,chat-menus}.css` (mỗi file <= 315 dòng, 0 `!important`): bong bóng viền mực `--ink-border` (`2.5px`) + bóng cứng `--sticker-shadow`, gộp chuỗi tin liên tiếp đầu/giữa/cuối nhóm, tin chỉ-emoji cỡ lớn không khung, sticker trong suốt, chip ngày nhãn vàng `--gold-bg` sticky, nút nổi "Tin mới ↓".
  - Nâng cấp trạng thái gửi bằng icon SVG (`clock` đang gửi, `check` đã gửi, `double-check` đã đọc ở tin cuối, `alert` lỗi + thử lại) gắn với IndexedDB outbox; typing indicator 3 chấm sóng lắng nghe SSE `message.typing`; thanh reaction nổi dùng icon SVG riêng + swipe-to-reply có rung haptic ở ngưỡng; `content-visibility: auto` cho hiệu năng cuộn dài, giữ nguyên scroll-anchoring và DOM identity khi reconcile SSE.
  - Mở rộng `pages/messages.test.ts` (32 test) + `message-thread-enhancements.test.ts` (3 test) = **35 test hành vi chat**.
- Kiểm: lint ✅ · test ✅ (28 file / 140 test) · build ✅ (`index` gzip 34,59 kB, `messages` CSS gzip 3,91 kB) · `git diff apps/api packages apps/admin` rỗng ✅.
- Dở: không có.
- Bước tiếp: P4 (Home + Check-in camera + Memories + Photo Viewer).

### Snapshot tự động 2026-11-26 00:59
- Nhánh: main
- Commit cuối: ed112f6 feat(pwa): P2 app shell, bottom nav v2, view transitions, haptics, SWR bar and bundle optimization
- File thay đổi chưa commit:
   M HANDOFF.md
   M apps/pwa/src/pages/messages.test.ts
   M apps/pwa/src/pages/messages.ts
   M docs/redesign-v2/PROGRESS.md
  ?? apps/pwa/src/pages/messages/
  ?? apps/pwa/src/styles/20-pages/chat-bubbles.css
  ?? apps/pwa/src/styles/20-pages/chat-layout.css
  ?? apps/pwa/src/styles/20-pages/chat-menus.css
- Diff apps/api + packages (phải rỗng): rỗng (OK)

## 2026-11-26 01:14 — P4 Home, Check-in Camera, Memories & Photo Viewer (Gemini)
- Làm:
  - Tạo `src/ui/reactions.ts` + nâng cấp `components/reaction-picker.ts` và `components/reply-toggle.ts`: thay toàn bộ emoji cảm xúc/reply bằng bộ icon SVG "Nét Yêu" riêng, giữ nguyên mã `ReactionType` gửi lên API.
  - Thiết kế lại `pages/home.ts` + `styles/20-pages/home.css`: Editorial Hero (số ngày yêu bằng `Fraunces` italic, chip streak vàng `--gold-bg` đồng bộ realtime với `store`, cặp avatar đôi + CTA nhanh), bỏ hoàn toàn delay `3000ms` khi cold load, hiển thị tức thì từ `getCachedLatestPartnerCheckin()`, thẻ Polaroid viền mực giữ nguyên DOM identity khi patch reaction/reply/refresh, tích hợp `attachPullToRefresh`, thẻ Bản đồ hẹn hò SVG `map` và danh sách kỷ niệm hôm nay.
  - Thiết kế lại `pages/checkin.ts` + `components/camera.ts` + `styles/20-pages/{checkin,camera}.css`: xoá `icons8-photo-gallery-96.apng.png` và emoji tab/particle, thay bằng SVG "Nét Yêu" + hiệu ứng Heart-Burst SVG tôn trọng `reduced-motion`; nâng cấp camera stream viewfinder (khung vuông 1:1 + lưới 3×3, lật cam trước/sau có soi gương, đèn flash/screen-flash, đếm ngược 3 giây, màn hình hướng dẫn khi thiếu quyền camera); mở rộng `checkin.test.ts`.
  - Thiết kế lại `pages/memories.ts` + `components/message-image-viewer.ts` + `styles/20-pages/memories.css`: xoá delay `2000ms` nhân tạo & `icons8-search-48.apng.png`, hiển thị SWR tức thì trên frame đầu, thêm thanh lọc `Tất cả / Người ấy / Của mình` + nhãn tháng vàng sticky, giữ tương thích `Love Foil` và `installAndroidLongPressDownload`, nâng cấp viewer nút đóng SVG 44×44 + vuốt ngang chuyển ảnh.
- Kiểm: lint ✅ · test ✅ (28 file / 141 test) · build ✅ (`index` gzip 34,73 kB; mọi file CSS `20-pages` <= 311 dòng, 0 `!important`) · `git diff apps/api packages apps/admin` rỗng ✅.
- Dở: không có.
- Bước tiếp: P5 (Love Journey + Random + Replies + Card-preview + Test-mail).

### Snapshot tự động 2026-11-26 01:19
- Nhánh: main
- Commit cuối: 2466caa feat(pwa): P3 modular chat redesign with MIX sticker bubbles, grouping, SVG reactions and typing
- File thay đổi chưa commit:
   M HANDOFF.md
   M apps/pwa/src/components/camera.ts
   M apps/pwa/src/components/message-image-viewer.ts
   M apps/pwa/src/components/reaction-picker.ts
   M apps/pwa/src/components/reply-toggle.ts
   M apps/pwa/src/pages/checkin.test.ts
   M apps/pwa/src/pages/checkin.ts
   M apps/pwa/src/pages/home.ts
   M apps/pwa/src/pages/memories.ts
   M apps/pwa/src/styles/message-image-viewer.css
   M docs/redesign-v2/PROGRESS.md
  ?? apps/pwa/src/styles/20-pages/camera.css
  ?? apps/pwa/src/styles/20-pages/checkin.css
  ?? apps/pwa/src/styles/20-pages/home.css
  ?? apps/pwa/src/styles/20-pages/memories.css
  ?? apps/pwa/src/ui/reactions.ts
- Diff apps/api + packages (phải rỗng): rỗng (OK)

## 2026-11-26 01:21 — P5 Love Journey & Secondary Screens (Gemini)
- Làm:
  - Nâng cấp `pages/love-journey.ts` + `styles/20-pages/journey.css`: thay toàn bộ emoji UI/marker/sparkle bằng bộ icon SVG "Nét Yêu", nâng cấp thẻ chi tiết địa điểm thành sheet kéo vuốt đóng trên bản đồ (`p-journey-sheet-handle`), giữ nguyên 100% engine MapLibre, cấu trúc ngoài `.journey-map-canvas-wrap`, CSS attribution và schema `lovecheck_journey_*` (23/23 test pass).
  - Thiết kế lại `pages/random.ts`, `pages/replies.ts`, `pages/card-preview.ts`, `pages/test-mail.ts` + `styles/20-pages/secondary.css`: đồng bộ ngôn ngữ MIX (thẻ rút bài kiểu sticker editorial, bong bóng phản hồi viền mực, bộ sưu tập thiệp cào icon SVG riêng, trang chẩn đoán SMTP hỗ trợ sáng/tối).
- Kiểm: lint ✅ · test ✅ (28 file / 141 test) · build ✅ (`index` gzip 34,82 kB; mọi file CSS `20-pages` <= 311 dòng, 0 `!important`) · `git diff apps/api packages apps/admin` rỗng ✅.
- Dở: không có.
- Bước tiếp: P6 (Auth + Onboarding + Install + Profile/Settings).

### Snapshot tự động 2026-11-26 01:21
- Nhánh: main
- Commit cuối: 5d6495f feat(pwa): P4 editorial MIX redesign for Home, Check-in viewfinder, Memories SWR and Photo Viewer
- File thay đổi chưa commit:
   M HANDOFF.md
   M apps/pwa/src/pages/card-preview.ts
   M apps/pwa/src/pages/love-journey.ts
   M apps/pwa/src/pages/random.ts
   M apps/pwa/src/pages/replies.ts
   M apps/pwa/src/pages/test-mail.ts
   M docs/redesign-v2/PROGRESS.md
  ?? apps/pwa/src/styles/20-pages/journey.css
  ?? apps/pwa/src/styles/20-pages/secondary.css
- Diff apps/api + packages (phải rỗng): rỗng (OK)

## 2026-11-26 01:30 — P6 Auth, Onboarding, Install & Profile/Settings (Gemini)
- Làm:
  - Thiết kế lại `pages/login.ts`, `pages/onboarding.ts`, `pages/google-onboarding.ts`, `pages/install.ts` + `styles/20-pages/auth.css`: bố cục cảm xúc MIX với biểu tượng SVG "Nét Yêu", thanh tiến trình stepper mượt (`transform: scaleX`), ô nhập Couple Code & OTP từng ký tự hỗ trợ dán/xoá lùi/mở rộng 6–8 ký tự, giữ nguyên luật gọi trực tiếp `window.LoveCheckAndroid.signInWithGoogle()`, trang `/install` hướng dẫn từng bước trên Safari + tự động phát hiện trình duyệt trong ứng dụng (Zalo, Messenger, Instagram, TikTok).
  - Thiết kế lại `pages/profile.ts` + `styles/20-pages/profile.css`: Couple Editorial Card (avatar đôi mở `openSheet`, số ngày yêu `Fraunces`, streak vàng, sao chép Couple Code), nhóm cài đặt phân mục rõ ràng gồm **Bộ chọn 6 màu nhấn Accent Picker (WCAG AA)** + công tắc **Giảm hiệu ứng chuyển động**, thẻ Sinh nhật native render ngay từ frame đầu, nhắc giờ & thử thông báo đẩy đa tầng, kiểm tra phiên bản APK, bảo mật và đăng xuất.
- Kiểm: lint ✅ · test ✅ (28 file / 141 test) · build ✅ · `git diff apps/api packages apps/admin` rỗng ✅.
- Dở: không có.
- Bước tiếp: P7 (PWA manifest/shortcuts, `offline.html`, SW cache v10, update toast, icon app v2, dọn file patch & test tương thích ngược storage).


## 2026-11-26 10:10 — P7 PWA Upgrade & dọn nợ kỹ thuật (Claude Sonnet 5.5)
- Làm:
  - Build/test lại xác nhận trạng thái thật rồi commit + push P6 còn dở (`e5c41ab`).
  - `manifest.webmanifest`: thêm `shortcuts` (Check-in, Tin nhắn, Kỷ niệm), `categories`, tách icon `any` và `maskable` (`icon-maskable-512.png`), `background_color` khớp nền sáng; GIỮ `id/scope/start_url/share_target`.
  - `offline.html` tự chứa (sáng/tối theo `lovecheck_ui_v2_theme`, nút Thử lại, tự reload khi online); SW `lovecheck-v10` precache `offline.html` + icon + 2 font; `/api/*` vẫn networkOnly, `captureShareTarget`/push/waiting worker không đổi.
  - `src/ui/pwa-prompts.ts` + `pwa-prompts.css`: toast cập nhật không chặn màn hình (thay modal, giữ luồng `SKIP_WAITING` + `controllerchange`) và banner `beforeinstallprompt` (chỉ khi đã đăng nhập, trễ 15s, nhớ `lovecheck_ui_v2_install_dismissed`).
  - `main.ts`: bỏ `initProfileUiCleanup`; trang bị khoá dùng SVG `lock`.
  - `scripts/build-app-icons.mjs` sinh lại icon tim + ống kính (192/512/maskable/apple 120-152-180/favicon.svg/badge.svg); mỗi PNG giảm từ ~290 KB xuống 4–88 KB.
  - Xoá (đã grep xác nhận không còn tham chiếu): `profile-ui-cleanup.ts`, `messages-layout-fix.css`, `message-thread-enhancements.css`, 9 file `icons8-*`, `user.png`, `profile.png`. `love-eq-loader` bỏ `!important`.
  - Test mới: `pwa-prompts.test.ts` (4), `storage-compat.test.ts` (5: snapshot localStorage cũ -> store/theme v2/wallpaper/journey đọc đúng, khoá cũ giữ nguyên byte-for-byte, khoá mới chỉ `lovecheck_ui_v2_*`).
- Kiểm: lint ✅ · test ✅ (30 file / 150 test) · build ✅ (`index` gzip 34,65 kB) · `git diff apps/api packages apps/admin` rỗng ✅.
- Dở: `auth-interaction-vibe.css` giữ lại vì 39 class còn dùng (xem HANDOFF mục 2); manifest `screenshots` chưa có.
- Bước tiếp: hỏi user có build APK không (P8); nếu không thì P9.

## 2026-11-26 10:20 — P8 Android native restyle + APK 0.0.48 (Claude Sonnet 5.5)
- Làm (chỉ tài nguyên + vài hằng hiển thị, không đụng logic Kotlin/bridge/FCM):
  - Launcher icon: `mipmap-anydpi-v26/ic_launcher{,_round}.xml` adaptive (nền gradient hồng + tim trong safe-zone 66dp + lớp `monochrome` cho themed icon Android 13+); PNG legacy API 24–25 và `drawable-nodpi/ic_launcher_bitmap.png` sinh bằng `scripts/build-app-icons.mjs`.
  - Icon thông báo: `drawable/ic_notification.xml` vector trắng (thay PNG cũ), giữ kênh `realtime_interactions`, màu nhấn `#FF3B7F`.
  - Splash Android 12+: `values-v31` + `values-night-v31` (nền `#F8E2E7` / `#261824`, `avd_splash_heart` nhịp tim 600ms, dùng thuộc tính theme gốc nên không thêm dependency).
  - Theme: `windowBackground` dark `#14001F` -> `#261824` (khớp PWA) ở `values-night`, WebView nền dark, `Color.kt`, gradient `PhotoViewerActivity`.
  - Widget: `widget_background`/`widget_add_button` kiểu sticker (kem + viền mực), scrim ảnh tông plum, 🔥 -> vector `ic_widget_flame`; giữ nguyên mọi id (`widget_root`, `widget_streak_value`, `widget_subtitle`, `widget_add_button`, `quick_widget_*`). `dialog_update` + `bg_*` đồng bộ (layout này hiện không có Kotlin tham chiếu).
  - Kotlin: 3 tham chiếu bitmap fallback + 1 hằng màu (chi tiết ở HANDOFF mục 2).
  - Phiên bản: `versionCode 59 -> 60`, `versionName 0.0.47 -> 0.0.48`. APK 11,76 MB, ký release, đã copy ra `app-release.apk`.
- Kiểm: `gradlew assembleRelease` ✅ · `aapt2 dump badging` đúng 60/0.0.48, minSdk 24, targetSdk 36 · `apksigner verify` ✅ · lint ✅ · test ✅ · build PWA ✅ · `git diff apps/api packages apps/admin` rỗng ✅.
- Dở: chưa chạy thử trên thiết bị/emulator (xem HANDOFF mục 2). Chưa chạy `testDebugUnitTest` Android.
- Bước tiếp: P9.

## 2026-11-26 10:45 — P9 Tối ưu cuối, A11y Audit, Ảnh chụp After & Báo cáo nghiệm thu (Gemini)
- Làm:
  - Xoá `apps/pwa/src/styles/auth-interaction-vibe.css` (1.314 dòng, 168 `!important`), tách riêng style công cụ dev sang `styles/10-components/dev-helper.css` (chỉ nạp động khi ở dev/local) và thay toàn bộ emoji trong `dev-helper.ts`, `chat-wallpaper.ts`, `anniversary-cards.ts` bằng icon SVG "Nét Yêu".
  - Chuyển `styles/love-journey.css` khỏi `styles/index.css` về nạp riêng trong `pages/love-journey.ts`; xoá 3 lớp `blur(64px)` toàn cục và gỡ toàn bộ `!important` trong `components.css`, `love-journey.css`, `polaroid-cover.css`, `animations.css` -> **0 `!important`** ngoài khối reduced-motion hợp lệ ở `01-base.css`.
  - Gỡ `@import` Google Fonts cuối cùng trong `anniversary-cards.ts` (chuyển sang `var(--font-display)` / `var(--font-sans)` tự host); trì hoãn khởi tạo không thiết yếu qua `requestIdleCallback` trong `main.ts`.
  - Phát hiện qua kiểm tra ảnh chụp thật và sửa triệt để 4 lỗi hiển thị: (1) 45 chỗ dùng nhầm `solid var(--ink-border)` thay vì `solid var(--ink-stroke-color)` ở 7 file `20-pages/*.css` làm mất viền mực sticker, (2) inline `style="display:flex"` trên `#otp-verify-form` ở `login.ts` đè `.hidden-step`, (3) `.memory-mini-composer` bị kéo cao 220px ở `memories.css` do kế thừa `flex-basis` cột, (4) chip gợi ý ở `checkin.css` bị gãy dòng.
  - Viết `src/ui/p9-acceptance.test.ts` (kiểm tự động 0 non-a11y `!important`, <= 400 dòng/file CSS v2, 0 CDN ngoài, hợp đồng PWA v10, tương phản WCAG AA trên cả nền giấy và nền trang cho 6 màu nhấn, và 100% `<button>` có nhãn tiếp cận + `<img>` có `alt` trên 14 màn hình).
  - Viết `scripts/capture-after-and-metrics.mjs` đo Web Vitals mobile (`4× CPU`, `Fast 3G`, nén gzip: LCP `/app/home` **200 ms**, `/app/messages` **536 ms**, `/login` cold **1.896 ms**, CLS **0,000**), chụp đủ **44 ảnh `after` WebP** vào `design/redesign-v2/after/` và bổ sung `screenshots` vào `manifest.webmanifest`.
  - Cập nhật `design/redesign-v2/metrics.md`, `docs/redesign-v2/DECISIONS.md`, `design/redesign-v2/decisions.md`, `docs/redesign-v2/REPORT.md`, `README.md` và `HANDOFF.md`.
- Kiểm: lint ✅ · test ✅ (**31 file / 155 test pass**) · build ✅ (`index` JS **34,73 kB** gzip, `index` CSS **139,27 kB** raw) · `git diff 65924d3 -- apps/api packages apps/admin` rỗng ✅.
- Dở: không có (toàn bộ P0 → P9 đã hoàn tất).
- Bước tiếp: bàn giao báo cáo nghiệm thu cuối cho user; cài thử `app-release.apk` trên thiết bị thật khi thuận tiện.

### Snapshot tự động 2026-11-26 10:47
- Nhánh: main
- Commit cuối: ca15167 feat(android): P8 adaptive launcher icon, vector notification icon, Android 12 splash, PWA-matched dark theme, widget restyle, release v0.0.48
- File thay đổi chưa commit:
   M HANDOFF.md
   M README.md
   M apps/pwa/public/manifest.webmanifest
   M apps/pwa/src/components/dev-helper.ts
   M apps/pwa/src/main.ts
   M apps/pwa/src/pages/login.ts
   M apps/pwa/src/pages/love-journey.ts
   M apps/pwa/src/styles/01-base.css
   M apps/pwa/src/styles/02-utilities.css
   M apps/pwa/src/styles/20-pages/auth.css
   M apps/pwa/src/styles/20-pages/checkin.css
   M apps/pwa/src/styles/20-pages/home.css
   M apps/pwa/src/styles/20-pages/journey.css
   M apps/pwa/src/styles/20-pages/memories.css
   M apps/pwa/src/styles/20-pages/profile.css
   M apps/pwa/src/styles/20-pages/secondary.css
   M apps/pwa/src/styles/animations.css
  D  apps/pwa/src/styles/auth-interaction-vibe.css
   M apps/pwa/src/styles/components.css
   M apps/pwa/src/styles/index.css
   M apps/pwa/src/styles/love-journey.css
   M apps/pwa/src/styles/polaroid-cover.css
   M apps/pwa/src/utils/anniversary-cards.ts
   M apps/pwa/src/utils/chat-wallpaper.ts
   M design/redesign-v2/decisions.md
   M design/redesign-v2/metrics.md
   M docs/redesign-v2/DECISIONS.md
   M docs/redesign-v2/PROGRESS.md
  ?? apps/pwa/public/screenshots/
  ?? apps/pwa/src/styles/10-components/dev-helper.css
  ?? apps/pwa/src/ui/p9-acceptance.test.ts
  ?? design/redesign-v2/after/
  ?? docs/redesign-v2/REPORT.md
  ?? scripts/capture-after-and-metrics.mjs
- Diff apps/api + packages (phải rỗng): rỗng (OK)

## 2026-11-26 11:03 — Khôi phục Logo gốc & Deploy Cloudflare Workers + Pages (Gemini)
- Làm:
  - Theo yêu cầu user giữ lại bộ logo trái tim pixel gốc: khôi phục nguyên bản `apps/pwa/public/icons/{icon-192,icon-512,apple-touch-icon-120/152/180}.png` + `badge.svg` và `apps/android/app/src/main/res/mipmap-*dpi/ic_launcher{,_round}.png` + `drawable/ic_notification.png` từ commit `e5c41ab`; xoá `favicon.svg`, `icon-maskable-512.png`, `scripts/build-app-icons.mjs` và adaptive XML mới.
  - Cập nhật `index.html`, `offline.html`, `sw.js`, `manifest.webmanifest`, `values{,-night}-v31/themes.xml`, `dialog_update.xml`; nâng Android lên `versionCode 61` / `versionName "0.0.49"` và đóng gói lại `app-release.apk`.
  - Build production PWA kèm `VITE_GOOGLE_CLIENT_ID` và deploy trực tiếp bằng Wrangler lên Cloudflare Worker (`check-in-love-api` -> `api.couple.io.vn`) + Cloudflare Pages (`check-in-love` -> `couple.io.vn`).
- Kiểm: lint ✅ · test ✅ (31 file / 155 test pass) · build PWA ✅ · `gradlew assembleRelease` ✅ · Wrangler deploy Worker & Pages ✅.

## 2026-11-26 11:25 — Khôi phục vòng quay chọn ngày có hoạt ảnh & bắt buộc Email OTP / Google OAuth ở Bước 3 (Gemini)
- Làm:
  - Tách module dùng chung `apps/pwa/src/ui/google-signin.ts` cho cả `/login` và `/onboarding` Bước 3 (giữ nguyên luật gọi trực tiếp `window.LoveCheckAndroid.signInWithGoogle()`).
  - Cập nhật `apps/pwa/src/pages/onboarding.ts` + `apps/pwa/src/styles/20-pages/onboarding-date.css`:
    - Bước 3 bắt buộc xác thực tài khoản qua **Email + Mật khẩu** (tiếp nối sang Bước 4 xác thực OTP bắt buộc, bỏ nút bỏ qua OTP) **hoặc** đăng nhập trực tiếp qua **Google OAuth (`ggauth`)** ngay tại Bước 3; chặn rơi nhầm vào dữ liệu mock trên domain thật `couple.io.vn`.
    - Bước chọn Ngày bắt đầu yêu nhau: khôi phục vòng quay 3 cột **Ngày / Tháng / Năm** có hoạt ảnh cuộn mượt, bấm chọn trực tiếp ngày/tháng/năm bất kỳ, kéo chuột trên desktop, nút **"Mở lịch tháng"** gọi native date picker, huy hiệu lịch mini nảy động và thẻ đếm ngày tương phản rõ trên cả nền Sáng & Tối.
  - Bổ sung bộ test `apps/pwa/src/pages/onboarding.test.ts` kiểm chứng luồng Bước 3 Email/Google, Bước 4 OTP không có nút bỏ qua, và vòng quay chọn ngày bất kỳ.
- Kiểm: lint ✅ · test ✅ (32 file / 158 test pass) · build PWA ✅ · Wrangler deploy Pages (`couple.io.vn`) ✅.

## 2026-11-26 12:30 — Sửa 4 lỗi UI/Scroll thực tế trên `couple.io.vn` (Gemini)
- Làm:
  - **Love Foil Dark Mode**: bổ sung biến `--accent-50` và `--accent-200` cho `[data-theme='dark']` trong `00-tokens.css` và chuẩn hoá `.p-checkin-scratch` / `.p-checkin-scratch__pill` trong `checkin.css` (không còn chữ trắng trên nền hồng sáng khi bật Love Foil ở chế độ tối).
  - **Đồng nhất 3 mục đầu Hồ sơ (`profile.ts`)**: bỏ class legacy `.card-solid` gắn nhầm trên dòng `Chỉnh sửa thông tin` (và mở rộng selector dự phòng trong `anniversary-cards.ts`) để 3 hàng đầu trong nhóm cài đặt đồng nhất 100%.
  - **Khôi phục nút thêm ảnh kiểu cũ & hiệu ứng cũ (`nav.ts`, `shell.css`)**: khôi phục nút tròn nổi dấu `+` màu hồng bóng viền trắng, vòng phát sáng nhịp thở `cil-nav-glow-pulse`, hiệu ứng phóng to khi hover / nhún khi bấm và xoay `135deg` thành `×` khi mở check-in.
  - **Sửa lỗi Trang chủ không vuốt được (`home.css`, `01-base.css`, `feedback.ts`, `home.ts`)**: đổi `overflow-x: hidden` sang `overflow-x: clip` và bỏ `overscroll-behavior-y: contain` trên `.p-home` để không tạo bẫy cuộn lồng nhau chặn vuốt trên mobile/WebView; sửa `attachPullToRefresh` kiểm tra đúng `window.scrollY` với touch passive; huỷ long-press trên thẻ ảnh khi ngón tay bắt đầu vuốt (> 8px).
- Kiểm: lint ✅ · test ✅ (32 file / 158 test pass) · build PWA ✅ · Wrangler deploy Pages (`couple.io.vn`) ✅.


## 2026-11-26 13:15 — Hậu kiểm Mobile UX, Tối ưu độ mượt & Phát hành APK v0.0.50 (Gemini)
- Làm:
  - Khóa tỷ lệ khung 1:1 tròn chuẩn cho toàn bộ avatar (`.c-avatar`, `.p-profile-av-btn`, `.journey-pin-avatar`) với `position: absolute; inset: 0; object-fit: cover` trên ảnh dọc và sửa `partnerAvatarUrl` trên Home Hero (`home.ts`).
  - Chuyển sang bộ emoji phổ thông (`❤️`, `🥰`, `😘`, `😂`, `🥺`, `🤗`, `🔥`, `✨`, `😍`, `😭`) không kèm chữ ghi chú bên dưới; bỏ nút `Trả lời` dư thừa trên thẻ ảnh Home & Kỷ niệm; thêm khay ẩn `.c-reaction-tray` ngay dưới ô nhắn tin chỉ xuất hiện khi có sticker/icon/emoji được thả.
  - Xử lý triệt để giật lag khi bấm liên tục 3 chế độ `Tất cả - Người ấy - Của mình` trên tài khoản 736 ảnh (`memories.ts`): cache nút DOM từng thẻ (`tileCache`), giới hạn 20 thẻ/trang cho mọi chế độ kèm tự nạp khi cuộn (`IntersectionObserver`), và chặn đồng bộ nền ghi đè lại lưới đang hiển thị (`memories.test.ts`).
  - Tối ưu độ mượt chuyển trang/tính năng toàn ứng dụng: gỡ độ trễ chụp màn hình `runViewTransition` khỏi `router.ts` và `memories.ts`, tắt lớp phủ hạt nhiễu SVG `.u-grain-surface::before`, nạp trước 5 trang chính, và giới hạn 2 `MutationObserver` toàn cục chỉ chạy khi đang mở trang Tin nhắn.
  - Khôi phục hiệu ứng lò xo + xoay mượt của nút `+` thêm ảnh mới (`nav.ts`, `shell.css`), khôi phục khung Preview Library cổ điển ở `checkin.ts` và trang `/preview/cards` (`card-preview.ts`), đổi placeholder Love Foil thành `"Lời nhắn hiển thị trước khi cào"`, và khóa chạm/cuộn nền bản đồ đằng sau modal `Thêm toạ độ hẹn hò` (`love-journey.ts`).
  - Sửa `.github/workflows/android-patch-release.yml` (cài SDK 37), nâng `versionCode = 62` / `versionName = "0.0.50"`, build APK ký số `app-release.apk` (kèm logo trái tim pixel gốc), đẩy tag `v0.0.50` phát hành lên GitHub Releases và deploy PWA lên Cloudflare Pages (`couple.io.vn`).
- Kiểm: lint ✅ (0 lỗi, 0 cảnh báo) · test ✅ (**33 file / 159 test pass**) · build PWA ✅ (`index` gzip **34,38 kB**) · `gradlew assembleRelease` ✅ (`app-release.apk` 11,80 MB) · `git diff 65924d3 -- apps/api packages apps/admin` rỗng ✅.

## 2026-11-26 13:38 — Tinh chỉnh ô nhắn tin Home, bố cục Kỷ niệm & bo tròn ô emoji custom (Gemini)
- Làm:
  - Khóa `flex: 0 0 auto; height: 46px; max-height: 46px` cho `.p-home-inline-composer` (`home.css`) để không kế thừa `flex-basis: 220px` theo trục dọc của `.rm-inline-composer` trong `components.css` (nguyên nhân làm ô nhắn tin bị phình thành hình tròn cao 220px).
  - Tinh chỉnh hiển thị trên thẻ ảnh Kỷ niệm (`memories.ts`, `memories.css`): dòng 1 là `username`, xuống dòng 2 là `HH:mm dd/mm` (`00:00 dd/mm`), ẩn hoàn toàn dòng mặc định `"Khoảnh khắc chung"`; nếu có lời nhắn riêng thì hiển thị bằng font `var(--font-display)` giống Trang chủ, đồng bộ font chữ này cho cả phần lời nhắn riêng khi bấm xem chi tiết (`polaroid-cover.ts`, `polaroid-cover.css`, `memories.css` — giữ nguyên font thường cho tên & ngày giờ).
  - Đưa style `.choice-reaction-custom` / `.reaction-custom-form` và `.c-reaction-tray` về `10-components/card-avatar-badge.css`, bo tròn viên thuốc (`border-radius: var(--radius-pill)`) cho khung nhập emoji tùy chọn.
- Kiểm: lint ✅ · test ✅ (33 file / 159 test pass) · build PWA ✅ · deploy Cloudflare Pages + push `main` ✅.


## 2026-11-26 23:48 — Chuẩn hoá Tiêu đề, căn giữa nút "Thả", khôi phục Polaroid 2s/1,5s & Bộ Icon Mới (Gemini)
- Làm:
  - Chuẩn hoá toàn bộ tiêu đề các màn hình về 1 dòng cho tiêu đề ngắn (`Kỷ niệm hai đứa` + cụm 3 nút lọc `Tất cả - Người ấy - Của mình`, `Hồ sơ hai đứa`, `Gửi khoảnh khắc`, `Thử chút điều mới`, `Phản hồi khoảnh khắc`, `Gửi thử mã OTP`, `Hai đứa mình`) và 2 dòng cân đối `text-wrap: balance` cho tiêu đề dài (`Bản đồ hẹn hò & Điều ước`, `Bộ thiệp cào ngày đặc biệt`, các bước Onboarding dài & modal/sheet).
  - Sửa dứt điểm lỗi chữ `"Thả"` bị lệch phải trong ô button `.choice-reaction-custom button` do kế thừa `width: 48px` từ `@layer legacy` (`card-avatar-badge.css`).
  - Bóc tách và khôi phục hiệu ứng tráng ảnh Polaroid `@keyframes photoDevelop` với thời lượng **`2s` ở Home** (`home.ts`, `home.css`) và **`1,5s` ở Kỷ niệm** (`memories.ts`, `memories.css`, `animations.css` — 8 tấm Polaroid nghiêng xen kẽ), chỉ kích hoạt khi mở lần đầu trong phiên và khi bấm nút Làm mới để bảo toàn tốc độ chuyển tab `0ms`.
  - Triển khai bộ icon mới kết hợp theo lựa chọn user (`icons.ts`, `icons.css`, `smile-plus-icon.ts`): giữ nguyên `streak` & `react-fire`; áp dụng Liquid Glass Đa Lớp (Demo 1) cho `memories`/`gallery`/`image` và `send`; vẽ lại `chat` theo bố cục 2 bong bóng chồng lớp của Ảnh 3 phối men hồng san hô - vàng mật ong viền mực (Demo 3); đổi `settings` sang bánh răng 8 răng cưa tráng men; nâng cấp các icon còn lại sang Enamel Pin Sticker (Demo 3) tương phản cao cả Sáng & Tối.
- Kiểm: lint ✅ (0 lỗi, 0 cảnh báo) · test ✅ (**33 file / 159 test pass**) · build PWA ✅ · `git diff 65924d3 -- apps/api packages apps/admin` rỗng ✅.


## 2026-11-28 00:48 — Hộp thiệp bí mật 2 chiều, Album kỷ niệm, vá lỗi APK/PWA & phát hành APK v0.0.51 (Gemini)
- Làm:
  - Đổi nút chuyển giao diện nhanh trên `home.ts` về 2 chế độ `Sáng <-> Tối` (`sun`/`moon`); bỏ dòng phụ đề dưới *Ngày sinh nhật hai đứa* ở `profile.ts`; gỡ `mountBirthdaySettings` trùng lặp và `MutationObserver` toàn cục ở `anniversary-cards.ts`; tự động đồng bộ chéo `birthday` / `partner_birthday` trong `PATCH /api/me`.
  - Khoá `/preview/cards` đối với người dùng thật và xây dựng **Hộp thiệp bí mật hai chiều (`/app/cards`)**: migration D1 `0002_occasion_cards.sql`, `occasion-schedule.ts`, `routes/occasion-cards.ts`, `pages/cards-studio.ts`, `cards-fan-deck.css`, `cards-studio.css`. Hỗ trợ 20 ngày lễ Việt Nam Dương lịch + Âm lịch + Cột mốc (có `24/11` Ngày Văn hoá Việt Nam, Tết Âm lịch, Thất Tịch, Trung Thu...) + ngày tự chọn, bật/tắt riêng dịp giới tính (`8/3`, `20/10`, `19/11`), tải ảnh riêng lên R2 cho cả lớp phủ cào lẫn nền trong thiệp, bộ chọn mẫu bài xòe quạt 3 lá chạm rút + xác nhận, nhắc chuẩn bị trước 3 ngày (`cron.ts` 09:00 VN), thông báo đẩy/SSE khi người ấy cào mở thiệp, đếm ngược bí mật và xuất ảnh PNG kỷ niệm.
  - Khôi phục dán ảnh chụp màn hình (`Ctrl+V` / clipboard) vào khung đính kèm `.messages-photo-preview` và sửa căn lề sát phải/trái cho ảnh + sticker trong Chat (`chat-bubbles.css`, `message-sticker-input.ts`, `messages/bubble.ts`, `messages/index.ts`).
  - Sửa 4 lỗi hiển thị thực tế trên APK & PWA: thay `dvh` gây sập chiều cao modal trên Android WebView bằng `--app-viewport-height` + guard CSS trong `StickerWebView.kt`, ép nút `+ Thêm điểm đến` / `+ Thêm điều ước` gọn 1 dòng (`journey.css`), đồng bộ nền Light/Dark mode cho modal chi tiết ảnh (`polaroid-cover.css`) và trình xem ảnh Chat PWA (`message-image-viewer.css` chuyển sang `@layer components` + nút Đóng/Tải về + bo góc `18px`), bổ sung bo góc `RoundedCornerShape(18.dp)` ôm sát tỷ lệ ảnh thật trong `PhotoViewerActivity.kt`.
  - Tăng phiên bản Android lên `versionCode = 63` / `versionName = "0.0.51"`, đóng gói `app-release.apk`, chạy migration D1 remote và deploy Cloudflare Worker API + Cloudflare Pages.
- Kiểm: lint ✅ · test ✅ (**34 file / 165 test pass**) · build API & PWA ✅ · `gradlew assembleRelease` ✅ (`app-release.apk` v0.0.51).
- Dở: không có.
- Bước tiếp: hậu kiểm thực tế trên thiết bị Android (`v0.0.51`) và `couple.io.vn`.


## 2026-11-30 12:55 — Phase A: Hồ sơ, Date Wheel & Accent Picker tự do, Flame C, Home/Random 1:1, Album ảnh chung & Cron Pools (Gemini)
- Làm:
  - **Hồ sơ (`profile.ts`, `profile.css`, `dev-helper.ts`)**: dọn bỏ khối cài đặt nhắc giờ khỏi giao diện người dùng (giữ nguyên `restoreReminderOnLoad`), chuyển nút bắn thử thông báo đẩy thật sang Dev Helper panel, chỉ hiển thị thẻ kiểm tra phiên bản APK khi `isAndroidApp() === true`, và chuẩn hoá đúng 13 chuỗi câu chữ tiếng Việt đã duyệt (gồm `"Tự chọn màu nhấn yêu thích riêng"`).
  - **Vòng quay chọn ngày dùng chung (`src/ui/date-wheel.ts`, `date-wheel.css`)**: tách component 3 cột Ngày / Tháng / Năm dùng chung cho toàn bộ Onboarding, Hồ sơ và Hành trình yêu (xoá hoàn toàn `<input type="date">` trong `profile.ts` và `love-journey.ts`, 0 `!important`).
  - **Bộ chọn màu nhấn tự do (`src/ui/color-picker.ts`, `color-picker.css`, `theme/color-math.ts`, `theme/index.ts`)**: hỗ trợ chọn màu tự do hệ OkLCH / `@media (color-gamut: p3)`, tự động dẫn xuất bảng token Sáng/Tối đạt tương phản WCAG AA `>= 4.5:1`, bổ sung 8 preset màu mới tươi tắn bên cạnh 6 preset legacy tương thích ngược (`lovecheck_ui_v2_accent_custom`), không dùng `<input type="color">`.
  - **Biểu tượng `streak` Flame C (`icons.ts`, `icons.css`, `home.ts`, `profile.ts`)**: ngọn lửa gradient cam-đỏ cố định (`#ff6a1f -> #e3140f`) kèm lõi tim kem (`#ffe9a8`) độc lập với màu nhấn, tự sinh ID gradient riêng mỗi lần render và chuyển sang xám dịu khi `streak === 0` (giữ nguyên `react-fire`).
  - **Trang chủ & Hộp bất ngờ (`home.ts`, `home.css`, `components.css`, `random.ts`, `secondary.css`)**: khoá khung ảnh thẻ khoảnh khắc Home tỷ lệ vuông `1:1`, chuẩn hoá thanh trả lời nhanh thành viên thuốc (`border-radius: 999px`, viền `1.5px solid var(--border-strong)`, placeholder `"Nhắn gì đó..."`, cỡ chữ `13px`), và ép 6 ô chủ đề Hộp bất ngờ thành lưới vuông bằng nhau tuyệt đối.
  - **Hành trình yêu & Album ảnh chung (`0003_albums.sql`, `apps/api/src/routes/albums.ts`, `api/albums.ts`, `memories.ts`, `memories-albums.ts`, `memories-albums.css`, `love-journey.ts`, `journey.css`)**: thay `<select>` và ô nhập URL ảnh bằng nút bấm bo góc chọn Khu vực (2×2) / Trạng thái + bộ chọn `Album ảnh (Tùy chọn)` (hỗ trợ tạo nhanh album ngay trong modal và cuộn mượt trên màn hình 390×844); xây dựng bảng D1 + REST API `albums`/`album_items` có phân quyền theo cặp đôi, chia chunk truy vấn `IN (...)` ở ngưỡng `80` tham số (`<= 100` giới hạn D1), xoá album không xoá ảnh gốc; tích hợp thanh chip lọc Album (`?album=<id>`), chọn nhiều ảnh thêm vào album và gán album từ Polaroid viewer trên trang Kỷ niệm.
  - **Nhắc lịch hàng ngày không lặp (`apps/api/src/services/cron.ts`)**: vô hiệu hoá nhánh nhắc giờ tuỳ chỉnh theo từng user (giữ nguyên route `/api/me/reminder` & cột DB tương thích), chuyển 4 khung giờ cố định `07:00 / 12:00 / 18:00 / 23:00` VN sang kho 7 mẫu câu tự nhiên mỗi khung với bộ chọn xáo trộn định sẵn + đảo biên chống trùng 2 ngày liên tiếp (giữ nguyên cron `09:00` chuẩn bị thiệp dịp lễ & `03:00` dọn dẹp).
- Kiểm: lint ✅ (0 lỗi, 0 cảnh báo) · test ✅ (**40 file / 194 test pass**, bật kiểm tra giới hạn 100 bind params D1 trong `sqlite-test-d1.ts`) · build API & PWA ✅ · kiểm tra thị giác 390×844 Light/Dark qua 2 verifier độc lập ✅ · D1 migration `0003_albums.sql` + deploy Worker API & Cloudflare Pages ✅.
- Dở: không có.
- Bước tiếp: **Phase B (`vnlogos` integration — mục 9–15 của `implementation_plan.md`)**.


## 2026-11-30 23:16 — Phase B: Tích hợp `vnlogos` — Địa danh Việt Nam, 36 Món ngon, Sticker Chat & Huy hiệu Địa điểm Check-in (Gemini)
- Làm:
  - **Nền tảng tài nguyên, Pháp lý & Service Worker (`vnlogos@0.2.0`, `scripts/vnlogos-{sync,check}.mjs`, `apps/pwa/vn-manifest.json`, `THIRD_PARTY_LICENSES.md`, `profile.ts`, `sw.js`)**: ghim `vnlogos@0.2.0` + script `vnlogos:sync` / `vnlogos:check`; xuất tĩnh **645 tệp = 809,5 KB** trong `apps/pwa/public/vn/` gồm **36 món ăn Việt Nam** (72 SVG icon + con dấu tròn `-seal`), **496 icon nét mảnh tỉnh thành/địa danh** và **77 thương hiệu hẹn hò/ẩm thực/giải trí chuẩn 96×96 WebP** (loại bỏ tuyệt đối toàn bộ ngân hàng, ngành ngoài phạm vi & tệp Pro watermark; 0 dữ liệu base64/SVG phình trong JS bundle); bổ sung `THIRD_PARTY_LICENSES.md` (MIT © 2026 Nguyễn Văn Rin) + dòng ghi nhận bản quyền/nhãn hiệu `.p-profile-attribution` cuối trang Hồ sơ; nâng Service Worker lên `lovecheck-v11` (cache-first runtime cho `/vn/*`).
  - **Bộ chọn biểu tượng địa danh (`src/ui/vn-icon.ts`, `vn-line-picker.ts`, `love-journey.ts`, `memories-albums.ts`)**: chọn biểu tượng nét mảnh `currentColor` theo 31 tỉnh/thành trên cả Hành trình yêu và Album ảnh, tự động gợi ý không dấu theo tên địa điểm/album, hỗ trợ khoá chọn thủ công và cuộn mượt trong modal Add/Edit Place trên màn hình 390×844.
  - **36 Món ngon Việt Nam & Sticker Chat (`apps/api/src/constants.ts`, `routes/random.ts`, `pages/random.ts`, `pages/messages/sticker-picker.ts`)**: đồng bộ 36 món Việt có minh hoạ `108×108px` + nhãn `"Quê: ..."` trong Hộp bất ngờ `"Ăn gì hôm nay?"` (kèm fallback muỗng nĩa cho món chung); bổ sung tab **"Món ngon"** trong bộ chọn sticker Chat với 36 con dấu tròn, lọc miền (`Tất cả / Bắc / Trung / Nam`) + tìm kiếm, rasterize sang PNG `512×512` đẩy qua `POST /messages/sticker` sẵn có.
  - **Huy hiệu `"Đang ở đâu?"` khi Check-in & Trạng thái trống (`0004_checkin_venues.sql`, `services/checkin-venues.ts`, `routes/checkins.ts`, `pages/checkin.ts`, `home.ts`, `memories.ts`, `polaroid-cover.ts`, `router.ts`)**: gợi ý trực tiếp thương hiệu từ caption kèm bộ lọc danh mục/tìm kiếm ở cả chế độ Ảnh & Chữ; lưu vào bảng phụ D1 `checkin_venues` theo cơ chế best-effort (`saveCheckinVenueBestEffort`, chia chunk `80` tham số D1); hiển thị huy hiệu địa điểm tuân thủ quy chuẩn nhãn hiệu **`<= 24px` (`20–24px`)** trên Check-in, Home, Kỷ niệm và Polaroid viewer; bổ sung minh hoạ trạng thái trống (`ho-guom`/`trang-an`/`nha-tho-da-sa-pa`, `ca-phe-trung`, `ca-phe-sua-da`, icon địa danh album) và loader chuyển trang `pho-bo` nảy nhẹ tôn trọng `reduced-motion`.
- Kiểm: lint ✅ (0 lỗi, 0 cảnh báo) · test ✅ (**44 file / 213 test pass**) · `vnlogos:check` ✅ · build API & PWA ✅ · kiểm tra kiến trúc/pháp lý & thị giác 390×844 Light/Dark qua 2 verifier độc lập ✅ · D1 migration `0004_checkin_venues.sql` + deploy Worker API & Cloudflare Pages ✅.
- Dở: không có.
- Bước tiếp: hậu kiểm thực tế trên `couple.io.vn` và APK `v0.0.51`.


## 2026-12-05 01:38 — Phase C: Đợt nâng cấp UI từ Uiverse / Lucian, Dark Mode phân tầng & APK v0.0.52 (Gemini)
- Làm:
  - **C1 — Nền Dark phân tầng kiểu `lucianlabs.dev`** (`00-tokens.css`, `color-math.ts`, `theme/index.ts`, `index.html`, `offline.html`, `polaroid-cover.css`, `chat-menus.css`, Android `values-night*`): thay tông tím mận bằng 5 tầng trung tính `#07080D → #0D0E14 → #13141C → #1A1B25 → #252632` và chữ `#F4F0E8 / #CFCBD6 / #A8A5B3`, giữ nguyên accent hồng thương hiệu & chuẩn WCAG AA `>= 4.5:1`.
  - **C2 — Heart Toggle Switch & Thu gọn màu nhấn tự do** (`forms.css`, `forms.ts`, `color-picker.ts`, `color-picker.css`): thay `.c-switch` bằng công tắc trái tim; giữ 8 ô màu gợi ý luôn hiện và ẩn phần pad/hue/hex tự do sau nút `Tự chọn màu` (`aria-expanded`, `inert` khi đóng).
  - **C3 — Nút đổi nhanh Sáng/Tối** (`ui/theme-switch.ts`, `theme-switch.css`, `theme-toggle.ts`, `home.ts`): hiệu ứng trăng/mặt trời xoay 360° (Uiverse `Creatlydev/massive-quail-70`, MIT).
  - **C4 — Nút Gửi máy bay giấy** (`ui/send-button.ts`, `send-button.css`, `messages/index.ts`, `home.ts`, `memories.ts`, `replies.ts`): hiệu ứng Lucian #005 (MIT) tông hồng thương hiệu, bay theo Promise thật (kèm quỹ đạo bay ở Chat), tick xanh khi xong, rung khi rỗng/lỗi.
  - **C5 — Nút Download viên thuốc** (`ui/download-pill.ts`, `download-pill.css`, `profile.ts`, `anniversary-cards.ts`, `message-image-viewer.ts`): hiệu ứng Uiverse `nazar-gavrylyk/evil-dragon-24` (MIT) tông hồng-vàng cho Tải APK mới, Lưu ảnh kỷ niệm & Tải ảnh chat (biến thể compact), không báo xong giả khi lỗi.
  - **C6 — Login vi-tương-tác** (`login.ts`, `onboarding.ts`, `auth-motion.css`): thích nghi Lucian #062 (MIT) với halo focus accent, mắt chớp mi + vạch chéo vẽ/xoá, cảnh báo Caps Lock, nút submit thu gọn thành spinner → tick xanh, rung thẻ + lỗi inline mở mượt, giữ nguyên luồng Email + OTP & Google.
  - **C7 — Khắc phục Polaroid giật cục** (`polaroid-skeleton.css`, `home.ts`, `memories.ts`): skeleton dùng đúng cấu trúc thẻ thật (ảnh 1:1 + thanh caption + khung nhắn tin), preload `img.decode()` và cross-fade opacity không nhảy chiều cao.
  - **C8 — 4 chỉnh sửa nhỏ** (`icons.ts`, `profile.ts`, `profile-copyright.ts`, `cards-studio.ts`, `MainActivity.kt`): đổi icon `attach` thành kẹp giấy nét mảnh, bỏ dòng ghi chú dưới nút Đăng xuất, đổi email hỗ trợ thành `support@aiths.cloud` dạng `mailto:` có hiệu ứng động (+ `ACTION_SENDTO` trên Android WebView), thay `<input type="date">` & `<select>` trong Xưởng thiệp bằng `createDateField` + `createSegmentedControl` kèm `formatIsoDateLocal()`.
  - **C9 — Pháp lý, Tài liệu & Phát hành APK `v0.0.52` (`versionCode = 64`)**: cập nhật `THIRD_PARTY_LICENSES.md`, `HANDOFF.md`, `PROGRESS.md`, đóng gói `app-release.apk` (`11.8 MB`).
- Kiểm: lint ✅ (0 lỗi) · test ✅ (**45 file / 222 test pass**) · build PWA ✅ · build Android Release APK `v0.0.52` ✅.


## 2026-12-05 03:30 — Phase D: Dark Mode Demo 2 (Obsidian Graphite), Bản đồ sáng, Long-Press Glass Sheet, Chat Presence & Search, Trợ lý AI `@boi`, Khóa Media HMAC + `/privacy` & APK v0.0.53 (Gemini)
- Làm:
  - **D1 — Dark Mode Demo 2 (Obsidian Graphite) & Bản đồ sáng** (`00-tokens.css`, `icons.css`, `polaroid-cover.css`, `color-math.ts`, `theme/index.ts`, `index.html`, `offline.html`, `love-journey.ts`, `love-journey.css`, Android `values-night*`, `PhotoViewerActivity.kt`): chuyển nền tối PWA + Android sang `#0F0F12 → #212127 → #2B2B33`, chữ `#F7F7FA / #D4D4DD / #A6A6B3`, viền `#DED7E0`; giữ vector map Hành trình yêu luôn trên `OPENFREEMAP_BRIGHT_STYLE` kể cả ở Dark Mode.
  - **D2 — Long-Press Message Glass Bottom Sheet** (`pages/messages/action-sheet.ts`, `bubble.ts`, `chat-menus.css`, `routes/messages.ts`): thay popover nổi bằng Bottom Sheet kính mờ có 6 cảm xúc nhanh + hành động ngữ cảnh (`Trả lời`, `Sao chép`, `Chỉnh sửa`, `Thêm vào Album chung` kèm `POST /api/messages/:id/ensure-checkin`, `Lưu ảnh chất lượng gốc`, `Thu hồi tin nhắn`).
  - **D3 — Chat Header Realtime Presence & Message Search** (`realtime/hub.ts`, `routes/events.ts`, `routes/messages.ts`, `pages/messages/index.ts`, `chat-layout.css`): nâng cấp Header (không nút Back) với Avatar đối phương + chấm xanh online `.c-avatar__presence--online` + trạng thái realtime (`Đang hoạt động`, `Hoạt động X phút trước`, `Đang nhập...`, `Boi đang suy nghĩ...`), cùng 2 nút tròn Đổi nền & Tìm kiếm tin nhắn (`GET /api/messages/search` tiếng Việt không dấu, nhảy thẳng đến tin gốc).
  - **D4 — Trợ lý AI `@boi` (Gemini API)** (`services/gemini-boi.ts`, `routes/messages.ts`, `routes/admin/index.ts`, `pages/messages/bubble.ts`, `chat-bubbles.css`): gọi bằng `@boi` hoặc reply tin của Boi, nhớ 10 tin nhắn gần nhất + ngữ cảnh cặp đôi, dùng `gemini-2.5-flash` fallback `gemini-2.5-flash-lite`, quota `60` lượt/ngày/cặp đôi trong `system_kv`, cả 2 đối phương đều thu hồi được tin Boi, loại trừ `system_bot_boi` khỏi Admin.
  - **D5 — Khóa bảo mật Media riêng tư + Web Hardening + `/privacy`** (`services/media-signing.ts`, `routes/media.ts`, `services/storage.ts`, `app.ts`, `services/realtime.ts`, `services/push.ts`, `utils/rate-limit.ts`, `routes/auth.ts`, `routes/password-reset.ts`, `utils/media-download.ts`, `message-image-viewer.ts`, `public/_headers`, `public/robots.txt`, `pages/privacy.ts`, `styles/20-pages/privacy.css`, `sw.js` `lovecheck-v13`): auto-ký mọi URL R2/uploads (gồm cả thư mục legacy `YYYY/MM/`) sang `/api/media/s/:exp/:sig/*` có hạn 2h (giữ `?lc-media=sticker`), khoá `/uploads/*` (`403`), tải ảnh chất lượng gốc qua `/api/media/download` xác thực JWT + sở hữu D1 + `Content-Disposition: attachment`, thêm CSP/HSTS/X-Frame-Options/Referrer-Policy/Permissions-Policy, rate-limit OTP/login, `robots.txt` và trang `/privacy` gắn link ở Login/Onboarding/Profile.
  - **D6 — Unit Tests & Android APK `v0.0.53` (`versionCode = 65`)**: thêm `media.test.ts`, `gemini-boi.test.ts`, mở rộng `messages.test.ts` (API + PWA), `love-journey.test.ts`, `ui.test.ts`, `p9-acceptance.test.ts`; đóng gói `app-release.apk` (`11.82 MB`).
- Kiểm: lint ✅ (0 lỗi, 0 cảnh báo) · test ✅ (**47 file / 232 test pass**) · build PWA ✅ · API tsc ✅ · build Android Release APK `v0.0.53` ✅.


## 2026-12-05 12:35 — Chính sách bảo mật chuẩn Luật VN 91/2025/QH15, Consent Onboarding & Chuyển MIT vnlogos vào `/privacy` (Gemini)
- Làm:
  - Viết lại trang `/privacy` (`apps/pwa/src/pages/privacy.ts`, `styles/20-pages/privacy.css`): xoá hẳn mục `1.2 Nội dung cặp đôi`, chuyển mục 2 & 4.1 sang ngôn ngữ đời thường không lộ tên kỹ thuật nội bộ, chỉnh mục `@boi` chuẩn Google Gemini API (kèm số ngày yêu nhau & quyền không dùng AI), bổ sung đủ yêu cầu Luật Bảo vệ dữ liệu cá nhân `91/2025/QH15` + NĐ `356/2025/NĐ-CP` (mục đích bắt buộc/tự nguyện, thời hạn lưu trữ, chuyển dữ liệu ra nước ngoài, quyền/nghĩa vụ + mốc xử lý `02 ngày làm việc / 10–15 ngày / 15 ngày / 20–30 ngày`, thông báo sự cố `72 giờ`, giới hạn `16 tuổi trở lên`), và chuyển ghi nhận bản quyền MIT `vnlogos` + nhãn hiệu quán ăn vào Mục 6.
  - Gỡ bỏ footer `.p-profile-attribution` ở cuối trang Hồ sơ (`apps/pwa/src/pages/profile.ts`) và cập nhật mô tả dòng Chính sách bảo mật.
  - Thêm checkbox đồng ý chủ động (mặc định bỏ trống) + modal đọc nhanh Chính sách bảo mật tại chỗ ở bước cuối `apps/pwa/src/pages/onboarding.ts`; thêm unit test `apps/pwa/src/pages/privacy.test.ts`.
- Kiểm: lint ✅ · test ✅ (**48 file / 235 test pass**) · build PWA ✅ · deploy Cloudflare Pages (`couple.io.vn`) ✅.

## 2026-12-05 13:26 — Nâng cấp trợ lý AI `@boi` kiến trúc lai 3 tầng + Observability (Gemini)
- Làm:
  - Gắn `[ai] binding = "AI"`, bật `[observability] enabled = true`, và cấu hình 3 tầng model (`gemini-3.8-flash` → `gemini-3.5-flash-lite` → `@cf/google/gemma-4-26b-a4b-it`) trong `apps/api/wrangler.toml` & `apps/api/src/config/env.ts`.
  - Nâng cấp `apps/api/src/services/gemini-boi.ts` & `apps/api/src/utils/rate-limit.ts`: header `x-goog-api-key`, `thinkingConfig` chuẩn theo dòng (`low` cho `gemini-3.8-flash`, `minimal` cho `flash-lite`), lọc `part.thought`, cắt tin `model` ở đầu `contents`, fallback trực tiếp sang Cloudflare Workers AI khi gặp lỗi auth/chặn vùng (`400`/`401`), không trừ quota và không gửi push đối phương khi cả 3 tầng lỗi, thêm `runBoiHealthCheck()`.
  - Thêm route Admin `POST /api/admin/boi/health` trong `apps/api/src/routes/admin/index.ts` và đồng bộ mục `@boi`/Cloudflare trên `/privacy` (`apps/pwa/src/pages/privacy.ts`).
  - Triển khai API Worker + PWA Pages và kiểm chứng live 3/3 tầng trả `200 OK` trên `api.couple.io.vn`.
- Kiểm: lint ✅ · test ✅ (48 file / 237 test) · build API & PWA ✅ · live `/api/admin/boi/health` 3/3 tầng `200 OK` ✅.
- Dở: không có.
- Bước tiếp: Hậu kiểm thực tế `@boi` trong chat và tắt `r2.dev` public URL nếu chưa tắt.

## 2026-12-06 00:31 — Sửa lỗi sập chiều cao Bottom Sheet bấm giữ tin nhắn trên Android APK (Gemini)
- Làm:
  - Khắc phục triệt để lỗi `.c-sheet__body` sập về `0px` (chỉ còn dải handle `~57px` ở sát đáy màn hình) trên Android APK WebView do `StickerWebView.kt` ép `max-height: 88vh !important` lên flex-column sheet: chuyển `.c-sheet` sang `display: block`, cấp `max-height` bằng pixel tường minh (inline priority) trong `overlays.ts` và `date-wheel.ts`, dùng `focus({ preventScroll: true })`, và bổ sung `--android-nav-bar` vào padding đáy của `.c-sheet` (`overlays.css`).
  - Chặn mở chồng 2 bảng bấm giữ tin nhắn trên Android (`pointerdown` 480ms + `contextmenu` 500ms) trong `bubble.ts` & `action-sheet.ts`, gỡ `max-height: 88vh !important` trong `StickerWebView.kt`, và mở rộng test trong `messages.test.ts`.
- Kiểm: lint ✅ · test ✅ (48 file / 237 test) · build PWA ✅ · deploy Cloudflare Pages (`couple.io.vn`) ✅.
- Dở: không có.
- Bước tiếp: Hậu kiểm thực tế thao tác bấm giữ tin nhắn trên APK hiện tại (không cần cài lại APK).

## 2026-12-06 00:54 — Nâng cấp tốc độ, tư duy, sơ đồ tư duy & thời tiết live cho `@boi` (Gemini)
- Làm:
  - Đổi chuỗi 3 tầng sang `gemini-3.5-flash-lite` → `gemini-3.1-flash-lite` → `@cf/aisingapore/gemma-sea-lion-v4-27b-it` trong `apps/api/wrangler.toml` & `apps/api/src/config/env.ts` (loại bỏ timeout 16s của `gemini-3.8-flash` và lỗi trả chuỗi rỗng của `gemma-4`).
  - Tích hợp tra cứu thời tiết trực tiếp miễn phí qua Open-Meteo (hôm nay + 2 ngày tới, múi giờ VN) dùng chung cho cả 3 tầng; truyền ngày giờ VN vào System Prompt; nâng `maxOutputTokens` lên `2560` (Gemini) / `2048` (Workers AI); nâng cấp System Prompt hỗ trợ trả lời sâu, làm sơ đồ tư duy bằng nhánh cây chữ (`├── └──`) gọn đẹp cho chat plain-text (`apps/api/src/services/gemini-boi.ts`, `routes/admin/index.ts`, `gemini-boi.test.ts`).
- Kiểm: lint ✅ · test ✅ (48 file / 237 test) · build API ✅ · live `/api/admin/boi/health` 3/3 tầng `200 OK` (thời tiết `0.96s–2.79s`, sơ đồ tư duy `1.69s–4.65s`) ✅.
- Dở: không có.
- Bước tiếp: Hậu kiểm thực tế `@boi` hỏi thời tiết & vẽ sơ đồ tư duy trong chat.


## 2026-12-08 00:10 — Nâng cấp bảo mật toàn diện API · PWA · Admin · Android APK (Antigravity)
- Làm:
  - **P0 Bí mật & Keystore**: tạo keystore mới RSA 4096 ngoài git (`~/.lovecheck-signing/lovecheck-release.keystore`), gỡ khỏi git `release.keystore`, `app-release.apk`, `google-services*.json`; đổi `apps/android/app/build.gradle.kts` đọc khóa từ `LC_*` Gradle properties; đặt lại phiên bản `v0.0.1` (`versionCode 1`).
  - **P1–P2 API & Admin**: thêm migration `0005_sessions.sql`, dịch vụ `sessions.ts` (access token 15 phút có `sid`, refresh token xoay vòng, ân hạn 30s, tự thu hồi khi replay, `/api/auth/refresh`, `/api/auth/logout`, `/api/me/sessions`), chặn brute-force OTP tối đa 5 lần (`otp_codes.attempts`), vé SSE 30s (`/api/events/ticket`), `ADMIN_JWT_SECRET` riêng (1h), `safeEqualStrings`, `ADMIN_ENABLE_TEST_RESET = "false"`, siết CORS/headers, nâng `zod@^4.6.7`.
  - **P3 PWA & Admin**: CSP `script-src` bỏ `'unsafe-inline'` dùng hash SHA-256 tự đồng bộ qua Vite plugin cho cả `_headers` và `nginx.conf`; single-flight refresh & thu hồi phiên khi đăng xuất; vá 7 điểm XSS (`toast`, `anniversary-cards`, `cards-studio`, `onboarding`, `profile`, `test-mail`, `random`, `checkin`, + `sanitizeUrl`/`sanitizeCssUrl`/`sanitizeCssColor` trong `utils/html.ts`); khóa PIN PBKDF2 (`ui/app-lock.ts`) & quản lý phiên trong Hồ sơ.
  - **P4 Android APK**: `allowBackup="false"`, `network_security_config.xml`, R8 minify + shrinkResources + `proguard-rules.pro`, `SecureTokenStore.kt` (Android Keystore AES-256-GCM + auto-refresh nền trong `NotificationReplyReceiver.kt`), `BiometricPrompt` + `FLAG_SECURE` (`MainActivity.kt` & `PhotoViewerActivity.kt`), origin guard cho toàn bộ `LoveCheckBridge`, kiểm tra URL/filename tải xuống và kiểm tra URL GitHub + SHA-256 trong bộ tự cập nhật.
- Kiểm: `npm run lint` ✅ · `npm test` ✅ (50 file / 248 test) · `npm run build` ✅ · `npm audit --omit=dev` ✅ (0 lỗ hổng) · `gradlew assembleRelease` ✅ (`v0.0.1`, `versionCode 1`, R8 minify, `apksigner verify` khớp khóa mới) · `git ls-files` sạch `.keystore`/`.apk`/`google-services` ✅.
- Dở: Việc vận hành ngoài code (thêm SHA-1/SHA-256 vào Firebase/Google OAuth, chạy D1 migration `0005`, đặt `ADMIN_JWT_SECRET`, bật Cloudflare WAF & Access, xoá release APK cũ).
- Bước tiếp: Deploy migration + API + PWA + Admin và phát hành APK `v0.0.1`.

## 2026-12-08 00:22 — Push thông báo FCM báo bản cập nhật APK mới (Antigravity)
- Làm:
  - Backend (`apps/api/src/services/push.ts`, `routes/admin/index.ts`, `services/cron.ts`): thêm `actionType = 'app_update'`, hàm `broadcastAppUpdatePush` gửi FCM tới mọi thiết bị Android đang hoạt động & tự dọn token hết hạn, endpoint `POST /api/admin/app-update/notify`, và tác vụ cron tự quét GitHub Releases mỗi 15 phút (`checkAndNotifyNewApkRelease`, lưu mốc tại `system_kv['apk:last_notified_version']`).
  - Admin UI (`apps/admin/src/api/admin.ts`, `pages/dashboard.ts`): thêm thẻ **"Thông báo cập nhật APK (FCM)"** trên Dashboard cho phép gửi push ngay với version/nội dung tùy chọn (để trống = tự lấy release mới nhất).
  - Android APK (`MyFirebaseMessagingService.kt`, `MainActivity.kt`): xử lý `actionType == "app_update"` trên kênh riêng `app_updates` (tự bỏ qua nếu APK đã ở phiên bản `>= version`), chạm vào thông báo sẽ mở app với `forceCheckUpdate = true` để hiện ngay thanh tải cập nhật.
- Kiểm: `npm run lint` ✅ (0 lỗi, 0 cảnh báo) · `npm run build` ✅ · `npm test` ✅ (51 file / 250 test, gồm `app-update-push.test.ts`) · `gradlew assembleRelease` ✅ (`app-release.apk` `v0.0.1`, SHA-256 `37f6d97159680f173c6e5aedd52dd0522d1488cb723e2f5490a2174a84a1fcb4`).
- Dở: không có.


## 2026-12-10 11:35 — Sửa độ mượt nhắn tin liên tục 0ms, tối ưu độ trễ API & căn khít khung nút gửi máy bay giấy (Antigravity)
- Làm:
  - **Backend API (`apps/api/src/utils/background.ts`, `middleware/auth.ts`, `types/hono.ts`, `routes/{messages,message-stickers,checkins}.ts`)**: chuyển FCM/WebPush + SSE Durable Object sang `ExecutionContext.waitUntil` (`runInBackground`), song song hoá truy vấn đọc D1 trước `INSERT`, tái sử dụng `displayName`/`avatarUrl` từ middleware xác thực và loại bỏ truy vấn `SELECT *` thừa sau `INSERT` để phản hồi `POST /api/messages` tức thì.
  - **PWA & APK WebView nhắn liên tục 0ms (`apps/pwa/src/pages/messages/index.ts`, `home.ts`, `memories.ts`, `replies.ts`)**: xoá ô nhập, đặt lại chiều cao/reply/preview ảnh đồng bộ 0ms trước khi gọi mạng; bỏ khoá `sendButton.disabled`; đưa các tin gửi liên tiếp vào hàng đợi FIFO (`sendChain`) bảo toàn thứ tự trên server và không bao giờ dính chữ cũ hay xoá nhầm nội dung đang gõ dở; chống nhân đôi bong bóng khi SSE về trước phản hồi POST; giảm spam `POST /messages/typing` còn 1 lần/2,5s.
  - **Khung nút gửi & hiệu ứng máy bay (`apps/pwa/src/ui/send-button.ts`, `styles/10-components/send-button.css`, `styles/20-pages/chat-layout.css`)**: khắc phục lỗi `svg { max-width: 100% }` (`01-base.css`) làm lệch vòng tiến trình `.c-send-btn__ring` sang trái 4px; bọc `.c-send-btn__plane` & `.c-send-btn__check` trong `.c-send-btn__clip` (`overflow: hidden; border-radius: inherit`) để bắn đi và quay về khít tuyệt đối trong khung tròn nút gửi; đồng bộ toạ độ 1:1 cho `.c-send-sky` không phụ thuộc `100vh`, khớp hướng xuất phát `-18°` và hỗ trợ tối đa 3 máy bay bay nối tiếp khi nhắn nhanh.
  - **Kiểm chứng**: bổ sung regression test trong `apps/pwa/src/pages/messages.test.ts`, `apps/pwa/src/ui/phase-c-controls.test.ts`, `apps/api/src/routes/messages.test.ts`, xác minh thực tế trên Chromium (nhắn liên tục 3 tin `"Tin 1"`, `"Tin 2"`, `"Tin 3"` + kiểm tra ảnh chụp vòng tròn đồng tâm và đường bay/quay về).
- Kiểm: `npm run lint` ✅ · `npm test` ✅ (**52 file / 258 test pass**) · `npm run build --workspace=apps/api` ✅ · `npm run build --workspace=apps/pwa` ✅.
- Dở: không có.


## 2026-12-16 14:10 — Liquid Glass v3: G3 dọn CSS + G1 hệ kính + G2 shell (Claude Code)
- Làm:
  - G3: 10 `transition: all` → thuộc tính cụ thể; 52 blur cố định → token `--glass-blur-{scrim,thin,regular,thick}`.
  - G1: token kính 3 độ dày + spring `linear()`, `styles/10-components/glass.css`, `ui/glass.ts` (phân hạng full/lite + vệt sáng theo ngón tay), nút lò xo, demo `/preview/ui`.
  - G2: nav, viên chỉ tab, sheet, dialog, toast, popover, modal/toast v2, composer Chat dùng chung công thức kính.
- Kiểm: `npm run lint` ✅ · `npm test` ✅ (62 file / 294 test, gồm `glass.test.ts`) · `vite build` ✅ · xem thực tế `/preview/ui` Sáng/Tối/Lite trên Chromium 375×812.
- Dở: G4 (khúc xạ SVG, nghiêng máy, đo FPS APK, công tắc kính trong Hồ sơ).


## 2026-12-16 14:15 — Liquid Glass v3 G4: khúc xạ, nghiêng máy, đo FPS, công tắc kính (Claude Code)
- Làm: `ui/glass-lens.ts` (khúc xạ mép nav qua SVG displacement, chỉ Chromium + tier full), mái vòm kính nút `+`, vệt sáng theo `deviceorientation`, `utils/fps-probe.ts` + nút đo trong Dev Helper và `/preview/ui`, công tắc "Hiệu ứng kính" trong Hồ sơ; sửa lỗi cũ `.c-nav` là backdrop root (do `view-transition-name`) khiến nav không mờ nền.
- Kiểm: `npm run lint` ✅ · `npm test` ✅ (62 file / 298 test) · `vite build` ✅ · xem thực tế Chromium 375×812: lens bẻ sọc ở mép, nav/composer mờ nền, công tắc Nhẹ tắt blur, nghiêng giả lập dịch vệt sáng.
- Dở: đo FPS trên APK thật (chờ GitHub Actions build).

## 2026-12-17 22:02 — Liquid Glass Mobile Perf P-A → P-F (Antigravity / Gemini 4 Neon)
- Làm:
  - **P-A**: Quét 80 dòng `backdrop-filter` (0 hardcode ngoài `00-tokens.css`), tạo `docs/glass-mobile-perf/INVENTORY.md` & `docs/glass-mobile-perf/BASELINE.md` (để trống chờ user đo tay).
  - **P-B**: Gỡ `backdrop-filter` khỏi `.chat-bubble`, `.card`/item danh sách lặp, `.reaction-pill`/`.chip` (`components.css`, `love-journey.css`); giảm bán kính blur cho `(pointer: coarse)` (`00-tokens.css`); thêm test CSS trong `glass.test.ts`.
  - **P-C**: Cache lens map & data URL theo `(w,h,radius,bezel)`, debounce `ResizeObserver` với ngưỡng >2px, khoá chỉ chạy ở `data-glass='full'` (`glass-lens.ts`).
  - **P-D**: Thêm tier `mid` (`RAM ≤6GB` hoặc `≤6 nhân`), tự hạ tầng FPS lúc idle (≥2 mẫu `p95 > 24ms`, TTL 7 ngày / đổi UA, pref tay luôn thắng), thêm nút `Vừa` ở `profile.ts` & `ui-preview.ts`.
  - **P-E**: Cache danh sách phần tử tilt, throttle ~30Hz, lọc viewport & `document.hidden` (`glass.ts`), thêm `will-change: transform` chỉ khi `.is-glass-pressed` (`glass.css`).
  - **P-F**: Rà soát `AndroidManifest.xml` & `MainActivity.kt` (WebView giữ hardware acceleration mặc định, không sửa native); `npm run build` PWA xanh (`index` JS 74.45 kB gzip, CSS 32.92 kB gzip).
- Commit: `80ef3a3` (P-A), `a18de3a` (P-B), `0c712ff` (P-C), `d8edc46` (P-D), `9053c87` (P-E), + commit P-F.
- Kiểm: `glass.test.ts` (13/13) ✅ · `nav.test.ts` ✅ · `npm run build` (`apps/pwa`) ✅ · full `npm test` ✅.
- Dở: Chờ user đo FPS Before/After trên thiết bị thật (APK + Chrome) và điền vào `docs/glass-mobile-perf/BASELINE.md`.
- Bước tiếp: Sau khi user đo và xác nhận đạt tiêu chí D3, có thể cân nhắc P-G (tuỳ chọn thẩm mỹ theo skill `liquid-glass`).

## 2026-12-17 22:40 — Dual Theme Puzzle vs Liquid Glass + 11 Thành phần bilalgursen/liquid-glass (Antigravity / Gemini 4 Neon)
- Làm:
  - **G1**: Tạo `ui/style-theme.ts` (`lovecheck_ui_v2_style`, `auto` chọn `liquid-glass` trên máy `full`+WebGL2 và `puzzle` trên máy `mid`/`lite`), `styles/10-components/puzzle-theme.css` (khôi phục thẩm mỹ Giấy & Nét Mực trước `833d46e`), cài React 19 + Tailwind CSS v4 (scoped lazy `styles/liquid-glass-tw.css`, không preflight, đồng bộ `[data-theme="dark"]`).
  - **G2**: Cài nguyên bản 25 file từ `liquidglass.onemorethink.dev/r/*.json` qua `npx shadcn@4.24.1 add` vào `apps/pwa/src/components/liquid-glass/`.
  - **G3**: Xây lớp React Islands lazy-load `ui/liquid-glass-bridge/{island.ts,app-icon.tsx,index.tsx,enhance.ts}` dùng icon "Nét Yêu".
  - **G4**: Tích hợp `GlassTabs`, `Switch`, `GlassToaster`, `GlassDialog`, `GlassDateReel` vào 5 UI factories dùng chung (`forms.ts`, `toast.ts`, `modal.ts`, `overlays.ts`, `date-wheel.ts`).
  - **G5**: Tích hợp `GlassCard` (≤6 card/màn, `live=false`), `GlassCounter`, `GlassSelect`, `GlassDropdownMenu` (bấm giữ Chat), `GlassPopover`, `GlassSearch` (3 tầng Kỷ niệm), `GlassAccordion` (Hồ sơ), nút chuyển đổi 2 theme trong `profile.ts` và showcase đầy đủ ở `/preview/ui`.
  - **G6**: Viết `ui/style-theme.test.ts`, chạy toàn bộ `npm test` + `npm run build` xác minh tách chunk lazy-load & CSP hash.
- Commit: `c738ae5` (G1), `b27f6d8` (G2), `2a062ae` (G3), `a51a513` (G4), G5 + G6.
- Kiểm: toàn bộ unit tests (63/63 file) ✅ · `tsc && vite build` ✅ · Theme Puzzle tách rời 0 KB React/Tailwind/WebGL2 ✅.
- Dở: Chờ người dùng kiểm tra trực quan `/preview/ui` & đo FPS trên điện thoại thật để điền bảng `docs/glass-mobile-perf/BASELINE.md`.
- Bước tiếp: Deploy PWA lên Cloudflare Pages (`couple.io.vn`) khi người dùng muốn phát hành bản mới.

## 2026-12-18 00:05 — Hậu kiểm & Vá triệt để Mobile/Android 15 (MuMu Player 400px) cho Dual Theme Liquid Glass (Antigravity / Gemini 4 Neon)
- Làm:
  - Chặn đảo ngược CSS Cascade Layer do React 19 `<GlassStyles />` & `@ui-sdk/core`: đặt `#cil-layer-order` (`@layer ui-sdk, theme, legacy, tokens, base, components, utilities;`) cố định ở đầu `<head>` (`index.html`, `ui/liquid-glass-bridge/index.tsx`, `styles/index.css`, `checkin-venue.css`, `chat-menus.css`).
  - Sửa xung đột `--glass-tint` (làm kính biến thành nâu/đen ở Light Mode) + bổ sung fallback `color-mix()` cho Android WebView < 111 (`00-tokens.css`, `liquid-glass-tw.css`, `glass.css`).
  - Xoá lag cuộn trên mobile (kể cả Snapdragon 8 Elite Gen 5): chuyển thẻ nội dung cuộn sang `.lg-content-card` CSS v3 (`enhance.ts` mặc định `mode: 'surface'`), chỉ mount WebGL2 cho overlay khi mở & chia showcase `/preview/ui` thành 3 tab gọn; gắn `.lg-react-mount` + `.lg-native-slot` trị dứt điểm `NotFoundError: removeChild`.
  - Đồng bộ token kính mềm trong `:root[data-ui-style='liquid-glass']` (không lẫn viền mực đen của Puzzle); khôi phục Flame C Home (`home.ts`), nút đính kèm Chat gọn (`messages/index.ts`), rút gọn placeholder Chat, sửa tràn ngang `/preview/ui` (`preview-ui.css`), dời `.c-pwa-prompts` lên top (`pwa-prompts.css`), nâng `.dev-helper-root` khỏi Bottom Nav (`dev-helper.css`), sửa progress Onboarding (`auth.css`) & bộ đếm 80 icon (`ui-preview.ts`), sửa `chay_thu_mobile_lan.bat`.
- Kiểm: MuMu Player Android 15 (`900×1600 @ 360 dpi` → `400px` CSS width) — Home / Kỷ niệm / Tin nhắn / Hồ sơ (Sáng/Tối/Puzzle) đạt **60.0 FPS · p95 16.7ms · 0% jank · 0 lỗi JS**, toàn bộ 11 thành phần mở/đóng chuẩn pixel; `npm test` (63/63 file, 304/304 test) ✅ · `apps/pwa npm run build` ✅.
- Dở: Chưa deploy lên production `couple.io.vn` (đợi user kiểm tra/duyệt trước khi đẩy hoặc tạo bản preview branch / APK).

## 2026-12-18 — Production về code trước Liquid Glass + kính nhẹ cho bộ chọn
- main = a57428b + fix CI/API + viên kính trượt CSS cho segmented, tab Check-in, tab/lọc bản đồ; gỡ toàn bộ Liquid Glass v3/G4, perf P-A→F, Dual Theme, React/WebGL2.
- Bộ lọc Kỷ niệm 1 hàng với tag tháng ở ≥360px.

## 2026-12-18 — Liquid Glass bảng bấm giữ Chat, cuộn Chat tức thì, tải ảnh Kỷ niệm nhanh, Check-in kiểu Locket & Xây lại "Nhìn lại yêu thương" (Antigravity)
- Làm:
  - **Liquid Glass cho bảng bấm giữ Tin nhắn**: copy nguyên bản `apps/pwa/src/components/liquid-glass/glass-card.tsx` (không chỉnh file vendor), thêm `mountGlassCardSurface` (`ui/liquid-glass-bridge/index.tsx`) & `enhanceWithGlassCard` (`ui/glass-tabs-enhance.ts`), tách CSS sang `styles/20-pages/chat-action-sheet.css` (301 dòng) cho bố cục nổi 2 khối (thanh cảm xúc + bảng hành động) và gắn `data-glass-skip` trên foreground trong `pages/messages/action-sheet.ts`.
  - **Sửa lỗi delay/trượt khi cuộn xuống tin nhắn mới nhất**: cập nhật `pages/messages/index.ts` & `styles/20-pages/chat-bubbles.css` (bỏ `smooth` trên `jump`/`send`, mở rộng `pinThreadToBottom()` 3.5s, theo dõi ý định cuộn người dùng bằng `wheel`/`touchstart`/`pointerdown`, gắn `ResizeObserver` + `visualViewport`, loại 15 tin cuối khỏi `content-visibility: auto`, tải `eager` + `high` cho ảnh 8 tin gần nhất).
  - **Tối ưu tốc độ tải ảnh Kỷ niệm (API + PWA)**: tăng TTL link ký 24h/bucket 6h (`media-signing.ts`), lưu thumbnail 480px `thumbs/` khi check-in (`storage.ts`, `routes/checkins.ts`), thêm `?w=480` + `ETag`/`304` + Cloudflare Edge Cache `caches.default` (`routes/media.ts`); thêm `utils/memory-image-loader.ts` (Cache API riêng tư `lovecheck-media-thumbs-v1` xoá khi đăng xuất ở `session.ts`, hàng đợi tối đa 4 request ưu tiên viewport, `rootMargin` 1200px), nối vào `camera.ts`, `memories.ts`, `home.ts`, `polaroid-cover.ts`, `polaroid-skeleton.css`.
  - **Tối ưu màn hình Chụp Check-in kiểu Locket**: bỏ ghi âm hiện trường khỏi `pages/checkin.ts`, đưa ô `"Viết vài dòng ngọt ngào..."` vào thanh pill mờ đáy ảnh ngay cạnh nút `Chụp lại` (`styles/20-pages/checkin.css`), gửi kèm ảnh `thumb` 480px.
  - **Xây dựng lại "Nhìn lại yêu thương" (`/app/recap`)**: bổ sung trường thống kê tùy chọn trong `routes/recap.ts` & `api/recap.ts` (`myAvatarUrl`, `partnerAvatarUrl`, `activeDays`, `favoriteTimeSlot`, `totalReactions`), thiết kế lại 6 chương Story tương tác có auto-play/giữ tạm dừng/đếm số động/bộ 3 Polaroid xếp chồng (`pages/recap.ts`, `styles/20-pages/{recap,recap-slides}.css`) và Poster Studio 9:16 3 chủ đề (`Giấy Kem`, `Đêm Than Chì`, `Hoàng Hôn`) với xuất PNG `1080×1920` + Web Share (`utils/recap-poster.ts`).
- Kiểm: `npm run lint` ✅ (0 lỗi) · `npm run build --workspace=apps/api` ✅ · `npm run build --workspace=apps/pwa` ✅ · `TZ=Asia/Ho_Chi_Minh npm test` 60/61 file (286/287 test pass; chỉ `security.test.ts` fail do CRLF checkout có sẵn) · 8/8 suite liên quan (`messages`, `memories`, `checkin`, `recap`, `p9-acceptance`, `api/media`, `api/recap`, `api/checkins`) pass **60/60 test** ✅.
- Dở: không có.
- Bước tiếp: Deploy API Worker (`apps/api`) & Cloudflare Pages (`apps/pwa`) sau khi push `main` và hậu kiểm trên thiết bị thật.

## 2026-12-18 — Vá bug Check-in caption dock, 6 ảnh đầu Kỷ niệm & Thêm Check-in-Love Recap 1 năm qua (Antigravity)
- Làm:
  - **Bug Check-in caption pill lệch trái (`checkin.ts`, `checkin.css`)**: gỡ class legacy `.photo-composer-actions` (`transform: translateX(-50%)`) khỏi `.p-checkin-polaroid__dock`, đặt rõ `transform: none; width: auto; justify-content: flex-start;` trên dock & `overflow: hidden` trên `.p-checkin-locket-pill`.
  - **Bug 6 ảnh mini đầu tiên Kỷ niệm trắng (`memory-image-loader.ts`, `memories.ts`)**: bỏ `if (!img.isConnected) return;` khiến ảnh prewarm bị skip khi khởi tạo trong `DocumentFragment`, thêm `loadToken`, kiểm tra `img.complete` đồng bộ, tự fallback từ `blob:` lỗi sang URL ảnh và xác định eager theo `index < 6`.
  - **Check-in-Love Recap 1 năm qua (`routes/recap.ts`, `api/recap.ts`, `utils/yearly-recap.ts`, `pages/recap.ts`, `utils/recap-poster.ts`, `pages/memories-albums.ts`, `pages/memories.ts`, `styles/20-pages/recap-archive.css`, `session.ts`)**: thêm lịch VN tự bật từ `19/12/2026 – 31/12/2026` và `15/12 – 31/12` từ 2027+, biểu đồ nhịp 12 tháng, lưu tự động qua `POST/GET /api/recap/saved` (`system_kv`) + `localStorage` ngay khi xem hết thẻ 6, và hiển thị mục **`Recap`** (`Recap 20xx`) ngay bên cạnh nút **`+ Tạo album`** trong Kỷ niệm.
- Kiểm: 7/7 suite liên quan (**26/26 test**, gồm `p9-acceptance.test.ts` & test lịch 19/12/2026 + 15–31/12/2027+) pass ✅ · `npm run lint` (0 lỗi) ✅ · `build` API & PWA ✅.
- Dở: không có.


## 2026-12-25 11:05 — Tinh chỉnh thứ tự Trang chủ & Pill Album ảnh Kỷ niệm ở theme Liquid Glass (Antigravity)
- Làm:
  - **Home (`apps/pwa/src/styles/30-skins/glass-pages.css`)**: đổi thứ tự CSS Grid chỉ cho `:root[data-skin='glass']` ngay dưới thanh Header đầu trang thành: **Recap** (`order: 1`) → **Lên lịch hẹn** (`order: 2`) → **Bản đồ hẹn hò & Điều ước** (`order: 3`) → **Khung ảnh người ấy** (`order: 5`) → **2 nút Gửi khoảnh khắc / Nhắn tin** (`order: 6`) → **Nhật ký hôm nay** (`order: 7`); chuẩn hoá bo góc `22px` và khử margin kép trong Grid.
  - **Kỷ niệm (`apps/pwa/src/styles/30-skins/{glass-base,glass-pages}.css`)**: chuyển thanh `.p-album-chip` ở Liquid Glass từ ô vuông `78×78px` sang dạng viên thuốc ngang (`--radius-pill`, ảnh thumb tròn `24px`) như bản Nguyên bản nhưng giữ chất liệu Liquid Glass (`--lq-tint`, `--lq-rim`, `--lq-filter`, active gradient, biến thể `+ Tạo album` & `Recap` cho cả Sáng/Tối).
  - **Test (`apps/pwa/src/ui/theme/skin.test.ts`)**: thêm test khoá thứ tự các mục Home, hình dáng pill của `.p-album-chip` và phạm vi cô lập `:root[data-skin='glass']`.
- Kiểm: `npm run lint` ✅ (0 lỗi) · `skin.test.ts` + `p9-acceptance.test.ts` + `home/memories/albums/recap/countdowns` ✅ · `npm run build --workspace=apps/pwa` ✅ · `git diff --stat -- apps/api packages` rỗng ✅.
- Dở: không có.

## 2026-12-25 — "Có gì mới" trên Trang chủ (Claude Code)
- Làm: nút hộp quà + chấm số, thẻ nhỏ, bảng 4 mục (mục camera chỉ hiện trên Android); "Bật thử" mở Hồ sơ và làm nổi ô Kiểu giao diện; theme Liquid Glass có luật riêng trong `styles/30-skins/glass-whats-new.css`.
- Kiểm: `whats-new.test.ts` 8/8; `npm test` 327/328 (chỉ test CSP fail do CRLF có sẵn trên Windows); lint 0 lỗi; build PWA; xem ở 375px (sáng, tối, Liquid Glass).
- Dở: chưa thử trên điện thoại thật.


## 2026-12-25 11:40 — Thiết kế lại Lớp cào ngày mới (A+C: Sương kính bình minh & Dấu sáp trái tim) (Antigravity)
- Làm:
  - **Canvas & tương tác (`apps/pwa/src/components/polaroid-cover.ts`)**: chuyển `drawLoveFoil` sang bản kết hợp `A+C` đã được user chốt trên demo — nền sương kính bình minh lấy mẫu màu ảnh thật không dính tainted-canvas (`tryBuildUntaintedMistLayer`), giọt sương rìa kính, đường khâu bưu thiếp + dấu bưu ấn ngày/giờ, thẻ kính mờ và con dấu sáp trái tim đỏ hồng 3D; giảm ngưỡng mở từ `0.8` xuống `0.58`, thêm hạt sương bay nhẹ (tôn trọng `reduced-motion`), hỗ trợ chạm đúp dấu sáp, nút `↺ Cào lại` ngay trong modal, thanh tiến độ `%` + `Mở ngay`, không có dòng nhắc chạm thừa.
  - **CSS & Theme (`apps/pwa/src/styles/polaroid-cover.css`, `styles/30-skins/glass-pages.css`)**: gỡ 2 pseudo-element `✦` trùng góc trái, thêm `.polaroid-topbar` (`Ảnh đầu ngày · HH:mm` + `↺ Cào lại` + `✕` Đóng), đồng bộ `.polaroid-scratch-pill` trên thẻ Home sang viên kính `✦ Cào mở / Cào lại` cho cả 2 theme Sáng/Tối (`0 !important`).
  - **Test (`apps/pwa/src/components/polaroid-cover.test.ts`)**: bổ sung test xác minh thanh đầu thẻ, không có dòng chữ nhắc chạm và nhãn tiếp cận đầy đủ.
- Kiểm: `npm run lint` ✅ · `polaroid-cover/home/memories/albums/skin/p9-acceptance` ✅ · `npm run build --workspace=apps/pwa` ✅.
- Dở: không có.


## 2026-12-25 12:08 — Fix lỗi font dấu `ồ`/`ố` (Georgia fallback) + Tính năng mới Ống Heo & Quỹ Hẹn Hò Chung (`/app/piggy-bank`) (Antigravity)
- Làm:
  - **Fix font tiếng Việt (`00-tokens.css`, `polaroid-cover.ts`, `anniversary-cards.ts`, `recap-poster.ts`)**: loại bỏ `Georgia` khỏi chuỗi fallback `--font-display` & Canvas `ctx.font`, chuẩn hoá tên `'Fraunces Variable', 'Be Vietnam Pro', 'Times New Roman', serif` giúp các chữ `ồ`, `ố`, `ộ`, `ề`, `ế` hiển thị liền khối sắc nét trên mọi trình duyệt Windows/Android/iOS.
  - **Backend API + D1 (`0009_piggy_bank.sql`, `apps/api/src/routes/piggy-bank.ts`, `app.ts`, `piggy-bank.test.ts`)**: bảng `piggy_jars`, `piggy_contributions`, `piggy_expenses` cô lập chặt theo `couple_id`, chunking D1 `<= 80`, SSE `piggy.updated` + Push nền.
  - **PWA (`/app/piggy-bank`: `api/piggy-bank.ts`, `pages/piggy-bank.ts`, `styles/20-pages/piggy-bank.css`, `home.ts`, `profile.ts`, `main.ts`, `events.ts`, `glass-pages.css`, `piggy-bank.test.ts`)**: dựng đúng giao diện đã duyệt với 2 tab `Ống heo` / `Sổ đi chơi`, gợi ý từ Đếm ngược hẹn hò, chế độ `Khao người yêu ♥` & `Góp đôi 50/50`, gắn lối vào trên Trang chủ & Hồ sơ, tương thích cả `Nguyên bản` và `Liquid Glass` (Sáng/Tối).
- Kiểm: `npm run lint` ✅ · API + PWA unit tests (`piggy-bank.test.ts`, `p9-acceptance.test.ts`, `skin.test.ts`, `home.test.ts`, `profile.test.ts`) ✅ · `build` API & PWA ✅.
- Dở: không có.


## 2026-12-25 12:45 — Tự động đồng bộ "Có gì mới" từ commit + Ống Heo thêm nhanh từ Quỹ MoMo (Antigravity)
- Làm:
  - **Auto-sync "Có gì mới" (`scripts/release-notes-lib.mjs`, `scripts/sync-release-notes.mjs`, `apps/pwa/src/data/release-notes.generated.ts`, `apps/pwa/src/data/release-notes.ts`, `apps/pwa/src/ui/whats-new.ts`, `apps/pwa/src/styles/10-components/whats-new.css`, `apps/pwa/vite.config.ts`, `apps/pwa/package.json`)**: tự quét commit tính năng/giao diện (ưu tiên bản biên tập sẵn cho 4 commit `1e0020f`, `d12f9de`, `c00189e`, `f5da260`, hỗ trợ trailer `Whats-New-*`, lọc bỏ docs/chore/test/build/meta), tự đổi `id` release (`YYYY-MM-DD-<hash>`), gắn nhãn `Mới` theo từng mục chưa đọc (`lovecheck_ui_v2_whats_new_seen_items`) và tích hợp chạy tự động vào `vite dev` / `apps/pwa build`.
  - **Backend Piggy Bank & MoMo (`0010_piggy_bank_momo.sql`, `apps/api/src/utils/momo-link.ts`, `apps/api/src/routes/piggy-bank.ts`)**: hỗ trợ cột `momo_url` trên `piggy_jars` & `source` trên `piggy_contributions` (kèm tự backfill `PRAGMA table_info`), kiểm tra allowlist host MoMo nghiêm ngặt, bổ sung `PATCH /api/piggy-bank/jars/:id` và `DELETE /api/piggy-bank/jars/:id/contributions/:contribId`.
  - **PWA Piggy Bank & MoMo (`apps/pwa/src/utils/momo-link.ts`, `apps/pwa/src/api/piggy-bank.ts`, `apps/pwa/src/pages/piggy-bank.ts`, `apps/pwa/src/styles/20-pages/piggy-bank.css`, `apps/pwa/src/styles/30-skins/glass-pages.css`)**: thêm nút **+ Thêm nhanh từ Quỹ MoMo** (dán nhanh tin nhắn/link MoMo, tự gợi ý tên quỹ), gắn/sửa link Quỹ MoMo trên ống heo, thanh mở nhanh/sao chép link, luồng mở MoMo chuyển tiền thật kèm banner xác nhận khi quay về, xem trước định dạng tiền, lịch sử bỏ ống & hoàn tác lượt bỏ ống.
- Kiểm: `node scripts/sync-release-notes.mjs` ✅ (`2026-12-25-1e0020f`, 7 mục) · `npm run lint` ✅ (0 lỗi, 5 cảnh báo cũ ngoài phạm vi) · `build` API & PWA ✅ · 7/7 suite liên quan (34/34 test) ✅ · full `TZ=Asia/Ho_Chi_Minh npm test` 70/71 file (343/344 test; chỉ `security.test.ts` fail do CRLF có sẵn) · CSS lines: `whats-new.css` 195, `piggy-bank.css` 349, `glass-pages.css` 377 (<= 400).
- Dở: không có (lưu ý file gốc `package.json` có quyền `-rw-r--r-- ubuntu:ubuntu` nên không thêm script alias ở root).


## 2026-12-26 00:10 — Ống Heo VietQR chung (góp tự do, mở bank nhanh) + Tự động cộng quỹ (Webhook + Android Noti `v0.0.9`) (Antigravity)
- Làm:
  - **Backend & D1 (`0011_piggy_bank_vietqr_autosync.sql`, `apps/api/src/utils/vietqr-banks.ts`, `apps/api/src/services/piggy-auto-sync.ts`, `apps/api/src/routes/piggy-bank.ts`, gỡ `api/utils/momo-link.ts`)**: tài khoản nhận quỹ chung cấp cặp đôi (cho phép ghi đè riêng từng ống), ống góp tự do (`targetAmount: null`), lõi `ingestAutoTransaction` chống trùng (`external_tx_id`) + gộp chống cộng đúp (`transfer_ref`/10 phút) cho Webhook SePay/Casso/Generic/iOS Shortcuts (`POST /api/webhooks/piggy/:token`) và Android Noti (`POST /api/piggy-bank/auto-sync/android-notification`), chế độ An toàn mặc định (lọc tiền tố `HEO`) + công tắc Tài khoản riêng cho quỹ, dry-run test parser, đổi người góp.
  - **PWA (`uqr`, `utils/vietqr.ts`, `api/piggy-bank.ts`, `pages/piggy-bank-sheets.ts`, `pages/piggy-bank.ts`, `styles/20-pages/{piggy-bank,piggy-bank-vietqr}.css`, `glass-pages.css`, `pages/privacy.ts`, gỡ `utils/momo-link.ts`)**: gỡ UI Quỹ MoMo, thay bằng luồng 2 bước nhập tiền → mở app ngân hàng nhanh (`dl.vietqr.io/pay`, nhớ app bank từng máy) + mã VietQR EMVCo sinh offline (SVG + tải PNG), banner chờ realtime tự động hoàn tất qua SSE, cài đặt 3 tab (`Tài khoản | Webhook | Noti Android`) & cập nhật `/privacy`.
  - **Android `v0.0.9` (`versionCode = 9`)**: `BankNotificationParser.kt`, `BankNotificationListenerService.kt`, `BankSyncWorker.kt`, `BankNotificationParserTest.kt`, 4 hàm bridge trên `MainActivity.kt`, đăng ký manifest (`BIND_NOTIFICATION_LISTENER_SERVICE`) & ProGuard `-keep`.
- Kiểm: `npm run lint` ✅ (0 lỗi) · `piggy-bank` (API+PWA) + `vietqr` + `privacy` + `p9-acceptance` (20/20 test) ✅ · `build` API & PWA ✅ · Android `testDebugUnitTest assembleRelease` ✅ (`v0.0.9`, `2.73 MB`).
- Dở: không có.

# HANDOFF — Check IN Love (Redesign v2)
Updated: 2026-12-05 12:35 bởi Gemini (Antigravity)

## 0. Câu dán cho AI mới
"Đọc HANDOFF.md ở gốc repo + docs/redesign-v2/REPORT.md + docs/redesign-v2/PROGRESS.md, chạy `git status` và `git log -5` để nắm toàn bộ trạng thái dự án."

## 1. Mục tiêu & Lộ trình (nguyên văn của user + các đợt nâng cấp)
Yêu cầu gốc: "dựa trên các logic/feature/color hiện tại, đập đi xây lại toàn bộ thiết kế, UX-UI, tối ưu hiển thị sâu hơn vào các button, các icon đẹp mắt (không đại trà), độ mượt sử dụng pwa, chat mess, ..., không làm ảnh hưởng đến dữ liệu hiện tại"
Yêu cầu phụ: "tôi cần thêm 1 cái log hay gì đó để nếu bạn hết token thì tôi đổi AI khác đọc và hoàn thiện được tiếp"

- [x] Hệ thống log bàn giao (`HANDOFF.md` + `docs/redesign-v2/` + `scripts/handoff-snapshot.ps1`)
- [x] P0 Khảo sát + 3 mock HTML + baseline (`design/redesign-v2/baseline/` 44 ảnh WebP, Web Vitals mobile trong `metrics.md`) -> chốt hướng **MIX** (commit `464e0d7`, `75f21eb`)
- [x] P1 Nền tảng: tokens (+alias), CSS `@layer`, 18 file font tự host (`Be Vietnam Pro` + `Fraunces Variable`), theme/accent/motion engine (WCAG AA 6 preset), 78 icon SVG "Nét Yêu" + `icon-spec.md`, thư viện `src/ui/*` + trang `/preview/ui` + `ui.test.ts` (commit `81bf01e`)
- [x] P2 Shell: Bottom Nav v2, `haptics.ts`, `view-transitions.ts`, `swr-bar.ts`, đồng bộ `modal.ts`/`toast.ts`/`theme-toggle.ts`/`refresh-icon.ts`/`smile-plus-icon.ts`, tách lazy chunk (commit `ed112f6`)
- [x] P3 Chat (`messages`) làm lại hoàn chỉnh theo hướng MIX + hợp nhất module (`pages/messages/*` + `styles/20-pages/chat-*.css`) + 35 test chat pass (commit `2466caa`)
- [x] P4 Home + Check-in camera + Memories + Photo Viewer (commit `5d6495f`)
- [x] P5 Love Journey + Random + Replies + Card-preview + Test-mail (commit `f1aa6b9`)
- [x] P6 Auth + Onboarding + Install + Profile/Settings (commit `e5c41ab`)
- [x] P7 PWA: manifest shortcuts + screenshots, `offline.html`, SW cache v10, toast cập nhật + banner cài đặt (`src/ui/pwa-prompts.ts`), giữ nguyên bộ logo trái tim pixel gốc, xoá file/asset mồ côi, `storage-compat.test.ts` (commit `98f65c1`)
- [x] P8 Android native restyle + APK v0.0.49 (`versionCode 61`): giữ logo launcher & icon thông báo gốc theo yêu cầu user, splash Android 12+, theme/dark `#261824` khớp PWA, widget + dialog restyle
- [x] P9 Tối ưu cuối + báo cáo before/after: xoá `auth-interaction-vibe.css`, tách `dev-helper.css` & `love-journey.css`, gỡ Google Fonts cuối cùng ở `anniversary-cards.ts`, đưa `!important` ngoài reduced-motion về **0**, sửa 45 viền mực `--ink-stroke-color` & layout `login`/`memories`/`checkin`, bổ sung `manifest.screenshots`, thêm `p9-acceptance.test.ts`, chụp 44 ảnh `after` WebP và xuất báo cáo [`docs/redesign-v2/REPORT.md`](docs/redesign-v2/REPORT.md).
- [x] Hậu kiểm Onboarding trên `couple.io.vn`: khôi phục vòng quay chọn ngày 3 cột có hoạt ảnh mượt + chọn ngày bất kỳ + tương phản Dark Mode rõ nét (`onboarding-date.css`), và bắt buộc xác thực Email OTP hoặc Google OAuth (`ggauth`) ngay ở Bước 3 (`src/ui/google-signin.ts`, `onboarding.ts`, `onboarding.test.ts`).
- [x] Hậu kiểm trải nghiệm thực tế trên điện thoại & phát hành APK `v0.0.50` (`versionCode 62`):
  - Cố định tỷ lệ 1:1 cho mọi vị trí avatar (`card-avatar-badge.css`, `profile.css`, `love-journey.css`) và hiển thị đúng `partnerAvatarUrl` trên Home Hero.
  - Chuyển sang bộ emoji cảm xúc phổ thông không kèm nhãn chữ (`reactions.ts`, `reaction-picker.ts`, `home.ts`, `memories.ts`, `messages/bubble.ts`), bỏ nút "Trả lời" dư thừa và bổ sung khay ẩn `.c-reaction-tray` dưới thanh nhắn tin chỉ hiện khi có emoji/sticker/icon được thả.
  - Tối ưu lọc 3 chế độ `Tất cả - Người ấy - Của mình` trên `memories.ts` với bộ nhớ đệm DOM (`tileCache`) + phân trang 20 ảnh/lần + `IntersectionObserver`, loại bỏ giật lag khi bấm liên tục trên 700+ ảnh; gỡ bỏ độ trễ `startViewTransition` ở `router.ts`, tắt lớp lọc hạt nhiễu GPU và giới hạn `MutationObserver` chỉ chạy khi mở trang Chat.
  - Khôi phục hiệu ứng lò xo mượt mà cho nút `+` thêm ảnh (`nav.ts`, `shell.css`), khôi phục khung Preview Library cổ điển ở `checkin.ts` + trang `/preview/cards` (`card-preview.ts`), rút gọn placeholder Love Foil thành `"Lời nhắn hiển thị trước khi cào"`, và khoá cuộn/chạm nền bản đồ khi mở modal Thêm toạ độ hẹn hò (`love-journey.ts`).
  - Nâng cấp workflow GitHub Actions (`android-patch-release.yml` hỗ trợ SDK 37) và đóng gói phát hành `app-release.apk` `v0.0.50` (`versionCode 62`) lên GitHub Releases + triển khai PWA lên Cloudflare Pages (`couple.io.vn`).

- [x] Chuẩn hoá tiêu đề toàn app, nút `"Thả"`, hiệu ứng tráng ảnh Polaroid & Bộ Icon Mới:
  - Chuẩn hoá toàn bộ tiêu đề các màn hình về 1 dòng (`Kỷ niệm hai đứa`, `Hồ sơ hai đứa`, `Gửi khoảnh khắc`, `Thử chút điều mới`, v.v.) và 2 dòng cân đối `text-wrap: balance` cho tiêu đề dài, đồng thời ép thanh lọc `Tất cả - Người ấy - Của mình` nằm gọn 1 dòng trên mobile (`memories.css`, `home.css`, `profile.css`, `checkin.css`, `journey.css`, `secondary.css`, `auth.css`, `chat-layout.css`, `overlays.css`).
  - Sửa lỗi chữ `"Thả"` lệch phải trong modal thả cảm xúc bằng `width: auto; min-width: 60px; display: inline-flex; justify-content: center` (`card-avatar-badge.css`).
  - Khôi phục hiệu ứng tráng ảnh Polaroid từ commit gốc với thời lượng `2s` ở Trang chủ (`home.ts`) và `1,5s` ở Kỷ niệm (`memories.ts`, `animations.css`), kích hoạt khi mở lần đầu trong phiên và khi bấm nút Làm mới, giữ nguyên chuyển tab tức thì `0ms`.
  - Nâng cấp hệ thống icon (`icons.ts`, `icons.css`, `smile-plus-icon.ts`): giữ nguyên Chuỗi ngày (`streak`, `react-fire`), áp dụng Liquid Glass Đa Lớp (Demo 1) cho `memories`/`gallery`/`image` & `send`, vẽ lại `chat` theo bố cục 2 bong bóng chồng lớp Ảnh 3 kết hợp tráng men hồng-vàng viền mực (Demo 3), đổi `settings` thành bánh răng 8 cạnh tráng men, và đồng bộ các icon còn lại sang Enamel Pin Sticker (Demo 3).

- [x] Xưởng thiệp bí mật hai chiều & Album (`/app/cards`), vá lỗi modal/viewer APK + PWA, dán ảnh chụp màn hình Chat & phát hành APK `v0.0.51` (`versionCode 63`):
  - Đổi nhanh giao diện ở đầu Trang chủ (`home.ts`) chỉ giữ 2 trạng thái `Sáng <-> Tối` (`sun`/`moon`), vẫn giữ đủ `Sáng | Tối | Hệ thống` trong `Hồ sơ -> Giao diện`; xoá dòng mô tả dưới *Ngày sinh nhật hai đứa* ở `profile.ts`, gỡ `mountBirthdaySettings` + `MutationObserver` toàn cục ở `anniversary-cards.ts`, và tự động đồng bộ chéo ngày sinh nhật hai chiều trong `PATCH /api/me` (`apps/api/src/routes/me.ts`).
  - Loại bỏ chế độ xem trước thiệp làm lộ bất ngờ (`/preview/cards` chuyển hướng sang `/app/cards` với user thật) và xây dựng hệ thống **Hộp thiệp bí mật hai chiều** (`0002_occasion_cards.sql`, `occasion-schedule.ts`, `routes/occasion-cards.ts`, `pages/cards-studio.ts`): đối phương tuyệt đối không đọc được thiệp tương lai trước 00:00 ngày lễ; sửa lỗi ngược ngày sinh nhật (mở theo `me.user.birthday`); hỗ trợ **20 dịp lễ Việt Nam Dương lịch + Âm lịch + Cột mốc** (gồm `24/11` Ngày Văn hoá Việt Nam, Tết Nguyên Đán, Thất Tịch, Trung Thu...) + ngày tự chọn không giới hạn; bật/tắt riêng cho ngày giới tính (`8/3`, `20/10`, `19/11`); tải ảnh riêng lên R2 cho cả **Lớp phủ cào (Foil)** và **Ảnh nền trong thiệp**; bộ chọn **3 lá bài xòe quạt (Fan Deck)** chạm rút bài + nút xác nhận; nhắc trước 3 ngày lúc `09:00` VN (`cron.ts`), thông báo tức thì khi người ấy cào mở thiệp và tải ảnh PNG kỷ niệm nét cao.
  - Khôi phục dán ảnh chụp màn hình (`Ctrl+V` / clipboard) trong Chat đính vào khung xem trước `.messages-photo-preview` thay vì gửi nhầm làm sticker, đồng thời căn sát phải/trái chuẩn cho ảnh & sticker trong luồng chat (`chat-bubbles.css`, `message-sticker-input.ts`, `messages/bubble.ts`, `messages/index.ts`).
  - Sửa triệt để 4 lỗi hiển thị từ ảnh thực tế trên điện thoại: (1) lỗi sập chiều cao modal trên Android WebView do đơn vị `dvh` (`love-journey.css`, `journey.css`, `overlays.css`, `keyboard.ts`, `StickerWebView.kt`) + ép nút `+ Thêm điểm đến` / `+ Thêm điều ước` nằm gọn 1 dòng; (2) modal chi tiết ảnh `polaroid-cover.css` tự động đổi nền theo Light/Dark mode; (3) trình xem ảnh Chat PWA (`message-image-viewer.css`, `message-image-viewer.ts`) chuyển sang `@layer components`, nền theo theme, đầy đủ nút Đóng/Tải về + bo góc `18px`; (4) trình xem ảnh native Android (`PhotoViewerActivity.kt`) bo góc `RoundedCornerShape(18.dp)` ôm sát tỷ lệ ảnh thật + đồng bộ Light/Dark mode.

- [x] **Phase A — Hồ sơ, Date Wheel & Accent Picker tự do, Flame C, Home/Random 1:1, Album ảnh chung & Cron Pools**:
  - **Hồ sơ (`profile.ts`, `dev-helper.ts`)**: gỡ khối cài đặt nhắc giờ trên UI prod (giữ `restoreReminderOnLoad`), chuyển nút thử thông báo đẩy thật sang Dev Helper panel, chỉ hiển thị thẻ phiên bản APK khi `isAndroidApp() === true`, và chuẩn hoá đủ 13 câu chữ tiếng Việt đã duyệt.
  - **Date Wheel dùng chung (`src/ui/date-wheel.ts`, `date-wheel.css`)**: component vòng quay 3 cột Ngày/Tháng/Năm dùng chung cho Onboarding, Hồ sơ và Hành trình yêu (0 `<input type="date">`, 0 `!important`).
  - **Accent Picker tự do (`src/ui/color-picker.ts`, `color-picker.css`, `theme/color-math.ts`, `theme/index.ts`)**: chọn màu tự do hệ OkLCH / Display-P3 kèm tự động tính bảng màu Sáng/Tối đạt WCAG AA `>= 4.5:1`, thêm 8 preset mới tươi tắn + giữ 6 preset legacy (`lovecheck_ui_v2_accent_custom`, 0 `<input type="color">`).
  - **Flame C `streak` (`icons.ts`, `icons.css`, `home.ts`, `profile.ts`)**: ngọn lửa gradient cam-đỏ cố định kèm lõi tim kem (`#ffe9a8`) độc lập với màu nhấn, xám dịu khi `streak === 0`, giữ nguyên `react-fire`.
  - **Home & Hộp bất ngờ (`home.ts`, `home.css`, `components.css`, `random.ts`, `secondary.css`)**: thẻ ảnh khoảnh khắc Home vuông `1:1` + ô trả lời nhanh dạng viên thuốc (`border-radius: 999px`, viền `1.5px solid var(--border-strong)`, `"Nhắn gì đó..."`, `13px`), và 6 ô chủ đề Hộp bất ngờ vuông bằng nhau tuyệt đối.
  - **Hành trình yêu & Album ảnh chung (`0003_albums.sql`, `apps/api/src/routes/albums.ts`, `api/albums.ts`, `memories.ts`, `memories-albums.ts`, `memories-albums.css`, `love-journey.ts`, `journey.css`)**: thay `<select>` và ô URL ảnh bằng nút bấm bo góc chọn Khu vực / Trạng thái + bộ chọn `Album ảnh (Tùy chọn)` (tạo nhanh album inline, cuộn mượt trên 390×844); bảng D1 + API `albums`/`album_items` phân quyền theo cặp đôi, chia chunk truy vấn `IN (...)` ở mức 80 tham số, xoá album giữ nguyên ảnh check-in; thanh chip lọc Album (`?album=<id>`), chọn nhiều ảnh gán album & thêm vào album từ Polaroid viewer.
  - **Nhắc lịch hàng ngày không lặp (`apps/api/src/services/cron.ts`)**: tắt nhánh nhắc giờ tuỳ chỉnh theo user (giữ `/api/me/reminder` & cột DB tương thích), chuyển 4 khung giờ `07:00 / 12:00 / 18:00 / 23:00` VN sang kho 7 mẫu câu tự nhiên mỗi khung với thuật toán xáo trộn định sẵn không trùng 2 ngày liên tiếp.

- [x] **Phase B — Tích hợp `vnlogos` (mục 9–15 của `implementation_plan.md`)**:
  - **Nền tảng tài nguyên & Pháp lý (`vnlogos@0.2.0`, `scripts/vnlogos-{sync,check}.mjs`, `apps/pwa/vn-manifest.json`, `THIRD_PARTY_LICENSES.md`, `profile.ts`, `sw.js`)**: ghim cứng `vnlogos@0.2.0` kèm lệnh `vnlogos:sync` / `vnlogos:check`; đồng bộ tĩnh **645 tệp = 809,5 KB** vào `apps/pwa/public/vn/` gồm **36 món Việt** (72 SVG icon + con dấu tròn), **496 icon nét mảnh tỉnh thành/địa danh** và **77 thương hiệu ẩm thực - giải trí chuẩn 96×96 WebP** (loại bỏ 100% ngân hàng/ngành ngoài phạm vi & bản Pro watermark, không nhúng base64/SVG vào JS bundle); lưu `THIRD_PARTY_LICENSES.md` (MIT © 2026 Nguyễn Văn Rin) + ghi nhận bản quyền/nhãn hiệu cuối trang Hồ sơ; nâng Service Worker lên `lovecheck-v12` (cache-first runtime cho `/vn/*`).
  - **Địa danh Hành trình yêu & Album ảnh (`src/ui/vn-icon.ts`, `vn-line-picker.ts`, `love-journey.ts`, `memories-albums.ts`)**: bộ chọn icon địa danh 31 tỉnh/thành có tự động gợi ý không dấu từ tên địa điểm (`Đà Lạt` -> `ga-da-lat`, `Hạ Long` -> `hon-trong-mai-ha-long`, `Hội An` -> `chua-cau-hoi-an`, `Ninh Bình` -> `trang-an`, v.v.), khoá chọn tay, cuộn mượt trên màn hình 390×844 và hiển thị trên thẻ Điểm đến, chip lọc Album & trang tạo/đổi tên Album.
  - **Ẩm thực Việt trong Hộp bất ngờ & Chat Sticker (`apps/api/src/constants.ts`, `routes/random.ts`, `pages/random.ts`, `pages/messages/sticker-picker.ts`, `styles/20-pages/chat-menus.css`)**: tích hợp trọn bộ **36 món ngon Việt Nam** có minh hoạ + nhãn `"Quê: ..."` trong Hộp bất ngờ `"Ăn gì hôm nay?"`; thêm tab sticker **"Món ngon"** (36 con dấu tròn, lọc `Tất cả / Bắc / Trung / Nam` + tìm kiếm, header gọn 1 hàng trên màn hình 360px, chiều cao lưới cố định `236px` bằng px thuần chống sập `vh`/`dvh` trên Android WebView + gỡ `loading="lazy"` trên con dấu SVG) tự vẽ ra PNG `512×512` gửi qua luồng `POST /messages/sticker` sẵn có.
  - **Gắn thẻ địa điểm Check-in & Trạng thái trống (`0004_checkin_venues.sql`, `services/checkin-venues.ts`, `routes/checkins.ts`, `pages/checkin.ts`, `home.ts`, `memories.ts`, `polaroid-cover.ts`, `router.ts`)**: bộ chọn `"Đang ở đâu?"` tự gợi ý thương hiệu từ caption kèm tìm kiếm/danh mục trên cả Check-in ảnh & chữ; lưu bảng phụ `checkin_venues` theo cơ chế best-effort (`saveCheckinVenueBestEffort`, chia chunk `80` tham số D1, lỗi phụ không bao giờ làm hỏng check-in); huy hiệu địa điểm tuân thủ nhãn hiệu kích thước **`20–24px` (`<= 24px`)** có fallback chữ tắt màu sắc; bổ sung minh hoạ trạng thái trống (Hành trình yêu, Tin nhắn, Kỷ niệm, Album trống) và loader chuyển trang bát phở nảy (`pho-bo`, tự tắt khi bật `reduced-motion`).

- [x] **Phase C — Đợt nâng cấp UI từ Uiverse / Lucian + dọn lỗi hiển thị (hoàn thành 100%, APK `v0.0.52` `versionCode 64`)**:
  - [x] **Nền Dark phân tầng kiểu `lucianlabs.dev`** (`00-tokens.css`, `color-math.ts`, `theme/index.ts`, `index.html`, `offline.html`, `polaroid-cover.css`, `chat-menus.css`, Android `values-night*`): thay toàn bộ tông tím mận sang 5 tầng trung tính `#07080D → #0D0E14 → #13141C → #1A1B25 → #252632` + chữ `#F4F0E8 / #CFCBD6 / #A8A5B3`, giữ nguyên màu nhấn hồng đặc trưng & tương phản WCAG AA `>= 4.5:1`.
  - [x] **Heart Toggle Switch** (`forms.css`, `forms.ts`): công tắc gạt có trái tim trong núm trượt lò xo, giữ `role="switch"` và vùng chạm `>= 44px`.
  - [x] **Thu gọn bộ chọn màu nhấn tự do** (`color-picker.ts`, `color-picker.css`): giữ 8 ô màu gợi ý luôn hiện, ẩn ô kéo màu/hue/hex sau nút `Tự chọn màu` (`aria-expanded`, `inert` khi đóng) chống chạm nhầm khi cuộn trang.
  - [x] **Nút đổi nhanh Sáng/Tối** (`ui/theme-switch.ts`, `theme-switch.css`, `theme-toggle.ts`, `home.ts`): hiệu ứng trăng/mặt trời xoay 360° (Uiverse `Creatlydev/massive-quail-70`, MIT).
  - [x] **Nút Gửi máy bay giấy** (`ui/send-button.ts`, `send-button.css`, `messages/index.ts`, `home.ts`, `memories.ts`, `replies.ts`): hiệu ứng Lucian #005 (MIT) chuyển sang tông hồng thương hiệu, bay theo Promise thật, tick xanh khi xong, rung ô soạn khi rỗng/lỗi.
  - [x] **Nút Download viên thuốc** (`ui/download-pill.ts`, `download-pill.css`, `profile.ts`, `anniversary-cards.ts`, `message-image-viewer.ts`): hiệu ứng Uiverse `nazar-gavrylyk/evil-dragon-24` (MIT) tông hồng-vàng cho Tải APK mới, Lưu ảnh thiệp & Tải ảnh chat (compact), lỗi tự hồi không báo xong giả.
  - [x] **Login vi-tương-tác** (`login.ts`, `onboarding.ts`, `styles/20-pages/auth-motion.css`): thích nghi Lucian #062 (MIT) với halo focus accent, mắt chớp mi + vạch chéo vẽ/xoá, cảnh báo Caps Lock, nút submit thu gọn thành vòng tròn spinner → tick xanh, rung thẻ + lỗi inline mở mượt; giữ nguyên luồng Email + OTP & Google.
  - [x] **Khắc phục Polaroid giật cục** (`polaroid-skeleton.css`, `home.ts`, `memories.ts`): khung chờ dùng đúng cấu trúc thẻ thật (ảnh 1:1 + caption + thanh nhắn tin), preload `img.decode()` và cross-fade opacity mượt, không nhảy chiều cao.
  - [x] **4 chỉnh sửa nhỏ**: vẽ lại icon `attach` thành kẹp giấy nét mảnh (`icons.ts`), xoá dòng ghi chú dưới *Đăng xuất khỏi thiết bị này* (`profile.ts`), đổi email hỗ trợ sang `support@aiths.cloud` dạng `mailto:` có hiệu ứng động + hỗ trợ `ACTION_SENDTO` trong `MainActivity.kt`, và thay `<input type="date">` / `<select>` trong Xưởng thiệp (`cards-studio.ts`) bằng `createDateField` + `createSegmentedControl` kèm sửa múi giờ `formatIsoDateLocal()`.

- [x] **Phase D — Dark Mode Demo 2 (Obsidian Graphite), Bản đồ sáng, Chat UX mới, Trợ lý AI `@boi` & Khóa chặt bảo mật Media + `/privacy` (hoàn thành 100%, APK `v0.0.53` `versionCode 65`)**:
  - [x] **Dark Mode Demo 2 — Obsidian Graphite** (`00-tokens.css`, `icons.css`, `polaroid-cover.css`, `color-math.ts`, `theme/index.ts`, `index.html`, `offline.html`, Android `values-night*`, `PhotoViewerActivity.kt`): chuyển nền tối toàn app + Android native sang thang than chì `#0F0F12 → #131317 → #151519 → #1B1B20 → #212127 → #2B2B33`, chữ `#F7F7FA / #D4D4DD / #A6A6B3`, viền sticker `#DED7E0`, vàng `#3E3213 / #FFE487`, bong bóng đối phương `#292931`.
  - [x] **Bản đồ Hành trình yêu luôn sáng trong Dark Mode** (`love-journey.ts`, `love-journey.css`): khoá `OPENFREEMAP_BRIGHT_STYLE` ngay cả khi `[data-theme='dark']` để giữ nhãn địa lý sắc nét, các thẻ/nút nổi ăn màu Obsidian Graphite.
  - [x] **Long-Press Message Glass Bottom Sheet** (`pages/messages/action-sheet.ts`, `bubble.ts`, `chat-menus.css`): thay popover cũ bằng Bottom Sheet kính mờ có thanh 6 cảm xúc (`❤️ 😂 🥹 🔥 👍 😮`) + danh sách hành động ngữ cảnh (`Trả lời tin nhắn`, `Sao chép tin nhắn`, `Chỉnh sửa tin nhắn`, `Thêm vào Album chung` kèm `POST /api/messages/:id/ensure-checkin`, `Lưu ảnh chất lượng gốc`, `Thu hồi tin nhắn`).
  - [x] **Header Chat nâng cấp + Realtime Presence + Tìm kiếm tin nhắn** (`realtime/hub.ts`, `routes/events.ts`, `routes/messages.ts`, `pages/messages/index.ts`, `chat-layout.css`): hiển thị Avatar đối phương + chấm xanh online `.c-avatar__presence--online` + trạng thái thời gian thực (`Đang hoạt động` / `Hoạt động X phút trước` / `Đang nhập...` / `Boi đang suy nghĩ...`) trên toàn app (không có nút `<` Back); 2 nút tròn bên phải Đổi nền chat & Tìm kiếm tin nhắn (`GET /api/messages/search` hỗ trợ tiếng Việt không dấu, bấm kết quả nhảy thẳng tới tin gốc).
  - [x] **Trợ lý AI `@boi` (Gemini API)** (`services/gemini-boi.ts`, `routes/messages.ts`, `routes/admin/index.ts`, `pages/messages/bubble.ts`, `pages/messages/index.ts`, `chat-bubbles.css`): gọi bằng `@boi` hoặc reply trực tiếp tin nhắn của Boi; nhớ 10 tin nhắn gần nhất + tên 2 bạn + số ngày yêu nhau; chạy `gemini-2.5-flash` có fallback `gemini-2.5-flash-lite`; quota `60` lượt/ngày/cặp đôi lưu trong `system_kv`; cả 2 người đều thu hồi được tin của Boi; tách bot `system_bot_boi` khỏi thống kê/danh sách Admin.
  - [x] **Khóa chặt bảo mật Media riêng tư + Web Hardening + `/privacy`** (`services/media-signing.ts`, `routes/media.ts`, `services/storage.ts`, `app.ts`, `services/realtime.ts`, `services/push.ts`, `utils/rate-limit.ts`, `routes/auth.ts`, `routes/password-reset.ts`, `utils/media-download.ts`, `message-image-viewer.ts`, `public/_headers`, `public/robots.txt`, `pages/privacy.ts`, `styles/20-pages/privacy.css`, `sw.js` `lovecheck-v13`): thay link `r2.dev` công khai bằng URL ký HMAC-SHA256 có hạn (`/api/media/s/:exp/:sig/*`, giữ nguyên `?lc-media=sticker`), khóa cứng `/uploads/*` (`403`), tải ảnh qua `/api/media/download` xác thực JWT + sở hữu cặp đôi D1 + `Content-Disposition: attachment` (tải trực tiếp không nhảy sang URL ảnh), bổ sung header CSP/HSTS/X-Frame-Options/Referrer-Policy/Permissions-Policy, rate-limit OTP/login, `robots.txt` và trang công khai `/privacy`.
- [x] **Hoàn thiện Chính sách bảo mật `/privacy` chuẩn Luật BVDLCN Việt Nam `91/2025/QH15` + NĐ `356/2025/NĐ-CP`, đồng ý chủ động ở Onboarding & chuyển bản quyền MIT `vnlogos` vào `/privacy`**:
  - Cập nhật `apps/pwa/src/pages/privacy.ts` & `styles/20-pages/privacy.css`: xoá hẳn mục `1.2 Nội dung cặp đôi`, rút gọn mục 2 & 4.1 sang ngôn ngữ đời thường (bỏ tên kỹ thuật nội bộ `HMAC/JWT/couple_id/Durable Objects/HSTS`), sửa mục `@boi` chuẩn Free Tier (`Google Gemini API` + gửi kèm số ngày yêu nhau + quyền không dùng AI), bổ sung đầy đủ yêu cầu Luật `91/2025/QH15` & NĐ `356/2025/NĐ-CP` (mục đích xử lý bắt buộc/tự nguyện, thời gian lưu trữ, chuyển dữ liệu ra nước ngoài, quyền/nghĩa vụ & mốc xử lý `02 ngày làm việc` / `10–15 ngày` / `15 ngày` / `20–30 ngày`, thông báo sự cố `72 giờ`, giới hạn `16 tuổi trở lên`), và chuyển ghi nhận bản quyền MIT `vnlogos` (Nguyễn Văn Rin) + nhãn hiệu quán ăn vào Mục 6 của `/privacy`.
  - Xoá dòng footer `.p-profile-attribution` ngoài trang Hồ sơ (`apps/pwa/src/pages/profile.ts`).
  - Thêm checkbox đồng ý chủ động (mặc định không tích sẵn) + modal xem nhanh Chính sách bảo mật tại chỗ ở bước cuối `apps/pwa/src/pages/onboarding.ts`, cùng bộ test `apps/pwa/src/pages/privacy.test.ts`.

## 2. Trạng thái hiện tại
- **Toàn bộ P0 → P9, Hộp thiệp bí mật (`v0.0.51`), Phase A, Phase B (`vnlogos`), Phase C (`v0.0.52`), Phase D (`v0.0.53`), và bản nâng cấp Chính sách bảo mật chuẩn Luật VN `91/2025/QH15` + Onboarding Consent đã hoàn thành 100%.**
- Kiểm chứng cuối cùng:
  - `npm run lint`: sạch (0 lỗi, 0 cảnh báo).
  - `npm test`: **48 file / 235 test pass**.
  - `npm run build --workspace=apps/pwa` + deploy Cloudflare Pages (`couple.io.vn`): xanh 100%.
  - Android Release APK hiện hành: `v0.0.53` (`versionCode = 65`), đã ký release tại `app-release.apk` (`11.82 MB`).
- **Đã hoàn tất bước 1 (`GEMINI_API_KEY` do user gắn). Lưu ý còn lại nếu chưa tắt**:
  - Tắt Public Development URL (`r2.dev`) của bucket `check-in-love-storage` trong Cloudflare Dashboard → R2 → Settings (để vô hiệu hoá hoàn toàn link `pub-55b9353a3b6545fc816821cc3c7dac73.r2.dev`).

## 3. Bước kế tiếp (Bảo trì / Hậu kiểm thực tế)
1. Cài secret `GEMINI_API_KEY` trên Cloudflare Workers và tắt `r2.dev` public URL trong R2 Dashboard.
2. Hậu kiểm thực tế trên `couple.io.vn` và Android APK `v0.0.53`: Dark Mode Obsidian Graphite, Bản đồ sáng, Long-press Glass Bottom Sheet, Tìm kiếm tin nhắn & Online Presence, `@boi` AI, tải ảnh riêng tư không nhảy tab và trang `/privacy`.
3. Khi nâng cấp gói `vnlogos` trong tương lai: chạy `npm run vnlogos:check` trước khi chạy `npm run vnlogos:sync`.

## 4. Ràng buộc bất khả xâm phạm (chi tiết: PROMPT.md mục 1)
- Không sửa `packages/shared`, `apps/admin`, `.env*`, `wrangler.toml`, `docker-compose.yml`, `nginx.conf` (chỉ mở rộng API/D1 khi được duyệt rõ theo kế hoạch Phase).
- Giữ nguyên tên + định dạng mọi khoá `localStorage` + `IndexedDB`. Khoá mới dùng `lovecheck_ui_v2_*`.
- Không đổi chữ ký hàm sẵn có trong `apps/pwa/src/api`, `store`, `router`, `session`.
- Android: không đụng bridge `LoveCheckAndroid`, FCM, Google sign-in, share-target.
- Push `main` = auto deploy production thật.

## 5. Lệnh build / test / deploy Cloudflare (PowerShell, không dùng &&)
```powershell
Set-Location d:\memory\check-in-love
npm run lint
npm test
$env:CLOUDFLARE_ACCOUNT_ID = "8ccdd0f39d9060b1de9fdb6132acbcb7"
npx wrangler d1 migrations apply couple-db --remote --config apps/api/wrangler.toml
npm run deploy:api
$env:VITE_GOOGLE_CLIENT_ID = "894898478385-g6e1nfj90upono5559an4r443f13ds9s.apps.googleusercontent.com"
npm run build --workspace=apps/pwa
npx wrangler pages deploy apps/pwa/dist --project-name check-in-love --branch main
```
- Đo lại Web Vitals + chụp lại 44 ảnh `after`: `node scripts\capture-after-and-metrics.mjs`

## 6. Bẫy đã gặp
- Shell là PowerShell: mỗi lệnh một dòng, không dùng `&&`.
- Trong token v2: `--ink-border` là shorthand đầy đủ (`2.5px solid var(--ink-stroke-color)`), còn màu viền thuần là `--ink-stroke-color` (không viết `2px solid var(--ink-border)`).
- Trong CSS `@layer`: mọi `!important` đặt trong `@layer legacy` sẽ thắng ngược `@layer components`, vì vậy tuyệt đối không thêm `!important` ngoài khối reduced-motion ở `01-base.css` (đã khoá bằng `p9-acceptance.test.ts`).
- Cloudflare D1 giới hạn tối đa `100` tham số bind trên mỗi câu SQL: mọi truy vấn `IN (...)` động phải chia chunk (ví dụ `D1_IN_CHUNK_SIZE = 80`), đã khoá tự động trong `apps/api/src/db/sqlite-test-d1.ts`.
- File secret ở gốc repo (`firebase-adminsdk` json, service account, `.env*`): KHÔNG commit thêm, KHÔNG ghi vào log.

## 7. Bản đồ file chính
- Design System & UI v2: `apps/pwa/src/ui/*` (`date-wheel.ts`, `color-picker.ts`, `vn-icon.ts`, `vn-line-picker.ts`, `theme/{index,color-math}.ts`, `icons/icons.ts`), `apps/pwa/src/data/vn-assets.ts`, `apps/pwa/src/styles/{00-fonts,00-tokens,01-base,02-utilities}.css`, `apps/pwa/src/styles/10-components/*` (`date-wheel.css`, `color-picker.css`, `vn-icon.css`, `vn-line-picker.css`)
- Styles & tính năng theo trang: `apps/pwa/src/styles/20-pages/{preview-ui,chat-layout,chat-bubbles,chat-menus,home,checkin,checkin-venue,camera,memories,memories-albums,journey,journey-vn,secondary,random-food,auth,profile,cards-fan-deck,cards-studio}.css`, `apps/pwa/src/pages/{memories-albums.ts,messages/sticker-picker.ts}`, `apps/pwa/src/api/albums.ts`
- Backend API & D1 Migrations: `apps/api/src/routes/{albums,checkins,random,occasion-cards,journey,me}.ts`, `apps/api/src/services/{cron,checkin-venues}.ts`, `apps/api/migrations/{0002_occasion_cards,0003_albums,0004_checkin_venues}.sql`
- PWA shell, tài nguyên `vnlogos` & offline: `apps/pwa/public/{manifest.webmanifest,offline.html,sw.js,icons/*,screenshots/*,vn/*}`, `apps/pwa/vn-manifest.json`, `scripts/vnlogos-{sync,check}.mjs`, `THIRD_PARTY_LICENSES.md`
- Tài liệu & đối chiếu: `docs/redesign-v2/{PROMPT,DECISIONS,PROGRESS,REPORT}.md`, `design/redesign-v2/{audit,metrics,icon-spec,decisions}.md`, `design/redesign-v2/{baseline,after}/`

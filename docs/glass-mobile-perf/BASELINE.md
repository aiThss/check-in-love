# Baseline & So sánh FPS — Liquid Glass Mobile Perf

> **Quy tắc D4:** Số đo trong bảng này do **người dùng đo tay trên máy thật** (hoặc Chrome Android / APK WebView). AI không ước lượng hay bịa số — ô nào chưa đo giữ nguyên `chưa đo`.

## 1. Hướng dẫn đo cho người dùng

1. Mở app trên điện thoại thật (Chrome hoặc APK) → bật **Dev Helper** (hoặc mở Console qua `chrome://inspect`).
2. Chuyển chế độ kính (`Profile → Giao diện → Hiệu ứng kính`, hoặc `localStorage.setItem('lovecheck_ui_v2_glass', 'full'|'mid'|'lite'); location.reload()`).
3. Ở mỗi kịch bản bên dưới, bấm nút đo FPS trong Dev Helper (hoặc chạy `measureFps(5000)` trong 5 giây) **trong lúc cuộn liên tục** hoặc mở/đóng modal.
4. Chạy snippet đếm số phần tử `backdrop-filter` trong `INVENTORY.md` mục 3 để điền cột `Số lớp blur`.

**Tiêu chí đạt (D3):** Cùng thiết bị, bản **After** đạt:
- `p95 frame` giảm **≥ 25%** so với Before
- `jank` **≤ 5%**
- Bundle PWA tăng **≤ +2KB gzip**

## 2. Thông tin thiết bị đo

- Model máy / SoC / RAM: `chưa đo`
- Tần số màn hình (Hz): `chưa đo`
- Môi trường: `[ ] Chrome Android` · `[ ] APK WebView` (phiên bản: `chưa đo`)

## 3. Bảng kết quả Before (trước P-B..P-E)

| Kịch bản | Tier (`data-glass`) | Số lớp blur | Avg FPS | p95 frame (ms) | Worst (ms) | Jank (%) |
|---|---|---:|---:|---:|---:|---:|
| Cuộn Home | `full` | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo |
| Cuộn Home | `lite` | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo |
| Cuộn Chat dài | `full` | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo |
| Cuộn Chat dài | `lite` | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo |
| Cuộn Memories | `full` | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo |
| Cuộn Memories | `lite` | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo |
| Mở / đóng Modal | `full` | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo |
| Mở / đóng Modal | `lite` | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo |

## 4. Bảng kết quả After (sau P-B..P-F)

| Kịch bản | Tier (`data-glass`) | Số lớp blur | Avg FPS | p95 frame (ms) | Worst (ms) | Jank (%) | So với Before |
|---|---|---:|---:|---:|---:|---:|---|
| Cuộn Home | `full` | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo |
| Cuộn Home | `mid` | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo |
| Cuộn Home | `lite` | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo |
| Cuộn Chat dài | `full` | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo |
| Cuộn Chat dài | `mid` | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo |
| Cuộn Chat dài | `lite` | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo |
| Cuộn Memories | `full` | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo |
| Cuộn Memories | `mid` | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo |
| Cuộn Memories | `lite` | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo |
| Mở / đóng Modal | `full` | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo |
| Mở / đóng Modal | `mid` | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo |
| Mở / đóng Modal | `lite` | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo | chưa đo |

## 5. Rà soát Android WebView (P-F)

- `apps/android/app/src/main/AndroidManifest.xml`: không tắt `android:hardwareAccelerated` (mặc định Android ≥ API 14 là `true`).
- `apps/android/app/src/main/java/.../MainActivity.kt`: `StickerWebView` cấu hình `cacheMode = LOAD_DEFAULT`, `javaScriptEnabled = true`, `domStorageEnabled = true`, **không** gọi `setLayerType(LAYER_TYPE_SOFTWARE, ...)` → compositing phần cứng mặc định không bị cản trở.
- Không sửa code native Android; chỉ cần người dùng đo lại trên APK thực tế và điền bảng mục 4 ở trên.

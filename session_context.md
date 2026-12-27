# Session Context — PRO-POOR MCNV Quảng Trị

- **Cập nhật gần nhất**: 2026-12-27 11:06 (+07) · **Máy thực hiện**: Mac mini M4
- **Phiên bản đang chạy live (`https://propoorqt.vn/`)**: Web `v188` (`mcnv-shell-v188`, `APP_WEB_VERSION = 188`) · Android APK `v1.4.3` (`versionCode 143`)

## Nội dung vừa hoàn tất & đã deploy C2 (`v188` / `v1.4.3`)
1. **Fix `FC-0112` (`PP-0006`) — Biểu đồ "Số hộ & số hộ đã giám sát theo thôn" (`ch-village`)**:
   - Loại bỏ `HP07` (*Thôn Phùng Lâm*) và `HP11` (*Thôn Cợp*) khỏi biểu đồ khi không có hộ (không xóa dữ liệu bảng `villages` / Danh sách Trưởng thôn).
   - Luôn hiển thị *Thôn Tà Rùng*, *Thôn Hướng Linh* và *Thôn Tri - Cuôi* (chuẩn hóa nhãn `Cuôi - Tri` → `Thôn Tri - Cuôi`) cùng các thôn có hộ, sắp xếp giảm dần theo số hộ, tắt `autoSkip: false` trên trục X và cập nhật `onClick` bám đúng `vStats`.
2. **Fix `FC-0113` (`PP-0007`) — Chia độ rộng cột bảng thông minh theo tỷ lệ màn hình (`<colgroup>` + `ResizeObserver`)**:
   - Nâng cấp `autoSizeCols()` trong `mcnv_propoor_app/static/app.js` & CSS trong `mcnv_propoor_app/static/index.html` tính `(minPx, idealPx, maxPx)` theo dữ liệu thực từng cột và phân bổ tỷ lệ theo `wrap.clientWidth` qua `<colgroup class="pp-smart-cg">` + `table-layout: fixed` + `ResizeObserver` (tự tắt ở chế độ thẻ mobile `pp-mob-cards`).
   - Giữ nguyên khoảng giãn dòng thoáng dễ nhìn (`line-height: 1.4`).
3. **Triển khai C2 đồng bộ lên GitHub & VPS `https://propoorqt.vn/`**:
   - Deploy Web `v188` qua `scripts/deploy_to_vps.sh` (snapshot DB `PRE_DEPLOY_BACKUP_OK`, `propoor.service active`, HTTP 200).
   - Build & ký Android Release APK `v1.4.3` (`versionCode 143`) bằng Gradle 8.9 (`propoor-release.jks`), upload `/opt/propoor/media_uploads/apk/propoor-latest.apk` (`1,529,249 bytes`, SHA-256 `6c300e172f56bbfc0cb131ad4b5969bcee214cabcd7185ce45cb26665355eae4`) và cập nhật `version.json`.

## Kiểm chứng đã chạy
- `jsc checkSyntax`: pass 3/3 file JS (`app.js`, `fix-center.js`, `sw.js`).
- Kiểm chứng trực quan Chrome Headless tại `1920×911` (*Hộ cần theo dõi* `overflowPx: 0`, *Thôn* `212px`, *Nhu cầu hỗ trợ* `596px` 1 dòng; *Danh sách Thành viên* 11/11 cột `overflowPx: 0`) và `1280×720` (biểu đồ thôn không còn *Phùng Lâm*/*Cợp*, hiện đủ *Hướng Linh*, *Tà Rùng*, *Tri - Cuôi*).
- Gradle 8.9 `assembleRelease`: `BUILD SUCCESSFUL`.
- Live check `https://propoorqt.vn/`: `HTTP 200`, `20261227-188`, `EXCLUDED_CHART_VILLAGES`, `pp-smart-cg` có mặt; `/api/app/version.json` trả `versionCode: 143, versionName: "1.4.3", webVersion: 188`; `/downloads/propoor-latest.apk` trả `HTTP/2 200` (`1,529,249 bytes`).

## Việc cần làm tiếp
- Chờ MCNV thống nhất với nhóm tư vấn (Trường Cao đẳng Y tế Quảng Trị) về Chương trình Sữa hạt (`mn_milk`).
- Khi MCNV yêu cầu hiển thị lại kinh phí tài trợ / vốn đối ứng, chỉ cần đổi `window.PROPOOR_SHOW_FUNDING = true` trong `mcnv_propoor_app/static/app.js` và deploy lại.

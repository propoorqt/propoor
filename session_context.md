# Session Context — PRO-POOR MCNV Quảng Trị

- **Cập nhật gần nhất**: 2026-12-27 10:42 (+07) · **Máy thực hiện**: Mac mini M4
- **Phiên bản đang chạy live (`https://propoorqt.vn/`)**: Web `v187` (`mcnv-shell-v187`, `APP_WEB_VERSION = 187`) · Android APK `v1.4.2` (`versionCode 142`)

## Nội dung vừa hoàn tất & đã deploy C2 (`v187` / `v1.4.2`)
1. **Fix `FC-0110` (`PP-0005`) — Chuẩn hóa hiển thị cột "Nhu cầu hỗ trợ"**:
   - Bổ sung hằng số `window.PROPOOR_DEFAULT_NEEDS_VI = "Con giống; Một phần vật tư chuồng trại; Hướng dẫn kỹ thuật"` và helper `window.ppFormatNeedsSupport(val)` trong `mcnv_propoor_app/static/app.js` (không ghi đè phá dữ liệu DB gốc; giữ nguyên nhu cầu riêng nếu hộ đã nhập khác `"Không"`).
   - Áp dụng thống nhất trên bảng *Hộ cần theo dõi* (`Tổng quan` / `#attention-body`), bảng *Thăm hộ & Tiến độ* (`#me-body`), thẻ đợt giám sát trong *Hồ sơ hộ*, và mặc định chọn đầu tiên trong dropdown `#rnd-needs` khi ghi nhận thăm hộ.
   - Bổ sung bản dịch tiếng Anh trong `DATA_EN` (`mcnv_propoor_app/static/i18n.js`) và chuẩn hóa khi xuất Excel sheet *Giám sát* (`mcnv_propoor_app/excel_export.py`).
2. **Co giãn độ rộng cột bảng thông minh toàn hệ thống (`pp-tbl-smart` / `pp-tbl-dense`)**:
   - Xử lý dứt điểm lỗi 1 ô mô tả dài (ví dụ `activity_name_vi` dài 199 ký tự ở `HP08-HO-01` trên VPS kết hợp `white-space: nowrap`) làm phình 1 cột ra ~1.600px khoảng trắng trống và đẩy các cột `Trạng thái / Xác minh / GPS / Thao tác` ra ngoài màn hình.
   - Bổ sung `autoSizeCols()` trong `enhanceSingleTable()` (`mcnv_propoor_app/static/app.js`) kết hợp CSS trong `mcnv_propoor_app/static/index.html`:
     - Cột mã / số / icon / thao tác (`pp-col-tight`, `pp-col-act`) co sát vừa khít (`width: 1%`), tiêu đề `<th>` tự xuống dòng gọn theo từ.
     - Cột tên ngắn (`pp-col-short`) giữ gọn 1 dòng ở bảng ít cột và `min-width: 92px; max-width: 145px` ở bảng nhiều cột (`pp-tbl-dense`, >= 8 cột hiển thị).
     - Cột trung bình (`pp-col-wrap-md`: 145–250px) và cột mô tả dài (`pp-col-wrap-lg`: 165–280px, tự clamp tối đa 3 dòng `.pp-cell-clamp` + tooltip đầy đủ khi rê chuột + modal chi tiết khi bấm dòng).
3. **Triển khai C2 đồng bộ lên GitHub & VPS `https://propoorqt.vn/`**:
   - Deploy Web `v187` qua `scripts/deploy_to_vps.sh` (snapshot DB `PRE_DEPLOY_BACKUP_OK`, `propoor.service active`, HTTP 200).
   - Build & ký Android Release APK `v1.4.2` (`versionCode 142`) bằng Gradle 8.9 (`propoor-release.jks`), upload `/opt/propoor/media_uploads/apk/propoor-latest.apk` (`1,529,253 bytes`, SHA-256 `a9ee1e4049ba151ad65fde424e050724803702a5179f951f62211b4f561dc5e2`) và cập nhật `version.json`.

## Kiểm chứng đã chạy
- `jsc checkSyntax`: pass 4/4 file JS (`app.js`, `i18n.js`, `fix-center.js`, `sw.js`).
- `py_compile mcnv_propoor_app/main.py mcnv_propoor_app/excel_export.py` & `pytest` RBAC + Forms (`26 passed`) + functional test `build_households_workbook` (`EXCEL_NEEDS_OK`).
- Kiểm chứng trực quan Chrome Headless `1280×726` (với chuỗi 199 ký tự giống VPS): *Tổng quan* (`overflowPx: 0`), *Danh sách Thành viên* (cột *Hoạt động sinh kế* co còn `165px`), *Thăm hộ & Tiến độ*, *Kế hoạch Hoạt động* đều cân đối.
- Gradle 8.9 `assembleRelease`: `BUILD SUCCESSFUL`.
- Live check `https://propoorqt.vn/`: `HTTP 200`, `20261227-187` + `pp-tbl-smart` + `PROPOOR_DEFAULT_NEEDS_VI` + `autoSizeCols` có mặt; `/api/app/version.json` trả `versionCode: 142, versionName: "1.4.2", webVersion: 187`; `/downloads/propoor-latest.apk` trả `HTTP/2 200` (`1,529,253 bytes`).

## Việc cần làm tiếp
- Chờ MCNV thống nhất với nhóm tư vấn (Trường Cao đẳng Y tế Quảng Trị) về Chương trình Sữa hạt (`mn_milk`).
- Khi MCNV yêu cầu hiển thị lại kinh phí tài trợ / vốn đối ứng, chỉ cần đổi `window.PROPOOR_SHOW_FUNDING = true` trong `mcnv_propoor_app/static/app.js` và deploy lại.

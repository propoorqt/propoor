# Session Context — PRO-POOR MCNV Quảng Trị

- **Cập nhật gần nhất**: 2026-12-27 10:37 (+07) · **Máy thực hiện**: Mac mini M4
- **Phiên bản trong repo (chờ deploy C2)**: Web `v187` (`mcnv-shell-v187`, `APP_WEB_VERSION = 187`) · Live VPS hiện đang chạy Web `v186` / Android APK `v1.4.1` (`versionCode 141`)

## Nội dung vừa hoàn tất (C1 — đã lưu Git, chưa deploy C2)
1. **Fix `FC-0110` (`PP-0005`) — Chuẩn hóa hiển thị cột "Nhu cầu hỗ trợ"**:
   - Bổ sung hằng số `window.PROPOOR_DEFAULT_NEEDS_VI = "Con giống; Một phần vật tư chuồng trại; Hướng dẫn kỹ thuật"` và helper `window.ppFormatNeedsSupport(val)` trong `mcnv_propoor_app/static/app.js` (không ghi đè phá dữ liệu DB gốc; giữ nguyên các nhu cầu riêng nếu đã nhập khác `"Không"`).
   - Áp dụng thống nhất trên bảng *Hộ cần theo dõi* (`Tổng quan` / `#attention-body`), bảng *Thăm hộ & Tiến độ* (`#me-body`), thẻ đợt giám sát trong *Hồ sơ hộ*, và mặc định chọn đầu tiên trong dropdown `#rnd-needs` khi ghi nhận thăm hộ.
   - Bổ sung bản dịch tiếng Anh tương ứng trong `DATA_EN` (`mcnv_propoor_app/static/i18n.js`) và chuẩn hóa khi xuất Excel sheet *Giám sát* (`mcnv_propoor_app/excel_export.py`).
2. **Co giãn độ rộng cột bảng thông minh toàn hệ thống (`pp-tbl-smart` / `pp-tbl-dense`)**:
   - Xử lý dứt điểm lỗi 1 ô mô tả dài (ví dụ `activity_name_vi` dài 199 ký tự ở `HP08-HO-01` trên VPS kết hợp `white-space: nowrap`) làm phình 1 cột ra ~1.600px khoảng trắng trống và đẩy các cột `Trạng thái / Xác minh / GPS / Thao tác` ra khỏi màn hình.
   - Bổ sung bộ phân loại tự động `autoSizeCols()` trong `enhanceSingleTable()` (`mcnv_propoor_app/static/app.js`) kết hợp bộ quy tắc CSS trong `mcnv_propoor_app/static/index.html`:
     - Cột mã/số/icon/thao tác (`pp-col-tight`, `pp-col-act`) co sát vừa khít (`width: 1%`), tiêu đề `<th>` tự xuống dòng gọn theo từ.
     - Cột chuỗi trung bình (`pp-col-wrap-md`: 145–250px) và cột mô tả dài (`pp-col-wrap-lg`: 165–280px, tự giới hạn 3 dòng `.pp-cell-clamp` kèm tooltip đầy đủ khi rê chuột và modal chi tiết khi bấm dòng).
     - Chế độ mật độ gọn `pp-tbl-dense` tự bật cho các bảng từ 8 cột hiển thị trở lên, giữ `min-width: 92px` cho các cột tên ngắn (`pp-col-short`) để không bị bóp 1 từ/dòng; tương thích cả chế độ bảng & thẻ mobile (`pp-mob-cards`).
3. **Nâng Web cache version `v186` → `v187`**:
   - Cập nhật `sw.js`, `index.html` (`?v=20261227-187`), `app.js` (`APP_WEB_VERSION = 187`), `fix-center.js`.

## Kiểm chứng đã chạy
- `jsc checkSyntax`: pass cả 4 file JS đã sửa (`app.js`, `i18n.js`, `fix-center.js`, `sw.js`).
- `py_compile mcnv_propoor_app/main.py mcnv_propoor_app/excel_export.py`: pass.
- Functional test `build_households_workbook` cho `needs_support` mặc định & tùy chỉnh: `EXCEL_NEEDS_OK`.
- `pytest mcnv_propoor_app/tests/`: `145 passed` (4 test legacy fixture dữ liệu cũ 53 hộ mẫu fail sẵn từ trước khi thay 45 hộ thực tế).
- Kiểm chứng trực quan trên Google Chrome Headless `1280×726` (kèm dữ liệu 199 ký tự giống VPS):
  - `Tổng quan Hộ cá thể` (`#attention-body`): `overflowPx: 0`, hiển thị chuẩn `Con giống; Một phần vật tư chuồng trại; Hướng dẫn kỹ thuật`.
  - `Danh sách Thành viên` (`#v-households`): cột *Hoạt động sinh kế* co gọn còn `165px` (hết hoàn toàn khoảng trắng phình rộng), các cột hiển thị cân đối.
  - `Thăm hộ & Tiến độ` (`#v-me`) & `Kế hoạch Hoạt động` (`#v-propoor_plan`): hiển thị rõ ràng, gọn cột, không bị bóp từ.

## Việc cần làm tiếp
- Chờ người dùng xác nhận chạy **C2** (`bash scripts/deploy_to_vps.sh`) để đẩy Web `v187` lên live `https://propoorqt.vn/` và đóng ticket `PP-0005` / `FC-0110` nếu cần.
- Chờ MCNV thống nhất với nhóm tư vấn (Trường Cao đẳng Y tế Quảng Trị) về Chương trình Sữa hạt (`mn_milk`).

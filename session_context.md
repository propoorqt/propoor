# Session Context — PRO-POOR MCNV Quảng Trị

- **Cập nhật gần nhất**: 2026-12-27 11:04 (+07) · **Máy thực hiện**: Mac mini M4
- **Phiên bản trong repo (chờ deploy C2)**: Web `v188` (`mcnv-shell-v188`, `APP_WEB_VERSION = 188`) · Live VPS hiện đang chạy Web `v187` / Android APK `v1.4.2` (`versionCode 142`)

## Nội dung vừa hoàn tất (C1 — đã lưu Git, chưa deploy C2)
1. **Fix `FC-0112` (`PP-0006`) — Biểu đồ "Số hộ & số hộ đã giám sát theo thôn" (`ch-village`)**:
   - **Nguyên nhân**: Biểu đồ nhận đủ 15 thôn (kể cả 9 thôn 0 hộ) và Chart.js bật mặc định `autoSkip: true`, dẫn đến tự động ẩn toàn bộ các thôn chỉ số lẻ (*Thôn Hướng Linh* 10 hộ, *Thôn Tà Rùng* 10 hộ, *Thôn Cuôi - Tri*) trong khi lại hiện *Thôn Phùng Lâm* và *Thôn Cợp* (0 hộ).
   - **Đã sửa** trong `mcnv_propoor_app/static/app.js`:
     - Loại bỏ `HP07` (*Thôn Phùng Lâm*) và `HP11` (*Thôn Cợp*) khỏi biểu đồ khi không có hộ (không xóa dữ liệu bảng `villages` / Danh sách Trưởng thôn).
     - Đảm bảo luôn hiển thị *Thôn Tà Rùng*, *Thôn Hướng Linh* và *Thôn Tri - Cuôi* (chuẩn hóa nhãn hiển thị từ `Cuôi - Tri` → `Thôn Tri - Cuôi`), lọc gọn các thôn 0 hộ ngoài nhóm mục tiêu, sắp xếp theo số hộ giảm dần, tắt `autoSkip: false` và cập nhật `onClick` bám đúng `vStats`.
2. **Fix `FC-0113` (`PP-0007`) — Thuật toán chia độ rộng cột thông minh theo tỷ lệ màn hình (`<colgroup>` + `ResizeObserver`)**:
   - **Nguyên nhân**: Ở màn hình rộng (`1920×911`), các cột `pp-col-wrap-md` bị khóa trần `max-width: 250px` còn cột `pp-col-short` (*Thôn*) không có `max-width`, khiến trình duyệt đổ toàn bộ ~900px khoảng dư vào cột *Thôn* trong khi *Nhu cầu hỗ trợ* bị ép 2 dòng.
   - **Đã sửa** trong `mcnv_propoor_app/static/app.js` và `mcnv_propoor_app/static/index.html`:
     - Tính toán `(minPx, idealPx, maxPx)` theo từng cột dựa trên độ dài thực (`p75Len`/`p90Len`/`maxLen`, badge, progress `.bar`, nút thao tác, ảnh/SĐT) và phân bổ tỷ lệ thông minh theo `wrap.clientWidth` thực tế qua `<colgroup class="pp-smart-cg">` + `table-layout: fixed` + `ResizeObserver` tự co giãn khi đổi tab/resize (tự tắt ở chế độ thẻ mobile `pp-mob-cards`).
     - Giữ nguyên khoảng giãn dòng thoáng dễ nhìn (`line-height: 1.4`) như góp ý.
3. **Nâng Web cache version `v187` → `v188`** (`sw.js`, `index.html`, `app.js`, `fix-center.js`).

## Kiểm chứng đã chạy
- `jsc checkSyntax`: pass 3/3 file JS (`app.js`, `fix-center.js`, `sw.js`).
- Kiểm chứng trực quan Chrome Headless tại đúng 2 độ phân giải thực tế của ticket:
  - **`1920×911` (`FC-0113`)**:
    - *Tổng quan Hộ cá thể (`#attention-body`)*: `overflowPx = 0`, cột *Thôn* gọn `212px`, cột *Nhu cầu hỗ trợ* `596px` hiển thị gọn **1 dòng duy nhất** thoáng đẹp.
    - *Danh sách Thành viên*: đủ cả 11 cột trong 1 màn hình (`overflowPx = 0`), *Ảnh & SĐT* `223px` không đè chữ, *Hoạt động sinh kế* `203px` (clamp 3 dòng cho ô 199 ký tự).
  - **`1280×720` (`FC-0112` & `FC-0113`)**:
    - Biểu đồ *Số hộ & số hộ đã giám sát theo thôn*: ẩn hoàn toàn *Phùng Lâm* & *Cợp*, hiển thị rõ đủ nhãn *Thôn Hướng Linh*, *Thôn Tà Rùng*, *Thôn Tri - Cuôi* (không bị `autoSkip`).
    - *Hộ cần theo dõi*: `overflowPx = 0`, cột *Tiến độ* `116px`, *Nhu cầu hỗ trợ* 2–3 dòng gọn rõ.

## Việc cần làm tiếp
- Chờ người dùng xác nhận chạy **C2** để triển khai Web `v188` (+ APK nếu cần) lên live `https://propoorqt.vn/`.
- Chờ MCNV thống nhất với nhóm tư vấn (Trường Cao đẳng Y tế Quảng Trị) về Chương trình Sữa hạt (`mn_milk`).

# Session Context — PRO-POOR MCNV Quảng Trị

- **Cập nhật gần nhất**: 2026-12-26 17:15 (+07) · **Máy thực hiện**: Mac mini M4
- **Phiên bản hiện tại**: Web `v186` (`mcnv-shell-v186`, `APP_WEB_VERSION = 186`) · Android APK `v1.4.0` (`versionCode 140`)

## Nội dung vừa hoàn tất (Web `v186`)
1. **Ẩn toàn bộ các khoản tiền tài trợ (MCNV hỗ trợ / ngân sách / dự toán / giải ngân) và vốn đối ứng trên giao diện App — KHÔNG xóa code, KHÔNG xóa dữ liệu DB/API**:
   - Thiết kế cơ chế bật/tắt tập trung bằng 1 cờ duy nhất `window.PROPOOR_SHOW_FUNDING = false` (kèm `window.ppShowFunding()`, `window.setPropoorShowFunding(show)`) trong `mcnv_propoor_app/static/app.js` và lớp CSS `body.pp-hide-funding .pp-funding-only` trong `mcnv_propoor_app/static/index.html`.
   - Khi sau này cần gọi ra lại, chỉ cần đổi `window.PROPOOR_SHOW_FUNDING = true` là toàn bộ tab, KPI, bảng, biểu mẫu và bản in hiển thị trở lại nguyên vẹn 100%.
   - Phạm vi đã ẩn đồng bộ trên toàn App:
     - **Điều hướng & Cổng 4 Chuyên đề**: Ẩn mục `Bảng Ngân sách` (`propoor_budget`) khỏi thanh điều hướng, sidebar, tab chuyên đề, thanh tìm kiếm, nút Trang chủ và chặn truy cập trực tiếp qua `canView("propoor_budget")`; ẩn số ngân sách trên 4 thẻ Trang chủ (căn giữa lại 1 cột chỉ số đối tượng).
     - **Tổng quan (Dashboard)**: Ẩn các thẻ KPI *Tiền MCNV hỗ trợ*, *Vốn đối ứng hộ*, *Tổng kinh phí đầu tư*, *Đã giải ngân*, *Tiền mặt TV đóng góp*, *Tổng vốn góp TV*.
     - **Danh sách Thành viên / Hộ & Bản đồ WebGIS**: Ẩn cột *Ngân sách*, *Đã giải ngân* trong bảng hộ, bảng thuộc tính bản đồ, popup điểm bản đồ (`app.js`, `map-pro.js`), và cột *Tiền mặt góp / %* thành viên THT.
     - **Hồ sơ chi tiết Hộ & Biểu mẫu thêm/sửa Hộ**: Ẩn 3 KPI tiền, bảng dự toán chi tiết từng đợt, các cột tiền trong bảng đợt hỗ trợ, mục *Gói hỗ trợ tài chính*, *Sổ Quỹ & Tài chính hộ*, các ô nhập số tiền/đối ứng trong form (vẫn giữ input trong DOM với giá trị gốc để khi sửa thông tin hộ không làm mất dữ liệu tiền trong DB) và ẩn mục tiền khi In Hồ sơ tổng hợp.
     - **Kế hoạch Hộ cá thể (`ho-plans.js`)**: Ẩn 3 KPI tiền, 3 cột *MCNV hỗ trợ / Đối ứng Hộ / Tổng đầu tư*, bảng *Dự toán Chi phí Đầu tư* trong chi tiết/biểu mẫu/bản in PDF.
     - **Chỉ số & Báo cáo Hợp nhất, Kế hoạch Hoạt động (`propoor-blocks.js`), Báo cáo theo Thôn (`app.js`), Sổ tay Vận hành THT (`operations-suite.js`)**: Ẩn các KPI/cột tiền MCNV, đối ứng, tổng kinh phí, dự toán/giải ngân, tab *Tài chính* THT, biểu đồ *Đầu tư Dự án vs Gia đình*, và chuyển thẻ Cổng THT sang hiển thị *Ngày công*.
     - **Kiểm tra dữ liệu (`safety-ui.js`) & Trợ lý AI (`ai/mcnv-ai.js`)**: Ẩn cảnh báo `over_budget` / `no_budget` và ẩn dòng ngân sách/định mức hỗ trợ trong câu trả lời AI.
2. **Nâng phiên bản bộ nhớ đệm Web lên `v186`** (`index.html`, `app.js`, `sw.js`, `fix-center.js`).

## Kiểm chứng đã chạy
- `jsc checkSyntax`: pass cả 9 file JS (`app.js`, `propoor-blocks.js`, `ho-plans.js`, `operations-suite.js`, `map-pro.js`, `safety-ui.js`, `sw.js`, `fix-center.js`, `ai/mcnv-ai.js`).
- `pytest mcnv_propoor_app/tests/test_security_rbac_phase2.py`: `14 passed`.
- Smoke test FastAPI TestClient: `APP_WEB_VERSION = 186`, `/api/app/version.json` trả `webVersion: 186`, `/` chứa `pp-hide-funding` và asset `20261226-186`.

## Nội dung hoàn tất trước đó (Web `v185` / APK `v1.4.0`)
- Tổ hợp tác (THT): giữ đúng 2 THT đang hoạt động (Hồ & Ka Tiêng), nhãn số lượng động.
- Nông trại (NT): xóa kế hoạch draft `ACT-2026-04`.
- Trường Mầm non (MN): thiết kế lại riêng Tab Tổng quan (`#dash-mn-overview`).

## Việc cần làm tiếp
- Chạy **C2** khi người dùng yêu cầu để đẩy Web `v186` lên máy chủ VPS (`propoorqt.vn`) và/hoặc build lại APK nếu cần.
- Chờ MCNV thống nhất với nhóm tư vấn (Trường Cao đẳng Y tế Quảng Trị) về Chương trình Sữa hạt (`mn_milk`).

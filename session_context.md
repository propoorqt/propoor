# Session Context — PRO-POOR MCNV Quảng Trị

- **Cập nhật gần nhất**: 2026-12-26 17:22 (+07) · **Máy thực hiện**: Mac mini M4
- **Phiên bản đang chạy live (`https://propoorqt.vn/`)**: Web `v186` (`mcnv-shell-v186`, `APP_WEB_VERSION = 186`) · Android APK `v1.4.1` (`versionCode 141`)

## Nội dung vừa hoàn tất & đã deploy C2 (`v186` / `v1.4.1`)
1. **Ẩn hoàn toàn các khoản tiền tài trợ (MCNV hỗ trợ / ngân sách / dự toán / giải ngân) và Vốn đối ứng / Vốn góp trên toàn bộ App — KHÔNG xóa code, KHÔNG xóa dữ liệu DB/API**:
   - Cơ chế bật/tắt tập trung bằng 1 cờ duy nhất `window.PROPOOR_SHOW_FUNDING = false` (kèm `ppShowFunding()`, `ppIsFundingIndicator()`, `ppSanitizeIndicatorCodes()`, `ppSanitizeFundingText()`, `setPropoorShowFunding()`) trong `mcnv_propoor_app/static/app.js` + lớp CSS `body.pp-hide-funding .pp-funding-only` trong `mcnv_propoor_app/static/index.html`.
   - Khi cần hiển thị lại sau này, chỉ cần đổi `window.PROPOOR_SHOW_FUNDING = true` là toàn bộ tab, KPI, bảng, chỉ số, biểu mẫu, lịch sử và bản in trở lại nguyên vẹn 100%.
   - Rà soát vòng 2 & bịt kín toàn bộ điểm hiển thị Vốn đối ứng còn sót:
     - **Phiếu kế hoạch (`forms.js`)**: Ẩn mục `V. NHU CẦU HỖ TRỢ VÀ KHẢ NĂNG ĐỐI ỨNG`, các bảng/cột/tổng tiền `mcnv`, `household`, `group`, `counterpart`, `contribution`, `support_request`; rút gọn tiêu đề mục & nội dung cam kết bỏ cụm "phần đối ứng" (giữ nguyên input trong DOM để lưu không mất dữ liệu).
     - **Chỉ số & Kế hoạch Hoạt động (`propoor-blocks.js`, `app.js`, `operations-suite.js`)**: Ẩn chỉ số `CS-C02` (*Kinh phí hỗ trợ dự án & Vốn đối ứng*) trong danh mục chỉ số, đánh giá hoạt động, biểu mẫu đo đạc và hồ sơ hộ; lọc sạch ghi chú `MCNV: ...đ | Đối ứng: ...đ` trong `ACT-2026-02/03/05` và dòng `• Tổng vốn góp ... + Dự kiến tài trợ ...` trong thẻ giới thiệu THT-01 lúc hiển thị (DB giữ nguyên).
     - **Vận hành THT & Kiểm tra Trưởng thôn (`operations-suite.js`)**: Ẩn 2 thẻ KPI *Vốn góp TV* / *Tồn quỹ TC*, ẩn dòng *Cam kết góp vốn* trong hồ sơ nhân sự THT, ẩn cột & checkbox *3. Hộ có đối ứng* trong Kiểm tra Trưởng thôn, đổi nhãn tab *Kế hoạch 3 năm & Giải ngân* → *Kế hoạch 3 năm*.
     - **Hồ sơ / Giám sát / Lịch sử / Phân quyền (`app.js`, `ho-plans.js`, `safety-ui.js`)**: Ẩn chip *Thiếu vốn đối ứng* trong form Thăm hộ, ẩn dòng `propoor_budget` trong ma trận phân quyền UI, ẩn trường tiền/đối ứng & `support_package` trong Lịch sử chỉnh sửa, bỏ chữ "Dự toán" ở tiêu đề modal/label kế hoạch hộ.
2. **Triển khai C2 đồng bộ lên GitHub & VPS `https://propoorqt.vn/`**:
   - Deploy Web `v186` qua `scripts/deploy_to_vps.sh` (snapshot DB `PRE_DEPLOY_BACKUP_OK`, `propoor.service active`, HTTP 200).
   - Build & ký Android Release APK `v1.4.1` (`versionCode 141`) bằng Gradle 8.9 (`propoor-release.jks`), upload `/opt/propoor/media_uploads/apk/propoor-latest.apk` (`1,529,249 bytes`, SHA-256 `7a6b8a39fc0df01b35d7b357e72cc35228d0f4f5c86f9b610ecf56432f5c6e6c`) và cập nhật `version.json`.

## Kiểm chứng đã chạy
- `jsc checkSyntax`: pass cả 10 file JS (`app.js`, `propoor-blocks.js`, `ho-plans.js`, `operations-suite.js`, `forms.js`, `map-pro.js`, `safety-ui.js`, `sw.js`, `fix-center.js`, `ai/mcnv-ai.js`).
- Functional test `ppSanitizeFundingText` / `ppSanitizeIndicatorCodes` / `ppIsFundingIndicator` trên chuỗi thực tế từ DB (`ACT-2026-02/03/05`, `THT-01`, `CS-C02`): `ALL_SANITIZE_TESTS_PASS`.
- `py_compile mcnv_propoor_app/main.py` & `pytest mcnv_propoor_app/tests/test_security_rbac_phase2.py`: `14 passed`.
- Gradle 8.9 `assembleRelease`: `BUILD SUCCESSFUL`.
- Live check `https://propoorqt.vn/`: `HTTP 200`, `pp-hide-funding` + `20261226-186` có mặt; `/api/app/version.json` trả `versionCode: 141, versionName: "1.4.1", webVersion: 186`; `/downloads/propoor-latest.apk` trả `HTTP/2 200` (`1,529,249 bytes`).

## Việc cần làm tiếp
- Chờ MCNV thống nhất với nhóm tư vấn (Trường Cao đẳng Y tế Quảng Trị) về Chương trình Sữa hạt (`mn_milk`).
- Khi MCNV yêu cầu hiển thị lại kinh phí tài trợ / vốn đối ứng, chỉ cần đổi `window.PROPOOR_SHOW_FUNDING = true` trong `mcnv_propoor_app/static/app.js` và deploy lại.

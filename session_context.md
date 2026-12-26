# Session Context — PRO-POOR MCNV Quảng Trị

- **Cập nhật gần nhất**: 2026-12-26 07:47 (+07) · **Máy thực hiện**: Mac mini M4
- **Phiên bản hiện tại**: Web `v184` (`mcnv-shell-v184`, `APP_WEB_VERSION = 184`) · Android APK `v1.3.9` (`versionCode 139`)

## Nội dung vừa hoàn tất
1. **Đổi Fix Center sang biểu tượng bóng đèn tối giản (Website + Webapp + APK)**:
   - `mcnv_propoor_app/static/index.html`: Thay nút `🛠️ Fix Center` trên thanh công cụ bằng nút tròn biểu tượng bóng đèn SVG (`#btn-fix-center`, `.pp-bulb-btn`), gọn trên cả desktop và mobile; nâng cache query `?v=20261226-184`.
   - `mcnv_propoor_app/static/app.js` & `mcnv_propoor_app/static/i18n.js`: Đổi nhãn trong menu Cài đặt (Desktop + Mobile Settings modal) sang `💡 Góp ý & Báo lỗi` / `Feedback & Report`, hỗ trợ `data-i18n-title`, nâng `APP_WEB_VERSION = 184`.
   - `mcnv_propoor_app/static/sw.js`: Nâng `CACHE = "mcnv-shell-v184"`.
2. **Tối giản hóa hộp thoại góp ý tham khảo LVTField (`mcnv_propoor_app/static/fix-center.js`)**:
   - Bỏ các trường kỹ thuật gây rối (dropdown 19 phân hệ, ô liên hệ, danh sách lỗi JS, khung xem trước JSON đen, đoạn mô tả dài).
   - Giữ bố cục tối giản: 2 nút chuyển `💡 Góp ý` / `🐞 Báo lỗi`, ô nhập nội dung, tùy chọn `⚡ Gửi yêu cầu & sửa ngay` chỉ hiện cho chủ dự án `locvutrung`.
   - Hỗ trợ đính kèm ảnh đầy đủ: tự động chụp màn hình hiện tại (1-tick giống LVTField trên Android APK), nút `📸 Chụp màn hình` (`ProPoorNative` trên APK / `getDisplayMedia` trên Website / fallback canvas & thư viện ảnh trên Mobile Webapp), dán ảnh trực tiếp `Ctrl+V` trên Website, và nút `🖼️ Tải ảnh lên` (nén tự động `<= 1280px` JPEG để không vượt giới hạn 1.6MB backend).
   - Tự động gắn ngầm ngữ cảnh (phân hệ đang mở, tài khoản/liên hệ, thiết bị, phiên bản) và giữ nguyên 100% luồng gửi `/api/fix-center/report` và luồng cập nhật phần mềm.
3. **Nâng cấp Android APK (`android_app`)**:
   - `android_app/app/src/main/java/vn/mcnv/propoor/MainActivity.java`: Bổ sung `ProPoorNative.captureScreen()` (`@JavascriptInterface`, chỉ cho phép trên origin `https://propoorqt.vn`) chụp ảnh thực WebView ngay khi bấm bóng đèn; bỏ chữ "Fix Center" trong hộp thoại crash; giữ nguyên luồng cập nhật APK (`checkForApkUpdate`, `downloadAndInstallApk`).
   - `android_app/app/build.gradle`: Nâng `versionCode 139`, `versionName "1.3.9"`.

## Kiểm chứng đã chạy
- `jsc` checkSyntax: pass cả 4 file (`fix-center.js`, `app.js`, `i18n.js`, `sw.js`).
- `py_compile mcnv_propoor_app/main.py` & `pytest tests/test_security_rbac_phase2.py`: `14 passed`.
- Gradle 8.9 `compileReleaseJavaWithJavac`: `BUILD SUCCESSFUL`.

## Việc cần làm tiếp (khi người dùng xác nhận)
- Deploy Web lên VPS `https://propoorqt.vn/` (`bash scripts/deploy_to_vps.sh "..."`).
- Build release APK `v1.3.9` (`assembleRelease`) và phát hành lên `/opt/propoor/media_uploads/apk/` + cập nhật `version.json` trên VPS nếu cần đẩy bản APK mới.

# PRO-POOR MCNV Quảng Trị — Ngữ cảnh Dự án (Win ↔ Mac)

## 1. Hạ tầng & Đường dẫn
- **Website chính thức**: `https://propoorqt.vn/` *(tuyệt đối KHÔNG làm việc với tên miền cũ `propoor.lvtcenter.it.com`)*
- **GitHub Repo**: `propoorqt/propoor` (nhánh `main`)
- **VPS Production**: `103.161.172.29` (user `root`), thư mục `/opt/propoor`, service `propoor.service`
- **Database & Media sống**: `/opt/propoor/mcnv_propoor.db` và `/opt/propoor/media_uploads/` *(KHÔNG commit lên GitHub, chỉ snapshot trên VPS và sao lưu định kỳ)*

## 2. Quy tắc làm việc 2 máy (Windows ↔ Mac mini M4)
1. **Khi bắt đầu phiên làm việc ở bất kỳ máy nào**:
   - Chạy `git pull --rebase origin main` trước khi sửa code.
   - Xem `git log -n 10 --oneline` để biết phiên bản `sw.js` / `index.html` mới nhất (hiện tại `v156`).
2. **Khi kết thúc phiên để chuyển máy**:
   - Gõ `C1` để lưu `session_context.md`, commit và push lên GitHub.
3. **Khi Deploy lên VPS**:
   - **Trên Windows**: `powershell -ExecutionPolicy Bypass -File scripts\deploy_to_vps.ps1 -Message "..."`
   - **Trên macOS / Linux**: `bash scripts/deploy_to_vps.sh "..."`
   - Luôn kiểm tra cú pháp (`py_compile`, `node --check`) và tăng phiên bản cache (`sw.js` + `?v=...` trong `index.html`) khi sửa giao diện.

## 3. Phân quyền cốt lõi
- **Super Admin (quản lý tài khoản & phân quyền)**: `locvutrung`, `nguyenthanhtung`
- **Lãnh đạo / Cán bộ MCNV Chỉ xem toàn bộ (tuyệt đối không Thêm/Sửa/Xóa/Cập nhật)**: `phamdung` (`director`), `lanphuong` (`mcnv_observer`)
- **Mọi chỉnh sửa thông tin tài khoản, giáo viên, hộ gia đình**: ghi chi tiết trước → sau vào `audit_logs`.
- **Tổ Điều phối (`propoor_coord`)**: ẩn thông tin CCCD và tài khoản ngân hàng trên UI với mọi tài khoản (vẫn giữ nguyên dữ liệu ở backend).

## 4. Build & Deploy Android APK (`android_app`) trên Mac mini M4
- Tệp keystore `android_app/app/propoor-release.jks` và `android_app/local.properties` nằm trong `.gitignore` nên **không có trên GitHub**.
- Khi chuyển sang **Mac mini M4**, bắt buộc copy thủ công đúng tệp **`propoor-release.jks`** từ máy Windows (qua AirDrop/OneDrive/SCP) vào `~/Webapp/SinhKe_MCNV/android_app/app/propoor-release.jks` (tuyệt đối không tạo keystore mới, nếu không Android trên máy người dùng sẽ từ chối cập nhật đè bản APK cũ).
- Tạo `~/Webapp/SinhKe_MCNV/android_app/local.properties` trên Mac trỏ tới Android SDK của macOS: `sdk.dir=/Users/<ten-user-mac>/Library/Android/sdk`.

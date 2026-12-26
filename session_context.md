# Session Context — PRO-POOR MCNV Quảng Trị

- **Cập nhật gần nhất**: 2026-12-26 09:33 (+07) · **Máy thực hiện**: Mac mini M4
- **Phiên bản hiện tại**: Web `v185` (`mcnv-shell-v185`, `APP_WEB_VERSION = 185`) · Android APK `v1.4.0` (`versionCode 140`)

## Nội dung vừa hoàn tất
1. **Tổ hợp tác (THT) — Chỉ giữ 2 THT đang hoạt động (Hồ & Ka Tiêng)**:
   - Xóa 3 THT chưa thành lập/vận hành (`THT-03` Tổ sản xuất măng, `THT-04` Phân bón từ cà phê, `THT-05` Du lịch cộng đồng) khỏi DB (live VPS + local) và `DEFAULT_THT_TEAMS` trong `mcnv_propoor_app/routes_operations.py`.
   - Đổi các nhãn giao diện đang ghi cứng `"5 Tổ hợp tác"` / `"5 Tổ HT"` trong `mcnv_propoor_app/static/propoor-blocks.js` và `mcnv_propoor_app/static/operations-suite.js` sang số lượng động theo dữ liệu thực tế (hiện tự hiển thị `2 Tổ hợp tác`, sẵn sàng tự cập nhật khi bổ sung THT mới sau này).
2. **Mô hình Nông trại (NT) — Xóa kế hoạch draft chưa được phê duyệt**:
   - Xóa `ACT-2026-04`, 2 dòng ngân sách gắn kèm (`39.546.000đ` MCNV + `73.995.000đ` đối ứng) và bản ghi đánh giá `activity_evaluations` khỏi DB (live VPS + local).
   - Bỏ seed tự động của `ACT-2026-04` trong `mcnv_propoor_app/propoor_seed.py` để không bị tự tạo lại sau restart; giữ nguyên cấu trúc chuyên đề `NT`, bộ chỉ số `CS-NT01..05` và mẫu `farm_plan` (HKD_3c).
3. **Trường Mầm non (MN) — Thiết kế lại riêng Tab Tổng quan (`#v-dashboard` khi `activeBlock === 'MN'`)**:
   - `mcnv_propoor_app/static/index.html`, `mcnv_propoor_app/static/app.js`, `mcnv_propoor_app/static/mn-kindergarten.js`: Tách biệt hoàn toàn Tab Tổng quan của Trường MN khỏi giao diện Hộ cá thể (`#dash-mn-overview`, ẩn 3 biểu đồ hộ & bảng "Hộ cần theo dõi" khi ở khối MN).
   - Bổ sung thanh chuyển phạm vi nhanh (*Tất cả 2 Trường* / *MN Hướng Phùng* / *MN Hướng Lập*), 5 thẻ KPI chuyên biệt cho Trường MN, Bảng tổng hợp 2 Trường & Danh sách Điểm trường/Giáo viên, 2 biểu đồ riêng cho MN (`ch-mn-sites`, `ch-mn-activity`), Khối Kế hoạch `ACT-2026-06` + Bộ chỉ số `CS-MN01..05`, và Khối An toàn thực phẩm / Lưu ý chương trình Sữa hạt.
   - Giữ nguyên 100% phân hệ Sữa hạt (`mn_milk`, Mẫu 01/02) chờ MCNV thống nhất phương án mới với nhóm tư vấn (Trường Cao đẳng Y tế Quảng Trị).
4. **Nâng phiên bản đồng bộ Website + Webapp + Android APK**:
   - Web `v185` (`index.html`, `app.js`, `sw.js`, `fix-center.js`, `main.py`).
   - Android APK `v1.4.0` (`versionCode 140`, `android_app/app/build.gradle`), build ký phát hành chính chủ (`propoor-release.jks`).

## Kiểm chứng đã chạy
- `jsc checkSyntax`: pass cả 6 file JS (`mn-kindergarten.js`, `app.js`, `propoor-blocks.js`, `operations-suite.js`, `sw.js`, `fix-center.js`).
- `py_compile`: pass (`main.py`, `routes_operations.py`, `propoor_seed.py`).
- `pytest tests/test_security_rbac_phase2.py`: `14 passed`; smoke test FastAPI TestClient xác nhận `THT=2` (`THT-01`, `THT-02`), `NT=0` (`budget_vnd=0`), `MN=2 schools`.
- Gradle 8.9 `assembleRelease`: `BUILD SUCCESSFUL` (`app-release.apk`, `1,529,253 bytes`, SHA-256 `b1fac92e6f6a06cb5beaa64fdcc64d89f36da4bebc9608decbfbf6e444b15264`).

## Việc cần làm tiếp
- Chờ MCNV thống nhất với nhóm tư vấn (Trường Cao đẳng Y tế Quảng Trị) về nội dung & phương thức nhập liệu Chương trình Sữa hạt để điều chỉnh tiếp phân hệ `mn_milk`.
- Khi thành lập THT mới hoặc phê duyệt kế hoạch Nông trại chính thức, phối hợp bổ sung trực tiếp trên hệ thống.

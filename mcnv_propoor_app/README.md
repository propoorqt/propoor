# MCNV PRO-POOR M&E — Hướng dẫn cài đặt, vận hành và an toàn dữ liệu

Ứng dụng quản lý hộ hưởng lợi, bản đồ, hỗ trợ sinh kế, phiếu kế hoạch và giám sát, đánh giá (M&E) của Dự án PRO-POOR tại xã Hướng Phùng và Hướng Lập.

## 1. Cài đặt và khởi động

Cần Python 3.11 trở lên (đã kiểm thử với 3.14).

```bash
pip install -r requirements.txt
```

Khởi động: bấm đúp `start.bat`, hoặc chạy:

```bash
python -m uvicorn main:app --host 127.0.0.1 --port 8000
```

Mở trình duyệt tại `http://localhost:8000/login`.

- Lệnh trên chỉ cho phép truy cập từ chính máy đó. Muốn điện thoại hoặc máy khác dùng, phải chạy với `--host 0.0.0.0` **sau máy chủ HTTPS** (ví dụ Caddy hoặc Nginx). Không có HTTPS thì điện thoại không lấy được GPS và không làm việc ngoại tuyến được.
- Chỉ chạy **một tiến trình** (không dùng `--workers`): phiên đăng nhập và việc cấp mã hộ được giữ trong bộ nhớ. Khởi động lại máy chủ thì mọi người phải đăng nhập lại; dữ liệu đang chờ đồng bộ trên điện thoại không bị mất.
- Thư viện bản đồ và biểu đồ nằm sẵn trong `static/vendor/`. Chỉ ảnh nền bản đồ tải từ Internet.

| Biến môi trường | Ý nghĩa | Mặc định |
| --- | --- | --- |
| `DATABASE_URL` | Cơ sở dữ liệu | `mcnv_propoor.db` trong thư mục dữ liệu |
| `MEDIA_DIR` | Nơi lưu ảnh và ghi âm | `media_uploads/` trong thư mục dữ liệu |
| `MCNV_BACKUP_DIR` | Nơi lưu bản sao lưu tự động | `backups/` cạnh cơ sở dữ liệu — **nên đặt sang ổ khác** |
| `MCNV_FIELD_DATA` | Tệp danh sách 53 hộ thực địa | `private_data/field_households.json` |
| `MCNV_AUTO_BACKUP` | `0` để tắt sao lưu tự động | bật |
| `MCNV_DEMO` | `1` để hiện nút tài khoản dùng thử trên trang đăng nhập | tắt |
| `MCNV_ALLOW_DEFAULT_PASSWORD` | `1` để cho dùng mật khẩu mặc định (chỉ để trình diễn) | tắt |
| `MCNV_AI_PROXY_ORIGIN` | Địa chỉ proxy AI được phép kết nối, ví dụ `https://ai.example.org` | không có |
| `MCNV_API_DOCS` | `1` để mở trang tài liệu API `/docs` | tắt |

## 2. Lần đầu dùng với dữ liệu thật

1. **Đổi mật khẩu.** Mọi tài khoản còn mật khẩu mặc định `mcnv2026` sẽ bị buộc đổi ngay khi đăng nhập (tối thiểu 8 ký tự, không trùng tên đăng nhập). Mật khẩu do quản trị viên đặt cho người khác là mật khẩu tạm, người dùng phải đổi ở lần đăng nhập đầu.
2. **Chuyển dữ liệu ra khỏi OneDrive** (tắt ứng dụng trước):
   ```bash
   python tools/move_data.py "D:\MCNV_Data"
   ```
   Công cụ chép và kiểm tra cơ sở dữ liệu, ảnh, bản sao lưu sang thư mục mới, ghi đường dẫn vào `data_location.txt`, và **không xóa** bản gốc. Nếu ổ mới bị rút ra, ứng dụng sẽ dừng thay vì tạo một cơ sở dữ liệu trống.
3. **Tài khoản riêng cho từng người:** ⚙ → Người dùng & Phân quyền. Khóa các tài khoản dùng thử không dùng tới.
4. **Lưu trữ 12 hộ mẫu** (mã có dạng `H-HPHS-002`, `N-HPHS-001`...) nếu không dùng: mở hồ sơ → **Lưu trữ hộ**. Mục **Kiểm tra dữ liệu** liệt kê chúng ở "Trùng tên chủ hộ trong thôn".
5. **Gỡ dữ liệu cá nhân khỏi git.** Cơ sở dữ liệu `mcnv_propoor.db` đã được git theo dõi từ trước; tệp `.gitignore` mới không tự gỡ nó. Khi đã chuyển dữ liệu (bước 2), chạy một lần: `git rm --cached mcnv_propoor.db`, rồi commit. Các phiên bản cũ vẫn nằm trong lịch sử git: đừng đẩy kho mã này lên máy chủ công khai.

| Vai trò | Quyền |
| --- | --- |
| Quản trị viên | Toàn bộ: tài khoản, nhật ký, sao lưu, lưu trữ và khôi phục, duyệt phiếu |
| Quản lý dự án | Xem, thêm, sửa, xuất dữ liệu, duyệt phiếu |
| Cán bộ hiện trường | Xem, thêm, sửa trong xã được phân công; dùng ngoại tuyến |
| Cán bộ xã | Xem, sửa, xác minh trong xã được phân công |
| Chuyên gia đánh giá | Chỉ xem số liệu tổng hợp |

## 3. Nhập liệu tại hiện trường

1. **Hồ sơ hộ → + Thêm hộ.** Đứng tại nhà hộ thì bấm **Dùng GPS**; chưa đo được thì để trống tọa độ. "Ngân sách được duyệt" là số tiền dự án phê duyệt; để 0 nếu chưa có.
2. Mở hồ sơ hộ → **+ Thêm gói hỗ trợ** cho mỗi lần cấp tiền hoặc hiện vật. Số "Đã cấp" trên bảng điều khiển là tổng các gói, tách riêng với ngân sách.
3. **+ Ghi nhận đợt giám sát** (tối đa 4 đợt). Sửa lại một đợt cũ thì bản trước vẫn được giữ trong lịch sử.
4. **+ Tải ảnh/ghi âm** và gắn với đợt giám sát. Ảnh lớn được thu nhỏ còn tối đa 2000 px trước khi tải lên.
5. Xác minh xong hồ sơ và vị trí thì tích **Đã xác minh**.

**Phiếu kế hoạch** (Dữ liệu hiện trường → Phiếu kế hoạch, hoặc trong hồ sơ hộ): Kế hoạch phát triển sản xuất hộ gia đình, Kế hoạch phát triển nông trại (HKD_3c), Kế hoạch sản xuất – kinh doanh của Tổ hợp tác.

- Phiếu lưu nháp được dù chưa đủ; **Gửi duyệt** chỉ được khi đủ các mục có dấu \*. Các ô Thành tiền và tổng cộng do máy tính, không gõ tay được.
- Quản trị viên hoặc Quản lý dự án **Phê duyệt** hoặc **Trả lại** (kèm lý do). Phiếu đã gửi hoặc đã duyệt bị khóa; muốn sửa phiếu đã duyệt thì người duyệt trả lại.
- **Tải Word** để in và ký; **Xuất Excel các phiếu** để tổng hợp (mọi số tổng là công thức).

## 4. Làm việc ngoại tuyến

1. Khi có mạng: Dữ liệu hiện trường → **Ngoại tuyến & Đồng bộ** → nhập mật khẩu → **Cho phép dùng ngoại tuyến**. Chỉ bật trên điện thoại được giao riêng và có khóa màn hình.
2. Khi mất mạng, ứng dụng tự chuyển sang dữ liệu trên máy (hỏi mật khẩu để mở khóa). Xem, thêm hộ, sửa hồ sơ, ghi đợt giám sát, thêm gói hỗ trợ, chụp ảnh, lập và sửa phiếu đều làm được. Dải màu vàng trên đầu trang cho biết số mục chờ đồng bộ.
3. Có mạng trở lại, các mục tự gửi lên. Mỗi mục chỉ được lưu **một lần** dù mạng chập chờn phải gửi lại.
4. Nếu người khác đã sửa cùng hồ sơ trong lúc đó, mục bị giữ lại ở trạng thái **Xung đột**: bấm **So sánh & ghi đè** để xem hai bản và chọn, hoặc **Bỏ bản của tôi**. Không có gì bị ghi đè mà không hỏi.

An toàn dữ liệu trên thiết bị: mọi dữ liệu được mã hóa AES-256 bằng khóa chỉ mở được bằng mật khẩu người dùng. Đăng xuất sẽ xóa bản sao để đọc; các mục chưa gửi vẫn được giữ (mã hóa) đến lần đăng nhập sau. Bản sao để đọc tự xóa nếu thiết bị không được làm mới trong 30 ngày. Muốn xóa hẳn: **Xóa dữ liệu ngoại tuyến khỏi thiết bị**.

Giới hạn: ảnh nền bản đồ không có khi mất mạng; nếu quản trị viên đặt lại mật khẩu của bạn, dùng mật khẩu cũ để mở khóa dữ liệu trên máy.

## 5. Không mất dữ liệu

- **Không có thao tác xóa vĩnh viễn.** Hộ nhập nhầm thì **Lưu trữ** (quản trị viên, phải ghi lý do), có thể khôi phục. Ảnh và đối tượng bản đồ bị xóa vẫn còn tệp và khôi phục được trong **Lịch sử thay đổi**.
- **Mọi lần sửa đều giữ bản trước** (hồ sơ hộ, đợt giám sát, gói hỗ trợ, phiếu). Quản trị viên khôi phục được bất kỳ trạng thái nào; việc khôi phục cũng được lưu lại.
- **Hai người sửa cùng lúc:** người lưu sau thấy cả hai bản và tự quyết định.
- **Kiểm tra dữ liệu** liệt kê các hộ cần xem lại (tên phụ nữ có vẻ là tên nam, có vẻ phụ nữ làm chủ hộ nhưng chưa đánh dấu, trùng tên, đã cấp vượt ngân sách, quá hạn giám sát, chưa có tọa độ, chưa xác minh). Ứng dụng không tự sửa.

## 6. Sao lưu

- **Tự động:** mỗi ngày một bản, kèm bản sao toàn bộ ảnh mới. Trước mỗi lần nâng cấp cấu trúc cơ sở dữ liệu, ứng dụng tạo thêm một bản; nếu bản đó lỗi, ứng dụng không khởi động. Mọi bản sao lưu đều được kiểm tra toàn vẹn trước khi giữ lại. Giữ: mọi bản trong 14 ngày, sau đó mỗi tháng một bản trong một năm.
- **Thủ công:** ⚙ → An toàn dữ liệu → **Sao lưu ngay**, hoặc **Tải bản sao lưu đầy đủ (.zip)** để cất sang nơi khác.
- Màn hình **An toàn dữ liệu** cảnh báo khi: chưa có bản sao lưu trong 48 giờ, bản sao lưu cùng ổ với dữ liệu, dữ liệu nằm trong thư mục đồng bộ đám mây, còn tài khoản dùng mật khẩu mặc định, đang ở chế độ dùng thử, hoặc truy cập qua mạng không có HTTPS.
- Lưu ít nhất hai nơi, trong đó có một nơi ngoài máy chủ. Tệp sao lưu chứa thông tin cá nhân: chỉ người được ủy quyền được giữ. MCNV cần chỉ định người chịu trách nhiệm kiểm tra màn hình này hằng tuần.

## 7. Khôi phục

Tắt ứng dụng, rồi:

```bash
python tools/restore.py backups\mcnv_20261127-081630_auto.db
python tools/restore.py MCNV_PROPOOR_backup_2026-11-27.zip
```

Công cụ kiểm tra bản sao lưu trước, hiện số dòng của bản cũ và bản mới, hỏi xác nhận, **đổi tên** cơ sở dữ liệu đang dùng (không xóa) và chép bổ sung ảnh còn thiếu. Khởi động lại, đăng nhập và đối chiếu số hộ trên bảng điều khiển.

## 8. Cập nhật phiên bản và kiểm thử

Khi khởi động, ứng dụng tự sao lưu rồi tự thêm bảng, cột mới vào cơ sở dữ liệu; không xóa dữ liệu cũ.

```bash
python -m unittest discover -s tests
```

Test chạy trên cơ sở dữ liệu tạm và dữ liệu hộ giả, không đụng dữ liệu thật.

## 9. Giới hạn hiện tại

- Phiên đăng nhập mất khi khởi động lại máy chủ (dữ liệu không mất).
- Chưa có lịch sao lưu ra ngoài máy chủ: việc chép bản sao lưu sang nơi thứ hai do người phụ trách làm.
- Ảnh đã đóng dấu trước ngày 27/11/2026 mang giờ quốc tế (chậm 7 giờ).

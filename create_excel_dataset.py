# -*- coding: utf-8 -*-
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

# Create workbook
wb = openpyxl.Workbook()
wb.properties.creator = "Lộc Vũ Trung"

# Styles definition
FONT_FAMILY = "Arial"
font_title = Font(name=FONT_FAMILY, size=15, bold=True, color="1B5E20")
font_subtitle = Font(name=FONT_FAMILY, size=10, italic=True, color="555555")
font_section = Font(name=FONT_FAMILY, size=12, bold=True, color="1B5E20")
font_header = Font(name=FONT_FAMILY, size=10, bold=True, color="FFFFFF")
font_sub_header = Font(name=FONT_FAMILY, size=10, bold=True, color="1B5E20")
font_bold = Font(name=FONT_FAMILY, size=10, bold=True, color="212121")
font_regular = Font(name=FONT_FAMILY, size=10, color="212121")
font_italic = Font(name=FONT_FAMILY, size=9, italic=True, color="666666")
font_id = Font(name="Consolas", size=10, bold=True, color="0D47A1")

fill_header = PatternFill(start_color="1B5E20", end_color="1B5E20", fill_type="solid")
fill_sub_header = PatternFill(start_color="E8F5E9", end_color="E8F5E9", fill_type="solid")
fill_zebra = PatternFill(start_color="F9FBF9", end_color="F9FBF9", fill_type="solid")
fill_total = PatternFill(start_color="C8E6C9", end_color="C8E6C9", fill_type="solid")
fill_kpi_card = PatternFill(start_color="F1F8E9", end_color="F1F8E9", fill_type="solid")

thin_gray = Side(style="thin", color="D0D7DE")
border_cell = Border(left=thin_gray, right=thin_gray, top=thin_gray, bottom=thin_gray)
border_header = Border(left=thin_gray, right=thin_gray, top=thin_gray, bottom=Side(style="medium", color="1B5E20"))
border_total = Border(top=Side(style="thin", color="1B5E20"), bottom=Side(style="double", color="1B5E20"), left=thin_gray, right=thin_gray)

align_center = Alignment(horizontal="center", vertical="center", wrap_text=True)
align_left = Alignment(horizontal="left", vertical="center", wrap_text=True)
align_right = Alignment(horizontal="right", vertical="center")
align_header = Alignment(horizontal="center", vertical="center", wrap_text=True)

# -------------------------------------------------------------
# RAW DATA EXTRACTED & CLEANED (53 RECORDS)
# -------------------------------------------------------------
raw_records = [
    # Xã Hướng Phùng (41 records)
    (1, "N", "HP", "HS", "Hướng Sơn", "Hồ Văn La Ham", "Hồ Thị Vi", None, "Vân Kiều", "Hộ có NKT", "Trồng cà phê", "San tạo đất trồng cà phê (0,5 - 1 ha)", 15000000, "Tự ươm giống cà phê, đất đai, tự trồng", 1, "Đang chuẩn bị đất", "Hộ có người khuyết tật. Cần san ủi sớm để kịp vụ xuống giống cà phê."),
    (2, "N", "HP", "HS", "Hướng Sơn", "Hồ Văn Poong", "Hồ Thị Bin", 26, "Vân Kiều", "Hộ cận nghèo", "Mô hình kết hợp", "Ca máy xúc đất trồng cà phê + Nuôi heo giống + Rau", 15000000, "Đất đai, chuồng trại, công lao động", 1, "Đang chuẩn bị", "Nhà ở mặt đường Raly rào, có ý chí, muốn phát triển nông trại tổng hợp, cần máy băm chuối."),
    (3, "H", "HP", "HS", "Hướng Sơn", "Hồ Văn Mỳ", "Hồ Thị Doan", 28, "Vân Kiều", "Hộ nghèo", "Mô hình kết hợp", "Giống tràm và nuôi dê sinh sản", 8000000, "Chuồng trại có sẵn, đất trồng tràm", 1, "Đang nuôi 02 dê cái", "Nhà đã có 02 dê cái tại chuồng, hỗ trợ dê đực giống để lai tạo."),
    (4, "H", "HP", "HS", "Hướng Sơn", "Hồ Ka Păn", "Hồ Thị Xuân", 45, "Vân Kiều", "Hộ đông con", "Trồng cà phê", "Giống cà phê mít (300 cây) + phân bón", 7000000, "Đất rẫy, công trồng và rào bảo vệ", 1, "Đang chuẩn bị", "Nhà 7 con, sinh kế cà phê + keo. Cần rào chắn tránh dê hàng xóm phá."),
    (5, "H", "HP", "HL", "Hướng Linh", "Hồ Văn Minh", "Hồ Thị Thênh", 32, "Vân Kiều", "Hộ có bệnh hiểm nghèo", "Mô hình kết hợp", "Nuôi ngan + keo giống", 7000000, "Công trồng keo, khu chăn thả", 0, "Chưa cấp giống", "Chồng bị tiểu đường nặng, 2 con nhỏ, vợ rất chịu khó chăm chỉ."),
    (6, "H", "HP", "HM", "Hồ Mới", "Hồ Văn Dinh", "Hồ Thị Thảo", 25, "Vân Kiều", "Hộ nghèo", "Mô hình kết hợp", "Trồng tràm + Nuôi heo hoặc vịt", 7500000, "Đất trồng tràm, chuồng nuôi", 0, "Khảo sát hoàn thành", "Hộ trẻ tuổi, có nhu cầu cải thiện kinh tế nhanh."),
    (7, "H", "HP", "CV", "Chênh Vênh", "Hồ Văn Long", "", 35, "Vân Kiều", "Hộ nghèo", "Vườn rau", "Vườn rau dinh dưỡng & thương phẩm", 5000000, "Đất vườn, nguồn nước tưới", 0, "Khảo sát hoàn thành", "Cần bổ sung thông tin phụ nữ hưởng lợi trong đợt giám sát tới."),
    (8, "H", "HP", "DC", "Doa Cũ", "Hồ Thị Tâm", "Hồ Thị Tâm", 32, "Vân Kiều", "Hộ mẹ đơn thân", "Kinh doanh nhỏ", "Cửa hàng tạp hóa nhỏ tại thôn", 8000000, "Mặt bằng nhà, vốn lưu động đối ứng", 1, "Đang kinh doanh", "Mẹ đơn thân tự chủ, cửa hàng phục vụ bà con trong thôn Doa Cũ."),
    (9, "T", "HP", "HS", "Hướng Sơn", "Hồ Văn Ka Rai", "Hồ Thị Khái", 34, "Vân Kiều", "Hộ khó khăn", "Mô hình kết hợp", "Nuôi bò cỏ và cá (Liên kết nhóm)", 10000000, "Ao hồ, bãi chăn thả", 1, "Đang chuẩn bị ao", "Liên kết nhóm hộ cùng đào ao tận dụng nguồn nước tự nhiên."),
    (10, "N", "HP", "HL", "Hướng Linh", "Hồ Văn Át", "Hồ Thị Thức", 30, "Vân Kiều", "Hộ cận nghèo", "Nuôi lợn", "Nuôi lợn quy mô cung cấp giống tại chỗ (Trang trại)", 15000000, "Chuồng trại kiên cố, đất đai", 1, "Đang xây chuồng", "Hộ có năng lực kỹ thuật tốt, phát triển thành trại lợn giống cho cả xã."),
    (11, "H", "HP", "HL", "Hướng Linh", "Hồ Văn Chan", "Hồ Thị Mơn", 31, "Vân Kiều", "Hộ nghèo", "Mô hình kết hợp", "Nuôi heo (3 con) + Cá giống (trắm, chép)", 8000000, "Ao cá có sẵn, chuồng heo", 1, "Đang nuôi cá", "Ao cá đang phát triển tốt, cần tiêm phòng đàn heo."),
    (12, "H", "HP", "HM", "Hồ Mới", "Hồ Văn Lợi", "Hồ Thị Mai", 28, "Vân Kiều", "Hộ trẻ nghèo", "Mô hình kết hợp", "Máy xay xát nhỏ / Nuôi heo / Nuôi ngan", 8500000, "Nhà xưởng nhỏ, nguồn điện", 0, "Chờ duyệt vốn", "Ý tưởng dịch vụ xay xát kết hợp tận dụng cám nuôi heo rất khả thi."),
    (13, "H", "HP", "HS", "Hướng Sơn", "Hồ Văn Công (Coong)", "Hồ Thị Lam", 38, "Vân Kiều", "Hộ khó khăn", "Nuôi bò", "Nuôi bò cỏ sinh sản", 10000000, "Chuồng trại, bãi chăn thả", 1, "Đang làm chuồng", "Cần trồng thêm cỏ voi VA06 để đảm bảo thức ăn mùa mưa."),
    (14, "H", "HP", "HM", "Hồ Mới", "Hồ Thị Hom", "Hồ Thị Hom", 23, "Vân Kiều", "Hộ phụ nữ làm chủ", "Nuôi lợn", "Nuôi lợn thịt thương phẩm (3 con)", 6500000, "Chuồng trại tạm, công chăm sóc", 0, "Chuẩn bị", "Phụ nữ trẻ chịu khó, cần tập huấn ủ thức ăn chua từ chuối và ngô."),
    (15, "H", "HP", "HM", "Hồ Mới", "Hồ Thị Quyết", "Hồ Thị Quyết", 25, "Vân Kiều", "Hộ phụ nữ làm chủ", "Nuôi lợn", "Nuôi lợn thịt thương phẩm (3 con)", 6500000, "Chuồng trại", 0, "Chuẩn bị", "Liên kết nuôi cùng hộ Hồ Thị Hom để chia sẻ công lấy thức ăn."),
    (16, "H", "HP", "HM", "Hồ Mới", "Hồ Văn Bình", "Hồ Thị Nhật", 26, "Vân Kiều", "Hộ nghèo", "Mô hình kết hợp", "Nuôi lợn (4 con) + Cá (Trường Giang, trắm)", 8000000, "Ao cá, chuồng heo", 1, "Đang thả cá", "Ao cá tận dụng phụ phẩm phân chuồng ủ vi sinh rất tốt."),
    (17, "H", "HP", "HM", "Hồ Mới", "Hồ Văn Nhục", "Hồ Thị Xuân", 26, "Vân Kiều", "Hộ cận nghèo", "Nuôi lợn", "Nuôi lợn thịt tập trung (6 con)", 8000000, "Chuồng trại xây mới", 1, "Đang nuôi 6 con", "Heo đang phát triển tốt, trọng lượng đạt trung bình 35kg."),
    (18, "H", "HP", "HM", "Hồ Mới", "Hồ Văn Sinh", "Hồ Thị Hiền", 29, "Vân Kiều", "Hộ nghèo", "Nuôi lợn", "Nuôi lợn thịt bản địa", 6500000, "Chuồng trại, phụ phẩm sắn", 0, "Chờ cấp giống", "Đã hoàn thành vệ sinh tiêu độc khử trùng chuồng."),
    (19, "H", "HP", "HL", "Hướng Linh", "Hồ Thị Phéc", "Hồ Thị Phéc", 43, "Vân Kiều", "Hộ phụ nữ nghèo", "Mô hình kết hợp", "Nuôi gà (60-70 con) + Ngan + Lưới rào vườn", 7000000, "Vườn cây, công chăm sóc", 1, "Đang nuôi đàn gà", "Đã quây lưới rào 200m2, gà con phát triển khỏe mạnh."),
    (20, "H", "HP", "HL", "Hướng Linh", "Hồ Văn Kơng", "Hồ Thị Cam", 36, "Vân Kiều", "Hộ nghèo", "Nuôi bò", "Nuôi bò cỏ sinh sản", 10000000, "Đất trồng cỏ, chuồng trại", 1, "Đã giao bò", "Bò khỏe mạnh, gia đình tích cực cắt cỏ voi chăm sóc."),
    (21, "H", "HP", "HL", "Hướng Linh", "Hồ Văn Dừng", "Hồ Thị Tà Huồi", 53, "Vân Kiều", "Hộ người cao tuổi khó khăn", "Nuôi bò", "Nuôi bò cỏ sinh sản", 10000000, "Bãi chăn thả cộng đồng", 1, "Đã giao bò", "Hộ neo đơn, con cái hỗ trợ chăn dắt hàng ngày."),
    (22, "H", "HP", "HM", "Hồ Mới", "Hồ Văn Núi", "Hồ Thị Thương", 27, "Vân Kiều", "Hộ nghèo", "Nuôi lợn", "Nuôi 1 - 2 cặp heo giống sinh sản", 8000000, "Chuồng có ngăn riêng", 0, "Đang sửa chuồng", "Hướng tới nhân giống lợn bản địa bán cho các hộ trong thôn."),
    (23, "H", "HP", "HM", "Hồ Mới", "Hồ Văn Xoan", "Hồ Thị Hai", 31, "Vân Kiều", "Hộ nghèo", "Nuôi lợn", "Nuôi lợn thịt (3 con)", 6500000, "Chuồng trại sẵn có", 0, "Chuẩn bị", "Cần hỗ trợ hướng dẫn kỹ thuật phòng dịch tả lợn châu Phi."),
    (24, "H", "HP", "HM", "Hồ Mới", "Hồ Văn Thiên (Khiên)", "Hồ Thị Khiến", 30, "Vân Kiều", "Hộ nghèo", "Nuôi lợn", "Nuôi lợn thịt (4 con)", 7000000, "Chuồng trại, rau củ rẫy", 1, "Đang nuôi 4 con", "Đàn lợn khỏe mạnh, đề nghị bổ sung khoáng chất."),
    (25, "H", "HP", "HM", "Hồ Mới", "Hồ Văn Thiên", "Hồ Thị Bông", 33, "Vân Kiều", "Hộ cận nghèo", "Nuôi bò", "Nuôi bò cỏ sinh sản", 10000000, "Chuồng gỗ kiên cố", 1, "Đã bàn giao bò", "Bò thích nghi tốt, gia đình dự trữ rơm rạ khô."),
    (26, "T", "HP", "HS", "Hướng Sơn", "Hồ Văn Ta Han", "Hồ Thị Thiêng", 37, "Vân Kiều", "Hộ nghèo", "Mô hình kết hợp", "Nuôi bò cỏ và cá (Liên kết nhóm)", 10000000, "Ao cá liên hộ, đồng cỏ", 1, "Đang triển khai", "Tham gia nhóm cùng hộ Hồ Văn Ka Rai chia sẻ công chăn thả."),
    (27, "H", "HP", "HS", "Hướng Sơn", "Hồ Thị Phơn", "Hồ Thị Phơn", 35, "Vân Kiều", "Hộ mẹ đơn thân", "Mô hình kết hợp", "Nuôi lợn (2 con) + Nuôi gà (50 con)", 7500000, "Chuồng có sẵn, vườn riêng biệt", 1, "Đang nuôi 2 lợn", "Mẹ đơn thân chăm chỉ, nhà biệt lập an toàn dịch bệnh."),
    (28, "H", "HP", "HS", "Hướng Sơn", "Hồ Văn Thưng", "Hồ Thị Chung", 31, "Vân Kiều", "Hộ trẻ tích cực", "Nuôi lợn", "Nuôi lợn thịt thương phẩm (5 con)", 7500000, "Chuồng kiên cố, máy băm", 1, "Đang nuôi 5 con", "Vợ chồng trẻ năng động, có kỹ năng ủ men vi sinh."),
    (29, "H", "HP", "HS", "Hướng Sơn", "Hồ Vi Nhật", "Hồ Thị Xa Ơn", 30, "Vân Kiều", "Hộ nghèo", "Nuôi lợn", "Nuôi heo (5 con) + Hỗ trợ sửa chuồng", 8000000, "Chuồng cũ, máy băm chuối", 1, "Đang cải tạo chuồng", "Đã từng nuôi heo, có kinh nghiệm, phục hồi sau dịch."),
    (30, "H", "HP", "HL", "Hướng Linh", "Hồ Văn Kèn", "Hồ Thị Cuôn", 36, "Vân Kiều", "Hộ khó khăn", "Nuôi bò", "Nuôi bò cỏ sinh sản", 10000000, "Chuồng cũ cải tạo, đất cỏ", 1, "Đã cấp 1 bò cái", "Đã cải tạo chuồng thông thoáng, bò thích nghi tốt."),
    (31, "H", "HP", "HL", "Hướng Linh", "Hồ Văn Duẩn", "Hồ Thị Tỷ", 29, "Vân Kiều", "Hộ trẻ", "Nuôi bò", "Nuôi bò sinh sản + Nuôi 1 lợn nái", 10000000, "Chuồng trại, kiến thức thú y", 1, "Đang chăm bò", "Chồng có chứng chỉ thú y thôn bản, hỗ trợ tốt cho cụm."),
    (32, "H", "HP", "HL", "Hướng Linh", "Hồ Văn Nhờ", "Hồ Thị Phải", 31, "Vân Kiều", "Hộ đông con", "Nuôi bò", "Nuôi bò cỏ sinh sản", 10000000, "Đất đai, nhân lực phụ trợ", 1, "Đang chăm sóc", "Nhà 5 con nhỏ, phụ nữ mang thai, nuôi bò đỡ tốn công hàng ngày."),
    (33, "H", "HP", "HS", "Hướng Sơn", "Hồ Văn Bình", "Hồ Thị Miên", 30, "Vân Kiều", "Hộ cận nghèo", "Nuôi lợn", "Nuôi lợn thịt (thêm 3 con) + Sửa chuồng", 7500000, "Chuồng hiện có 3 con", 1, "Đang nuôi 3 con", "Mong muốn nâng quy mô lên 6 con lợn thịt."),
    (34, "H", "HP", "HS", "Hướng Sơn", "Hồ Văn Chuôn", "Hồ Thị Thế", 25, "Vân Kiều", "Hộ có con nhỏ", "Nuôi gà", "Nuôi gà thả đồi (70 con)", 6000000, "Vườn đồi rào lưới", 1, "Đang nuôi gà", "Chồng đi làm xa, vợ nuôi 2 con nhỏ, mô hình gà rất phù hợp."),
    (35, "H", "HP", "HS", "Hướng Sơn", "Hồ Văn Ra Lô", "Hồ Thị Hà", 30, "Vân Kiều", "Hộ nghèo", "Nuôi lợn", "Nuôi lợn thịt thương phẩm (4 con)", 7000000, "Chuồng trại, phụ phẩm", 1, "Đang nuôi 4 con", "Gia đình có 3 con nhỏ (1.5, 9, 11 tuổi), cần thêm thức ăn hỗ trợ."),
    (36, "H", "HP", "HS", "Hướng Sơn", "Hồ Văn Ta", "Hồ Thị Nhường", 30, "Vân Kiều", "Hộ khó khăn", "Mô hình kết hợp", "Nuôi heo + Gà thả vườn (Rào Pin)", 7500000, "Vườn tại Rào Pin", 0, "Chờ thẩm định", "Chồng đi làm công nhân Bình Dương, 4 mẹ con tự lực sản xuất."),
    (37, "N", "HP", "HL", "Hướng Linh", "Hồ Văn Nhờ", "Hồ Thị Tồng", 41, "Vân Kiều", "Hộ tiềm năng", "Nuôi lợn", "Nuôi lợn trang trại quy mô mở rộng 10 con", 15000000, "Đã mua 4 heo, có chuồng to", 1, "Đang nuôi 4 con", "Đã tự bỏ vốn mua 4 heo con, dự án hỗ trợ nâng quy mô trang trại."),
    (38, "H", "HP", "HL", "Hướng Linh", "Hồ Văn Tha", "Hồ Thị Nội", 51, "Vân Kiều", "Hộ có con khuyết tật nặng", "Nuôi bò", "Nuôi bò cỏ sinh sản", 10000000, "Chuồng cạnh nhà, con hỗ trợ", 1, "Đã giao 1 bò", "Có con 20 tuổi liệt nằm một chỗ, nuôi bò tận dụng được thời gian chăm sóc."),
    (39, "H", "HP", "HL", "Hướng Linh", "Hồ Thị Cực", "Hồ Thị Cực", 40, "Vân Kiều", "Hộ mẹ đơn thân nghèo", "Nuôi lợn", "Nuôi lợn thịt bản địa (3 con)", 6500000, "Chuồng tạm cạnh nhà ngoại", 0, "Đang cải tạo chuồng", "Chồng mất, về nương tựa nhà ngoại, nuôi 4 con ăn học."),
    (40, "H", "HP", "HL", "Hướng Linh", "Vi Văn Nò", "Hồ Thị Lương", 41, "Vân Kiều", "Hộ có NKT (động kinh)", "Nuôi lợn", "Nuôi heo thịt kháng bệnh", 7500000, "Chuồng kiên cố, kinh nghiệm", 1, "Đang chuẩn bị", "Chồng khuyết tật lao động chính, có kinh nghiệm nuôi heo nái."),
    (41, "H", "HP", "HM", "Hồ Mới", "Hồ Thị Xinh", "Hồ Thị Xinh", 23, "Vân Kiều", "Thanh niên mồ côi", "Dịch vụ làm đẹp", "Học nghề và mở tiệm Make-up & Nail", 10000000, "Mặt bằng tiệm tại thôn", 0, "Đang đi học nghề", "Cha mẹ mất do bão lũ 2022, ở nhờ chú ruột. Mở tiệm nail đầu tiên tại thôn."),

    # Xã Hướng Lập (12 records)
    (42, "H", "HL", "TR", "Trăng - Tà Rùng", "Hồ Văn Huân", "Hồ Thị Heng", 41, "Vân Kiều", "Hộ làm thuê", "Nuôi gia cầm khác", "Nuôi ngan thương phẩm (50 con)", 6000000, "Vườn rào, hồ nước tự nhiên", 1, "Đang nuôi 50 ngan", "Vợ chồng làm thuê, định hướng nuôi ngan có đầu ra ổn định."),
    (43, "H", "HL", "KT", "Ka Tiêng - Tà Rùng", "Hồ Văn Khuyên", "Hồ Thị Xấu", 41, "Vân Kiều", "Hộ bệnh tật", "Nuôi bò", "Nuôi bò cỏ sinh sản", 10000000, "Đồng cỏ voi gần nhà, con phụ", 1, "Đã giao bò", "Chồng tai nạn chưa bình phục, vợ bệnh tiểu cầu, việc nhẹ chăn bò phù hợp."),
    (44, "H", "HL", "KT", "Ka Tiêng - Tà Rùng", "Hồ Văn Trong", "Hồ Thị Trị", 30, "Vân Kiều", "Hộ cận nghèo", "Nuôi bò", "Nuôi bò cỏ sinh sản", 10000000, "Chuồng trại, bãi cỏ", 1, "Đã giao bò", "Nuôi 2 con nhỏ, đang vay vốn xây nhà, bò là tài sản sinh kế nòng cốt."),
    (45, "N", "HL", "KT", "Ka Tiêng - Tà Rùng", "Hồ Văn Đoàn", "Hồ Thị Văn", 56, "Vân Kiều", "Hộ uy tín thôn bản", "Nuôi cá", "Nuôi cá nước ngọt ao trang trại (Trắm, Chép, Rô phi)", 15000000, "Hệ thống ao lớn, nguồn nước", 1, "Đang đào mở rộng ao", "Nguyên trưởng thôn gương mẫu, có hệ thống ao rộng, cần cán bộ hỗ trợ kỹ thuật nuôi."),
    (46, "H", "HL", "KT", "Ka Tiêng - Tà Rùng", "Hồ Văn Diên", "Hồ Thị Phân", 45, "Vân Kiều", "Hộ cận nghèo", "Mô hình kết hợp", "Nuôi lợn (4 con) + Gà thả vườn (50 con)", 8000000, "Chuồng trại cũ kiên cố", 1, "Đang nuôi đàn lợn", "Chuồng kiên cố, kinh nghiệm chăn nuôi lâu năm."),
    (47, "H", "HL", "KT", "Ka Tiêng - Tà Rùng", "Hồ Văn Nhi", "Hồ Thị Hanh", 34, "Vân Kiều", "Hộ nghèo", "Nuôi lợn", "Nuôi lợn thương phẩm (5 con)", 7500000, "Chuồng bán kiên cố", 1, "Đang nuôi 5 con", "Chồng làm thuê trang trại lợn ngoài xã, tích lũy kiến thức tốt."),
    (48, "H", "HL", "TR", "Trăng - Tà Rùng", "Hồ Thị Lá", "Hồ Thị Lá", 46, "Vân Kiều", "Hộ phụ nữ neo đơn", "Nuôi gà", "Nuôi gà thả đồi (50 con)", 6000000, "Vườn cây xung quanh nhà", 1, "Đang nuôi gà", "Con đi làm công nhân, mẹ nuôi cháu nhỏ, nguồn thu phụ từ đàn gà."),
    (49, "T", "HL", "KT", "Ka Tiêng - Tà Rùng", "Hồ Văn Bình", "Hồ Thị Phế", 46, "Vân Kiều", "Hộ nhóm trưởng", "Trồng lạc", "Tổ hợp tác trồng lạc cao sản tập trung", 12000000, "Quỹ đất liền vùng 1.5 ha", 1, "Đang chuẩn bị đất", "Đại diện nhóm hộ trồng lạc liên kết, tránh mất trộm, hỗ trợ kỹ thuật và bao tiêu."),
    (50, "H", "HL", "KT", "Ka Tiêng - Tà Rùng", "Hồ Văn Vung", "Hồ Thị Xa Lỗ", 31, "Vân Kiều", "Hộ nhận thức chậm khó khăn", "Nuôi bò", "Nuôi bò cỏ sinh sản", 10000000, "Dòng họ hỗ trợ trông coi", 1, "Đã cấp 1 bò", "Gia đình họ hàng trợ giúp chăn thả, bò phát triển tốt."),
    (51, "H", "HL", "KT", "Ka Tiêng - Tà Rùng", "Hồ Văn Dinh", "Hồ Thị Pan", 40, "Vân Kiều", "Hộ khó khăn nguồn nước", "Mô hình kết hợp", "Nuôi gà + Lợn (Chủ động dẫn nước)", 7500000, "Vườn chuồng, đường ống dẫn", 0, "Chờ dẫn nước", "Địa bàn thiếu nước từ T4-T7, cần giải pháp ống dẫn nước suối trước khi thả giống."),
    (52, "T", "HL", "TR", "Trăng - Tà Rùng", "Hồ Văn Thăm", "Hồ Thị Nương", 38, "Vân Kiều", "Hộ tổ DLCĐ", "Kinh doanh nhỏ", "Tạp hóa & Quầy nông sản du lịch thác Tà Rùng", 10000000, "Nhà sát lối vào thác du lịch", 1, "Đang bán hàng", "Thành viên Tổ Du lịch cộng đồng, bán nông sản bản địa và thổ cẩm cho du khách."),
    (53, "T", "HL", "TR", "Trăng - Tà Rùng", "Hồ Văn Quốc", "Hồ Thị Sang", 41, "Vân Kiều", "Hộ tổ DLCĐ", "Nuôi gà", "Nuôi gà thả vườn cung ứng ẩm thực du lịch (100 con)", 9000000, "Chuồng và rào lưới đồi", 1, "Đang nuôi 100 con", "Thành viên Tổ Du lịch cộng đồng, nuôi gà chất lượng cao phục vụ khách du lịch.")
]

# -------------------------------------------------------------
# SHEET 1: Du_Lieu_Master_Chuan_Hoa
# -------------------------------------------------------------
ws1 = wb.active
ws1.title = "Du_Lieu_Master_Chuan_Hoa"
ws1.views.sheetView[0].showGridLines = True

ws1.merge_cells("A2:U2")
ws1["A2"] = "DỰ ÁN PRO-POOR (MCNV) — DANH SÁCH HỘ HỖ TRỢ SINH KẾ ĐÃ LÀM SẠCH & CHUẨN HÓA"
ws1["A2"].font = font_title
ws1["A2"].alignment = Alignment(horizontal="center", vertical="center")

ws1.merge_cells("A3:U3")
ws1["A3"] = "Địa bàn: Xã Hướng Phùng & Xã Hướng Lập, Huyện Hướng Hóa, Tỉnh Quảng Trị | Thiết kế CSDL phục vụ App Di động Sinh Kế"
ws1["A3"].font = font_subtitle
ws1["A3"].alignment = Alignment(horizontal="center", vertical="center")

headers_s1 = [
    ("A5", "STT", 6),
    ("B5", "Mã Loại", 8),
    ("C5", "Loại Hình Can Thiệp", 18),
    ("D5", "Mã Xã", 8),
    ("E5", "Xã", 14),
    ("F5", "Mã Thôn", 9),
    ("G5", "Thôn", 18),
    ("H5", "MÃ ĐỊNH DANH ID", 16),
    ("I5", "Họ Và Tên Chủ Hộ", 22),
    ("J5", "Phụ Nữ Hưởng Lợi", 22),
    ("K5", "Nữ Đại Diện", 12),
    ("L5", "Tuổi", 8),
    ("M5", "Dân Tộc", 11),
    ("N5", "Phân Loại Hộ", 20),
    ("O5", "Nhóm Mô Hình", 18),
    ("P5", "Mô Hình Chi Tiết", 34),
    ("Q5", "Kinh Phí (VND)", 16),
    ("R5", "Đối Ứng Của Hộ", 28),
    ("S5", "Lần Giám Sát", 13),
    ("T5", "Tiến Độ", 18),
    ("U5", "Ghi Chú & Lưu Ý Kỹ Thuật", 36)
]

for pos, text, col_width in headers_s1:
    col_letter = pos[0] if len(pos) == 2 else pos[:len(pos)-1]
    ws1[pos] = text
    ws1[pos].font = font_header
    ws1[pos].fill = fill_header
    ws1[pos].alignment = align_header
    ws1[pos].border = border_header
    ws1.column_dimensions[col_letter].width = col_width

ws1.row_dimensions[5].height = 28

for i, rec in enumerate(raw_records, start=6):
    ws1.row_dimensions[i].height = 22
    row_fill = fill_zebra if i % 2 == 0 else PatternFill(fill_type=None)
    
    stt_val = rec[0]
    m_loai = rec[1]
    m_xa = rec[2]
    m_thon = rec[3]
    t_thon = rec[4]
    chu_ho = rec[5]
    phu_nu = rec[6]
    tuoi_val = rec[7]
    dan_toc = rec[8]
    loai_ho = rec[9]
    nhom_mh = rec[10]
    mh_chitiet = rec[11]
    kinh_phi = rec[12]
    doi_ung = rec[13]
    lan_gs = rec[14]
    tien_do = rec[15]
    ghi_chu = rec[16]

    ws1[f"A{i}"] = stt_val
    ws1[f"B{i}"] = m_loai
    ws1[f"C{i}"] = f'=IF(B{i}="H","Hộ cá thể",IF(B{i}="T","Tổ hợp tác","Nông trại nhỏ"))'
    ws1[f"D{i}"] = m_xa
    ws1[f"E{i}"] = f'=IF(D{i}="HP","Hướng Phùng","Hướng Lập")'
    ws1[f"F{i}"] = m_thon
    ws1[f"G{i}"] = t_thon
    ws1[f"H{i}"] = f'=B{i}&"-"&D{i}&F{i}&"-"&TEXT(A{i},"000")'
    ws1[f"I{i}"] = chu_ho
    ws1[f"J{i}"] = phu_nu
    ws1[f"K{i}"] = f'=IF(J{i}="","Chưa có",IF(TRIM(I{i})=TRIM(J{i}),"Nữ chủ hộ","Đại diện nữ"))'
    ws1[f"L{i}"] = tuoi_val if tuoi_val else ""
    ws1[f"M{i}"] = dan_toc
    ws1[f"N{i}"] = loai_ho
    ws1[f"O{i}"] = nhom_mh
    ws1[f"P{i}"] = mh_chitiet
    ws1[f"Q{i}"] = kinh_phi
    ws1[f"R{i}"] = doi_ung
    ws1[f"S{i}"] = lan_gs
    ws1[f"T{i}"] = tien_do
    ws1[f"U{i}"] = ghi_chu

    for col_idx in range(1, 22):
        col_let = get_column_letter(col_idx)
        cell = ws1[f"{col_let}{i}"]
        cell.font = font_regular
        cell.border = border_cell
        if row_fill.fill_type:
            cell.fill = row_fill
            
        if col_let in ["A", "B", "D", "F", "K", "L", "M", "S"]:
            cell.alignment = align_center
        elif col_let == "H":
            cell.alignment = align_center
            cell.font = font_id
        elif col_let in ["Q"]:
            cell.alignment = align_right
            cell.number_format = "#,##0"
        else:
            cell.alignment = align_left

# Total Row 59
ws1.row_dimensions[59].height = 24
ws1.merge_cells("A59:G59")
ws1["A59"] = "TỔNG CỘNG / TRUNG BÌNH (TOÀN DỰ ÁN 53 HỘ)"
ws1["A59"].font = font_bold
ws1["A59"].alignment = align_header
ws1["A59"].fill = fill_total
ws1["A59"].border = border_total

for c_idx in range(1, 8):
    ws1[f"{get_column_letter(c_idx)}59"].border = border_total
    ws1[f"{get_column_letter(c_idx)}59"].fill = fill_total

ws1["H59"] = '=COUNTA(H6:H58)&" Mã ID"'
ws1["H59"].font = font_bold
ws1["H59"].alignment = align_center
ws1["H59"].fill = fill_total
ws1["H59"].border = border_total

ws1.merge_cells("I59:J59")
ws1["I59"] = '=COUNTIF(K6:K58,"<>Chưa có")&" Phụ nữ HL"'
ws1["I59"].font = font_bold
ws1["I59"].alignment = align_center
ws1["I59"].fill = fill_total
ws1["I59"].border = border_total
ws1["J59"].border = border_total
ws1["J59"].fill = fill_total

ws1["K59"] = '=COUNTIF(K6:K58,"Nữ chủ hộ")&" Nữ chủ hộ"'
ws1["K59"].font = font_bold
ws1["K59"].alignment = align_center
ws1["K59"].fill = fill_total
ws1["K59"].border = border_total

ws1["L59"] = '=AVERAGE(L6:L58)'
ws1["L59"].font = font_bold
ws1["L59"].alignment = align_center
ws1["L59"].fill = fill_total
ws1["L59"].border = border_total
ws1["L59"].number_format = "0.0"

for col_l in ["M", "N", "O", "P"]:
    c = ws1[f"{col_l}59"]
    c.fill = fill_total
    c.border = border_total

ws1["Q59"] = '=SUM(Q6:Q58)'
ws1["Q59"].font = font_bold
ws1["Q59"].alignment = align_right
ws1["Q59"].fill = fill_total
ws1["Q59"].border = border_total
ws1["Q59"].number_format = "#,##0"

for col_l in ["R", "T", "U"]:
    c = ws1[f"{col_l}59"]
    c.fill = fill_total
    c.border = border_total

ws1["S59"] = '=AVERAGE(S6:S58)'
ws1["S59"].font = font_bold
ws1["S59"].alignment = align_center
ws1["S59"].fill = fill_total
ws1["S59"].border = border_total
ws1["S59"].number_format = "0.0"

# -------------------------------------------------------------
# SHEET 2: Phan_Loai_3_Mo_Hinh
# -------------------------------------------------------------
ws2 = wb.create_sheet(title="Phan_Loai_3_Mo_Hinh")
ws2.views.sheetView[0].showGridLines = True

ws2.merge_cells("A2:I2")
ws2["A2"] = "PHÂN TÁCH & ĐẶC TẢ THUỘC TÍNH 3 LOẠI HÌNH SINH KẾ THEO YÊU CẦU DỰ ÁN"
ws2["A2"].font = font_title
ws2["A2"].alignment = Alignment(horizontal="center", vertical="center")

ws2.merge_cells("A3:I3")
ws2["A3"] = "Loại 1: Sản xuất nông nghiệp & phi NN cấp hộ cá thể | Loại 2: Tổ hợp tác liên kết | Loại 3: Nông trại quy mô nhỏ"
ws2["A3"].font = font_subtitle
ws2["A3"].alignment = Alignment(horizontal="center", vertical="center")

# Section 1: Hộ cá thể (Loại H)
ws2.merge_cells("A5:I5")
ws2["A5"] = "1. LOẠI HÌNH 1: SẢN XUẤT NÔNG NGHIỆP & PHI NÔNG NGHIỆP CẤP HỘ GIA ĐÌNH (CAN THIỆP HỘ CÁ THỂ - MÃ 'H')"
ws2["A5"].font = font_section
ws2["A5"].fill = fill_sub_header

headers_m1 = ["STT", "Mã ID", "Họ Tên Chủ Hộ", "Phụ Nữ Hưởng Lợi", "Địa Bàn Thôn, Xã", "Mô Hình Can Thiệp", "Kinh Phí (VND)", "Đối Ứng Của Hộ", "Đặc Thù Biểu Mẫu Nhập Liệu Cần Thu Thập"]
for idx, h in enumerate(headers_m1, 1):
    c = ws2.cell(6, idx, h)
    c.font = font_header
    c.fill = fill_header
    c.alignment = align_header
    c.border = border_header
ws2.row_dimensions[6].height = 26

h_rows = [i for i, r in enumerate(raw_records, 6) if r[1] == "H"]
curr_r = 7
for seq, orig_r in enumerate(h_rows, 1):
    ws2.row_dimensions[curr_r].height = 20
    ws2[f"A{curr_r}"] = seq
    ws2[f"B{curr_r}"] = f"=Du_Lieu_Master_Chuan_Hoa!H{orig_r}"
    ws2[f"C{curr_r}"] = f"=Du_Lieu_Master_Chuan_Hoa!I{orig_r}"
    ws2[f"D{curr_r}"] = f"=Du_Lieu_Master_Chuan_Hoa!J{orig_r}"
    ws2[f"E{curr_r}"] = f'=Du_Lieu_Master_Chuan_Hoa!G{orig_r}&", "&Du_Lieu_Master_Chuan_Hoa!E{orig_r}'
    ws2[f"F{curr_r}"] = f"=Du_Lieu_Master_Chuan_Hoa!P{orig_r}"
    ws2[f"G{curr_r}"] = f"=Du_Lieu_Master_Chuan_Hoa!Q{orig_r}"
    ws2[f"H{curr_r}"] = f"=Du_Lieu_Master_Chuan_Hoa!R{orig_r}"
    ws2[f"I{curr_r}"] = "Nhân khẩu, số LĐ, con nhỏ <5t, tình trạng chuồng trại/đất vườn, cam kết đối ứng, nhật ký giám sát 4 đợt"
    
    for c_idx in range(1, 10):
        cell = ws2.cell(curr_r, c_idx)
        cell.font = font_regular
        cell.border = border_cell
        if c_idx in [1, 2]: cell.alignment = align_center
        elif c_idx == 7:
            cell.alignment = align_right
            cell.number_format = "#,##0"
        else: cell.alignment = align_left
    curr_r += 1

# Subtotal H
ws2.row_dimensions[curr_r].height = 22
ws2.merge_cells(f"A{curr_r}:F{curr_r}")
ws2[f"A{curr_r}"] = "TỔNG CỘNG MÔ HÌNH HỘ CÁ THỂ (LOẠI 1)"
ws2[f"A{curr_r}"].font = font_bold
ws2[f"A{curr_r}"].alignment = align_header
ws2[f"A{curr_r}"].fill = fill_total
ws2[f"A{curr_r}"].border = border_total
for c_idx in range(1, 7):
    ws2.cell(curr_r, c_idx).border = border_total
    ws2.cell(curr_r, c_idx).fill = fill_total

ws2[f"G{curr_r}"] = f"=SUM(G7:G{curr_r-1})"
ws2[f"G{curr_r}"].font = font_bold
ws2[f"G{curr_r}"].alignment = align_right
ws2[f"G{curr_r}"].fill = fill_total
ws2[f"G{curr_r}"].border = border_total
ws2[f"G{curr_r}"].number_format = "#,##0"

ws2.merge_cells(f"H{curr_r}:I{curr_r}")
ws2[f"H{curr_r}"] = f'=COUNT(A7:A{curr_r-1})&" Hộ tham gia"'
ws2[f"H{curr_r}"].font = font_bold
ws2[f"H{curr_r}"].alignment = align_center
ws2[f"H{curr_r}"].fill = fill_total
ws2[f"H{curr_r}"].border = border_total
ws2[f"I{curr_r}"].fill = fill_total
ws2[f"I{curr_r}"].border = border_total
curr_r += 2

# Section 2: Tổ Hợp Tác (Loại T)
ws2.merge_cells(f"A{curr_r}:I{curr_r}")
ws2[f"A{curr_r}"] = "2. LOẠI HÌNH 2: TỔ HỢP TÁC / MÔ HÌNH TẬP THỂ LIÊN KẾT NHÓM HỘ (MÃ 'T')"
ws2[f"A{curr_r}"].font = font_section
ws2[f"A{curr_r}"].fill = fill_sub_header
curr_r += 1

headers_m2 = ["STT", "Mã ID", "Đại Diện Nhóm", "Phụ Nữ Tham Gia", "Địa Bàn Thôn, Xã", "Tên Tổ Hợp Tác / Mô Hình Liên Kết", "Kinh Phí (VND)", "Đối Ứng Nhóm Hộ", "Đặc Thù Biểu Mẫu Nhập Liệu Cần Thu Thập"]
for idx, h in enumerate(headers_m2, 1):
    c = ws2.cell(curr_r, idx, h)
    c.font = font_header
    c.fill = fill_header
    c.alignment = align_header
    c.border = border_header
ws2.row_dimensions[curr_r].height = 26
start_t_r = curr_r + 1
curr_r += 1

t_rows = [i for i, r in enumerate(raw_records, 6) if r[1] == "T"]
for seq, orig_r in enumerate(t_rows, 1):
    ws2.row_dimensions[curr_r].height = 20
    ws2[f"A{curr_r}"] = seq
    ws2[f"B{curr_r}"] = f"=Du_Lieu_Master_Chuan_Hoa!H{orig_r}"
    ws2[f"C{curr_r}"] = f"=Du_Lieu_Master_Chuan_Hoa!I{orig_r}"
    ws2[f"D{curr_r}"] = f"=Du_Lieu_Master_Chuan_Hoa!J{orig_r}"
    ws2[f"E{curr_r}"] = f'=Du_Lieu_Master_Chuan_Hoa!G{orig_r}&", "&Du_Lieu_Master_Chuan_Hoa!E{orig_r}'
    ws2[f"F{curr_r}"] = f"=Du_Lieu_Master_Chuan_Hoa!P{orig_r}"
    ws2[f"G{curr_r}"] = f"=Du_Lieu_Master_Chuan_Hoa!Q{orig_r}"
    ws2[f"H{curr_r}"] = f"=Du_Lieu_Master_Chuan_Hoa!R{orig_r}"
    ws2[f"I{curr_r}"] = "Danh sách thành viên tổ, Ban quản lý, Quy chế góp vốn & chia sẻ lợi ích, Hợp đồng tiêu thụ chung"
    
    for c_idx in range(1, 10):
        cell = ws2.cell(curr_r, c_idx)
        cell.font = font_regular
        cell.border = border_cell
        if c_idx in [1, 2]: cell.alignment = align_center
        elif c_idx == 7:
            cell.alignment = align_right
            cell.number_format = "#,##0"
        else: cell.alignment = align_left
    curr_r += 1

# Subtotal T
ws2.row_dimensions[curr_r].height = 22
ws2.merge_cells(f"A{curr_r}:F{curr_r}")
ws2[f"A{curr_r}"] = "TỔNG CỘNG MÔ HÌNH TỔ HỢP TÁC (LOẠI 2)"
ws2[f"A{curr_r}"].font = font_bold
ws2[f"A{curr_r}"].alignment = align_header
ws2[f"A{curr_r}"].fill = fill_total
ws2[f"A{curr_r}"].border = border_total
for c_idx in range(1, 7):
    ws2.cell(curr_r, c_idx).border = border_total
    ws2.cell(curr_r, c_idx).fill = fill_total

ws2[f"G{curr_r}"] = f"=SUM(G{start_t_r}:G{curr_r-1})"
ws2[f"G{curr_r}"].font = font_bold
ws2[f"G{curr_r}"].alignment = align_right
ws2[f"G{curr_r}"].fill = fill_total
ws2[f"G{curr_r}"].border = border_total
ws2[f"G{curr_r}"].number_format = "#,##0"

ws2.merge_cells(f"H{curr_r}:I{curr_r}")
ws2[f"H{curr_r}"] = f'=COUNT(A{start_t_r}:A{curr_r-1})&" Tổ hợp tác / Nhóm"'
ws2[f"H{curr_r}"].font = font_bold
ws2[f"H{curr_r}"].alignment = align_center
ws2[f"H{curr_r}"].fill = fill_total
ws2[f"H{curr_r}"].border = border_total
ws2[f"I{curr_r}"].fill = fill_total
ws2[f"I{curr_r}"].border = border_total
curr_r += 2

# Section 3: Nông trại nhỏ (Loại N)
ws2.merge_cells(f"A{curr_r}:I{curr_r}")
ws2[f"A{curr_r}"] = "3. LOẠI HÌNH 3: SẢN XUẤT NÔNG TRẠI QUY MÔ NHỎ (THEO MẪU HKD_3c - MÃ 'N')"
ws2[f"A{curr_r}"].font = font_section
ws2[f"A{curr_r}"].fill = fill_sub_header
curr_r += 1

headers_m3 = ["STT", "Mã ID", "Chủ Nông Trại", "Phụ Nữ Đồng Sở Hữu", "Địa Bàn Thôn, Xã", "Tên Mô Hình Nông Trại", "Kinh Phí (VND)", "Đối Ứng Nông Trại", "Đặc Thù Biểu Mẫu Nhập Liệu Cần Thu Thập"]
for idx, h in enumerate(headers_m3, 1):
    c = ws2.cell(curr_r, idx, h)
    c.font = font_header
    c.fill = fill_header
    c.alignment = align_header
    c.border = border_header
ws2.row_dimensions[curr_r].height = 26
start_n_r = curr_r + 1
curr_r += 1

n_rows = [i for i, r in enumerate(raw_records, 6) if r[1] == "N"]
for seq, orig_r in enumerate(n_rows, 1):
    ws2.row_dimensions[curr_r].height = 20
    ws2[f"A{curr_r}"] = seq
    ws2[f"B{curr_r}"] = f"=Du_Lieu_Master_Chuan_Hoa!H{orig_r}"
    ws2[f"C{curr_r}"] = f"=Du_Lieu_Master_Chuan_Hoa!I{orig_r}"
    ws2[f"D{curr_r}"] = f"=Du_Lieu_Master_Chuan_Hoa!J{orig_r}"
    ws2[f"E{curr_r}"] = f'=Du_Lieu_Master_Chuan_Hoa!G{orig_r}&", "&Du_Lieu_Master_Chuan_Hoa!E{orig_r}'
    ws2[f"F{curr_r}"] = f"=Du_Lieu_Master_Chuan_Hoa!P{orig_r}"
    ws2[f"G{curr_r}"] = f"=Du_Lieu_Master_Chuan_Hoa!Q{orig_r}"
    ws2[f"H{curr_r}"] = f"=Du_Lieu_Master_Chuan_Hoa!R{orig_r}"
    ws2[f"I{curr_r}"] = "Diện tích thửa đất (GIS Polygon), Doanh thu/LN năm, Cam kết 3 năm, Khấu hao tài sản, Đánh giá rủi ro"
    
    for c_idx in range(1, 10):
        cell = ws2.cell(curr_r, c_idx)
        cell.font = font_regular
        cell.border = border_cell
        if c_idx in [1, 2]: cell.alignment = align_center
        elif c_idx == 7:
            cell.alignment = align_right
            cell.number_format = "#,##0"
        else: cell.alignment = align_left
    curr_r += 1

# Subtotal N
ws2.row_dimensions[curr_r].height = 22
ws2.merge_cells(f"A{curr_r}:F{curr_r}")
ws2[f"A{curr_r}"] = "TỔNG CỘNG MÔ HÌNH NÔNG TRẠI QUY MÔ NHỎ (LOẠI 3)"
ws2[f"A{curr_r}"].font = font_bold
ws2[f"A{curr_r}"].alignment = align_header
ws2[f"A{curr_r}"].fill = fill_total
ws2[f"A{curr_r}"].border = border_total
for c_idx in range(1, 7):
    ws2.cell(curr_r, c_idx).border = border_total
    ws2.cell(curr_r, c_idx).fill = fill_total

ws2[f"G{curr_r}"] = f"=SUM(G{start_n_r}:G{curr_r-1})"
ws2[f"G{curr_r}"].font = font_bold
ws2[f"G{curr_r}"].alignment = align_right
ws2[f"G{curr_r}"].fill = fill_total
ws2[f"G{curr_r}"].border = border_total
ws2[f"G{curr_r}"].number_format = "#,##0"

ws2.merge_cells(f"H{curr_r}:I{curr_r}")
ws2[f"H{curr_r}"] = f'=COUNT(A{start_n_r}:A{curr_r-1})&" Nông trại nhỏ"'
ws2[f"H{curr_r}"].font = font_bold
ws2[f"H{curr_r}"].alignment = align_center
ws2[f"H{curr_r}"].fill = fill_total
ws2[f"H{curr_r}"].border = border_total
ws2[f"I{curr_r}"].fill = fill_total
ws2[f"I{curr_r}"].border = border_total

col_widths_s2 = [6, 16, 22, 22, 22, 34, 16, 28, 40]
for idx, w in enumerate(col_widths_s2, 1):
    ws2.column_dimensions[get_column_letter(idx)].width = w

# -------------------------------------------------------------
# SHEET 3: Thiet_Ke_CSDL_PostGIS (DATA DICTIONARY)
# -------------------------------------------------------------
ws3 = wb.create_sheet(title="Thiet_Ke_CSDL_PostGIS")
ws3.views.sheetView[0].showGridLines = True

ws3.merge_cells("A2:E2")
ws3["A2"] = "THIẾT KẾ CƠ SỞ DỮ LIỆU QUAN HỆ & BẢN ĐỒ POSTGRESQL / POSTGIS"
ws3["A2"].font = font_title
ws3["A2"].alignment = Alignment(horizontal="center", vertical="center")

ws3.merge_cells("A3:E3")
ws3["A3"] = "Hệ thống CSDL chuẩn hóa phục vụ phân quyền RBAC, theo dõi sinh kế, đính kèm media và quản lý không gian GIS"
ws3["A3"].font = font_subtitle
ws3["A3"].alignment = Alignment(horizontal="center", vertical="center")

schema_tables = [
    ("1. BẢNG sys_roles (Phân Quyền Vai Trò Người Dùng)", [
        ("role_id", "VARCHAR(20)", "PK", "NOT NULL", "Mã vai trò: ADMIN, PROJECT_MANAGER, FIELD_OFFICER, COMMUNE_STAFF, VIEWER"),
        ("role_name", "VARCHAR(100)", "", "NOT NULL", "Tên hiển thị của vai trò (Quản trị viên, Cán bộ dự án, Cán bộ hiện trường...)"),
        ("permissions", "JSONB", "", "DEFAULT '{}'", "Danh sách quyền chi tiết: create, read, update, delete, export, approve"),
        ("created_at", "TIMESTAMPTZ", "", "DEFAULT NOW()", "Thời gian khởi tạo vai trò")
    ]),
    ("2. BẢNG sys_users (Tài Khoản & Phân Vùng Quản Lý)", [
        ("user_id", "UUID", "PK", "DEFAULT gen_random_uuid()", "Mã khóa chính người dùng duy nhất"),
        ("username", "VARCHAR(50)", "UQ", "NOT NULL", "Tên đăng nhập (email hoặc số điện thoại cán bộ)"),
        ("password_hash", "VARCHAR(255)", "", "NOT NULL", "Mật khẩu được mã hóa an toàn bằng Argon2id hoặc Bcrypt"),
        ("full_name", "VARCHAR(100)", "", "NOT NULL", "Họ và tên cán bộ"),
        ("phone", "VARCHAR(20)", "", "NULL", "Số điện thoại liên lạc"),
        ("email", "VARCHAR(100)", "UQ", "NOT NULL", "Địa chỉ email nhận thông báo, mã OTP reset mật khẩu và file backup"),
        ("role_id", "VARCHAR(20)", "FK", "REFERENCES sys_roles(role_id)", "Liên kết vai trò phân quyền"),
        ("assigned_communes", "VARCHAR(50)[]", "", "DEFAULT '{}'", "Phạm vi địa bàn được phân công phụ trách (ví dụ: {'HP', 'HL'})"),
        ("is_active", "BOOLEAN", "", "DEFAULT TRUE", "Trạng thái kích hoạt tài khoản"),
        ("last_login", "TIMESTAMPTZ", "", "NULL", "Thời điểm đăng nhập gần nhất")
    ]),
    ("3. BẢNG beneficiaries_households (Hồ Sơ Hộ Dân & Chủ Thể Mô Hình)", [
        ("household_id", "VARCHAR(20)", "PK", "NOT NULL", "Mã định danh duy nhất (Smart ID Code, ví dụ: H-HPHS-001, N-HPHS-002)"),
        ("model_category", "VARCHAR(5)", "", "NOT NULL", "Loại hình: 'H' (Hộ cá thể), 'T' (Tổ hợp tác), 'N' (Nông trại nhỏ)"),
        ("head_of_household", "VARCHAR(100)", "", "NOT NULL", "Họ và tên chủ hộ gia đình"),
        ("female_beneficiary", "VARCHAR(100)", "", "NULL", "Họ và tên phụ nữ hưởng lợi chính trong hộ"),
        ("is_female_headed", "BOOLEAN", "", "DEFAULT FALSE", "Đánh dấu hộ do phụ nữ làm chủ hoặc nữ đại diện chính"),
        ("female_age", "INTEGER", "", "NULL", "Tuổi phụ nữ hưởng lợi"),
        ("ethnicity", "VARCHAR(50)", "", "DEFAULT 'Vân Kiều'", "Thành phần dân tộc (Vân Kiều, Pa Cô, Kinh...)"),
        ("poverty_status", "VARCHAR(50)", "", "NOT NULL", "Phân loại hộ: Hộ nghèo, Hộ cận nghèo, Hộ khuyết tật, Mẹ đơn thân..."),
        ("phone_number", "VARCHAR(20)", "", "NULL", "Số điện thoại liên hệ của hộ dân"),
        ("commune_code", "VARCHAR(10)", "", "NOT NULL", "Mã xã: 'HP' (Hướng Phùng), 'HL' (Hướng Lập)"),
        ("commune_name", "VARCHAR(100)", "", "NOT NULL", "Tên xã đầy đủ"),
        ("village_code", "VARCHAR(10)", "", "NOT NULL", "Mã thôn: 'HS', 'HL', 'HM', 'CV', 'DC', 'TR', 'KT'"),
        ("village_name", "VARCHAR(100)", "", "NOT NULL", "Tên thôn đầy đủ"),
        ("notes", "TEXT", "", "NULL", "Ghi chú đặc điểm hoàn cảnh gia đình, ưu tiên can thiệp")
    ]),
    ("4. BẢNG livelihood_interventions (Chi Tiết Mô Hình Can Thiệp & Kế Hoạch SX)", [
        ("intervention_id", "UUID", "PK", "DEFAULT gen_random_uuid()", "Khóa chính đợt can thiệp mô hình"),
        ("household_id", "VARCHAR(20)", "FK", "REFERENCES beneficiaries_households", "Mã hộ gia đình thụ hưởng"),
        ("model_group", "VARCHAR(50)", "", "NOT NULL", "Nhóm mô hình: Nuôi lợn, Nuôi bò, Trồng cà phê, Nông trại, Tổ hợp tác..."),
        ("detailed_plan", "TEXT", "", "NOT NULL", "Nội dung mô tả chi tiết mô hình, quy mô cây con giống, hạng mục đầu tư"),
        ("approved_budget", "NUMERIC(15,2)", "", "NOT NULL", "Kinh phí dự án PRO-POOR MCNV hỗ trợ (VND)"),
        ("counterpart_value", "TEXT", "", "NULL", "Mô tả phần vốn đối ứng của hộ (đất đai, chuồng trại, ngày công, tiền mặt)"),
        ("farm_area_ha", "NUMERIC(8,2)", "", "NULL", "Diện tích sản xuất đối với mô hình nông trại/tổ hợp tác (Hecta)"),
        ("expected_revenue_annual", "NUMERIC(15,2)", "", "NULL", "Doanh thu dự kiến hàng năm (VND) đối với mô hình nông trại"),
        ("expected_profit_annual", "NUMERIC(15,2)", "", "NULL", "Lợi nhuận dự kiến hàng năm (VND)"),
        ("status", "VARCHAR(30)", "", "DEFAULT 'PLANNING'", "Trạng thái: PLANNING, APPROVED, DISBURSED, MONITORING, COMPLETED"),
        ("start_date", "DATE", "", "NULL", "Thời gian bắt đầu triển khai"),
        ("end_date", "DATE", "", "NULL", "Thời gian nghiệm thu bàn giao")
    ]),
    ("5. BẢNG monitoring_logs (Nhật Ký Giám Sát Thực Địa 4 Đợt)", [
        ("log_id", "UUID", "PK", "DEFAULT gen_random_uuid()", "Mã lần giám sát"),
        ("household_id", "VARCHAR(20)", "FK", "REFERENCES beneficiaries_households", "Mã hộ gia đình được giám sát"),
        ("round_number", "INTEGER", "", "NOT NULL", "Đợt giám sát: 1, 2, 3, hoặc 4"),
        ("monitor_date", "DATE", "", "NOT NULL", "Ngày tiến hành giám sát thực địa"),
        ("officer_id", "UUID", "FK", "REFERENCES sys_users(user_id)", "Cán bộ thực hiện giám sát"),
        ("growth_progress", "TEXT", "", "NOT NULL", "Tiến độ sinh trưởng cây trồng / vật nuôi tại thời điểm giám sát"),
        ("health_status", "VARCHAR(50)", "", "NOT NULL", "Tình trạng sức khỏe đàn vật nuôi / sâu bệnh cây trồng"),
        ("identified_risks", "TEXT", "", "NULL", "Các rủi ro phát hiện (dịch bệnh, thiếu nước, giá sụt giảm...)"),
        ("technical_recommendations", "TEXT", "", "NOT NULL", "Khuyến nghị kỹ thuật cán bộ hướng dẫn cho hộ"),
        ("audio_summary", "TEXT", "", "NULL", "Tóm tắt nội dung trích xuất từ file ghi âm qua công nghệ Speech-to-Text AI")
    ]),
    ("6. BẢNG gis_features (Dữ Liệu Bản Đồ Không Gian PostGIS - Point, Line, Polygon)", [
        ("feature_id", "UUID", "PK", "DEFAULT gen_random_uuid()", "Mã đối tượng không gian"),
        ("household_id", "VARCHAR(20)", "FK", "REFERENCES beneficiaries_households", "Liên kết với hộ gia đình / nông trại / tổ hợp tác"),
        ("feature_type", "VARCHAR(30)", "", "NOT NULL", "Phân loại đối tượng: 'HOUSE_LOCATION', 'BARN', 'WATER_LINE', 'FARMLAND_BOUNDARY'"),
        ("geom", "GEOMETRY(Geometry, 4326)", "", "NOT NULL", "Hình học không gian chuẩn WGS84: Point (vị trí nhà/chuồng), Line (đường dẫn nước), Polygon (ranh giới vườn/trang trại)"),
        ("area_sqm", "NUMERIC(12,2)", "", "NULL", "Diện tích tự động tính toán (m²) từ hình học polygon qua hàm ST_Area"),
        ("length_m", "NUMERIC(10,2)", "", "NULL", "Chiều dài tự động tính toán (m) từ line qua hàm ST_Length"),
        ("elevation_m", "NUMERIC(6,1)", "", "NULL", "Cao độ địa hình đo từ GPS điện thoại (mét)"),
        ("created_at", "TIMESTAMPTZ", "", "DEFAULT NOW()", "Thời điểm đo vẽ trên thực địa")
    ]),
    ("7. BẢNG media_attachments (Tệp Đa Phương Tiện - Hình Ảnh & Ghi Âm)", [
        ("media_id", "UUID", "PK", "DEFAULT gen_random_uuid()", "Mã tệp đa phương tiện"),
        ("household_id", "VARCHAR(20)", "FK", "REFERENCES beneficiaries_households", "Liên kết mã hộ"),
        ("log_id", "UUID", "FK", "REFERENCES monitoring_logs(log_id)", "Liên kết đợt giám sát cụ thể (nếu có)"),
        ("media_type", "VARCHAR(20)", "", "NOT NULL", "Loại tệp: 'IMAGE_PHOTO', 'AUDIO_RECORD', 'DOCUMENT_PDF'"),
        ("local_path", "VARCHAR(255)", "", "NOT NULL", "Đường dẫn lưu trữ cục bộ trên máy chủ VPS"),
        ("cloud_backup_url", "VARCHAR(255)", "", "NULL", "Đường link đồng bộ lưu trữ an toàn trên Google Drive"),
        ("gps_lat", "NUMERIC(10,7)", "", "NULL", "Tọa độ vĩ độ trích xuất từ EXIF ảnh"),
        ("gps_lng", "NUMERIC(10,7)", "", "NULL", "Tọa độ kinh độ trích xuất từ EXIF ảnh"),
        ("watermark_text", "VARCHAR(255)", "", "NULL", "Thông tin đóng dấu watermark trên ảnh (Ngày giờ, Tọa độ, Cán bộ)"),
        ("file_size_bytes", "BIGINT", "", "NOT NULL", "Dung lượng tệp (bytes)")
    ]),
    ("8. BẢNG audit_export_logs (Lịch Sử Xuất Báo Cáo & Gửi Email Định Kỳ)", [
        ("report_id", "UUID", "PK", "DEFAULT gen_random_uuid()", "Mã đợt xuất báo cáo"),
        ("report_type", "VARCHAR(20)", "", "NOT NULL", "Kỳ báo cáo: 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'AD_HOC'"),
        ("generated_by", "UUID", "FK", "REFERENCES sys_users(user_id)", "Người xuất báo cáo hoặc hệ thống tự động sinh (Cronjob)"),
        ("file_format", "VARCHAR(10)", "", "NOT NULL", "Định dạng file: 'PDF', 'EXCEL'"),
        ("recipients_email", "TEXT", "", "NOT NULL", "Danh sách email nhận báo cáo (người quản lý dự án, MCNV, điều phối viên)"),
        ("email_status", "VARCHAR(20)", "", "DEFAULT 'SENT'", "Trạng thái gửi mail: 'SENT', 'FAILED', 'PENDING'"),
        ("sent_at", "TIMESTAMPTZ", "", "DEFAULT NOW()", "Thời điểm gửi email thành công")
    ])
]

curr_r = 5
headers_s3 = ["Tên Trường (Field)", "Kiểu Dữ Liệu (PostgreSQL)", "Khóa", "Ràng Buộc (Constraints)", "Ý Nghĩa Nghiệp Vụ & Ràng Buộc Kỹ Thuật"]

for tbl_name, fields in schema_tables:
    ws3.merge_cells(f"A{curr_r}:E{curr_r}")
    ws3[f"A{curr_r}"] = tbl_name
    ws3[f"A{curr_r}"].font = font_section
    ws3[f"A{curr_r}"].fill = fill_sub_header
    ws3.row_dimensions[curr_r].height = 24
    curr_r += 1
    
    for c_idx, h in enumerate(headers_s3, 1):
        c = ws3.cell(curr_r, c_idx, h)
        c.font = font_header
        c.fill = fill_header
        c.alignment = align_header
        c.border = border_header
    ws3.row_dimensions[curr_r].height = 22
    curr_r += 1
    
    for f in fields:
        ws3.row_dimensions[curr_r].height = 20
        ws3[f"A{curr_r}"] = f[0]
        ws3[f"B{curr_r}"] = f[1]
        ws3[f"C{curr_r}"] = f[2]
        ws3[f"D{curr_r}"] = f[3]
        ws3[f"E{curr_r}"] = f[4]
        
        for c_idx in range(1, 6):
            cell = ws3.cell(curr_r, c_idx)
            cell.font = font_regular
            cell.border = border_cell
            if c_idx in [1, 2]: cell.font = Font(name="Consolas", size=9, bold=(c_idx==1))
            if c_idx in [2, 3, 4]: cell.alignment = align_center
            else: cell.alignment = align_left
        curr_r += 1
    curr_r += 1

col_widths_s3 = [28, 25, 10, 30, 55]
for idx, w in enumerate(col_widths_s3, 1):
    ws3.column_dimensions[get_column_letter(idx)].width = w

# -------------------------------------------------------------
# SHEET 4: Dashboard_Tong_Hop (100% FORMULAS)
# -------------------------------------------------------------
ws4 = wb.create_sheet(title="Dashboard_Tong_Hop")
ws4.views.sheetView[0].showGridLines = True

ws4.merge_cells("A2:H2")
ws4["A2"] = "DASHBOARD QUẢN TRỊ & BÁO CÁO THỐNG KÊ SINH KẾ MCNV"
ws4["A2"].font = font_title
ws4["A2"].alignment = Alignment(horizontal="center", vertical="center")

ws4.merge_cells("A3:H3")
ws4["A3"] = "Dữ liệu thời gian thực được tổng hợp tự động 100% qua công thức liên kết từ Master Data"
ws4["A3"].font = font_subtitle
ws4["A3"].alignment = Alignment(horizontal="center", vertical="center")

kpi_cards = [
    ("A5", "C5", "A6", "C6", "A7", "C7", "TỔNG SỐ HỘ CAN THIỆP", "=COUNTA(Du_Lieu_Master_Chuan_Hoa!H6:H58)", "Hộ gia đình"),
    ("D5", "E5", "D6", "E6", "D7", "E7", "TỔNG KINH PHÍ ĐẦU TƯ", "=SUM(Du_Lieu_Master_Chuan_Hoa!Q6:Q58)", "VND đã duyệt"),
    ("F5", "F5", "F6", "F6", "F7", "F7", "TỶ LỆ PHỤ NỮ HL", '=COUNTIF(Du_Lieu_Master_Chuan_Hoa!K6:K58,"<>Chưa có")/COUNTA(Du_Lieu_Master_Chuan_Hoa!H6:H58)', "% hộ hưởng lợi"),
    ("G5", "H5", "G6", "H6", "G7", "H7", "SỐ XÃ & SỐ THÔN", '="2 Xã / 7 Thôn"', "Địa bàn bao phủ")
]

for t_start, t_end, v_start, v_end, s_start, s_end, title, formula, sub in kpi_cards:
    ws4.merge_cells(f"{t_start}:{t_end}")
    ws4.merge_cells(f"{v_start}:{v_end}")
    ws4.merge_cells(f"{s_start}:{s_end}")
    
    ws4[t_start] = title
    ws4[t_start].font = Font(name=FONT_FAMILY, size=9, bold=True, color="555555")
    ws4[t_start].alignment = align_center
    ws4[t_start].fill = fill_kpi_card
    ws4[t_start].border = border_cell
    
    ws4[v_start] = formula
    ws4[v_start].font = Font(name=FONT_FAMILY, size=16, bold=True, color="1B5E20")
    ws4[v_start].alignment = align_center
    ws4[v_start].fill = fill_kpi_card
    ws4[v_start].border = border_cell
    if "%" in sub:
        ws4[v_start].number_format = "0.0%"
    elif "VND" in sub:
        ws4[v_start].number_format = "#,##0"
        
    ws4[s_start] = sub
    ws4[s_start].font = font_italic
    ws4[s_start].alignment = align_center
    ws4[s_start].fill = fill_kpi_card
    ws4[s_start].border = border_cell

ws4.row_dimensions[5].height = 18
ws4.row_dimensions[6].height = 28
ws4.row_dimensions[7].height = 18

# Table 1: Phân bổ theo 3 loại hình mô hình
ws4.merge_cells("A9:D9")
ws4["A9"] = "BẢNG 1: TỔNG HỢP THEO 3 LOẠI HÌNH SẢN XUẤT"
ws4["A9"].font = font_section

headers_t1 = ["Loại Hình Sản Xuất", "Số Lượng (Hộ/Nhóm)", "Tổng Kinh Phí (VND)", "Tỷ Trọng Ngân Sách"]
for idx, h in enumerate(headers_t1, 1):
    c = ws4.cell(10, idx, h)
    c.font = font_header
    c.fill = fill_header
    c.alignment = align_header
    c.border = border_header
ws4.row_dimensions[10].height = 24

types_meta = [
    (11, "Hộ gia đình cá thể (Loại 1)", "H"),
    (12, "Tổ hợp tác liên kết (Loại 2)", "T"),
    (13, "Nông trại quy mô nhỏ (Loại 3)", "N")
]

for r_idx, label, code in types_meta:
    ws4.row_dimensions[r_idx].height = 20
    ws4[f"A{r_idx}"] = label
    ws4[f"B{r_idx}"] = f'=COUNTIF(Du_Lieu_Master_Chuan_Hoa!B6:B58,"{code}")'
    ws4[f"C{r_idx}"] = f'=SUMIF(Du_Lieu_Master_Chuan_Hoa!B6:B58,"{code}",Du_Lieu_Master_Chuan_Hoa!Q6:Q58)'
    ws4[f"D{r_idx}"] = f'=C{r_idx}/$C$14'
    
    ws4[f"A{r_idx}"].alignment = align_left
    ws4[f"B{r_idx}"].alignment = align_center
    ws4[f"C{r_idx}"].alignment = align_right
    ws4[f"C{r_idx}"].number_format = "#,##0"
    ws4[f"D{r_idx}"].alignment = align_right
    ws4[f"D{r_idx}"].number_format = "0.0%"
    
    for c_i in range(1, 5):
        cell = ws4.cell(r_idx, c_i)
        cell.font = font_regular
        cell.border = border_cell

# Total Table 1
ws4.row_dimensions[14].height = 22
ws4["A14"] = "TỔNG CỘNG THEO LOẠI HÌNH"
ws4["B14"] = "=SUM(B11:B13)"
ws4["C14"] = "=SUM(C11:C13)"
ws4["D14"] = "=SUM(D11:D13)"
for c_i in range(1, 5):
    cell = ws4.cell(14, c_i)
    cell.font = font_bold
    cell.fill = fill_total
    cell.border = border_total
    if c_i == 1: cell.alignment = align_left
    elif c_i == 2: cell.alignment = align_center
    elif c_i == 3:
        cell.alignment = align_right
        cell.number_format = "#,##0"
    elif c_i == 4:
        cell.alignment = align_right
        cell.number_format = "0.0%"

# Table 2: Phân bổ theo Địa Bàn Xã & Thôn
ws4.merge_cells("F9:H9")
ws4["F9"] = "BẢNG 2: PHÂN BỔ THEO XÃ & THÔN"
ws4["F9"].font = font_section

headers_t2 = ["Địa Bàn (Xã / Thôn)", "Số Hộ", "Kinh Phí (VND)"]
for idx, h in enumerate(headers_t2, 6):
    c = ws4.cell(10, idx, h)
    c.font = font_header
    c.fill = fill_header
    c.alignment = align_header
    c.border = border_header

villages_meta = [
    (11, "Hướng Phùng - Thôn Hướng Sơn", "Hướng Sơn"),
    (12, "Hướng Phùng - Thôn Hướng Linh", "Hướng Linh"),
    (13, "Hướng Phùng - Thôn Hồ Mới", "Hồ Mới"),
    (14, "Hướng Phùng - Thôn Chênh Vênh", "Chênh Vênh"),
    (15, "Hướng Phùng - Thôn Doa Cũ", "Doa Cũ"),
    (16, "Hướng Lập - Thôn Trăng - Tà Rùng", "Trăng - Tà Rùng"),
    (17, "Hướng Lập - Thôn Ka Tiêng", "Ka Tiêng - Tà Rùng")
]

for r_idx, label, v_name in villages_meta:
    ws4.row_dimensions[r_idx].height = 20
    ws4[f"F{r_idx}"] = label
    ws4[f"G{r_idx}"] = f'=COUNTIF(Du_Lieu_Master_Chuan_Hoa!G$6:G$58,"{v_name}")'
    ws4[f"H{r_idx}"] = f'=SUMIF(Du_Lieu_Master_Chuan_Hoa!G$6:G$58,"{v_name}",Du_Lieu_Master_Chuan_Hoa!Q$6:Q$58)'
    
    ws4[f"F{r_idx}"].alignment = align_left
    ws4[f"G{r_idx}"].alignment = align_center
    ws4[f"H{r_idx}"].alignment = align_right
    ws4[f"H{r_idx}"].number_format = "#,##0"
    
    for c_i in range(6, 9):
        cell = ws4.cell(r_idx, c_i)
        cell.font = font_regular
        cell.border = border_cell

# Total Table 2
ws4.row_dimensions[18].height = 22
ws4["F18"] = "TỔNG CỘNG 7 THÔN"
ws4["G18"] = "=SUM(G11:G17)"
ws4["H18"] = "=SUM(H11:H17)"
for c_i in range(6, 9):
    cell = ws4.cell(18, c_i)
    cell.font = font_bold
    cell.fill = fill_total
    cell.border = border_total
    if c_i == 6: cell.alignment = align_left
    elif c_i == 7: cell.alignment = align_center
    elif c_i == 8:
        cell.alignment = align_right
        cell.number_format = "#,##0"

# Table 3: Cơ cấu Nhóm Ngành Sinh Kế
ws4.merge_cells("A16:D16")
ws4["A16"] = "BẢNG 3: CƠ CẤU THEO NHÓM NGÀNH SINH KẾ"
ws4["A16"].font = font_section

headers_t3 = ["Nhóm Ngành Sinh Kế", "Số Hộ Can Thiệp", "Tổng Kinh Phí (VND)", "Tỷ Lệ Số Hộ"]
for idx, h in enumerate(headers_t3, 1):
    c = ws4.cell(17, idx, h)
    c.font = font_header
    c.fill = fill_header
    c.alignment = align_header
    c.border = border_header
ws4.row_dimensions[17].height = 24

livelihood_groups = [
    (18, "Nuôi lợn (thương phẩm & lợn nái giống)", "Nuôi lợn"),
    (19, "Nuôi bò cỏ sinh sản", "Nuôi bò"),
    (20, "Nuôi gà thả vườn/thả đồi", "Nuôi gà"),
    (21, "Nuôi gia cầm khác (ngan, vịt)", "Nuôi gia cầm khác"),
    (22, "Nuôi cá nước ngọt", "Nuôi cá"),
    (23, "Trồng cà phê", "Trồng cà phê"),
    (24, "Trồng lạc cao sản", "Trồng lạc"),
    (25, "Vườn rau dinh dưỡng", "Vườn rau"),
    (26, "Kinh doanh nhỏ & Nông sản du lịch", "Kinh doanh nhỏ"),
    (27, "Dịch vụ làm đẹp (Make-up, Nail)", "Dịch vụ làm đẹp"),
    (28, "Mô hình kết hợp (VAC, Vườn-Chuồng)", "Mô hình kết hợp")
]

for r_idx, label, group_name in livelihood_groups:
    ws4.row_dimensions[r_idx].height = 20
    ws4[f"A{r_idx}"] = label
    ws4[f"B{r_idx}"] = f'=COUNTIF(Du_Lieu_Master_Chuan_Hoa!O$6:O$58,"{group_name}")'
    ws4[f"C{r_idx}"] = f'=SUMIF(Du_Lieu_Master_Chuan_Hoa!O$6:O$58,"{group_name}",Du_Lieu_Master_Chuan_Hoa!Q$6:Q$58)'
    ws4[f"D{r_idx}"] = f'=B{r_idx}/$B$29'
    
    ws4[f"A{r_idx}"].alignment = align_left
    ws4[f"B{r_idx}"].alignment = align_center
    ws4[f"C{r_idx}"].alignment = align_right
    ws4[f"C{r_idx}"].number_format = "#,##0"
    ws4[f"D{r_idx}"].alignment = align_right
    ws4[f"D{r_idx}"].number_format = "0.0%"
    
    for c_i in range(1, 5):
        cell = ws4.cell(r_idx, c_i)
        cell.font = font_regular
        cell.border = border_cell

# Total Table 3
ws4.row_dimensions[29].height = 22
ws4["A29"] = "TỔNG CỘNG 11 NHÓM NGÀNH"
ws4["B29"] = "=SUM(B18:B28)"
ws4["C29"] = "=SUM(C18:C28)"
ws4["D29"] = "=SUM(D18:D28)"
for c_i in range(1, 5):
    cell = ws4.cell(29, c_i)
    cell.font = font_bold
    cell.fill = fill_total
    cell.border = border_total
    if c_i == 1: cell.alignment = align_left
    elif c_i == 2: cell.alignment = align_center
    elif c_i == 3:
        cell.alignment = align_right
        cell.number_format = "#,##0"
    elif c_i == 4:
        cell.alignment = align_right
        cell.number_format = "0.0%"

col_widths_s4 = [36, 18, 22, 18, 6, 32, 14, 20]
for idx, w in enumerate(col_widths_s4, 1):
    ws4.column_dimensions[get_column_letter(idx)].width = w

# -------------------------------------------------------------
# SHEET 5: Du_Toan_Ngan_Sach_3_Nam
# -------------------------------------------------------------
ws5 = wb.create_sheet(title="Du_Toan_Ngan_Sach_3_Nam")
ws5.views.sheetView[0].showGridLines = True

ws5.merge_cells("A2:I2")
ws5["A2"] = "DỰ TOÁN NGÂN SÁCH ĐẦU TƯ & VẬN HÀNH HỆ THỐNG TRONG 3 NĂM (2026 - 2029)"
ws5["A2"].font = font_title
ws5["A2"].alignment = Alignment(horizontal="center", vertical="center")

ws5.merge_cells("A3:I3")
ws5["A3"] = "Tiến độ lập trình: Tối đa 01 tháng (4 tuần) | Tiền công trọn gói: 30 triệu VND (Net chưa bao gồm Thuế TNCN 10%) | Thuê bao 3 năm tách riêng"
ws5["A3"].font = font_subtitle
ws5["A3"].alignment = Alignment(horizontal="center", vertical="center")

headers_s5 = ["STT", "Hạng Mục Đầu Tư / Chi Phí", "Đơn Vị Tính", "Số Lượng", "Đơn Giá (VND/Năm)", "Năm 1 (2026-2027)", "Năm 2 (2027-2028)", "Năm 3 (2028-2029)", "Tổng Chi Phí 3 Năm (VND)"]

for idx, h in enumerate(headers_s5, 1):
    c = ws5.cell(5, idx, h)
    c.font = font_header
    c.fill = fill_header
    c.alignment = align_header
    c.border = border_header
ws5.row_dimensions[5].height = 28

cost_items = [
    # PHẦN A: CHI PHÍ THUÊ BAO HẠ TẦNG & AI (3 NĂM) - Chi trả hàng năm độc lập
    (6, "A.1", "Máy chủ Cloud VPS (2 vCPU, 4GB RAM, NVMe SSD, Docker/PostGIS)", "Năm", 1, 1000000, "RECURRING"),
    (7, "A.2", "Tên miền định danh bảo mật quốc gia/quốc tế (kèm SSL miễn phí)", "Năm", 1, 350000, "RECURRING"),
    (8, "A.3", "Chi phí API AI thông minh (Whisper Speech-to-Text, OCR, Trợ lý phân tích)", "Năm", 1, 1000000, "RECURRING"),
    
    # PHẦN B: TIỀN CÔNG LẬP TRÌNH PHÁT TRIỂN TRỌN GÓI (Tiến độ tối đa 01 tháng)
    (9, "B.1", "Phát triển App Di động Đa nền tảng (Android APK & iOS/Web PWA, Offline-First, OTA Auto-update)", "Gói", 1, 10000000, "DEV"),
    (10, "B.2", "Xây dựng Backend REST API, CSDL PostgreSQL 16 + PostGIS & Phân quyền RBAC đa cấp", "Gói", 1, 8000000, "DEV"),
    (11, "B.3", "Module Bản đồ GIS Hiện trường (Vẽ Point/Line/Polygon, tự động tính diện tích ST_Area)", "Gói", 1, 4000000, "DEV"),
    (12, "B.4", "Module Đa phương tiện Thông minh (Chụp ảnh đóng dấu Watermark GPS, Ghi âm & Tích hợp AI)", "Gói", 1, 3000000, "DEV"),
    (13, "B.5", "Module Dashboard Quản trị & Tự động xuất/gửi Email báo cáo định kỳ (Tuần/Tháng/Quý)", "Gói", 1, 3000000, "DEV"),
    (14, "B.6", "Thiết lập Kho mã nguồn GitHub Monorepo, Pipeline CI/CD tự động & GitHub Releases OTA", "Gói", 1, 2000000, "DEV"),
]

for r_idx, stt, name, unit, qty, unit_price, cost_type in cost_items:
    ws5.row_dimensions[r_idx].height = 20
    ws5[f"A{r_idx}"] = stt
    ws5[f"B{r_idx}"] = name
    ws5[f"C{r_idx}"] = unit
    ws5[f"D{r_idx}"] = qty
    ws5[f"E{r_idx}"] = unit_price
    
    if cost_type == "RECURRING":
        ws5[f"F{r_idx}"] = f"=D{r_idx}*E{r_idx}"
        ws5[f"G{r_idx}"] = f"=D{r_idx}*E{r_idx}"
        ws5[f"H{r_idx}"] = f"=D{r_idx}*E{r_idx}"
    else: # DEV (one-off in year 1)
        ws5[f"F{r_idx}"] = f"=D{r_idx}*E{r_idx}"
        ws5[f"G{r_idx}"] = 0
        ws5[f"H{r_idx}"] = 0
        
    ws5[f"I{r_idx}"] = f"=SUM(F{r_idx}:H{r_idx})"
    
    ws5[f"A{r_idx}"].alignment = align_center
    ws5[f"B{r_idx}"].alignment = align_left
    ws5[f"C{r_idx}"].alignment = align_center
    ws5[f"D{r_idx}"].alignment = align_center
    ws5[f"E{r_idx}"].alignment = align_right
    ws5[f"E{r_idx}"].number_format = "#,##0"
    
    for c_let in ["F", "G", "H", "I"]:
        ws5[f"{c_let}{r_idx}"].alignment = align_right
        ws5[f"{c_let}{r_idx}"].number_format = "#,##0"
        
    for c_i in range(1, 10):
        cell = ws5.cell(r_idx, c_i)
        cell.font = font_regular
        cell.border = border_cell

# Subtotal Rows
# Row 15: Subtotal Phần A (Thuê bao & AI)
ws5.row_dimensions[15].height = 22
ws5.merge_cells("A15:E15")
ws5["A15"] = "CỘNG PHẦN A: THUÊ BAO HẠ TẦNG & AI (3 NĂM)"
ws5["A15"].font = font_bold
ws5["A15"].alignment = align_header
ws5["A15"].fill = fill_sub_header
ws5["A15"].border = border_header
for c_i in range(1, 6):
    ws5.cell(15, c_i).border = border_header
    ws5.cell(15, c_i).fill = fill_sub_header

ws5["F15"] = "=SUM(F6:F8)"
ws5["G15"] = "=SUM(G6:G8)"
ws5["H15"] = "=SUM(H6:H8)"
ws5["I15"] = "=SUM(I6:I8)"

for c_let in ["F", "G", "H", "I"]:
    c = ws5[f"{c_let}15"]
    c.font = font_bold
    c.alignment = align_right
    c.fill = fill_sub_header
    c.border = border_header
    c.number_format = "#,##0"

# Row 16: Subtotal Phần B - Net Tiền công trọn gói
ws5.row_dimensions[16].height = 22
ws5.merge_cells("A16:E16")
ws5["A16"] = "CỘNG PHẦN B: TIỀN CÔNG LẬP TRÌNH TRỌN GÓI (NET THỰC NHẬN)"
ws5["A16"].font = font_bold
ws5["A16"].alignment = align_header
ws5["A16"].fill = fill_sub_header
ws5["A16"].border = border_header
for c_i in range(1, 6):
    ws5.cell(16, c_i).border = border_header
    ws5.cell(16, c_i).fill = fill_sub_header

ws5["F16"] = "=SUM(F9:F14)"
ws5["G16"] = "=SUM(G9:G14)"
ws5["H16"] = "=SUM(H9:H14)"
ws5["I16"] = "=SUM(I9:I14)"

for c_let in ["F", "G", "H", "I"]:
    c = ws5[f"{c_let}16"]
    c.font = font_bold
    c.alignment = align_right
    c.fill = fill_sub_header
    c.border = border_header
    c.number_format = "#,##0"

# Row 17: Thuế TNCN (10% khấu trừ tại nguồn nộp NSNN theo quy định)
ws5.row_dimensions[17].height = 20
ws5["A17"] = "B.7"
ws5["B17"] = "Thuế Thu nhập Cá nhân (TNCN 10% khấu trừ tại nguồn nộp NSNN theo quy định)"
ws5["C17"] = "Thuế"
ws5["D17"] = 1
ws5["E17"] = "=F16*0.1"
ws5["F17"] = "=E17"
ws5["G17"] = 0
ws5["H17"] = 0
ws5["I17"] = "=F17"

ws5["A17"].alignment = align_center
ws5["B17"].alignment = align_left
ws5["C17"].alignment = align_center
ws5["D17"].alignment = align_center
ws5["E17"].alignment = align_right
ws5["E17"].number_format = "#,##0"

for c_let in ["F", "G", "H", "I"]:
    ws5[f"{c_let}17"].alignment = align_right
    ws5[f"{c_let}17"].number_format = "#,##0"

for c_i in range(1, 10):
    cell = ws5.cell(17, c_i)
    cell.font = font_regular
    cell.border = border_cell

# Row 18: Tổng tiền công bao gồm thuế TNCN (Gross)
ws5.row_dimensions[18].height = 22
ws5.merge_cells("A18:E18")
ws5["A18"] = "TỔNG TIỀN CÔNG LẬP TRÌNH BAO GỒM THUẾ TNCN (GROSS)"
ws5["A18"].font = font_bold
ws5["A18"].alignment = align_header
ws5["A18"].fill = PatternFill(start_color="FFF3E0", end_color="FFF3E0", fill_type="solid")
ws5["A18"].border = border_cell
for c_i in range(1, 6):
    ws5.cell(18, c_i).border = border_cell
    ws5.cell(18, c_i).fill = PatternFill(start_color="FFF3E0", end_color="FFF3E0", fill_type="solid")

ws5["F18"] = "=F16+F17"
ws5["G18"] = 0
ws5["H18"] = 0
ws5["I18"] = "=F18"

for c_let in ["F", "G", "H", "I"]:
    c = ws5[f"{c_let}18"]
    c.font = font_bold
    c.alignment = align_right
    c.fill = PatternFill(start_color="FFF3E0", end_color="FFF3E0", fill_type="solid")
    c.border = border_cell
    c.number_format = "#,##0"

# Row 19: Tổng ngân sách toàn bộ dự án 3 năm (Phương án Net + Thuê bao)
ws5.row_dimensions[19].height = 24
ws5.merge_cells("A19:E19")
ws5["A19"] = "TỔNG DỰ TOÁN TOÀN BỘ 3 NĂM (PHƯƠNG ÁN NET + THUÊ BAO) (VND)"
ws5["A19"].font = font_bold
ws5["A19"].alignment = align_header
ws5["A19"].fill = fill_total
ws5["A19"].border = border_total
for c_i in range(1, 6):
    ws5.cell(19, c_i).border = border_total
    ws5.cell(19, c_i).fill = fill_total

ws5["F19"] = "=F15+F16"
ws5["G19"] = "=G15+G16"
ws5["H19"] = "=H15+H16"
ws5["I19"] = "=I15+I16"

for c_let in ["F", "G", "H", "I"]:
    c = ws5[f"{c_let}19"]
    c.font = font_bold
    c.alignment = align_right
    c.fill = fill_total
    c.border = border_total
    c.number_format = "#,##0"

# Row 20: Tổng ngân sách toàn bộ dự án 3 năm (Phương án Gross bao gồm Thuế TNCN)
ws5.row_dimensions[20].height = 24
ws5.merge_cells("A20:E20")
ws5["A20"] = "TỔNG DỰ TOÁN TOÀN BỘ 3 NĂM (BAO GỒM CẢ THUẾ TNCN) (VND)"
ws5["A20"].font = font_bold
ws5["A20"].alignment = align_header
ws5["A20"].fill = fill_total
ws5["A20"].border = border_total
for c_i in range(1, 6):
    ws5.cell(20, c_i).border = border_total
    ws5.cell(20, c_i).fill = fill_total

ws5["F20"] = "=F15+F18"
ws5["G20"] = "=G15+G18"
ws5["H20"] = "=H15+H18"
ws5["I20"] = "=I15+I18"

for c_let in ["F", "G", "H", "I"]:
    c = ws5[f"{c_let}20"]
    c.font = font_bold
    c.alignment = align_right
    c.fill = fill_total
    c.border = border_total
    c.number_format = "#,##0"

col_widths_s5 = [6, 44, 10, 8, 18, 16, 16, 16, 20]
for idx, w in enumerate(col_widths_s5, 1):
    ws5.column_dimensions[get_column_letter(idx)].width = w

# Save to destination
output_excel_path = r"C:\Users\User\OneDrive\Webapp\SinhKe_MCNV\De Xuat xay dung App\Du_Lieu_Chuan_Hoa_Va_Thiet_Ke_CSDL_SinhKe_MCNV.xlsx"
wb.save(output_excel_path)
print("SUCCESS: Excel generated successfully!")

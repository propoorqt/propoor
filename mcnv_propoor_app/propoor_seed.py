# -*- coding: utf-8 -*-
"""Idempotent seeding of normalized PRO-POOR data (5 blocks, 15 villages, 18 indicators,
coordination board, activities, budget, and 53 beneficiary entities)."""
import json
from datetime import datetime
from sqlalchemy.orm import Session
from models import (
    ActivityEvaluation, Commune, Village, Household, LivelihoodModel, SupportPackage,
    TargetGroup, MeIndicator, MePeriodicRecord, CoordinationMember,
    ProjectActivity, BudgetItem,
)

# 15 merged villages from Data/Thông tin các thôn sau sáp nhập_updated.xlsx
# (commune_code, existing_code_or_new, short_code, name_vi, name_en, old_villages, total_hh, poor_hh, leader_name, leader_phone)
MERGED_VILLAGES = [
    ("HP", "HL", "HP01", "Hướng Linh", "Huong Linh", "Xa Bai + Hoong Mới", 290, 90, "Lê Thị Hướng Linh", "0379266784"),
    ("HP", "HP02", "HP02", "Coóc", "Cooc", "Miệt - Pa công + Cooc", 193, 60, "Hồ Văn Triền", "0348998781"),
    ("HP", "HP03", "HP03", "Cát Trĩa", "Cat Tria", "Cát + Trĩa", 165, 79, "Hồ Văn Nã", "0787574414"),
    ("HP", "HM", "HP04", "Hồ Mới", "Ho Moi", "Hồ + Mới", 162, 49, "Hồ Văn Liêu", "0961364708"),
    ("HP", "HS", "HP05", "Hướng Sơn", "Huong Son", "Raly - Rào + Nguồn rào - Pin", 309, 81, "Hồ Văn Năm", "0336150035"),
    ("HP", "HP06", "HP06", "Miệt", "Miet", "Miệt Cũ", 86, 25, "Hồ Văn Thưng", "0385659025"),
    ("HP", "HP07", "HP07", "Phùng Lâm", "Phung Lam", "Hướng Choa + Phùng Lâm", 200, 6, "Trần Văn Nhơn", "0382218307"),
    ("HP", "CV", "HP08", "Xa Ry", "Xa Ry", "Xa Ry + Hướng Phú + Chênh Vênh", 491, 16, "Hồ Văn Chinh", "0387845216"),
    ("HP", "HP09", "HP09", "Cheng", "Cheng", "Bụt Việt + Đại Độ + Cheng", 326, 18, "Hồ Văn Yên", "0988938290"),
    ("HP", "DC", "HP10", "Doa Mã Lai", "Doa Ma Lai", "Doa cũ + Hướng Hải + Mã Lai Pun", 366, 11, "Hồ Văn Nầm", "0947537157"),
    ("HP", "HP11", "HP11", "Cợp", "Cop", "Kợp + Cổ Nhổi", 336, 8, "Võ Thị Hương Quế", "0947208336"),
    ("HL", "KT", "HL01", "Tà Rùng", "Ta Rung", "Tà Rùng + Ka Tiêng + Xà Đưng + Tà Puồng", 350, 123, "Hồ Văn Dinh", "0971507781"),
    ("HL", "TR", "HL02", "A Xóc - Cha Lỳ", "A Xoc - Cha Ly", "A Xóc - Cha Lỳ + Trăng", 143, 36, "Hồ Văn Loan", "0348914555"),
    ("HL", "HL03", "HL03", "Cuôi - Tri", "Cuoi - Tri", "Cượp - Cuôi + Tri", 116, 40, "Hồ Văn Thạch", "0364255234"),
    ("HL", "HL04", "HL04", "Cù Bai", "Cu Bai", "Cù Bai + Sê Pu - Tà Păng", 218, 84, "Hồ Văn Đương", "0372604973"),
]

TARGET_GROUPS_DATA = [
    ("THT", 1, "Tổ hợp tác", "Cooperative Groups",
     "Nhóm/Tổ hợp tác sản xuất kinh doanh tập thể (VD: THT Vườn ươm keo giống Hồ)",
     "Collective production & business cooperative groups (e.g. Ho Acacia Nursery)",
     "Tổ hợp tác", "Cooperative", "/static/images/groups/tht.jpg"),
    ("HO", 2, "Hộ cá thể (SXNN & phi NN)", "Individual Households",
     "Hộ phụ nữ nghèo/cận nghèo DTTS nhận hỗ trợ sinh kế nông nghiệp & phi nông nghiệp",
     "Poor/near-poor ethnic minority women households supported in agri/non-agri livelihoods",
     "Hộ gia đình", "Household", "/static/images/groups/ho.jpg"),
    ("NT", 3, "SX&KD nông trại", "Smallholder Farms",
     "Hộ phát triển mô hình nông trại / vườn rau quy mô nhỏ, cung ứng giống tại chỗ",
     "Small-scale commercial farms & vegetable gardens supplying local breeds/seeds",
     "Hộ nông trại", "Farm", "/static/images/groups/nt.jpg"),
    ("MN", 4, "Trường Mầm non", "Kindergartens",
     "Trường/điểm trường mầm non bán trú (bữa ăn dinh dưỡng 3-5 tuổi & vườn rau trường học)",
     "Boarding kindergartens (nutritious meals for 3-5 yr children & school gardens)",
     "Trường / Điểm trường", "School", "/static/images/groups/mn.jpg"),
]

INDICATORS_DATA = [
    ("CS-C01", "Chung", "NT,HO,THT", "1 lần (Đầu kỳ)", "Phân loại hộ (Nghèo / Cận nghèo / TB) & thông tin nhân khẩu", "Household poverty classification & demographics", "Loại hộ / Người", "Theo rà soát 2025", "Cập nhật hộ thoát nghèo", "Bảng Cha", "Văn kiện & M&E.xlsx"),
    ("CS-C02", "Chung", "NT,HO,THT", "1 lần (Theo đợt)", "Kinh phí hỗ trợ dự án & Vốn đối ứng của đối tượng", "Project support budget & counterpart contribution", "VNĐ", "0", "Giải ngân đúng định mức", "Bảng Con", "DS Đợt 1, Đợt 2, Nông trại"),
    ("CS-C03", "Chung", "NT,HO", "Theo giai đoạn (Năm)", "Thu nhập tiền mặt của phụ nữ / hộ hưởng lợi & % tăng thu nhập", "Cash income & % income increase", "VNĐ/năm & %", "Khảo sát BL 06/2026", "Tăng >= 20% (300 phụ nữ)", "Bảng Chắt", "Văn kiện Bảng 1 & KQ1"),
    ("CS-C04", "Chung", "NT,HO,THT", "Theo giai đoạn (Năm)", "Tình trạng duy trì mô hình sinh kế bền vững sau 18 tháng", "Livelihood model sustainability after 18 months", "Có/Không (Số MH)", "0", ">= 15 mô hình duy trì", "Bảng Chắt", "Văn kiện KQ1 & Bảng 1"),
    ("CS-C05", "Chung", "NT,HO", "Theo giai đoạn (BL/ML/EL)", "Điểm số đa dạng khẩu phần ăn hộ gia đình (HDDS)", "Household Dietary Diversity Score (HDDS)", "Điểm (0-12)", "6.36 điểm", "Tăng 25% (~7.95 điểm)", "Bảng Chắt", "Văn kiện KQ2 & Baseline"),
    ("CS-C06", "Chung", "NT,HO", "Theo giai đoạn (BL/ML/EL)", "Tỷ lệ hộ thiếu lương thực mùa giáp hạt / mất ANLT (FIES)", "Food insecurity / lean-season shortage rate (FIES)", "% hộ", "48.78% vừa; 5.69% nặng", "Giảm 30%", "Bảng Chắt", "Văn kiện Bảng 1 & Baseline"),
    ("CS-C07", "Chung", "NT,HO", "Theo giai đoạn (6 tháng)", "Số hộ tiếp cận thực phẩm an toàn, giàu dinh dưỡng", "Households accessing safe & nutritious food", "Số hộ", "Theo BL 06/2026", "Tăng qua tự SX & địa phương", "Bảng Chắt", "Văn kiện KQ2"),
    ("CS-C08", "Chung", "ALL", "Theo giai đoạn (BL/ML/EL)", "Số buổi tập huấn, chuyển giao kỹ thuật & hướng dẫn hiện trường", "Technical training & field coaching sessions", "Buổi / Lượt người", "0", "Đủ 100% theo kế hoạch", "Bảng Con", "Kế hoạch hoạt động"),
    ("CS-C09", "Chung", "ALL", "Theo giai đoạn (BL/ML/EL)", "Tỷ lệ phụ nữ DTTS tham gia trực tiếp & làm chủ mô hình", "% ethnic minority women directly participating & leading", "% phụ nữ", "0", ">= 70% nữ tham gia", "Bảng Chắt", "Văn kiện PRO-POOR"),
    ("CS-C10", "Chung", "NT,HO,THT", "Theo giai đoạn (BL/ML/EL)", "Mức độ hài lòng & khả năng tự chủ vận hành mô hình", "Beneficiary satisfaction & self-management score", "Điểm (1-5)", "Chưa đánh giá", ">= 4.0 / 5 điểm", "Bảng Chắt", "Khảo sát ML/EL"),
    ("CS-NT01", "Riêng", "NT", "1 lần (Thiết lập)", "Loại hình SX&KD nông trại & quy mô ban đầu (đàn giống, chuồng trại)", "Farm business type & initial scale", "Mô tả / Con", "Chưa có / Nhỏ lẻ", "Hoàn thiện chuồng & đàn giống", "Bảng Con", "M&E.xlsx & Kinh phí NT"),
    ("CS-NT02", "Riêng", "NT", "Theo giai đoạn (6 tháng)", "Số con giống / sản phẩm cung ứng tại chỗ & doanh thu nông trại", "Local breeding stock supplied & farm revenue", "Con / VNĐ", "0", "Cung ứng giống tại xã", "Bảng Chắt", "Kinh phí_Mô hình nông trại"),
    ("CS-NT03", "Riêng", "NT", "Theo giai đoạn (BL/ML/EL)", "Số hộ nghèo/cận nghèo được nông trại hướng dẫn kỹ thuật & hỗ trợ giống", "Poor households coached & supplied by farm", "Số hộ", "0", ">= 5 hộ/nông trại", "Bảng Chắt", "M&E Nông trại"),
    ("CS-NT04", "Riêng", "NT", "Theo giai đoạn (Quý/BL/ML/EL)", "An toàn sinh học, xử lý chất thải chăn nuôi & vườn rau sạch", "Biosecurity, waste treatment & clean garden", "Đạt / Chưa đạt", "Chưa đạt", "100% đạt chuẩn VSMT", "Bảng Chắt", "Giám sát hiện trường"),
    ("CS-NT05", "Riêng", "NT", "Theo giai đoạn (BL/ML/EL)", "Lợi nhuận ròng mô hình nông trại & tái đầu tư mở rộng quy mô", "Farm net profit & reinvestment", "VNĐ/năm", "0", "Có lãi & tái đầu tư", "Bảng Chắt", "Báo cáo SXKD NT"),
    ("CS-HO01", "Riêng", "HO", "1 lần (Đăng ký)", "Tên mô hình sinh kế & diện tích (ha/m²) đăng ký thực hiện", "Registered livelihood model & area", "Mô hình / ha", "0", "100 hộ/năm (300 hộ/3 năm)", "Bảng Con", "M&E.xlsx & DS Đợt 1, 2"),
    ("CS-HO02", "Riêng", "HO", "Theo giai đoạn (Quý/6T)", "Tỷ lệ sống / phát triển đàn vật nuôi, cây trồng tại hộ", "Livestock/crop survival & growth rate", "% / Số lượng", "Khi bàn giao", "Duy trì & nhân đàn ổn định", "Bảng Chắt", "M&E - PROPOOR.xlsx"),
    ("CS-HO03", "Riêng", "HO", "Theo giai đoạn (BL/ML/EL)", "Sản lượng thu hoạch / tăng trọng bình quân tại hộ", "Average harvest yield / livestock weight gain", "Kg / Con / Vụ", "0", "Đạt định mức kỹ thuật", "Bảng Chắt", "Nhật ký hộ hưởng lợi"),
    ("CS-HO04", "Riêng", "HO", "Theo giai đoạn (Quý/BL/ML/EL)", "Áp dụng quy trình kỹ thuật, chuồng trại & tiêm phòng vắc-xin", "Technical compliance, housing & vaccination", "% đạt yêu cầu", "Chưa đồng bộ", ">= 85% hộ tuân thủ", "Bảng Chắt", "Giám sát thú y/khuyến nông"),
    ("CS-HO05", "Riêng", "HO", "Theo giai đoạn (BL/ML/EL)", "Giá trị thực phẩm tự cung tự cấp & phần bán ra tăng thu nhập", "Self-consumption value & cash sales income", "VNĐ/tháng", "Theo BL 06/2026", "Tăng >= 20% so với đầu kỳ", "Bảng Chắt", "Khảo sát ML/EL"),
    ("CS-THT01", "Riêng", "THT", "1 lần (Thành lập)", "Số thành viên THT (tổng, nữ DTTS, hộ nghèo) & quy mô cơ sở (m²)", "Cooperative members & facility area", "Người / m²", "08 TV (4 nữ, 6 nghèo)", "Duy trì 08 TV / 1.000 m²", "Bảng Cha/Con", "KH SXKD THT Hồ"),
    ("CS-THT02", "Riêng", "THT", "Theo giai đoạn (Vụ/Năm)", "Sản lượng cây giống/sản phẩm, Doanh thu, Lợi nhuận & TN bình quân TV", "Seedling output, revenue, profit & member income", "Cây / VNĐ", "0", "50-60k cây; DT 53tr/năm 1", "Bảng Chắt", "KH SXKD THT Hồ (Bảng 1)"),
    ("CS-THT03", "Riêng", "THT", "Theo giai đoạn (BL/ML/EL)", "Tỷ lệ cây giống / sản phẩm đạt chuẩn xuất vườn & tỷ lệ hao hụt", "Qualified seedling rate & loss rate", "% đạt chuẩn", "0", ">= 85% đạt chuẩn", "Bảng Chắt", "Biên bản nghiệm thu vườn ươm"),
    ("CS-THT04", "Riêng", "THT", "Theo giai đoạn (Quý/BL/ML/EL)", "Quy chế hoạt động, sổ sách tài chính & quỹ dự phòng THT", "Cooperative bylaws, bookkeeping & reserve fund", "Có/Không (Mức độ)", "Mới thành lập", "Ghi chép đầy đủ, minh bạch", "Bảng Chắt", "Giám sát vận hành THT"),
    ("CS-THT05", "Riêng", "THT", "Theo giai đoạn (BL/ML/EL)", "Số đầu mối / hợp đồng tiêu thụ sản phẩm ổn định", "Stable buyers / off-take contracts", "Đầu mối / HĐ", "0", ">= 2 đầu mối ổn định", "Bảng Chắt", "Báo cáo thị trường THT"),
    ("CS-MN01", "Riêng", "MN", "Theo giai đoạn (Học kỳ)", "Số trường/điểm trường & số trẻ 3-5 tuổi ăn bán trú", "Kindergartens & boarding children (3-5 yrs)", "Trường / Trẻ", "2 trường ưu tiên", "Mở rộng bữa ăn bán trú", "Bảng Chắt", "M&E.xlsx & Baseline"),
    ("CS-MN02", "Riêng", "MN", "Theo giai đoạn (Học kỳ)", "Tỷ lệ trẻ em mầm non bán trú tiếp cận bữa ăn dinh dưỡng học đường", "% boarding children accessing nutritious school meals", "% trẻ em", "Chưa đạt chuẩn", ">= 90%", "Bảng Chắt", "Văn kiện KQ2"),
    ("CS-MN03", "Riêng", "MN", "Theo giai đoạn (Học kỳ/BL/ML/EL)", "Tỷ lệ trẻ 3-5 tuổi cải thiện cân nặng/chiều cao (giảm suy dinh dưỡng)", "% children improving weight/height status", "% trẻ cải thiện", "Theo BL đầu năm", "Giảm tỷ lệ SDD hàng năm", "Bảng Chắt", "Sổ theo dõi sức khỏe MN"),
    ("CS-MN04", "Riêng", "MN", "Theo giai đoạn (Quý/Học kỳ)", "Diện tích & sản lượng rau sạch vườn trường phục vụ bữa ăn bán trú", "School garden area & clean vegetable yield", "m² / Kg/tháng", "0", "Đáp ứng >= 30% rau xanh", "Bảng Chắt", "Nhật ký bếp ăn bán trú"),
    ("CS-MN05", "Riêng", "MN", "Theo giai đoạn (Học kỳ/BL/ML/EL)", "Số lượt phụ huynh & giáo viên thực hành chế biến bữa ăn dinh dưỡng", "Parents & teachers trained in nutritious meal prep", "Lượt người", "0", "100% cô nuôi & đại diện PH", "Bảng Chắt", "Biên bản tập huấn MN"),
]

COORDINATION_DATA = [
    ("Lộc Vũ Trung", "MCNV", "Quản trị & Điều phối hệ thống (Phân quyền)", "0912345678", "trung.locvu@mcnv-propoor.vn", "", "", "", True, "Người phân quyền hệ thống"),
    ("Nguyễn Thanh Tùng", "MCNV", "Điều phối viên dự án", "", "thanhtung@mcnv.vn", "", "", "", True, "Người phân quyền hệ thống"),
    ("Nguyễn Thị Lan Phương", "MCNV", "Quản lý tài chính", "0916840098", "lanphuong@mcnv.vn", "", "", "", False, "Quản lý tài chính MCNV — Văn phòng Đông Hà, tỉnh Quảng Trị"),
    ("Trần Ngọc Lân", "Sở Ngoại vụ tỉnh QT", "Thành viên Tổ điều phối", "0913485885", "", "045069003875", "3800913485885", "Agribank", False, "Tổ điều phối PRO-POOR"),
    ("Thái Hữu Liêu", "Sở Ngoại vụ tỉnh QT", "Thành viên Tổ điều phối", "0905086686", "", "045077007814", "5400016669", "BIDV", False, "Tổ điều phối PRO-POOR"),
    ("Đinh Phúc", "UBND xã Hướng Lập", "Thành viên Tổ điều phối", "0915014089", "", "045075005783", "0915014089", "MB", False, "Tổ điều phối PRO-POOR"),
    ("Hồ Duy Tuấn", "UBND xã Hướng Phùng", "Thành viên Tổ điều phối", "0989483051", "", "045085006816", "3907215006611", "Agribank", False, "Tổ điều phối PRO-POOR"),
    ("Nguyễn Thị Đức Hạnh", "Sở Ngoại vụ tỉnh QT", "Thành viên Tổ điều phối", "0982929129", "", "045184008047", "5400518411", "BIDV", False, "Tổ điều phối PRO-POOR"),
    ("Hà Ngọc Dương", "UBND xã Hướng Phùng", "Thành viên Tổ điều phối", "0979630234", "", "045083008244", "3907205058886", "Agribank", False, "Tổ điều phối PRO-POOR"),
    ("Châu Khánh Lộc", "UBND xã Hướng Lập", "Thành viên Tổ điều phối", "0918701890", "", "045089000755", "3907236666789", "Agribank", False, "Tổ điều phối PRO-POOR"),
    ("Trương Thị Kim Vui", "Sở Ngoại vụ tỉnh QT", "Thành viên Tổ điều phối", "0934744246", "", "045191008751", "5400471259", "BIDV", False, "Tổ điều phối PRO-POOR"),
]

ACTIVITIES_DATA = [
    ("ACT-2026-01", "Khảo sát đầu kỳ (Baseline Survey) 2 xã Hướng Phùng & Hướng Lập", "Baseline Survey in Huong Phung & Huong Lap",
     "ALL", "ALL", "", "123 hộ mẫu, 6 FGD, 17 KII", "2026-06-01", "2026-07-15",
     "Nhóm tư vấn độc lập, Lộc Vũ Trung, UBND 2 xã", "CS-C03,CS-C05,CS-C06", "MCNV", 0, 0, "completed", "Báo cáo khảo sát đầu vào 07/2026"),
    ("ACT-2026-02", "Hỗ trợ sinh kế hộ cá thể Đợt 1 (3 hộ)", "Individual Household Support Batch 1 (3 HH)",
     "HO", "HP", "HP08,HP05", "Chênh Vênh - thôn Xa Ry & Ra Ly Rào - thôn Hướng Sơn", "2026-09-01", "2026-09-30",
     "Cán bộ dự án, Trưởng thôn Hướng Sơn & Xa Ry", "CS-C02,CS-HO01,CS-HO02", "MCNV + Đối ứng", 16190000, 9690000, "completed", "MCNV: 9.690.000đ | Đối ứng: 6.500.000đ"),
    ("ACT-2026-03", "Hỗ trợ sinh kế hộ cá thể Đợt 2 (42 hộ)", "Individual Household Support Batch 2 (42 HH)",
     "HO", "ALL", "HP04,HP05,HP01,HL01,HL02", "6 điểm thôn tại Hướng Phùng & Hướng Lập", "2026-10-01", "2026-10-31",
     "Tổ điều phối, Cán bộ hiện trường, 42 hộ hưởng lợi", "CS-C02,CS-C03,CS-HO01,CS-HO02", "MCNV + Đối ứng", 672963003, 499380003, "in_progress", "MCNV: 499.380.003đ (đã gồm 8.272.003đ vắc-xin/thú y trong kế hoạch hộ; chưa gồm vận chuyển/chi chung) | Đối ứng: 173.583.000đ"),
    ("ACT-2026-04", "Phát triển mô hình Nông trại quy mô nhỏ (2 hộ + 1 hộ theo dõi)", "Smallholder Farm Model Development",
     "NT", "ALL", "HP05,HL01", "Thôn Hướng Sơn & Tà Rùng", "2026-10-01", "2026-12-31",
     "Hồ Văn Ka Rai, Hồ Văn Nghin, Cán bộ kỹ thuật", "CS-NT01,CS-NT02,CS-C04", "MCNV + Đối ứng", 113541000, 39546000, "in_progress", "MCNV: 39.546.000đ | Hộ đối ứng: 73.995.000đ"),
    ("ACT-2026-05", "Thành lập & vận hành THT Vườn ươm keo giống Hồ", "Establish & Operate Ho Acacia Nursery Cooperative",
     "THT", "HP", "HP04", "Hồ - thôn Hồ Mới", "2026-10-18", "2027-10-18",
     "Hồ Văn Chương, Hồ Văn Chiến, Hồ Thị Chàn & 5 thành viên", "CS-THT01,CS-THT02,CS-C04", "MCNV + Đối ứng", 147928500, 140928500, "in_progress", "MCNV: 140.928.500đ | THT đối ứng: 7.000.000đ"),
    ("ACT-2026-06", "Hỗ trợ bữa ăn bán trú & vườn rau Trường Mầm non", "Kindergarten Boarding Meals & School Gardens",
     "MN", "ALL", "HP01,HL01", "Trường MN Hướng Linh & MN Hướng Lập", "2026-11-01", "2027-05-31",
     "BGH Trường MN Hướng Linh, MN Hướng Lập, Hội Phụ nữ", "CS-MN01,CS-MN02", "MCNV", 0, 0, "planned", "Theo dõi trẻ 3-5 tuổi ăn bán trú (mục tiêu >=90%)"),
]

# Non-individual entities to ensure all 4 blocks have live records on the system
EXTRA_BLOCK_ENTITIES = [
    ("HP04-THT-01", "THT", "HP04", "Lâm nghiệp / Vườn ươm", "THT Vườn ươm keo giống Hồ (Hồ Văn Chương)",
     "4 thành viên nữ DTTS / 8 TV (4 hộ)", True, "Vân Kiều", "6/8 TV thuộc hộ nghèo", 8, "0986419986",
     "Vườn ươm sản xuất & kinh doanh cây giống keo", "Acacia Seedling Nursery Cooperative",
     "Quy mô 1.000 m², công suất 50.000-60.000 cây/năm", 140928500, "THT đối ứng 7.000.000đ", "Hồ - thôn Hồ Mới"),
    ("HL01-NT-03", "NT", "HL01", "Nông trại chăn nuôi", "Hồ Văn Nghinh",
     "Hồ Văn Nghinh", False, "Vân Kiều", "TB", 4, "",
     "Nông trại chăn nuôi", "Smallholder Livestock Farm",
     "Theo dõi từ bảng M&E - PROPOOR.xlsx", 0, "", "Xa Đưng (Tà Rùng)"),
    ("HP01-MN-01", "MN", "HP01", "Dinh dưỡng học đường", "Trường Mầm non Hướng Linh",
     "Trẻ 3-5 tuổi & phụ huynh", True, "Vân Kiều", "Đơn vị trường học", 0, "",
     "Bữa ăn dinh dưỡng bán trú & Vườn rau trường học", "Boarding Nutrition Meals & School Garden",
     "Trường ưu tiên theo Báo cáo Baseline (trang 5)", 0, "", "Cụm Hướng Linh, Hướng Phùng"),
    ("HL01-MN-01", "MN", "HL01", "Dinh dưỡng học đường", "Trường Mầm non Hướng Lập",
     "Trẻ 3-5 tuổi & phụ huynh", True, "Vân Kiều", "Đơn vị trường học", 0, "",
     "Bữa ăn dinh dưỡng bán trú & Vườn rau trường học", "Boarding Nutrition Meals & School Garden",
     "Trường ưu tiên theo Báo cáo Baseline (trang 5)", 0, "", "Xã Hướng Lập"),
]


def seed_propoor_normalized(db: Session):
    """Idempotently populate normalized 5-block PRO-POOR tables and enrich existing data."""
    # 1. Target Groups (05 blocks)
    for code, order, nvi, nen, dvi, den, uvi, uen, img in TARGET_GROUPS_DATA:
        tg = db.query(TargetGroup).filter(TargetGroup.code == code).first()
        if not tg:
            db.add(TargetGroup(
                code=code, sort_order=order, name_vi=nvi, name_en=nen,
                description_vi=dvi, description_en=den, unit_vi=uvi, unit_en=uen, image_url=img,
            ))
        else:
            tg.sort_order = order
            tg.name_vi = nvi
            tg.name_en = nen
            tg.image_url = img
    # Remove deprecated TYT pillar if present from earlier seed
    db.query(TargetGroup).filter(TargetGroup.code == "TYT").delete()
    db.flush()

    # 2. Villages (15 merged villages with leaders)
    c_map = {c.code: c.id for c in db.query(Commune).all()}
    for ccode, vcode, scode, nvi, nen, old_v, tot_hh, poor_hh, lname, lphone in MERGED_VILLAGES:
        cid = c_map.get(ccode)
        if not cid:
            continue
        v = db.query(Village).filter(
            (Village.code == vcode) | (Village.short_code == scode)
        ).first()
        if not v:
            v = Village(
                commune_id=cid, code=vcode, name_vi=f"Thôn {nvi}", name_en=f"{nen} Village",
                short_code=scode, old_villages=old_v, total_households=tot_hh,
                poor_households=poor_hh, leader_name=lname, leader_phone=lphone,
                leader_address=f"Thôn {nvi}, xã {'Hướng Phùng' if ccode == 'HP' else 'Hướng Lập'}",
            )
            db.add(v)
        else:
            v.short_code = scode
            v.old_villages = old_v
            if not v.total_households:
                v.total_households = tot_hh
            if not v.poor_households:
                v.poor_households = poor_hh
            if not v.leader_name:
                v.leader_name = lname
            if not v.leader_phone:
                v.leader_phone = lphone
            if not v.leader_address:
                v.leader_address = f"Thôn {nvi}, xã {'Hướng Phùng' if ccode == 'HP' else 'Hướng Lập'}"
    db.flush()

    v_by_short = {v.short_code: v for v in db.query(Village).all() if v.short_code}

    # 3. Classify existing households into target_group_code (NT vs HO) & assign cha_id if blank
    farm_names = {"Hồ Văn Ka Rai", "Hồ Văn Nghin", "Hồ Văn Nghinh"}
    all_hh = db.query(Household).order_by(Household.id).all()
    seq_by_prefix = {}
    for hh in all_hh:
        if not hh.target_group_code:
            hh.target_group_code = "HO"
        if hh.head_name in farm_names or "nông trại" in (hh.model_type or "").lower():
            hh.target_group_code = "NT"
        if not hh.cha_id and hh.village and hh.village.short_code:
            pref = f"{hh.village.short_code}-{hh.target_group_code}"
            seq_by_prefix[pref] = seq_by_prefix.get(pref, 0) + 1
            hh.cha_id = f"{pref}-{seq_by_prefix[pref]:02d}"
    db.flush()

    # 4. Legacy EXTRA_BLOCK_ENTITIES disabled (active dataset uses 45 HO households from Dot 1 & Dot 2).
    for _disabled in ():
        exists = db.query(Household).filter(
            (Household.smart_id == smart_id) | (Household.cha_id == smart_id) | (Household.head_name == head)
        ).first()
        if exists:
            if not exists.target_group_code or exists.target_group_code == "HO":
                exists.target_group_code = tg_code
            if not exists.cha_id:
                exists.cha_id = smart_id
            continue
        v = v_by_short.get(vshort)
        if not v:
            continue
        hh = Household(
            smart_id=smart_id,
            target_group_code=tg_code,
            cha_id=smart_id,
            model_type=mtype,
            village_id=v.id,
            head_name=head,
            beneficiary_woman_name=woman,
            is_woman_headed=is_w,
            ethnicity=eth,
            poverty_status=pov,
            member_count=mem,
            phone=phone,
            status="Đang triển khai",
            key_person_name=addr,
        )
        db.add(hh)
        db.flush()
        db.add(LivelihoodModel(
            household_id=hh.id,
            model_code=mtype,
            activity_name_vi=act_vi,
            activity_name_en=act_en,
            scale_description=scale,
            support_amount_vnd=amt,
            counterpart_description=cp_desc,
        ))
        if amt > 0:
            db.add(SupportPackage(
                household_id=hh.id,
                funding_source="MCNV",
                support_cash_vnd=float(amt),
                counterpart_vnd=7000000.0 if tg_code == "THT" else 0.0,
                disbursement_status="da_giai_ngan_1",
            ))
    db.flush()

    # 5. Seed M&E Indicators
    for code, scope, groups, freq, nvi, nen, unit, bl, tgt, lvl, src in INDICATORS_DATA:
        if not db.query(MeIndicator).filter(MeIndicator.code == code).first():
            db.add(MeIndicator(
                code=code, scope=scope, applicable_groups=groups, frequency=freq,
                name_vi=nvi, name_en=nen, unit=unit, baseline_value=bl,
                target_value=tgt, storage_level=lvl, source_ref=src,
            ))
    db.flush()

    # 6. Seed sample Periodic M&E Records (Bang Chat)
    if db.query(MePeriodicRecord).count() == 0:
        tht_hh = db.query(Household).filter(Household.target_group_code == "THT").first()
        mn_hp = db.query(Household).filter(Household.smart_id == "HP01-MN-01").first()
        mn_hl = db.query(Household).filter(Household.smart_id == "HL01-MN-01").first()
        first_ho = db.query(Household).filter(Household.target_group_code == "HO").first()
        samples = [
            ("DK-0001", tht_hh.id if tht_hh else None, "HP04-THT-01", "HP04-THT-01-M1", "CS-THT01", "BL-2026-10", "2026-10-18", 8.0, "8 thành viên (4 nữ, 6 hộ nghèo)", "Người", "Khởi tạo THT Hồ"),
            ("DK-0002", tht_hh.id if tht_hh else None, "HP04-THT-01", "HP04-THT-01-M1", "CS-THT02", "KH-2027 (Mục tiêu)", "2027-10-18", 55000.0, "50.000-60.000 cây/năm", "Cây", "Mục tiêu sản lượng năm 1 THT Hồ"),
            ("DK-0003", mn_hp.id if mn_hp else None, "HP01-MN-01", "HP01-MN-01-M1", "CS-MN01", "BL-2026-07", "2026-07-01", 1.0, "Trường ưu tiên Hướng Phùng", "Trường", "Báo cáo Baseline 07/2026"),
            ("DK-0004", mn_hl.id if mn_hl else None, "HL01-MN-01", "HL01-MN-01-M1", "CS-MN01", "BL-2026-07", "2026-07-01", 1.0, "Trường ưu tiên Hướng Lập", "Trường", "Báo cáo Baseline 07/2026"),
            ("DK-0005", first_ho.id if first_ho else None, first_ho.cha_id if first_ho else "", "", "CS-C05", "BL-2026-06", "2026-06-30", 6.36, "6.36 điểm (mức trung bình)", "Điểm (0-12)", "Điểm HDDS trung bình toàn mẫu 123 hộ"),
            ("DK-0006", first_ho.id if first_ho else None, first_ho.cha_id if first_ho else "", "", "CS-C06", "BL-2026-06", "2026-06-30", 48.78, "48.78% vừa; 5.69% nặng", "% hộ", "Tỷ lệ mất ANLT theo thang đo FIES (Baseline)"),
        ]
        for chid, hhid, cha, con, ind, per, dt, vnum, vtxt, unit, note in samples:
            db.add(MePeriodicRecord(
                chat_id=chid, household_id=hhid, cha_id=cha, con_id=con,
                indicator_code=ind, period_code=per, collected_date=dt,
                value_num=vnum, value_text=vtxt, unit=unit, note=note,
            ))

    # 7. Seed Coordination Board
    if db.query(CoordinationMember).count() == 0:
        for fn, org, role_t, ph, em, cccd, bank_acc, bank_n, can_perm, note in COORDINATION_DATA:
            db.add(CoordinationMember(
                full_name=fn, organization=org, role_title=role_t, phone=ph,
                email=em, cccd=cccd, bank_account=bank_acc, bank_name=bank_n,
                can_assign_permissions=can_perm, notes=note,
            ))

    # 8. Seed Project Activities & Budget Ledger (idempotent per code)
    acts_by_code = {}
    for code, tvi, ten, tg, cc, vc, loc, sd, ed, part, inds, bsrc, bplan, bact, st, note in ACTIVITIES_DATA:
        act = db.query(ProjectActivity).filter(ProjectActivity.code == code).first()
        if not act:
            act = ProjectActivity(
                code=code, title_vi=tvi, title_en=ten, target_group_code=tg,
                commune_code=cc, village_code=vc, location_detail=loc,
                start_date=sd, end_date=ed, participants=part, indicator_codes=inds,
                budget_source=bsrc, budget_planned=bplan, budget_actual=bact,
                status=st, notes=note,
            )
            db.add(act)
            db.flush()
            if bplan > 0:
                db.add(BudgetItem(
                    activity_id=act.id, target_group_code=tg, dot_ho_tro=code,
                    category=tvi, source="MCNV", planned_vnd=bact, disbursed_vnd=bact,
                    notes="Kinh phí MCNV hỗ trợ",
                ))
                counterpart = max(0, bplan - bact)
                if counterpart > 0:
                    db.add(BudgetItem(
                        activity_id=act.id, target_group_code=tg, dot_ho_tro=code,
                        category=f"Đối ứng — {tvi}", source="Hộ/THT đối ứng",
                        planned_vnd=counterpart, disbursed_vnd=counterpart,
                        notes="Vốn đối ứng của hộ / THT",
                    ))
        acts_by_code[code] = act

    # 9. Remove any deprecated TYT records across all tables
    db.query(TargetGroup).filter(TargetGroup.code == "TYT").delete()
    db.query(ProjectActivity).filter(ProjectActivity.target_group_code == "TYT").delete()
    db.query(MeIndicator).filter(MeIndicator.applicable_groups == "TYT").delete()
    db.query(BudgetItem).filter(BudgetItem.target_group_code == "TYT").delete()
    db.query(ActivityEvaluation).filter(ActivityEvaluation.target_group_code == "TYT").delete()
    for tyt_hh in db.query(Household).filter(Household.target_group_code == "TYT").all():
        if not tyt_hh.archived_at:
            tyt_hh.archived_at = datetime.utcnow()
            tyt_hh.archive_reason = "Bỏ chuyên đề Trạm Y tế (chuẩn hóa 04 chuyên đề)"

    # 10. Sync SupportPackage & MePeriodicRecord for all active households
    active_hhs = db.query(Household).filter(Household.archived_at.is_(None)).all()
    lm_by_hh = {m.household_id: m for m in db.query(LivelihoodModel).all()}
    existing_records = db.query(MePeriodicRecord).all()
    existing_keys = {
        (r.cha_id, r.indicator_code, r.period_code)
        for r in existing_records
    }
    existing_chat_ids = {r.chat_id for r in existing_records if r.chat_id}
    next_idx = len(existing_records) + 1
    def _next_chat_id():
        nonlocal next_idx
        while f"DK-{next_idx:04d}" in existing_chat_ids:
            next_idx += 1
        cid = f"DK-{next_idx:04d}"
        existing_chat_ids.add(cid)
        next_idx += 1
        return cid

    for hh in active_hhs:
        cha = hh.cha_id or hh.smart_id
        lm = lm_by_hh.get(hh.id)
        # Ensure SupportPackage exists when support_amount_vnd > 0
        if lm and (lm.support_amount_vnd or 0) > 0 and not hh.support_packages:
            db.add(SupportPackage(
                household_id=hh.id,
                funding_source="MCNV",
                support_cash_vnd=float(lm.support_amount_vnd or 0),
                counterpart_vnd=0.0,
                disbursement_status="da_giai_ngan_1",
            ))
        # Ensure baseline CS-C01 (Poverty & demographics)
        if (cha, "CS-C01", "BL-2026-06") not in existing_keys:
            db.add(MePeriodicRecord(
                chat_id=_next_chat_id(), household_id=hh.id, cha_id=cha, con_id=f"{cha}-M1",
                indicator_code="CS-C01", period_code="BL-2026-06", collected_date="2026-06-30",
                value_num=float(hh.member_count or 0),
                value_text=f"{hh.poverty_status or 'Hộ nghèo'} ({hh.member_count or 0} TV)",
                unit="Người", note=f"Dữ liệu đầu kỳ — {hh.head_name}",
                lat=hh.lat, lng=hh.lng,
            ))
            existing_keys.add((cha, "CS-C01", "BL-2026-06"))
        # Ensure CS-C02 (Approved support budget)
        if lm and (lm.support_amount_vnd or 0) > 0 and (cha, "CS-C02", "2026-Q4") not in existing_keys:
            db.add(MePeriodicRecord(
                chat_id=_next_chat_id(), household_id=hh.id, cha_id=cha, con_id=f"{cha}-M1",
                indicator_code="CS-C02", period_code="2026-Q4", collected_date="2026-10-31",
                value_num=float(lm.support_amount_vnd or 0),
                value_text=lm.counterpart_description or "Hỗ trợ MCNV",
                unit="VNĐ", note=lm.activity_name_vi or hh.model_type,
                lat=hh.lat, lng=hh.lng,
            ))
            existing_keys.add((cha, "CS-C02", "2026-Q4"))
        # Group-specific registration indicator
        tg = hh.target_group_code or "HO"
        grp_ind = {"HO": "CS-HO01", "NT": "CS-NT01", "THT": "CS-THT01", "MN": "CS-MN01"}.get(tg)
        if grp_ind and (cha, grp_ind, "BL-2026-10") not in existing_keys:
            db.add(MePeriodicRecord(
                chat_id=_next_chat_id(), household_id=hh.id, cha_id=cha, con_id=f"{cha}-M1",
                indicator_code=grp_ind, period_code="BL-2026-10", collected_date="2026-10-18",
                value_num=None,
                value_text=f"{hh.model_type}: {(lm.activity_name_vi if lm else '') or hh.head_name}",
                unit="Mô hình", note=(lm.scale_description if lm else "") or "Đăng ký thực hiện",
                lat=hh.lat, lng=hh.lng,
            ))
            existing_keys.add((cha, grp_ind, "BL-2026-10"))

    # 11. Seed initial ActivityEvaluation records for all 6 activities if missing
    eval_seeds = [
        ("ACT-2026-01", "ALL", "Đầu kỳ (Baseline)", "2026-07-15", "Lộc Vũ Trung", 100, "Hoàn thành", 16.7235, 106.6120,
         "Hoàn thành khảo sát đầu kỳ 123 hộ mẫu, 6 FGD và 17 KII tại 2 xã.",
         [{"code": "CS-C05", "name": "HDDS", "unit": "Điểm (0-12)", "value": "6.36", "note": "Baseline toàn mẫu"},
          {"code": "CS-C06", "name": "FIES", "unit": "% hộ", "value": "48.78% vừa; 5.69% nặng", "note": "Baseline 07/2026"}]),
        ("ACT-2026-02", "HO", "Theo hoạt động kế hoạch", "2026-09-30", "Cán bộ dự án", 100, "Hoàn thành", 16.7182, 106.5984,
         "Đã bàn giao giống & vật tư Đợt 1 cho 3 hộ tại Chênh Vênh và Ra Ly Rào.",
         [{"code": "CS-HO01", "name": "Đăng ký mô hình", "unit": "Mô hình", "value": "3 hộ đạt 100%", "note": "Đợt 1"}]),
        ("ACT-2026-03", "HO", "Giữa kỳ (Midline)", "2026-11-15", "Hồ Văn Liêu", 70, "Đang triển khai", 16.7290, 106.6050,
         "42 hộ Đợt 2 đã nhận vật nuôi/cây giống, đang theo dõi tỷ lệ sống và tiêm phòng.",
         [{"code": "CS-HO02", "name": "Tỷ lệ sống", "unit": "%", "value": "92%", "note": "Ổn định"},
          {"code": "CS-HO04", "name": "Tuân thủ kỹ thuật", "unit": "%", "value": "88%", "note": "Đã tiêm phòng"}]),
        ("ACT-2026-04", "NT", "Theo hoạt động kế hoạch", "2026-11-20", "Quản lý dự án (Quan)", 65, "Đang triển khai", 16.7315, 106.6142,
         "2 mô hình nông trại tại Hướng Sơn & Tà Rùng đã hoàn thiện chuồng trại, bắt đầu cung ứng giống.",
         [{"code": "CS-NT01", "name": "Quy mô nông trại", "unit": "Mô tả", "value": "Đạt", "note": "Hoàn thiện chuồng trại"}]),
        ("ACT-2026-05", "THT", "Đầu kỳ (Baseline)", "2026-10-25", "Hồ Văn Chương", 75, "Đang triển khai", 16.7261, 106.6095,
         "THT Vườn ươm keo giống Hồ (8 thành viên, 1.000 m²) đã xuống giống lứa đầu.",
         [{"code": "CS-THT01", "name": "Thành viên THT", "unit": "Người / m²", "value": "8 TV / 1.000 m²", "note": "4 nữ DTTS, 6 nghèo"}]),
        ("ACT-2026-06", "MN", "Đầu kỳ (Baseline)", "2026-11-10", "Sở Ngoại vụ QT", 40, "Đang triển khai", 16.7402, 106.6210,
         "Khảo sát bếp ăn bán trú và quy hoạch vườn rau tại Trường MN Hướng Linh & MN Hướng Lập.",
         [{"code": "CS-MN01", "name": "Trường ưu tiên", "unit": "Trường", "value": "2 trường", "note": "Hướng Linh & Hướng Lập"}]),
    ]
    for acode, tg, phase, dt, ev_name, pct, st, lat, lng, res_sum, ivals in eval_seeds:
        act = acts_by_code.get(acode)
        if not act:
            continue
        exists = db.query(ActivityEvaluation).filter(ActivityEvaluation.activity_id == act.id).first()
        if not exists:
            db.add(ActivityEvaluation(
                activity_id=act.id, target_group_code=tg, eval_phase=phase,
                eval_date=dt, evaluator_name=ev_name, progress_pct=pct,
                indicator_values_json=json.dumps(ivals, ensure_ascii=False),
                result_summary=res_sum, issues="", status=st, lat=lat, lng=lng,
            ))

    db.commit()

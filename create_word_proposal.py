# -*- coding: utf-8 -*-
import os
import docx
from docx.shared import Inches, Pt, RGBColor, Cm
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_ALIGN_VERTICAL
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn

def create_document():
    doc = docx.Document()
    
    # 1. METADATA (MANDATORY RULE)
    doc.core_properties.author = "Lộc Vũ Trung"
    doc.core_properties.creator = "Lộc Vũ Trung"
    
    # 2. PAGE SETUP (A4, Margins = 2.0 cm, Usable Width = 17.0 cm)
    for section in doc.sections:
        section.page_width = Cm(21.0)
        section.page_height = Cm(29.7)
        section.top_margin = Cm(2.0)
        section.bottom_margin = Cm(2.0)
        section.left_margin = Cm(2.0)
        section.right_margin = Cm(2.0)
        
    # Helpers for Paragraphs
    def add_title(text):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(4)
        run = p.add_run(text)
        run.font.name = "Arial"
        run.font.size = Pt(16)
        run.font.bold = True
        run.font.color.rgb = RGBColor(0x1B, 0x5E, 0x20)
        return p

    def add_subtitle(text):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_before = Pt(2)
        p.paragraph_format.space_after = Pt(14)
        run = p.add_run(text)
        run.font.name = "Arial"
        run.font.size = Pt(11)
        run.font.italic = True
        run.font.color.rgb = RGBColor(0x55, 0x55, 0x55)
        return p

    def add_h1(text):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.LEFT
        p.paragraph_format.space_before = Pt(16)
        p.paragraph_format.space_after = Pt(6)
        p.paragraph_format.line_spacing = 1.3
        p.paragraph_format.keep_with_next = True
        run = p.add_run(text)
        run.font.name = "Arial"
        run.font.size = Pt(14)
        run.font.bold = True
        run.font.color.rgb = RGBColor(0x1B, 0x5E, 0x20)
        return p

    def add_h2(text):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.LEFT
        p.paragraph_format.space_before = Pt(13)
        p.paragraph_format.space_after = Pt(4)
        p.paragraph_format.line_spacing = 1.3
        p.paragraph_format.keep_with_next = True
        run = p.add_run(text)
        run.font.name = "Arial"
        run.font.size = Pt(13)
        run.font.bold = True
        run.font.color.rgb = RGBColor(0x2E, 0x7D, 0x32)
        return p

    def add_h3(text):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.LEFT
        p.paragraph_format.space_before = Pt(11)
        p.paragraph_format.space_after = Pt(3)
        p.paragraph_format.line_spacing = 1.3
        p.paragraph_format.keep_with_next = True
        run = p.add_run(text)
        run.font.name = "Arial"
        run.font.size = Pt(12)
        run.font.bold = True
        run.font.color.rgb = RGBColor(0x38, 0x8E, 0x3C)
        return p

    def add_body(text, bold_prefix=""):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
        p.paragraph_format.space_before = Pt(8)
        p.paragraph_format.space_after = Pt(5)
        p.paragraph_format.line_spacing = 1.3
        if bold_prefix:
            r_bold = p.add_run(bold_prefix)
            r_bold.font.name = "Arial"
            r_bold.font.size = Pt(12)
            r_bold.font.bold = True
            r_bold.font.color.rgb = RGBColor(0x21, 0x21, 0x21)
        run = p.add_run(text)
        run.font.name = "Arial"
        run.font.size = Pt(12)
        run.font.color.rgb = RGBColor(0x21, 0x21, 0x21)
        return p

    def add_bullet(text, bold_prefix=""):
        p = doc.add_paragraph(style='List Bullet')
        p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
        p.paragraph_format.space_before = Pt(3)
        p.paragraph_format.space_after = Pt(3)
        p.paragraph_format.line_spacing = 1.25
        if bold_prefix:
            r_bold = p.add_run(bold_prefix)
            r_bold.font.name = "Arial"
            r_bold.font.size = Pt(12)
            r_bold.font.bold = True
            r_bold.font.color.rgb = RGBColor(0x21, 0x21, 0x21)
        run = p.add_run(text)
        run.font.name = "Arial"
        run.font.size = Pt(12)
        run.font.color.rgb = RGBColor(0x21, 0x21, 0x21)
        return p

    # Table styling helpers
    def set_cell_margins(cell, top=70, bottom=70, left=100, right=100):
        tcPr = cell._element.get_or_add_tcPr()
        tcMar = OxmlElement('w:tcMar')
        for margin_name, val in [('w:top', top), ('w:bottom', bottom), ('w:left', left), ('w:right', right)]:
            node = OxmlElement(margin_name)
            node.set(qn('w:w'), str(val))
            node.set(qn('w:type'), 'dxa')
            tcMar.append(node)
        tcPr.append(tcMar)

    def set_cell_shading(cell, color_hex):
        shading = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{color_hex}"/>')
        cell._tc.get_or_add_tcPr().append(shading)

    def format_table(table, col_widths, headers, data, alignments=None):
        table.alignment = WD_TABLE_ALIGNMENT.CENTER
        
        # Border XML
        tblPr = table._element.xpath('w:tblPr')
        if tblPr:
            borders = parse_xml(
                f'<w:tblBorders {nsdecls("w")}>'
                f'<w:top w:val="single" w:sz="4" w:space="0" w:color="D0D7DE"/>'
                f'<w:bottom w:val="single" w:sz="6" w:space="0" w:color="1B5E20"/>'
                f'<w:insideH w:val="single" w:sz="4" w:space="0" w:color="E0E0E0"/>'
                f'<w:insideV w:val="single" w:sz="4" w:space="0" w:color="E0E0E0"/>'
                f'<w:left w:val="none"/>'
                f'<w:right w:val="none"/>'
                f'</w:tblBorders>'
            )
            tblPr[0].append(borders)

        # Header Row
        hdr_row = table.rows[0]
        hdr_tr = hdr_row._element.get_or_add_trPr()
        hdr_tr.append(parse_xml(f'<w:tblHeader {nsdecls("w")}/>'))
        hdr_tr.append(parse_xml(f'<w:cantSplit {nsdecls("w")}/>'))
        
        for c_idx, title in enumerate(headers):
            cell = hdr_row.cells[c_idx]
            cell.width = col_widths[c_idx]
            set_cell_margins(cell, 90, 90, 100, 100)
            set_cell_shading(cell, "1B5E20")
            cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
            
            p = cell.paragraphs[0]
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            p.paragraph_format.space_before = Pt(5)
            p.paragraph_format.space_after = Pt(5)
            p.paragraph_format.line_spacing = 1.0
            
            run = p.add_run(title)
            run.font.name = "Arial"
            run.font.size = Pt(10)
            run.font.bold = True
            run.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)

        # Body Rows
        for r_idx, row_data in enumerate(data):
            row = table.rows[r_idx + 1]
            tr = row._element.get_or_add_trPr()
            tr.append(parse_xml(f'<w:cantSplit {nsdecls("w")}/>'))
            
            is_zebra = (r_idx % 2 == 1)
            row_shd = "F9FBF9" if is_zebra else "FFFFFF"
            
            for c_idx, val in enumerate(row_data):
                cell = row.cells[c_idx]
                cell.width = col_widths[c_idx]
                set_cell_margins(cell, 60, 60, 80, 80)
                if row_shd != "FFFFFF":
                    set_cell_shading(cell, row_shd)
                cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
                
                p = cell.paragraphs[0]
                align = alignments[c_idx] if alignments else WD_ALIGN_PARAGRAPH.LEFT
                p.alignment = align
                p.paragraph_format.space_before = Pt(4)
                p.paragraph_format.space_after = Pt(4)
                p.paragraph_format.line_spacing = 1.0
                
                run = p.add_run(str(val))
                run.font.name = "Arial"
                run.font.size = Pt(9.5)
                run.font.color.rgb = RGBColor(0x21, 0x21, 0x21)

    # -------------------------------------------------------------
    # DOCUMENT CONTENT
    # -------------------------------------------------------------
    add_title("BẢN ĐỀ XUẤT GIẢI PHÁP CÔNG NGHỆ & KẾ HOẠCH TRIỂN KHAI\nXÂY DỰNG ỨNG DỤNG DI ĐỘNG QUẢN LÝ DỮ LIỆU M&E SINH KẾ MCNV")
    add_subtitle("Dự án Thúc đẩy Sinh kế Bền vững (PRO-POOR) - Hướng Lập & Hướng Phùng, Quảng Trị\nKế hoạch Triển khai Chuẩn 6 Tuần (Lập trình Tốc chiến 4 Tuần) | Tiền công Trọn gói: 30 Triệu VND (Net) | Thuê bao 3 Năm Tách riêng")

    # Brief Profile Card
    add_h2("TÓM TẮT HỒ SƠ NĂNG LỰC CHUYÊN GIA TƯ VẤN (CONSULTANT PROFILE)")
    add_body("Bản đề xuất kỹ thuật và tài chính này được lập bởi Chuyên gia Lộc Vũ Trung, chuyên gia Hệ thống Thông tin Địa lý (GIS), viễn thám, cơ sở dữ liệu không gian và số hóa dữ liệu điều tra hiện trường. Với hơn 15 năm kinh nghiệm thực tế triển khai các chương trình quản lý tài nguyên, lâm nghiệp cộng đồng, sinh kế bền vững và hệ thống giám sát đánh giá (M&E) phối hợp cùng các tổ chức quốc tế (tiêu biểu như WWF và các đối tác phát triển) tại khu vực miền Trung (Quảng Trị, Thừa Thiên Huế, Quảng Nam), chuyên gia am hiểu tường tận địa bàn vùng cao huyện Hướng Hóa, tỉnh Quảng Trị, từ điều kiện tự nhiên, hạ tầng sóng viễn thông đến phong tục tập quán của đồng bào dân tộc thiểu số Vân Kiều, Pa Cô.")
    add_body("Đồng thời, tư vấn là tác giả phát triển hệ sinh thái phần mềm chuyên ngành gồm: Bộ công cụ plugin QGIS LVT4U (52 module xử lý bản đồ chuyên sâu theo quy chuẩn TCVN) và ứng dụng di động điều tra hiện trường LVTField (nền tảng Flutter/PWA hoạt động độc lập ngoại tuyến Offline-First, bản đồ số vệ tinh đệm và đồng bộ 2 chiều an toàn). Nền tảng chuyên môn kép (Domain Expert + Tech Lead) đảm bảo giải pháp được xây dựng bám sát 100% nghiệp vụ thực tế của Dự án PRO-POOR, vận hành mượt mà với chi phí tối ưu nhất.")

    # Section 1
    add_h1("I. BỐI CẢNH DỰ ÁN VÀ ĐẶC TẢ NGHIỆP VỤ HIỆN TRƯỜNG")
    add_h2("1.1. Bối cảnh địa bàn Hướng Hóa và Khả năng mở rộng quy mô hệ thống")
    add_body("Dự án PRO-POOR hướng tới hỗ trợ phát triển sản xuất bền vững cho các hộ gia đình nghèo, cận nghèo, hộ có người khuyết tật và đặc biệt ưu tiên nâng cao vai trò của phụ nữ đồng bào dân tộc thiểu số (Vân Kiều, Pa Cô) tại 2 xã Hướng Phùng và Hướng Lập, huyện Hướng Hóa, tỉnh Quảng Trị. Hệ thống được thiết kế đáp ứng hai mục tiêu then chốt về quy mô:")
    add_bullet("Hệ thống phần mềm được thiết kế và kiểm thử toàn diện trên tập dữ liệu khảo sát thực địa 53 hộ dân tại 7 thôn: Xã Hướng Phùng gồm 41 hộ (Hướng Sơn: 14 hộ, Hướng Linh: 13 hộ, Hồ Mới: 12 hộ, Chênh Vênh: 1 hộ, Doa Cũ: 1 hộ); Xã Hướng Lập gồm 12 hộ (Ka Tiêng - Tà Rùng: 8 hộ, Trăng - Tà Rùng: 4 hộ). Đây là bộ dữ liệu thực tế được chuẩn hóa làm chuẩn mực kiểm thử nghiệp vụ (Master Test Dataset).", "Tập dữ liệu chuẩn hóa thực địa (53 hộ ban đầu): ")
    add_bullet("Kiến trúc cơ sở dữ liệu quan hệ PostgreSQL 16 kết hợp phần mở rộng không gian PostGIS 3.4 được tối ưu hóa chỉ mục (Spatial Index GiST, B-Tree). Hệ thống đáp ứng mượt mà quy mô toàn bộ 300 hộ/phụ nữ hưởng lợi của Dự án PRO-POOR theo ToR và sẵn sàng mở rộng trên 5.000 hộ trên địa bàn tỉnh Quảng Trị mà không phát sinh thêm bất kỳ chi phí bản quyền hay phí lập trình nào.", "Khả năng co giãn mở rộng (Scalability cho 300 hộ & tương lai): ")
    add_body("Đặc thù địa hình miền núi Hướng Hóa hiểm trở, nhiều điểm lõm sóng 4G/Internet đòi hỏi phần mềm phải hoạt động mượt mà ở chế độ ngoại tuyến (Offline-First), lưu trữ dữ liệu an toàn trên bộ nhớ máy và tự động đồng bộ khi cán bộ di chuyển về khu vực có kết nối.")

    add_h2("1.2. Phân tích chi tiết 3 loại hình tổ chức sinh kế theo yêu cầu thực tế")
    add_body("Qua khảo sát hồ sơ hiện trường (file mẫu kế hoạch hộ Hồ Thị Mưng và mẫu nông trại HKD_3c), hệ thống phần mềm thiết kế Form động (Dynamic Schema) tương thích hoàn hảo với 3 loại hình:")
    add_bullet("Chiếm đa số trong hồ sơ khảo sát (38/53 hộ). Quy mô can thiệp nhỏ gọn (nuôi 2-4 con lợn thịt/lợn nái, 1-2 con bò cỏ sinh sản, đàn gà thả vườn 50-70 con, vườn rau dinh dưỡng, tiệm nail, tạp hóa). Biểu mẫu tập trung vào: nhân khẩu, số lao động, con nhỏ dưới 5 tuổi, đất đai/chuồng trại có sẵn, cam kết đối ứng thức ăn phụ phẩm và theo dõi tiến độ qua 4 đợt giám sát định kỳ.", "1. Sản xuất nông nghiệp & phi nông nghiệp cấp hộ gia đình (Can thiệp hộ cá thể - Mã 'H'): ")
    add_bullet("Mô hình tập thể có sự liên kết nhóm (5/53 hộ). Điển hình như: Nhóm hộ trồng lạc cao sản tập trung thôn Ka Tiêng (STT 49); Nhóm hộ thành viên Tổ Du lịch cộng đồng thác Tà Rùng kinh doanh tạp hóa nông sản và nuôi gà bản địa (STT 52, 53); Nhóm liên kết nuôi bò cỏ và đào ao cá Hướng Sơn (STT 9, 26). Biểu mẫu thu thập đặc thù: danh sách thành viên tổ, người đại diện, quy chế góp vốn/quay vòng vốn, chia sẻ công lao động và liên kết đầu ra bao tiêu sản phẩm.", "2. Tổ hợp tác / Mô hình tập thể liên kết nhóm hộ (Mã 'T'): ")
    add_bullet("Áp dụng cho các hộ hoặc nhóm hộ có tư liệu sản xuất lớn, có khát vọng kinh doanh nông nghiệp quy mô (10/53 hộ). Điển hình như: Hộ Hồ Văn La Ham san tạo 0.5-1.0 ha trồng cà phê chuyên canh; Hộ Hồ Văn Át nuôi lợn trang trại cung cấp con giống tại chỗ; Hộ Hồ Văn Đoàn mở rộng trang trại ao cá nước ngọt; Hộ Hồ Văn Nhờ mở rộng trại lợn 10 con. Biểu mẫu chuẩn hóa theo mẫu HKD_3c: ranh giới thửa đất (vẽ Polygon GIS), phân tích chi phí cố định/biến đổi, doanh thu/lợi nhuận dự kiến/năm, cam kết duy trì tối thiểu 3 năm và đánh giá 5 nhóm rủi ro (thiên tai, dịch bệnh, thiếu nước, thị trường, nhân lực).", "3. Sản xuất nông trại quy mô nhỏ (Theo mẫu HKD_3c - Mã 'N'): ")

    # Table: 3 Livelihood Types Comparison
    table_types_data = [
        ["Hộ cá thể (H)", "Cá thể từng hộ", "5 - 8 triệu", "Chuồng tạm, công chăm sóc", "Nhân khẩu, con nhỏ, nhật ký 4 đợt"],
        ["Tổ hợp tác (T)", "Tập thể nhóm hộ", "9 - 12 triệu", "Quỹ đất liền vùng, vốn góp", "Quy chế nhóm, chuỗi giá trị du lịch/nông sản"],
        ["Nông trại nhỏ (N)", "Hộ/nhóm hộ lớn", "15 triệu", "Đất đai >0.5ha, chuồng kiên cố", "Polygon GIS, Doanh thu/LN năm, cam kết 3 năm"]
    ]
    t1 = doc.add_table(rows=len(table_types_data)+1, cols=5)
    format_table(
        t1,
        [Cm(2.6), Cm(2.8), Cm(2.4), Cm(4.2), Cm(5.0)],
        ["Loại Hình", "Quy Mô Can Thiệp", "Kinh Phí Hỗ Trợ", "Đối Ứng Chính", "Dữ Liệu Thu Thập Đặc Thù"],
        table_types_data,
        [WD_ALIGN_PARAGRAPH.CENTER, WD_ALIGN_PARAGRAPH.LEFT, WD_ALIGN_PARAGRAPH.RIGHT, WD_ALIGN_PARAGRAPH.LEFT, WD_ALIGN_PARAGRAPH.LEFT]
    )

    # Section 2: Core vs Value-Added Classification (ToR Match)
    add_h1("II. PHÂN ĐỊNH TÍNH NĂNG CỐT LÕI (CORE) VÀ GIÁ TRỊ GIA TĂNG (VALUE-ADDED)")
    add_body("Tuân thủ yêu cầu tại Mục 4.1 của Điều khoản tham chiếu (ToR) về việc phân loại tính năng phần mềm, tư vấn phân định rạch ròi hai nhóm chức năng nhằm tối ưu hóa tiến độ và minh bạch hóa ngân sách:")

    table_features_matrix = [
        ["Quản lý Hồ sơ Hộ hưởng lợi", "CỐT LÕI (CORE)", "Thiết yếu", "Nằm trọn gói", "Nhập liệu hồ sơ, nhân khẩu, phụ nữ hưởng lợi, mã Smart ID, trạng thái nghèo."],
        ["Bản đồ Số Point & Gom cụm (Clustering)", "CỐT LÕI (CORE)", "Thiết yếu", "Nằm trọn gói", "Chấm tọa độ nhà/chuồng, bộ lọc xã/thôn/mô hình, chống chồng lấp điểm."],
        ["Biểu mẫu Giám sát M&E 4 đợt", "CỐT LÕI (CORE)", "Thiết yếu", "Nằm trọn gói", "Ghi nhận tiến độ, kết quả, khó khăn, nhu cầu hỗ trợ qua 4 mốc định kỳ."],
        ["Chụp ảnh đóng Watermark GPS", "CỐT LÕI (CORE)", "Thiết yếu", "Nằm trọn gói", "Tự động đóng dấu tọa độ, ngày giờ, cán bộ, mã hộ lên ảnh minh chứng."],
        ["Chế độ Ngoại tuyến (Offline-First) & Đồng bộ", "CỐT LÕI (CORE)", "Thiết yếu", "Nằm trọn gói", "Lưu cục bộ SQLite/IndexedDB, tự động đồng bộ 2 chiều khi có mạng."],
        ["Phân quyền Người dùng 5 vai trò (RBAC)", "CỐT LÕI (CORE)", "Thiết yếu", "Nằm trọn gói", "Admin, Quản lý dự án, Cán bộ hiện trường, Cán bộ xã, Khách xem."],
        ["Dashboard Quản trị & Xuất Báo cáo Excel/PDF", "CỐT LÕI (CORE)", "Thiết yếu", "Nằm trọn gói", "Biểu đồ thời gian thực, tiến độ giải ngân, lọc xuất dữ liệu Excel chuẩn."],
        ["Sao lưu CSDL Tự động Hàng tuần", "CỐT LÕI (CORE)", "Thiết yếu", "Nằm trọn gói", "Dump CSDL 00:00 Chủ nhật, gửi email file backup và đồng bộ Google Drive."],
        ["Bản đồ GIS Nâng cao (Đo Line & Vẽ Polygon)", "GIÁ TRỊ GIA TĂNG", "Khuyến nghị cao", "Tặng kèm trọn gói", "Vẽ tuyến ống nước (Line), khoanh ranh giới đất/ao (Polygon), tính ST_Area."],
        ["Ghi âm & Trích xuất Biên bản qua Whisper AI", "GIÁ TRỊ GIA TĂNG", "Khuyến nghị cao", "Tặng kèm trọn gói", "Bóc băng phỏng vấn hiện trường thành văn bản, trích xuất vào form M&E."],
        ["Nhận dạng Phiếu điều tra giấy qua AI OCR", "GIÁ TRỊ GIA TĂNG", "Tùy chọn mở rộng", "Tặng kèm trọn gói", "Chụp ảnh phiếu điều tra giấy, AI nhận diện chữ và số liệu gợi ý nhập nhanh."],
        ["Tự động gửi Email Báo cáo định kỳ Đa mốc", "GIÁ TRỊ GIA TĂNG", "Khuyến nghị cao", "Tặng kèm trọn gói", "Hệ thống tự động xuất PDF/Excel gửi mail sáng Thứ 2, đầu tháng, cuối quý."]
    ]
    t_feat = doc.add_table(rows=len(table_features_matrix)+1, cols=5)
    format_table(
        t_feat,
        [Cm(4.2), Cm(2.6), Cm(2.4), Cm(2.6), Cm(5.2)],
        ["Chức Năng Chi Tiết", "Phân Loại", "Mức Độ ToR", "Chính Sách Giá", "Mô Tả Nghiệp Vụ Đáp Ứng"],
        table_features_matrix,
        [WD_ALIGN_PARAGRAPH.LEFT, WD_ALIGN_PARAGRAPH.CENTER, WD_ALIGN_PARAGRAPH.CENTER, WD_ALIGN_PARAGRAPH.CENTER, WD_ALIGN_PARAGRAPH.LEFT]
    )

    # Section 3: Professional SOW
    add_h1("III. ĐẶC TẢ YÊU CẦU CÔNG VIỆC CHUYÊN NGHIỆP (SCOPE OF WORK - SOW)")
    add_h2("3.1. Phân hệ Thu thập & Quản lý Hồ sơ Sinh kế")
    add_bullet("Nhập liệu toàn diện thông tin chủ hộ, phụ nữ hưởng lợi, thành phần dân tộc, phân loại hộ nghèo/cận nghèo/khuyết tật, số điện thoại liên hệ, địa bàn hành chính (xã, thôn).", "Hồ sơ đối tượng chi tiết: ")
    add_bullet("Hệ thống tự động phát sinh mã duy nhất theo công thức nghiệp vụ chuẩn hóa, nhận diện ngay loại mô hình can thiệp và địa bàn xã thôn (ví dụ: H-HPHS-001, N-HPHS-002, T-HLTR-049).", "Mã định danh thông minh (Smart ID): ")
    add_bullet("Hoạt động hoàn toàn không phụ thuộc Internet. Khi cán bộ đi bản vùng sâu không có sóng, toàn bộ dữ liệu lưu trữ trong SQLite cục bộ (hoặc IndexedDB trên PWA), tự động đẩy lên máy chủ trung tâm khi có mạng Wi-Fi/4G.", "Chế độ Ngoại tuyến (Offline-First): ")

    add_h2("3.2. Phân hệ Bản đồ Không gian GIS Hiện trường & Giải thuật Chống Chồng lấp Điểm")
    add_bullet("Chấm tọa độ vị trí ngôi nhà, chuồng trại chăn nuôi gia súc, quầy hàng kinh doanh của hộ gia đình trên nền bản đồ số vệ tinh và địa hình.", "Thu thập Điểm (Point): ")
    add_bullet("Tuân thủ Mục 4.2 của ToR, ứng dụng tích hợp giải thuật gom cụm điểm (Marker Clustering) kết hợp hiệu ứng mạng nhện mở rộng (Spiderfier). Khi nhiều hộ ở sát vách nhau hoặc có cùng tọa độ GPS, hệ thống tự động gom cụm và bung tỏa thành các nhánh rõ ràng khi zoom cận cảnh, đảm bảo chọn đúng hồ sơ từng hộ, không bị che khuất.", "Giải thuật Chống chồng lấp điểm (Marker Clustering & Spiderfier): ")
    add_bullet("Đo vẽ tuyến đường giao thông liên thôn vào rẫy, tuyến đường ống dẫn nước suối tự chảy phục vụ chống hạn mùa khô, tự động tính chiều dài theo mét (hàm PostGIS ST_Length).", "Thu thập Đường (Line): ")
    add_bullet("Vẽ ranh giới khu đất trồng cà phê chuyên canh, nương rẫy trồng lạc, diện tích ao cá, chu vi nông trại. Hệ thống tự động tính diện tích theo Hecta và m² qua hàm ST_Area của PostGIS.", "Thu thập Vùng (Polygon): ")
    add_bullet("Tải và lưu trữ bản đồ nền địa hình, ảnh vệ tinh ở bộ nhớ đệm (Cache) để cán bộ định vị vị trí thửa đất ngay cả khi ở vùng lõm sóng ngoại tuyến.", "Bản đồ ngoại tuyến (Offline Map Tiles): ")

    add_h2("3.3. Phân hệ Đa phương tiện Thông minh (Ảnh Watermark GPS, Ghi âm & Whisper AI)")
    add_bullet("Chụp ảnh chuồng trại, đàn vật nuôi, vườn ươm giống. Ảnh được ứng dụng tự động đóng dấu chìm (Watermark) gồm: Tọa độ GPS, Ngày giờ chụp chính xác, Tên cán bộ giám sát và Mã ID hộ dân. Ngăn chặn tuyệt đối việc sử dụng ảnh cũ hoặc ảnh giả mạo.", "Chụp ảnh đóng dấu Watermark: ")
    add_bullet("Cán bộ có thể ghi âm trực tiếp cuộc trao đổi, phỏng vấn người dân tại hiện trường để ghi nhận tâm tư, khó khăn hoặc giải trình sử dụng vốn.", "Ghi âm hiện trường: ")
    add_bullet("Sử dụng công nghệ Whisper AI tự động chuyển hóa file ghi âm giọng nói thành văn bản biên bản giám sát, tiết kiệm 70% thời gian nhập liệu cho cán bộ.", "Trích xuất biên bản qua AI: ")

    add_h2("3.4. Phân hệ Giám sát Định kỳ 4 Đợt & Cảnh báo Sớm")
    add_body("Mỗi hộ dân tham gia được theo dõi xuyên suốt qua 4 mốc giám sát (Đợt 1: Khảo sát & cấp phát; Đợt 2: Sinh trưởng 3 tháng; Đợt 3: Đánh giá 6 tháng; Đợt 4: Nghiệm thu bàn giao). Ứng dụng cung cấp bảng checklist đánh giá sức khỏe vật nuôi, dịch bệnh, tỷ lệ sống và tự động đưa ra khuyến nghị kỹ thuật.")

    add_h2("3.5. Phân hệ Dashboard Trực quan & Báo cáo Tự động")
    add_bullet("Biểu đồ thời gian thực về tiến độ giải ngân (Tổng 454.5 triệu VND), cơ cấu mô hình, bản đồ nhiệt phân bổ hộ dân, tỷ lệ phụ nữ làm chủ hộ (đạt trên 30% và 96.2% có phụ nữ đại diện).", "Dashboard Quản trị: ")
    add_bullet("Hệ thống tự động kết xuất báo cáo định dạng PDF và file Excel chuẩn mực, tự động gửi qua Email của Quản lý dự án MCNV vào đúng 08:00 sáng Thứ Hai hàng tuần, ngày đầu tiên của tháng và cuối mỗi quý.", "Tự động gửi Email báo cáo: ")

    add_h2("3.6. Phân hệ Phân quyền Người dùng (RBAC 5 Vai trò) & Bảo mật Tuyệt đối")
    add_bullet("Toàn quyền quản trị hệ thống, cấp phát tài khoản, phê duyệt kinh phí, cấu hình sao lưu.", "1. Quản trị viên (MCNV Admin): ")
    add_bullet("Theo dõi toàn diện dashboard, xem/xuất báo cáo tổng hợp 2 xã, điều phối cán bộ.", "2. Quản lý dự án (Project Manager): ")
    add_bullet("Thu thập dữ liệu, vẽ bản đồ GIS, chụp ảnh, ghi nhật ký giám sát tại các xã được phân công phụ trách.", "3. Cán bộ hiện trường (Field Officer): ")
    add_bullet("Xem và xác nhận danh sách hộ, hỗ trợ giám sát tại địa phương.", "4. Cán bộ xã / Khuyến nông viên: ")
    add_bullet("Chỉ xem số liệu thống kê tổng hợp, không xem dữ liệu thông tin cá nhân chi tiết.", "5. Khách / Chuyên gia đánh giá (Viewer): ")

    # Section 4
    add_h1("IV. ĐỀ XUẤT GIẢI PHÁP CÔNG NGHỆ & VẬN HÀNH TOÀN DIỆN")
    add_h2("4.1. Kiến trúc Đa nền tảng (Laptop, Mac, Android APK, iOS Webapp)")
    add_body("Để tối ưu hóa chi phí và đảm bảo vận hành linh hoạt không phụ thuộc vào chính sách phê duyệt khắt khe, tốn kém của Google Play Store ($25 tài khoản dev + kiểm duyệt kéo dài) và Apple App Store ($99/năm phí duy trì), giải pháp kiến trúc được thiết kế như sau:")
    add_bullet("Ứng dụng được đóng gói thành file APK cài đặt độc lập. Cán bộ chỉ cần quét mã QR hoặc truy cập đường link nội bộ của dự án để cài đặt trong 30 giây.", "1. Android (File APK cài trực tiếp): ")
    add_bullet("Ứng dụng chạy trên nền tảng Progressive Web App (PWA) hiện đại với đầy đủ tính năng: lưu icon trên màn hình chính (Add to Home Screen), chạy toàn màn hình (Standalone) không thanh địa chỉ trình duyệt, truy cập camera, GPS và lưu trữ dữ liệu ngoại tuyến mượt mà như app native.", "2. iOS (iPhone, iPad qua Webapp PWA): ")
    add_bullet("Giao diện tự động co giãn thông minh (Responsive Design), hiển thị đầy đủ màn hình lớn cho cán bộ quản lý phân tích dữ liệu, xuất file báo cáo và in ấn thuận tiện.", "3. Máy tính Laptop & Mac (Desktop Web): ")

    add_h2("4.2. Cơ chế Tự động Cập nhật Phần mềm (OTA In-App Auto-Update)")
    add_body("Ứng dụng được trang bị cơ chế tự động phát hiện phiên bản mới hoàn toàn tự động:")
    add_bullet("Backend cung cấp endpoint REST API /api/v1/app/check-update trả về { version_code, download_url, changelog }. Khi cán bộ mở app trên Android, ứng dụng tự động kiểm tra. Nếu có bản mới, một hộp thoại thông báo xuất hiện kèm tiến trình tải file APK nền từ máy chủ VPS (hoặc GitHub Release). Sau khi tải xong, ứng dụng tự động kích hoạt trình cài đặt hệ điều hành để nâng cấp ngay lập tức.", "Cơ chế cập nhật trên Android: ")
    add_bullet("Tận dụng công nghệ Service Worker và cache-busting. Khi máy chủ cập nhật code mới, Service Worker tự động phát hiện sự thay đổi, hiển thị thanh thông báo 'Đã có bản cập nhật mới. Nhấn Cập nhật để áp dụng' và tự động làm mới tài nguyên tức thì mà không cần thao tác phức tạp.", "Cơ chế cập nhật trên iOS/Web: ")

    add_h2("4.3. Hạ tầng Máy chủ VPS & Quản trị CSDL PostgreSQL/PostGIS")
    add_bullet("Gói máy chủ Cloud VPS 2 vCPU, 4GB RAM, 50GB NVMe SSD đặt tại Datacenter Việt Nam (Vietnix/AZDIGI/TinoHost) với chi phí cam kết 1.000.000 VND/năm (Tổng 3 năm = 3.000.000 VND). Đáp ứng thừa khả năng phục vụ đồng thời hàng trăm người dùng nội bộ.", "Hạ tầng Cloud VPS: ")
    add_bullet("Tên miền định danh bảo mật riêng (ví dụ: mcnv-sinhke.vn hoặc sinhke-mcnv.org) với kinh phí 350.000 VND/năm (Tổng 3 năm = 1.050.000 VND). Tự động tích hợp chứng chỉ bảo mật SSL Let's Encrypt mã hóa 256-bit miễn phí trọn đời.", "Tên miền định danh: ")
    add_bullet("Hệ quản trị CSDL mã nguồn mở hàng đầu thế giới, kết hợp tiện ích mở rộng PostGIS chuyên dụng cho dữ liệu địa không gian. Quản lý toàn vẹn dữ liệu quan hệ và tối ưu hóa truy vấn không gian bản đồ.", "PostgreSQL 16 + PostGIS: ")

    add_h2("4.4. Chiến lược Sao lưu Tự động Hàng tuần (Email & Google Drive)")
    add_body("Để đảm bảo an toàn dữ liệu 100%, một kịch bản sao lưu tự động (Automated Backup Script) được kích hoạt qua Cronjob vào đúng 00:00 Chủ Nhật hàng tuần trên máy chủ VPS:")
    add_bullet("Hệ thống tự động thực hiện lệnh pg_dump nén toàn bộ cấu trúc và dữ liệu CSDL thành file định dạng .sql.gz có gắn timestamp ngày giờ.", "1. Dump CSDL: ")
    add_bullet("Kịch bản backend tự động truy vấn dữ liệu mới nhất, tạo file Excel tổng hợp tình hình dự án (đúng định dạng đã chuẩn hóa) và gửi trực tiếp đính kèm vào Email của người quản lý.", "2. Xuất & Gửi Email Excel: ")
    add_bullet("Toàn bộ thư mục hình ảnh hiện trường, tệp ghi âm và file backup CSDL được tự động đồng bộ hóa lên thư mục Google Drive của dự án thông qua công cụ Rclone / Google Drive API. Đảm bảo dữ liệu không bao giờ bị mất ngay cả khi máy chủ gặp sự cố vật lý.", "3. Đồng bộ Google Drive: ")

    add_h2("4.5. Ứng dụng Trí tuệ Nhân tạo (AI) trong Ngân sách Tiết kiệm (1 Triệu/Năm)")
    add_body("Với ngân sách 1.000.000 VND/năm (tương đương ~40 USD/năm, tổng 3 năm = 3.000.000 VND), giải pháp khai thác tối đa sức mạnh của các mô hình AI hiện đại với giá thành siêu rẻ (OpenAI Whisper $0.006/phút và GPT-4o-mini / Gemini Flash $0.15/1M tokens):")
    add_bullet("Cán bộ hiện trường khi phỏng vấn người dân có thể ghi âm 3-5 phút. AI tự động bóc băng giọng nói thành văn bản, tự động lọc ra các thông tin chính: tình trạng lợn/bò, lượng thức ăn, khó khăn và điền thẳng vào form báo cáo giám sát. 40 USD/năm đủ để chuyển hóa hơn 6.600 phút ghi âm (trên 110 giờ phỏng vấn), thừa thãi cho toàn bộ các hộ và các đợt mở rộng.", "1. Whisper Speech-to-Text: ")
    add_bullet("Cán bộ chụp ảnh sổ tay hoặc phiếu điều tra giấy, AI Vision tự động nhận diện chữ viết tay và số liệu để gợi ý nhập nhanh vào hệ thống.", "2. OCR Nhận dạng Phiếu khảo sát: ")
    add_bullet("AI quét toàn bộ nhật ký giám sát, tự động gắn cờ đỏ cảnh báo khi xuất hiện các từ khóa nguy cơ ('bỏ ăn', 'sốt đỏ', 'khô hạn', 'thương lái ép giá') và tự động soạn thảo đoạn văn tổng hợp tình hình thực địa gửi cho lãnh đạo MCNV hàng tuần.", "3. Trợ lý Phân tích Nguy cơ & Tự động Viết Báo cáo: ")

    # Section 5
    add_h1("V. KẾ HOẠCH KHO MÃ NGUỒN GITHUB & QUY TRÌNH CI/CD")
    add_h2("5.1. Thiết lập Kho Lưu trữ Mã nguồn GitHub Chuyên nghiệp")
    add_body("Theo yêu cầu bổ sung của chủ đầu tư, dự án được quản lý mã nguồn bài bản trên GitHub theo mô hình Monorepo tiêu chuẩn công nghiệp:")
    add_bullet("Quản lý toàn bộ mã nguồn ứng dụng đa nền tảng Flutter/PWA, giao diện trực quan, map tools và camera watermark.", "apps/mobile-pwa/: ")
    add_bullet("Mã nguồn hệ thống API Node.js/FastAPI, kết nối PostgreSQL/PostGIS, phân quyền RBAC và tích hợp AI.", "apps/backend-api/: ")
    add_bullet("Chứa các kiểu dữ liệu dùng chung (TypeScript types, DTOs), quy tắc sinh Smart ID và validation schema.", "packages/shared/: ")
    add_bullet("Chứa cấu hình Docker Compose, Nginx Reverse Proxy, cấu hình SSL Let's Encrypt và script backup hàng tuần.", "deploy/: ")
    add_bullet("Chứa các kịch bản tự động hóa kiểm thử, build APK và triển khai máy chủ VPS.", ".github/workflows/: ")

    add_h2("5.2. Quy trình CI/CD Tự động Hóa & Phát hành Bản Cập nhật")
    add_bullet("Mỗi khi lập trình viên tạo Pull Request, GitHub Actions tự động chạy linter và kiểm thử đơn vị (Unit Tests) để ngăn ngừa lỗi phát sinh.", "1. Tự động kiểm thử (Test Automation): ")
    add_bullet("Khi gắn thẻ phiên bản mới (ví dụ: git tag v1.0.2), pipeline GitHub Actions tự động biên dịch mã nguồn thành file APK Android hoàn chỉnh, ký số Release Keystore, tự động tạo GitHub Release và upload file APK.", "2. Tự động đóng gói APK (Automated Build & Release): ")
    add_bullet("Khi code được merge vào nhánh chính (main), GitHub Actions kết nối an toàn qua SSH tới máy chủ VPS, tự động pull mã nguồn mới, cập nhật container Docker và reload dịch vụ trong 0 giây downtime.", "3. Tự động triển khai lên VPS (Automated Deployment): ")
    add_bullet("Tất cả mật khẩu CSDL, khóa API AI, thông tin máy chủ VPS và Google Drive Token được mã hóa tuyệt đối trong GitHub Secrets, cam kết không lộ thông tin nhạy cảm ra bên ngoài.", "4. Quản lý Bí mật & Bảo mật: ")

    # Section 6: Budget
    add_h1("VI. DỰ TOÁN KINH PHÍ ĐẦU TƯ & VẬN HÀNH TRONG 3 NĂM")
    add_body("Theo đúng hướng dẫn tại Mục 1 & Mục 7 của Điều khoản tham chiếu ToR, cơ cấu kinh phí được tách bạch rõ ràng giữa Tiền công lập trình phát triển trọn gói 30 triệu VND (Net chưa bao gồm thuế TNCN) và Chi phí thuê bao hạ tầng, tên miền, vận hành AI trong 3 năm (7.050.000 VND):")
    add_bullet("Tiền công thực nhận (Net): 30.000.000 VND. Theo quy định pháp luật hiện hành (Thông tư 111/2013/TT-BTC về thuế TNCN đối với hợp đồng dịch vụ thuê khoán chuyên gia cá nhân), khoản thuế TNCN 10% khấu trừ tại nguồn là 3.000.000 VND. Do đó, nếu dự án nộp thay thuế TNCN cho chuyên gia, tổng chi trả cho phần nhân công lập trình (Gross) là 33.000.000 VND.", "1. Tiền công lập trình trọn gói (Net 30.000.000 VND - Chưa gồm Thuế TNCN 10%): ")
    add_bullet("Chi trả thường niên độc lập theo hóa đơn nhà cung cấp dịch vụ: Máy chủ Cloud VPS (1.000.000 VND/năm x 3 năm = 3.000.000 VND); Tên miền định danh bảo mật (350.000 VND/năm x 3 năm = 1.050.000 VND); Chi phí API Trí tuệ Nhân tạo AI (1.000.000 VND/năm x 3 năm = 3.000.000 VND). Tổng chi phí thuê bao 3 năm là 7.050.000 VND.", "2. Chi phí thuê bao hạ tầng & vận hành AI (3 năm - 7.050.000 VND): ")
    add_bullet("Phương án Net (chưa tính TNCN): 37.050.000 VND (gồm 30 triệu tiền công + 7.05 triệu thuê bao 3 năm). Phương án Gross (dự án chi trả cả thuế TNCN 10%): 40.050.000 VND.", "3. Tổng dự toán toàn bộ dự án trong 3 năm: ")

    # Table Budget
    table_budget_data = [
        # Phần A: Thuê bao & AI (3 năm)
        ["A.1", "Máy chủ Cloud VPS (2 vCPU, 4GB RAM, NVMe SSD, Docker)", "1.000.000", "1.000.000", "1.000.000", "3.000.000"],
        ["A.2", "Tên miền định danh bảo mật (kèm chứng chỉ SSL)", "350.000", "350.000", "350.000", "1.050.000"],
        ["A.3", "Chi phí API AI thông minh (Whisper Speech-to-Text, OCR)", "1.000.000", "1.000.000", "1.000.000", "3.000.000"],
        ["--", "CỘNG PHẦN A: THUÊ BAO HẠ TẦNG & AI (3 NĂM)", "2.350.000", "2.350.000", "2.350.000", "7.050.000"],
        # Phần B: Tiền công lập trình trọn gói (30 triệu Net)
        ["B.1", "Phát triển App Di động (Android APK & PWA, Offline-First, OTA)", "10.000.000", "0", "0", "10.000.000"],
        ["B.2", "Phát triển Backend REST API, PostgreSQL 16 + PostGIS, RBAC", "8.000.000", "0", "0", "8.000.000"],
        ["B.3", "Module Bản đồ GIS Hiện trường (Marker Clustering, ST_Area)", "4.000.000", "0", "0", "4.000.000"],
        ["B.4", "Module Đa phương tiện (Watermark GPS, Ghi âm & AI)", "3.000.000", "0", "0", "3.000.000"],
        ["B.5", "Module Dashboard & Tự động xuất/gửi Email báo cáo đa kỳ", "3.000.000", "0", "0", "3.000.000"],
        ["B.6", "Kho mã nguồn GitHub Monorepo, Pipeline CI/CD tự động", "2.000.000", "0", "0", "2.000.000"],
        ["--", "CỘNG PHẦN B: TIỀN CÔNG LẬP TRÌNH TRỌN GÓI (NET THỰC NHẬN)", "30.000.000", "0", "0", "30.000.000"],
        ["B.7", "Thuế Thu nhập Cá nhân (TNCN 10% khấu trừ tại nguồn nộp NSNN)", "3.000.000", "0", "0", "3.000.000"],
        ["--", "TỔNG TIỀN CÔNG LẬP TRÌNH BAO GỒM THUẾ TNCN (GROSS)", "33.000.000", "0", "0", "33.000.000"],
        # Tổng hợp
        ["==", "TỔNG DỰ TOÁN 3 NĂM (PHƯƠNG ÁN NET + THUÊ BAO) (VND)", "32.350.000", "2.350.000", "2.350.000", "37.050.000"],
        ["==", "TỔNG DỰ TOÁN 3 NĂM (BAO GỒM CẢ THUẾ TNCN 10%) (VND)", "35.350.000", "2.350.000", "2.350.000", "40.050.000"]
    ]
    t2 = doc.add_table(rows=len(table_budget_data)+1, cols=6)
    format_table(
        t2,
        [Cm(1.0), Cm(7.0), Cm(2.2), Cm(2.2), Cm(2.2), Cm(2.4)],
        ["STT", "Hạng Mục Chi Phí", "Năm 1", "Năm 2", "Năm 3", "Tổng 3 Năm"],
        table_budget_data,
        [WD_ALIGN_PARAGRAPH.CENTER, WD_ALIGN_PARAGRAPH.LEFT, WD_ALIGN_PARAGRAPH.RIGHT, WD_ALIGN_PARAGRAPH.RIGHT, WD_ALIGN_PARAGRAPH.RIGHT, WD_ALIGN_PARAGRAPH.RIGHT]
    )

    # Section 7: 6-Week Roadmap & Deliverables (Khớp 100% ToR MCNV)
    add_h1("VII. KẾ HOẠCH TRIỂN KHAI CHUẨN 6 TUẦN & KHUNG 5 SẢN PHẨM BÀN GIAO")
    add_body("Để đáp ứng yêu cầu cấp thiết đưa ứng dụng vào phục vụ ngay cho các đợt giám sát thực địa của Dự án PRO-POOR, quy trình phát triển được rút ngắn lập trình thần tốc trong 4 tuần đầu, kết hợp 2 tuần phối hợp rà soát, viết tài liệu và tập huấn chuyển giao tại thực địa Hướng Hóa, khớp hoàn hảo với 5 mốc sản phẩm bàn giao quy định tại Mục 4 của ToR:")

    table_roadmap_data = [
        ["Tuần 1\n(Ngày 1 - 7)", "SẢN PHẨM 1 (SP1): Đề xuất Giải pháp Kỹ thuật & Cấu trúc CSDL\n- Họp khởi động kỹ thuật với MCNV, thống nhất quy trình M&E và danh mục trường thông tin.\n- Khởi tạo Kho mã nguồn GitHub Monorepo, thiết lập nhánh GitFlow và cấu hình GitHub Secrets.\n- Cấu hình máy chủ Cloud VPS Docker (PostgreSQL 16, PostGIS 3.4, Nginx, SSL Let's Encrypt).\n- Khởi tạo toàn bộ bảng CSDL; Import tập 53 hộ dân chuẩn hóa và kiểm tra sinh mã Smart ID."],
        ["Tuần 2\n(Ngày 8 - 14)", "SẢN PHẨM 2 (SP2): Mockup Giao diện Mẫu & Danh mục Chỉ số M&E\n- Xây dựng bản thiết kế giao diện mẫu (UI Mockup) cho Bản đồ, Hồ sơ hộ, Biểu mẫu giám sát và Dashboard.\n- Thống nhất với MCNV danh mục chỉ số M&E cốt lõi và các biểu mẫu theo dõi 4 đợt định kỳ.\n- Xây dựng hệ thống Backend REST API (Xác thực JWT, phân quyền RBAC 5 vai trò, CRUD dữ liệu)."],
        ["Tuần 3\n(Ngày 15 - 21)", "Giai đoạn Tích hợp Kỹ thuật & Hoàn thiện Ứng dụng Di động\n- Xây dựng khung ứng dụng di động đa nền tảng (Android APK & iOS/Web PWA) chế độ Offline-First.\n- Tích hợp công cụ Bản đồ GIS: Marker Clustering chống chồng lấp điểm, vẽ Line/Polygon tính diện tích ST_Area.\n- Tích hợp Camera đóng Watermark GPS (Tọa độ, Ngày giờ, Cán bộ, Mã hộ) và Module Whisper AI bóc băng ghi âm.\n- Thiết lập kịch bản Cronjob tự động sao lưu hàng tuần (Dump CSDL, xuất Excel và đẩy Google Drive)."],
        ["Tuần 4\n(Ngày 22 - 28)", "SẢN PHẨM 3 (SP3): Phiên bản Ứng dụng Hoàn chỉnh & Bàn giao Quản trị\n- Triển khai ứng dụng hoàn chỉnh lên môi trường máy chủ Cloud VPS do MCNV kiểm soát.\n- Bàn giao an toàn tài khoản Quản trị hệ thống (MCNV Admin) và phân quyền các tài khoản cán bộ.\n- Kiểm thử tích hợp nội bộ (UAT) với bộ dữ liệu thực địa 53 hộ tại 2 xã Hướng Phùng và Hướng Lập."],
        ["Tuần 5\n(Ngày 29 - 35)", "SẢN PHẨM 4 (SP4): Bàn giao Toàn bộ Mã nguồn, CSDL & Hướng dẫn Kỹ thuật\n- Bàn giao quyền sở hữu Kho mã nguồn GitHub Monorepo, lịch sử commit và pipeline CI/CD tự động.\n- Bàn giao tài liệu cấu hình triển khai Docker Compose, cấu trúc CSDL và kịch bản sao lưu/khôi phục dữ liệu.\n- Tiếp nhận ý kiến phản hồi sơ bộ từ cán bộ dự án MCNV để tinh chỉnh giao diện trước tập huấn."],
        ["Tuần 6\n(Ngày 36 - 42)", "SẢN PHẨM 5 (SP5): Tài liệu HDSD Tiếng Việt, Tập huấn Thực địa & Nghiệm thu\n- Bàn giao Bộ tài liệu hướng dẫn sử dụng (User Manual) đầy đủ bằng tiếng Việt (bản in PDF & trực tuyến).\n- Tổ chức buổi tập huấn chuyển giao cho cán bộ MCNV và cán bộ xã, bao gồm thực hành trực tiếp tại hiện trường Hướng Hóa.\n- Ký biên bản xác nhận kết quả thực hiện, nghiệm thu tổng thể và thanh lý hợp đồng."]
    ]
    t3 = doc.add_table(rows=len(table_roadmap_data)+1, cols=2)
    format_table(
        t3,
        [Cm(3.0), Cm(14.0)],
        ["Thời Gian", "Nội Dung Công Việc Chi Tiết & Sản Phẩm Bàn Giao (ToR Deliverables)"],
        table_roadmap_data,
        [WD_ALIGN_PARAGRAPH.CENTER, WD_ALIGN_PARAGRAPH.LEFT]
    )

    # Section 8: Warranty, SLA & Data Privacy (ToR Section 4.3 & 7)
    add_h1("VIII. CAM KẾT BẢO HÀNH, HỖ TRỢ KỸ THUẬT (SLA) & BẢO VỆ DỮ LIỆU CÁ NHÂN")
    add_h2("8.1. Chính sách Bảo hành Kỹ thuật và Thời gian Phản hồi Sự cố (SLA)")
    add_bullet("Tư vấn cam kết bảo hành kỹ thuật miễn phí trong vòng 06 tháng kể từ ngày ký biên bản nghiệm thu tổng thể. Trong thời gian bảo hành, tư vấn chịu trách nhiệm khắc phục 100% các lỗi phát sinh (bugs), bảo đảm hệ thống vận hành liên tục, ổn định.", "Thời hạn bảo hành 06 tháng: ")
    add_bullet("Kênh tiếp nhận hỗ trợ hoạt động 24/7 qua Hotline điện thoại, Zalo và Email kỹ thuật. Cam kết phản hồi xác nhận sự cố trong vòng tối đa 02 giờ.", "Thời gian phản hồi sự cố (SLA <= 2 giờ): ")
    add_bullet("Đối với sự cố gián đoạn dịch vụ hoặc lỗi nghiêm trọng ảnh hưởng đến thu thập dữ liệu hiện trường, cam kết xử lý dứt điểm trong vòng 08 giờ.", "Thời gian khắc phục sự cố nghiêm trọng (<= 8 giờ): ")

    add_h2("8.2. Cam kết Bảo vệ Dữ liệu Cá nhân & An toàn Thông tin (Data Privacy)")
    add_bullet("MCNV là chủ sở hữu duy nhất và toàn quyền đối với toàn bộ cơ sở dữ liệu dự án, hồ sơ hộ gia đình, tọa độ địa lý, hình ảnh hiện trường và mã nguồn phần mềm bàn giao.", "Chủ quyền dữ liệu thuộc về MCNV: ")
    add_bullet("Hệ thống chỉ lưu trữ dữ liệu trên máy chủ riêng của MCNV. Tuyệt đối không chia sẻ, không cung cấp dữ liệu cho bất kỳ bên thứ ba nào; không để lộ thông tin hộ gia đình trên bản đồ công khai.", "Bảo mật thông tin hộ hưởng lợi: ")
    add_bullet("Toàn bộ kết nối giữa ứng dụng di động/web và máy chủ backend được mã hóa bằng giao thức HTTPS/TLS với chứng chỉ SSL 256-bit chuẩn quốc tế.", "Mã hóa đường truyền an toàn: ")

    # Section 9: Smart ID Rules
    add_h1("IX. PHỤ LỤC QUY TẮC MÃ ĐỊNH DANH THÔNG MINH (SMART ID)")
    add_body("Để đáp ứng tiêu chí 'Duy nhất, ngắn gọn nhất, dễ nhận diện, dựa trên tên địa danh, số thứ tự và loại hình', quy tắc sinh mã định danh chuẩn hóa như sau:")
    add_bullet("Ký tự đầu tiên thể hiện loại hình can thiệp: 'H' (Hộ cá thể), 'T' (Tổ hợp tác liên kết), 'N' (Nông trại nhỏ).", "Tiền tố Loại hình: ")
    add_bullet("4 ký tự thể hiện Xã và Thôn: 'HP' (Hướng Phùng), 'HL' (Hướng Lập). Thôn gồm: 'HS' (Hướng Sơn), 'HL' (Hướng Linh), 'HM' (Hồ Mới), 'CV' (Chênh Vênh), 'DC' (Doa Cũ), 'TR' (Trăng - Tà Rùng), 'KT' (Ka Tiêng).", "Mã Địa Bàn: ")
    add_bullet("3 chữ số tăng tự động từ 001 đến 999.", "Số Thứ Tự: ")
    add_body("Ví dụ điển hình:")
    add_bullet("H-HPHS-003: Hộ cá thể, Xã Hướng Phùng, Thôn Hướng Sơn, Hộ số 003 (Hồ Văn Mỳ - Nuôi dê & tràm).")
    add_bullet("N-HPHS-001: Nông trại nhỏ, Xã Hướng Phùng, Thôn Hướng Sơn, Hộ số 001 (Hồ Văn La Ham - Trồng cà phê 1ha).")
    add_bullet("T-HLKT-049: Tổ hợp tác, Xã Hướng Lập, Thôn Ka Tiêng, Nhóm số 049 (Hồ Văn Bình - Nhóm trồng lạc cao sản).")
    add_bullet("T-HLTR-052: Tổ hợp tác, Xã Hướng Lập, Thôn Trăng - Tà Rùng, Nhóm số 052 (Hồ Văn Thăm - Tổ Du lịch cộng đồng).")

    # Sign-off block
    p_sign = doc.add_paragraph()
    p_sign.paragraph_format.space_before = Pt(24)
    p_sign.paragraph_format.keep_with_next = True
    p_sign.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    r_date = p_sign.add_run("Quảng Trị, ngày 02 tháng 10 năm 2026\n")
    r_date.font.name = "Arial"
    r_date.font.size = Pt(12)
    r_date.font.italic = True
    r_role = p_sign.add_run("NGƯỜI LẬP KẾ HOẠCH & ĐỀ XUẤT GIẢI PHÁP\n\n\n\n")
    r_role.font.name = "Arial"
    r_role.font.size = Pt(12)
    r_role.font.bold = True
    r_name = p_sign.add_run("Lộc Vũ Trung")
    r_name.font.name = "Arial"
    r_name.font.size = Pt(13)
    r_name.font.bold = True
    r_name.font.color.rgb = RGBColor(0x1B, 0x5E, 0x20)

    # Save to disk
    output_docx_primary = r"C:\Users\User\OneDrive\Webapp\SinhKe_MCNV\De Xuat xay dung App\De_Xuat_Ky_Thuat_Va_Ke_Hoach_Phat_Trien_App_SinhKe_MCNV_KeHoach_1Thang.docx"
    output_docx_v2 = r"C:\Users\User\OneDrive\Webapp\SinhKe_MCNV\De Xuat xay dung App\De_Xuat_Ky_Thuat_Va_Ke_Hoach_Phat_Trien_App_SinhKe_MCNV_v2.docx"

    doc.save(output_docx_primary)
    print("SUCCESS: Primary Word document saved at", output_docx_primary)
    
    try:
        doc.save(output_docx_v2)
        print("SUCCESS: v2 Word document saved at", output_docx_v2)
    except Exception as e:
        print("Note on v2 save:", e)

if __name__ == "__main__":
    create_document()

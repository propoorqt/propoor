# -*- coding: utf-8 -*-
import os
import docx
from docx import Document
from docx.shared import Pt, Cm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_ALIGN_VERTICAL
from docx.oxml import parse_xml, OxmlElement
from docx.oxml.ns import nsdecls, qn

def create_proposal_v2():
    doc = Document()
    
    # -------------------------------------------------------------
    # 1. METADATA (MANDATORY RULE)
    # -------------------------------------------------------------
    doc.core_properties.author = "Lộc Vũ Trung"
    doc.core_properties.last_modified_by = "Lộc Vũ Trung"
    
    # -------------------------------------------------------------
    # 2. PAGE SETUP (A4, Margins = 2.0 cm, Usable Width = 17.0 cm)
    # -------------------------------------------------------------
    section = doc.sections[0]
    section.page_width = Cm(21.0)
    section.page_height = Cm(29.7)
    section.top_margin = Cm(2.0)
    section.bottom_margin = Cm(2.0)
    section.left_margin = Cm(2.0)
    section.right_margin = Cm(2.0)
    
    # -------------------------------------------------------------
    # 3. W2 / W2B COLOR PALETTE (CORPORATE NAVY BLUE THEME)
    # -------------------------------------------------------------
    COLOR_NAVY = RGBColor(0x00, 0x20, 0x60)       # #002060 (Primary, Headings, Text)
    COLOR_STEEL = RGBColor(0x24, 0x40, 0x61)      # #244061 (Subheadings, Table Header BG)
    COLOR_WHITE = RGBColor(0xFF, 0xFF, 0xFF)      # #FFFFFF (Table Header Text)
    COLOR_STATUS_OK = RGBColor(0x1B, 0x5E, 0x20)  # #1B5E20 (Closed / Pass)
    COLOR_ALERT = RGBColor(0xC0, 0x00, 0x00)      # #C00000 (Major / Highlight)
    
    HEX_HEADER_BG = "244061"                      # #244061 (Steel Navy Blue)
    HEX_ACCENT_BG = "DCE6F1"                      # #DCE6F1 (Soft Ice Blue Tint)
    HEX_ZEBRA_BG  = "F2F5F9"                      # #F2F5F9 (Very Light Navy Tint)
    HEX_BORDER    = "D0D7DE"                      # #D0D7DE (Table Border)

    # -------------------------------------------------------------
    # 4. TYPOGRAPHY HELPERS (ARIAL, CLEAN, ZERO AI SLOP)
    # -------------------------------------------------------------
    def add_title(text):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(4)
        p.paragraph_format.line_spacing = 1.15
        p.paragraph_format.keep_with_next = True
        run = p.add_run(text)
        run.font.name = "Arial"
        run.font.size = Pt(15)
        run.font.bold = True
        run.font.color.rgb = COLOR_NAVY
        return p

    def add_subtitle(text):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_before = Pt(2)
        p.paragraph_format.space_after = Pt(12)
        p.paragraph_format.line_spacing = 1.15
        run = p.add_run(text)
        run.font.name = "Arial"
        run.font.size = Pt(10.5)
        run.font.bold = True
        run.font.color.rgb = COLOR_STEEL
        return p

    def add_h1(text):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.LEFT
        p.paragraph_format.space_before = Pt(14)
        p.paragraph_format.space_after = Pt(4)
        p.paragraph_format.line_spacing = 1.25
        p.paragraph_format.keep_with_next = True
        run = p.add_run(text)
        run.font.name = "Arial"
        run.font.size = Pt(13.5)
        run.font.bold = True
        run.font.color.rgb = COLOR_NAVY
        return p

    def add_h2(text):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.LEFT
        p.paragraph_format.space_before = Pt(11)
        p.paragraph_format.space_after = Pt(3)
        p.paragraph_format.line_spacing = 1.25
        p.paragraph_format.keep_with_next = True
        run = p.add_run(text)
        run.font.name = "Arial"
        run.font.size = Pt(12.5)
        run.font.bold = True
        run.font.color.rgb = COLOR_STEEL
        return p

    def add_body(text, bold_prefix=""):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
        p.paragraph_format.space_before = Pt(5)
        p.paragraph_format.space_after = Pt(4)
        p.paragraph_format.line_spacing = 1.25
        if bold_prefix:
            r_bold = p.add_run(bold_prefix)
            r_bold.font.name = "Arial"
            r_bold.font.size = Pt(12)
            r_bold.font.bold = True
            r_bold.font.color.rgb = COLOR_NAVY
        run = p.add_run(text)
        run.font.name = "Arial"
        run.font.size = Pt(12)
        run.font.color.rgb = COLOR_NAVY
        return p

    def add_bullet(text, bold_prefix=""):
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
        p.paragraph_format.left_indent = Cm(0.75)
        p.paragraph_format.space_before = Pt(3)
        p.paragraph_format.space_after = Pt(3)
        p.paragraph_format.line_spacing = 1.25
        
        r_bullet = p.add_run("• ")
        r_bullet.font.name = "Arial"
        r_bullet.font.size = Pt(12)
        r_bullet.font.bold = True
        r_bullet.font.color.rgb = COLOR_NAVY
        
        if bold_prefix:
            r_bold = p.add_run(bold_prefix)
            r_bold.font.name = "Arial"
            r_bold.font.size = Pt(12)
            r_bold.font.bold = True
            r_bold.font.color.rgb = COLOR_NAVY
        run = p.add_run(text)
        run.font.name = "Arial"
        run.font.size = Pt(12)
        run.font.color.rgb = COLOR_NAVY
        return p

    # -------------------------------------------------------------
    # 5. TABLE FORMATTING HELPER (EXACT 17.0 CM, W2B STYLING)
    # -------------------------------------------------------------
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

    def format_table(table, col_widths, headers, data, alignments=None, accent_rows=None):
        table.alignment = WD_TABLE_ALIGNMENT.CENTER
        
        # Border XML
        tblPr = table._element.xpath('w:tblPr')
        if tblPr:
            borders = parse_xml(
                f'<w:tblBorders {nsdecls("w")}>'
                f'<w:top w:val="single" w:sz="4" w:space="0" w:color="{HEX_BORDER}"/>'
                f'<w:bottom w:val="single" w:sz="6" w:space="0" w:color="{HEX_HEADER_BG}"/>'
                f'<w:insideH w:val="single" w:sz="4" w:space="0" w:color="{HEX_BORDER}"/>'
                f'<w:insideV w:val="single" w:sz="4" w:space="0" w:color="{HEX_BORDER}"/>'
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
            set_cell_shading(cell, HEX_HEADER_BG)
            cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
            
            p = cell.paragraphs[0]
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            p.paragraph_format.space_before = Pt(5)
            p.paragraph_format.space_after = Pt(5)
            p.paragraph_format.line_spacing = 1.0
            
            run = p.add_run(title)
            run.font.name = "Arial"
            run.font.size = Pt(9.5)
            run.font.bold = True
            run.font.color.rgb = COLOR_WHITE

        # Body Rows
        for r_idx, row_data in enumerate(data):
            row = table.rows[r_idx + 1]
            tr = row._element.get_or_add_trPr()
            tr.append(parse_xml(f'<w:cantSplit {nsdecls("w")}/>'))
            
            is_accent = accent_rows and (r_idx in accent_rows)
            is_zebra = (r_idx % 2 == 1)
            
            if is_accent:
                row_shd = HEX_ACCENT_BG
            elif is_zebra:
                row_shd = HEX_ZEBRA_BG
            else:
                row_shd = "FFFFFF"
            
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
                if is_accent:
                    run.font.bold = True
                run.font.color.rgb = COLOR_NAVY

    # -------------------------------------------------------------
    # DOCUMENT CONTENT (W2B STANDARD - CONCISE & PROFESSIONAL)
    # -------------------------------------------------------------
    add_title("BẢN ĐỀ XUẤT KỸ THUẬT VÀ DỰ TOÁN KINH PHÍ\nPHÁT TRIỂN ỨNG DỤNG QUẢN LÝ DỮ LIỆU M&E - DỰ ÁN PRO-POOR")
    add_subtitle("Dự án Sinh kế Bền vững Xã Hướng Phùng & Hướng Lập, Tỉnh Quảng Trị\nPhiên bản V2 (Chuẩn W2B) | Lập trình & Đào tạo: 30 Triệu VND (Sau Thuế) | Ngân sách Cứng 3 Năm Tách Riêng")

    # Brief Profile
    add_h2("HỒ SƠ TƯ VẤN & CĂN CỨ KỸ THUẬT")
    add_body("Bản đề xuất được lập bởi Chuyên gia Lộc Vũ Trung, chuyên gia Hệ thống Thông tin Địa lý (GIS), viễn thám và số hóa dữ liệu hiện trường với hơn 15 năm kinh nghiệm thực tế trong các chương trình quản lý tài nguyên, lâm nghiệp cộng đồng, sinh kế bền vững và hệ thống giám sát đánh giá (M&E) phối hợp cùng các tổ chức quốc tế (tiêu biểu như WWF và các đối tác phát triển) tại khu vực miền Trung (Quảng Trị, Thừa Thiên Huế, Quảng Nam). Tác giả hệ sinh thái plugin QGIS LVT4U (52 module chuyên sâu chuẩn TCVN) và ứng dụng di động điều tra hiện trường LVTField (nền tảng Flutter/PWA hoạt động ngoại tuyến Offline-First, bản đồ số đệm và đồng bộ 2 chiều).")
    add_body("Căn cứ Điều khoản tham chiếu (ToR) của MCNV và kết quả rà soát thực địa bộ hồ sơ 53 hộ ban đầu tại 7 thôn thuộc 2 xã Hướng Phùng và Hướng Lập, bản đề xuất V2 này chuẩn hóa toàn bộ tính năng kỹ thuật, tiến độ bàn giao 6 tuần và cơ cấu ngân sách tách bạch rành mạch 2 phần độc lập theo nguyên tắc chi phí sau thuế.")

    # Section 1
    add_h1("I. BỐI CẢNH DỰ ÁN, QUY MÔ VÀ ĐẶC TẢ NGHIỆP VỤ")
    add_h2("1.1. Địa bàn triển khai và Quy mô đối tượng quản lý")
    add_body("Dự án PRO-POOR hỗ trợ phát triển sản xuất bền vững cho các hộ nghèo, cận nghèo, hộ khuyết tật và ưu tiên phụ nữ dân tộc thiểu số (Vân Kiều, Pa Cô) tại 2 xã biên giới Hướng Phùng và Hướng Lập, huyện Hướng Hóa, tỉnh Quảng Trị. Hệ thống phần mềm được thiết kế đáp ứng chặt chẽ 2 cấp độ quy mô:")
    add_bullet("Bộ dữ liệu 53 hộ tại 7 thôn (Hướng Phùng: 41 hộ tại Hướng Sơn, Hướng Linh, Hồ Mới, Chênh Vênh, Doa Cũ; Hướng Lập: 12 hộ tại Ka Tiêng, Trăng - Tà Rùng) đã được rà soát, chuẩn hóa làm tập dữ liệu thực tế mẫu để thiết kế CSDL và kiểm thử UAT.", "Tập dữ liệu chuẩn hóa thực địa (53 hộ ban đầu): ")
    add_bullet("Kiến trúc cơ sở dữ liệu quan hệ PostgreSQL 16 + PostGIS 3.4 được tối ưu hóa chỉ mục không gian (Spatial Index GiST). Hệ thống đáp ứng trọn vẹn quy mô toàn bộ 300 hộ/phụ nữ hưởng lợi của dự án PRO-POOR theo ToR và sẵn sàng mở rộng trên 5.000 hộ tại tỉnh Quảng Trị mà không phát sinh thêm bất kỳ chi phí phần mềm nào.", "Quy mô mục tiêu 300 hộ và khả năng mở rộng: ")

    add_h2("1.2. Chuẩn hóa 3 mô hình tổ chức sinh kế thực tế")
    add_body("Hệ thống phần mềm thiết kế biểu mẫu động (Dynamic Schema) tương thích chuẩn xác với 3 loại hình can thiệp thực tế của MCNV:")
    add_bullet("Nuôi lợn nái/thịt, bò cỏ sinh sản, gà thả vườn, vườn rau, tiệm tạp hóa. Biểu mẫu tập trung vào: nhân khẩu, số lao động, con nhỏ dưới 5 tuổi, đất đai/chuồng trại có sẵn, cam kết đối ứng và nhật ký 4 đợt giám sát định kỳ.", "1. Can thiệp hộ gia đình cá thể (Mã 'H' - 38/53 hộ mẫu): ")
    add_bullet("Trồng lạc cao sản Ka Tiêng (STT 49), Tổ Du lịch cộng đồng thác Tà Rùng (STT 52, 53), Nhóm nuôi bò cỏ Hướng Sơn (STT 9, 26). Biểu mẫu thu thập: danh sách thành viên, người đại diện, quy chế góp vốn/quay vòng và liên kết tiêu thụ sản phẩm.", "2. Tổ hợp tác / Nhóm hộ liên kết (Mã 'T' - 5/53 hộ mẫu): ")
    add_bullet("Trồng cà phê chuyên canh 0.5 - 1.0 ha (Hồ Văn La Ham), trại lợn giống (Hồ Văn Át), ao cá nước ngọt (Hồ Văn Đoàn). Biểu mẫu chuẩn hóa theo mẫu HKD_3c của MCNV: vẽ ranh giới thửa đất Polygon GIS, phân tích chi phí cố định/biến đổi, doanh thu/lợi nhuận dự kiến, cam kết duy trì 3 năm và đánh giá 5 nhóm rủi ro.", "3. Sản xuất nông trại quy mô nhỏ (Mã 'N' - Theo mẫu HKD_3c - 10/53 hộ mẫu): ")

    # Section 2
    add_h1("II. PHÂN ĐỊNH TÍNH NĂNG & GIẢI PHÁP KỸ THUẬT TỐI ƯU")
    add_h2("2.1. Bảng ma trận phân loại tính năng (Khớp Mục 4.1 ToR MCNV)")
    add_body("Tuân thủ yêu cầu tại Mục 4.1 của ToR về việc phân loại tính năng thiết yếu và tính năng nâng cao, tư vấn xác định danh mục tính năng rõ ràng:")

    table_features_data = [
        ["Quản lý Hồ sơ Hộ hưởng lợi", "CỐT LÕI (CORE)", "Thiết yếu", "Trọn gói P.2", "Nhập liệu hồ sơ, nhân khẩu, phụ nữ hưởng lợi, mã Smart ID, phân loại nghèo."],
        ["Bản đồ Point & Gom cụm (Clustering)", "CỐT LÕI (CORE)", "Thiết yếu", "Trọn gói P.2", "Định vị nhà/chuồng, lọc xã/thôn, thuật toán chống chồng lấp điểm Mục 4.2."],
        ["Biểu mẫu Giám sát M&E 4 đợt", "CỐT LÕI (CORE)", "Thiết yếu", "Trọn gói P.2", "Theo dõi tiến độ, kết quả, khó khăn, nhu cầu hỗ trợ qua 4 mốc định kỳ."],
        ["Chụp ảnh đóng Watermark GPS", "CỐT LÕI (CORE)", "Thiết yếu", "Trọn gói P.2", "Tự động đóng dấu tọa độ GPS, ngày giờ, cán bộ, mã hộ lên ảnh minh chứng."],
        ["Chế độ Ngoại tuyến (Offline-First)", "CỐT LÕI (CORE)", "Thiết yếu", "Trọn gói P.2", "Lưu cục bộ SQLite/IndexedDB vùng lõm sóng, tự động đồng bộ khi có mạng."],
        ["Phân quyền Người dùng 5 vai trò (RBAC)", "CỐT LÕI (CORE)", "Thiết yếu", "Trọn gói P.2", "Admin MCNV, Quản lý dự án, Cán bộ hiện trường, Cán bộ xã, Khách xem."],
        ["Dashboard Quản trị & Xuất Báo cáo", "CỐT LÕI (CORE)", "Thiết yếu", "Trọn gói P.2", "Biểu đồ thời gian thực, tiến độ giải ngân, lọc xuất file Excel/PDF chuẩn mực."],
        ["Kịch bản Sao lưu CSDL Tự động", "CỐT LÕI (CORE)", "Thiết yếu", "Trọn gói P.2", "Dump CSDL lúc 00:00 Chủ nhật, gửi email file backup và đồng bộ Google Drive."],
        ["Đo vẽ GIS Line & Polygon (HKD_3c)", "GIÁ TRỊ GIA TĂNG", "Khuyến nghị", "Tặng kèm P.2", "Vẽ ống nước (Line), ranh giới nương rẫy/ao (Polygon), tự tính ST_Area."],
        ["Ghi âm & Whisper AI Bóc băng Hiện trường", "GIÁ TRỊ GIA TĂNG", "Khuyến nghị", "Tặng kèm P.2", "Bóc băng phỏng vấn giọng nói thành văn bản, tự trích xuất vào form M&E."],
        ["Nhận dạng Phiếu điều tra qua AI OCR", "GIÁ TRỊ GIA TĂNG", "Tùy chọn mở rộng", "Tặng kèm P.2", "Chụp ảnh phiếu điều tra giấy, AI nhận diện chữ và số liệu gợi ý nhập nhanh."],
        ["Tự động Gửi Email Báo cáo Đa kỳ", "GIÁ TRỊ GIA TĂNG", "Khuyến nghị", "Tặng kèm P.2", "Hệ thống tự động xuất PDF/Excel gửi mail sáng Thứ 2, đầu tháng, cuối quý."]
    ]
    t_feat = doc.add_table(rows=len(table_features_data)+1, cols=5)
    format_table(
        t_feat,
        [Cm(4.2), Cm(2.6), Cm(2.4), Cm(2.6), Cm(5.2)],
        ["Chức Năng Phần Mềm", "Phân Loại", "Mức Độ ToR", "Chính Sách Giá", "Diễn Giải Nghiệp Vụ Đáp Ứng"],
        table_features_data,
        [WD_ALIGN_PARAGRAPH.LEFT, WD_ALIGN_PARAGRAPH.CENTER, WD_ALIGN_PARAGRAPH.CENTER, WD_ALIGN_PARAGRAPH.CENTER, WD_ALIGN_PARAGRAPH.LEFT]
    )

    add_h2("2.2. Giải pháp kiến trúc kỹ thuật và Phân phối ứng dụng tối ưu")
    add_bullet("Đóng gói file APK độc lập cài đặt trong 30 giây qua link nội bộ hoặc mã QR dự án. Tích hợp cơ chế tự động kiểm tra phiên bản mới qua REST API backend và tự nâng cấp in-app (OTA Auto-Update) mà không cần thao tác thủ công.", "Android (Cài trực tiếp APK & OTA): ")
    add_bullet("Chạy trên nền tảng Progressive Web App (PWA) hiện đại: lưu biểu tượng màn hình chính (Add to Home Screen), giao diện toàn màn hình độc lập, truy cập camera, GPS và lưu trữ dữ liệu ngoại tuyến mượt mà như app native.", "iOS (iPhone/iPad qua PWA): ")
    add_bullet("Giao diện responsive tự động co giãn thông minh, tối ưu hóa hiển thị trên màn hình lớn cho cán bộ quản lý MCNV theo dõi bản đồ tổng thể, dashboard và xuất báo cáo in ấn.", "Máy tính Laptop & Mac (Desktop Web): ")
    add_bullet("Tiết kiệm 100% kinh phí duy trì thường niên của Apple App Store ($99/năm) và phí tài khoản Google Play ($25), đồng thời loại bỏ rủi ro kiểm duyệt kéo dài của các kho ứng dụng quốc tế đối với phần mềm nội bộ dự án.", "Tối ưu hóa chi phí cho MCNV: ")
    add_bullet("Tuân thủ chặt chẽ Mục 4.2 ToR, bản đồ tích hợp giải thuật gom cụm (Marker Clustering) kết hợp hiệu ứng bung tỏa mạng nhện (Spiderfier) khi zoom cận cảnh. Đảm bảo khi nhiều hộ ở sát vách nhau hoặc cùng tọa độ GPS, người dùng vẫn chọn đúng từng hồ sơ riêng biệt, không bị che khuất.", "Giải thuật Chống chồng lấp điểm bản đồ: ")

    # Section 3
    add_h1("III. KẾ HOẠCH TRIỂN KHAI 6 TUẦN & KHUNG 5 SẢN PHẨM BÀN GIAO")
    add_body("Khung thời gian thực hiện được thiết kế tối đa trong 02 tháng (6 tuần làm việc), chia thành 2 giai đoạn nhịp nhàng: 4 tuần đầu lập trình tốc chiến toàn bộ các phân hệ kỹ thuật, kết hợp 2 tuần phối hợp rà soát UAT, hoàn thiện tài liệu HDSD tiếng Việt và tổ chức tập huấn chuyển giao thực địa tại Hướng Hóa, khớp 100% với 5 mốc sản phẩm bàn giao tại Mục 4 của ToR:")

    table_roadmap_data = [
        ["Tuần 1\n(Ngày 1 - 7)", "SẢN PHẨM 1 (SP1): Đề xuất Kỹ thuật, Cấu trúc CSDL & Master Data 53 Hộ\n- Họp khởi động kỹ thuật cùng MCNV, thống nhất danh mục trường thông tin và quy trình M&E.\n- Khởi tạo kho mã nguồn GitHub Monorepo, cấu hình biến môi trường an toàn GitHub Secrets.\n- Cài đặt máy chủ Cloud VPS Docker (PostgreSQL 16, PostGIS 3.4, Nginx, SSL Let's Encrypt).\n- Khởi tạo toàn bộ bảng CSDL; Import dữ liệu 53 hộ thực địa đã làm sạch và kiểm tra mã Smart ID."],
        ["Tuần 2\n(Ngày 8 - 14)", "SẢN PHẨM 2 (SP2): Mockup Giao diện Mẫu & Danh mục Chỉ số M&E\n- Thiết kế giao diện mẫu (UI Mockup) cho Bản đồ, Hồ sơ hộ, Biểu mẫu giám sát và Dashboard.\n- Thống nhất danh mục chỉ số M&E cốt lõi và biểu mẫu giám sát 4 đợt với cán bộ MCNV.\n- Xây dựng hệ thống Backend REST API (Xác thực JWT, phân quyền RBAC 5 vai trò, CRUD dữ liệu)."],
        ["Tuần 3\n(Ngày 15 - 21)", "Giai đoạn Tích hợp Kỹ thuật & Hoàn thiện Ứng dụng Di động\n- Xây dựng khung ứng dụng di động đa nền tảng (Android APK & iOS/Web PWA) chế độ Offline-First.\n- Tích hợp công cụ Bản đồ GIS: Marker Clustering chống chồng lấp điểm, vẽ Line/Polygon tính diện tích ST_Area.\n- Tích hợp Camera đóng Watermark GPS (Tọa độ, Ngày giờ, Cán bộ, Mã hộ) và Module Whisper AI bóc băng ghi âm.\n- Thiết lập kịch bản Cronjob tự động sao lưu hàng tuần (Dump CSDL, xuất Excel và đẩy Google Drive)."],
        ["Tuần 4\n(Ngày 22 - 28)", "SẢN PHẨM 3 (SP3): Bản Ứng dụng Hoàn chỉnh & Bàn giao Quản trị\n- Triển khai ứng dụng hoàn chỉnh lên môi trường máy chủ Cloud VPS do MCNV kiểm soát.\n- Bàn giao an toàn tài khoản Quản trị hệ thống (MCNV Admin) và phân quyền các tài khoản cán bộ.\n- Kiểm thử tích hợp nội bộ (UAT) với bộ dữ liệu thực địa 53 hộ tại 2 xã Hướng Phùng và Hướng Lập."],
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

    # Section 4: Budget
    add_h1("IV. DỰ TOÁN NGÂN SÁCH ĐẦU TƯ VÀ VẬN HÀNH TRONG 3 NĂM")
    add_body("Theo yêu cầu điều chỉnh, cơ cấu ngân sách giữ nguyên tổng mức đầu tư, được tách bạch rành mạch thành 2 phần độc lập: (1) Ngân sách cứng duy trì hạ tầng trong 3 năm và (2) Ngân sách lập trình và đào tạo chuyển giao. Đơn giá được xác định theo nguyên tắc chi phí sau thuế:")
    
    add_bullet("Bao gồm chi phí thuê máy chủ Cloud VPS độc lập, tên miền định danh kèm chứng chỉ bảo mật SSL và hạn mức API Trí tuệ nhân tạo (Whisper STT, OCR) phục vụ vận hành ổn định trong suốt 3 năm vòng đời dự án. Tổng kinh phí cứng là 7.050.000 VND (đã bao gồm toàn bộ thuế và phí dịch vụ theo hóa đơn nhà cung cấp).", "1. Ngân sách cứng 3 năm (Hạ tầng, Tên miền & Vận hành AI): ")
    add_bullet("Trọn gói toàn bộ công tác thiết kế CSDL, lập trình ứng dụng di động đa nền tảng, backend REST API, tích hợp GIS, camera watermark GPS, dashboard báo cáo, thiết lập kho mã nguồn CI/CD, biên soạn tài liệu HDSD và trực tiếp tổ chức tập huấn chuyển giao hiện trường tại Hướng Hóa. Mức chi trả là 30.000.000 VND.", "2. Ngân sách lập trình và đào tạo chuyển giao: ")
    add_bullet("Khoản tiền 30.000.000 VND là giá trị SAU THUẾ (Net thực nhận của chuyên gia tư vấn). Trường hợp MCNV áp dụng quy định khấu trừ thuế Thu nhập Cá nhân (TNCN 10%) tại nguồn nộp vào Ngân sách Nhà nước thay cho chuyên gia theo Thông tư 111/2013/TT-BTC, giá trị hợp đồng trước thuế (Gross) là 33.333.333 VND (hoặc 33.000.000 VND tùy quy chế tài chính MCNV), bảo đảm số tiền chi trả thực nhận sau thuế của chuyên gia đúng 30.000.000 VND.", "Lưu ý nguyên tắc thuế TNCN: ")
    add_bullet("Tổng ngân sách toàn bộ dự án 3 năm theo phương án Sau Thuế (Net thực nhận + Ngân sách cứng) là 37.050.000 VND. Phương án Gross (nếu dự án nộp thay 10% thuế TNCN) là 40.050.000 VND.", "Tổng mức đầu tư toàn diện 3 năm: ")

    # Table Budget W2B
    table_budget_data = [
        # PHẦN 1
        ["1", "PHẦN 1: NGÂN SÁCH CỨNG 3 NĂM (HẠ TẦNG, TÊN MIỀN & VẬN HÀNH AI)", "", "", "", ""],
        ["1.1", "Máy chủ Cloud VPS (2 vCPU, 4GB RAM, NVMe SSD, Docker)", "1.000.000", "1.000.000", "1.000.000", "3.000.000"],
        ["1.2", "Tên miền định danh bảo mật (.vn/.org kèm chứng chỉ SSL)", "350.000", "350.000", "350.000", "1.050.000"],
        ["1.3", "Hạn mức API AI thông minh (Whisper Speech-to-Text, OCR)", "1.000.000", "1.000.000", "1.000.000", "3.000.000"],
        ["--", "CỘNG PHẦN 1: NGÂN SÁCH CỨNG DUY TRÌ 3 NĂM (VND)", "2.350.000", "2.350.000", "2.350.000", "7.050.000"],
        # PHẦN 2
        ["2", "PHẦN 2: LẬP TRÌNH VÀ ĐÀO TẠO CHUYỂN GIAO (SAU THUẾ / NET)", "", "", "", ""],
        ["2.1", "Phát triển App Di động (Android APK & PWA, Offline-First, OTA)", "9.000.000", "0", "0", "9.000.000"],
        ["2.2", "Phát triển Backend REST API, CSDL PostgreSQL 16/PostGIS, RBAC", "7.000.000", "0", "0", "7.000.000"],
        ["2.3", "Module Bản đồ GIS Hiện trường (Marker Clustering, ST_Area)", "4.000.000", "0", "0", "4.000.000"],
        ["2.4", "Module Đa phương tiện (Watermark GPS, Ghi âm & Whisper AI)", "3.000.000", "0", "0", "3.000.000"],
        ["2.5", "Module Dashboard Quản trị, Xuất Báo cáo Excel/PDF, Auto Backup", "3.000.000", "0", "0", "3.000.000"],
        ["2.6", "Kho mã nguồn GitHub Monorepo, Pipeline CI/CD tự động", "2.000.000", "0", "0", "2.000.000"],
        ["2.7", "Tài liệu HDSD tiếng Việt, Đào tạo & Tập huấn thực địa Hướng Hóa", "2.000.000", "0", "0", "2.000.000"],
        ["--", "CỘNG PHẦN 2: LẬP TRÌNH & ĐÀO TẠO CHUYỂN GIAO (NET SAU THUẾ)", "30.000.000", "0", "0", "30.000.000"],
        # TỔNG HỢP
        ["==", "TỔNG DỰ TOÁN 3 NĂM (PHƯƠNG ÁN SAU THUẾ / NET) (VND)", "32.350.000", "2.350.000", "2.350.000", "37.050.000"],
        ["==", "TỔNG DỰ TOÁN 3 NĂM (PHƯƠNG ÁN GROSS BAO GỒM THUẾ TNCN) (VND)", "35.350.000", "2.350.000", "2.350.000", "40.050.000"]
    ]
    t2 = doc.add_table(rows=len(table_budget_data)+1, cols=6)
    accent_rows_idx = [0, 4, 5, 13, 14, 15]
    format_table(
        t2,
        [Cm(1.0), Cm(7.0), Cm(2.2), Cm(2.2), Cm(2.2), Cm(2.4)],
        ["STT", "Hạng Mục Chi Phí Dự Toán", "Năm 1", "Năm 2", "Năm 3", "Tổng 3 Năm"],
        table_budget_data,
        [WD_ALIGN_PARAGRAPH.CENTER, WD_ALIGN_PARAGRAPH.LEFT, WD_ALIGN_PARAGRAPH.RIGHT, WD_ALIGN_PARAGRAPH.RIGHT, WD_ALIGN_PARAGRAPH.RIGHT, WD_ALIGN_PARAGRAPH.RIGHT],
        accent_rows=accent_rows_idx
    )

    # Section 5
    add_h1("V. CAM KẾT BẢO HÀNH, HỖ TRỢ KỸ THUẬT (SLA) & BẢO VỆ DỮ LIỆU")
    add_bullet("Tư vấn cam kết bảo hành kỹ thuật miễn phí trong vòng 06 tháng kể từ ngày ký biên bản nghiệm thu tổng thể. Chịu trách nhiệm khắc phục 100% các lỗi phát sinh (bugs), bảo đảm hệ thống vận hành liên tục, ổn định.", "Thời hạn bảo hành 06 tháng: ")
    add_bullet("Kênh tiếp nhận hỗ trợ hoạt động 24/7 qua Hotline điện thoại, Zalo và Email kỹ thuật. Cam kết phản hồi xác nhận sự cố trong vòng tối đa 02 giờ. Khắc phục sự cố gián đoạn nghiêm trọng trong vòng tối đa 08 giờ.", "Cam kết phản hồi sự cố (SLA): ")
    add_bullet("MCNV là chủ sở hữu duy nhất đối với toàn bộ dữ liệu dự án và mã nguồn bàn giao. Hệ thống chỉ lưu trữ dữ liệu trên máy chủ riêng của MCNV, mã hóa kết nối HTTPS/TLS chuẩn SSL 256-bit, tuyệt đối không chia sẻ hay làm rò rỉ thông tin hộ hưởng lợi ra bên ngoài theo đúng quy định bảo mật INGO.", "Bảo vệ dữ liệu cá nhân & An toàn thông tin: ")

    # Section 6: Smart ID Appendix
    add_h1("VI. PHỤ LỤC QUY TẮC MÃ ĐỊNH DANH THÔNG MINH (SMART ID)")
    add_body("Hệ thống tự động phát sinh mã định danh duy nhất theo cấu trúc: [LoạiHình]-[MãXãThôn]-[SốThứTự]")
    add_bullet("Tiền tố Loại hình: 'H' (Hộ cá thể), 'T' (Tổ hợp tác liên kết), 'N' (Nông trại nhỏ).")
    add_bullet("Mã Địa bàn (4 ký tự): 'HP' (Hướng Phùng), 'HL' (Hướng Lập); Thôn gồm: 'HS' (Hướng Sơn), 'HL' (Hướng Linh), 'HM' (Hồ Mới), 'CV' (Chênh Vênh), 'DC' (Doa Cũ), 'TR' (Trăng - Tà Rùng), 'KT' (Ka Tiêng).")
    add_bullet("Số Thứ tự: 3 chữ số tăng tự động từ 001 đến 999.")
    add_body("Ví dụ thực tế: H-HPHS-003 (Hộ cá thể Hồ Văn Mỳ, Thôn Hướng Sơn); N-HPHS-001 (Nông trại cà phê Hồ Văn La Ham, Thôn Hướng Sơn); T-HLKT-049 (Nhóm trồng lạc cao sản Ka Tiêng, Hướng Lập); T-HLTR-052 (Tổ Du lịch cộng đồng Trăng - Tà Rùng, Hướng Lập).")

    # -------------------------------------------------------------
    # SIGNATURE BLOCK (W2B STANDARD: 1 ROW, 2 COLS, NO BORDER)
    # -------------------------------------------------------------
    t_sign = doc.add_table(rows=1, cols=2)
    t_sign.alignment = WD_TABLE_ALIGNMENT.CENTER
    cell_left = t_sign.rows[0].cells[0]
    cell_right = t_sign.rows[0].cells[1]
    cell_left.width = Cm(8.0)
    cell_right.width = Cm(9.0)
    
    # Remove borders on signature table
    tblPr = t_sign._element.xpath('w:tblPr')
    if tblPr:
        borders = parse_xml(
            f'<w:tblBorders {nsdecls("w")}>'
            f'<w:top w:val="none"/>'
            f'<w:bottom w:val="none"/>'
            f'<w:insideH w:val="none"/>'
            f'<w:insideV w:val="none"/>'
            f'<w:left w:val="none"/>'
            f'<w:right w:val="none"/>'
            f'</w:tblBorders>'
        )
        tblPr[0].append(borders)
        
    p_right = cell_right.paragraphs[0]
    p_right.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p_right.paragraph_format.space_before = Pt(16)
    p_right.paragraph_format.space_after = Pt(2)
    p_right.paragraph_format.line_spacing = 1.15
    p_right.paragraph_format.keep_with_next = True
    
    r_date = p_right.add_run("Quảng Trị, ngày 02 tháng 10 năm 2026\n")
    r_date.font.name = "Arial"
    r_date.font.size = Pt(11)
    r_date.font.italic = True
    r_date.font.color.rgb = COLOR_STEEL
    
    r_role = p_right.add_run("NGƯỜI LẬP ĐỀ XUẤT\n\n\n\n")
    r_role.font.name = "Arial"
    r_role.font.size = Pt(12)
    r_role.font.bold = True
    r_role.font.color.rgb = COLOR_NAVY
    
    r_name = p_right.add_run("Lộc Vũ Trung")
    r_name.font.name = "Arial"
    r_name.font.size = Pt(13)
    r_name.font.bold = True
    r_name.font.color.rgb = COLOR_NAVY

    # -------------------------------------------------------------
    # SAVE FILES
    # -------------------------------------------------------------
    out_dir = r"C:\Users\User\OneDrive\Webapp\SinhKe_MCNV\De Xuat xay dung App"
    os.makedirs(out_dir, exist_ok=True)
    
    out_v2 = os.path.join(out_dir, "De_Xuat_Ky_Thuat_Va_Ke_Hoach_Phat_Trien_App_SinhKe_MCNV_V2.docx")
    out_v2_alt = os.path.join(out_dir, "De_Xuat_Ky_Thuat_Va_Ke_Hoach_Phat_Trien_App_SinhKe_MCNV_v2.docx")
    
    doc.save(out_v2)
    print("SUCCESS: Proposal V2 (W2B) created at:", out_v2)
    
    try:
        doc.save(out_v2_alt)
        print("SUCCESS: Updated alternative casing at:", out_v2_alt)
    except Exception as e:
        print("Note on alternative save:", e)

if __name__ == "__main__":
    create_proposal_v2()


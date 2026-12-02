# -*- coding: utf-8 -*-
import os
import pptx
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.enum.shapes import MSO_SHAPE
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR

def build_architecture_slide():
    prs = Presentation()
    
    # 1. Slide Dimensions: 16:9 Widescreen (13.333 x 7.5 inches)
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    
    # 2. Metadata (Mandatory Rules)
    prs.core_properties.author = "Lộc Vũ Trung"
    prs.core_properties.last_modified_by = "Lộc Vũ Trung"
    prs.core_properties.title = "Sơ đồ Cấu trúc & Luồng Dữ liệu Toàn diện App M&E Sinh Kế MCNV"
    
    slide = prs.slides.add_slide(prs.slide_layouts[6]) # blank layout
    
    # 3. Color Definitions
    COLOR_BG = RGBColor(0xF4, 0xF6, 0xF9)          # #F4F6F9 (Background)
    COLOR_NAVY_DARK = RGBColor(0x00, 0x20, 0x60)   # #002060 (Corporate Navy)
    COLOR_STEEL = RGBColor(0x24, 0x40, 0x61)       # #244061 (Steel Blue)
    COLOR_FOREST = RGBColor(0x1B, 0x5E, 0x20)      # #1B5E20 (Forest Green)
    COLOR_WHITE = RGBColor(0xFF, 0xFF, 0xFF)       # #FFFFFF (White)
    COLOR_BORDER = RGBColor(0xCB, 0xD5, 0xE1)      # #CBD5E1 (Border)
    COLOR_TEXT_MAIN = RGBColor(0x0F, 0x17, 0x2A)   # #0F172A (Slate 900)
    COLOR_TEXT_MUTED = RGBColor(0x33, 0x41, 0x55)  # #334155 (Slate 700)
    
    # Badge colors
    COLOR_GREEN_TXT = RGBColor(0x1B, 0x5E, 0x20)   # #1B5E20
    COLOR_BLUE_TXT = RGBColor(0x03, 0x69, 0xA1)    # #0369A1
    COLOR_AMBER_TXT = RGBColor(0xB4, 0x53, 0x09)   # #B45309
    COLOR_INDIGO_TXT = RGBColor(0x43, 0x38, 0xCA)  # #4338CA

    # 4. Slide Background
    bg = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, 0, Inches(13.333), Inches(7.5))
    bg.fill.solid()
    bg.fill.fore_color.rgb = COLOR_BG
    bg.line.fill.background()

    # -----------------------------------------------------------------
    # 5. HEADER BANNER
    # -----------------------------------------------------------------
    header_box = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0.40), Inches(0.20), Inches(12.533), Inches(0.85))
    header_box.fill.solid()
    header_box.fill.fore_color.rgb = COLOR_WHITE
    header_box.line.color.rgb = COLOR_BORDER
    header_box.line.width = Pt(1)
    
    # Header Left Accent Stripe
    stripe = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(0.40), Inches(0.20), Inches(0.12), Inches(0.85))
    stripe.fill.solid()
    stripe.fill.fore_color.rgb = COLOR_NAVY_DARK
    stripe.line.fill.background()

    # Title & Subtitle Text
    tf_head = header_box.text_frame
    tf_head.word_wrap = True
    tf_head.vertical_anchor = MSO_ANCHOR.MIDDLE
    tf_head.margin_left = Inches(0.25)
    tf_head.margin_right = Inches(2.8)
    tf_head.margin_top = Inches(0.04)
    tf_head.margin_bottom = Inches(0.04)
    
    p_title = tf_head.paragraphs[0]
    p_title.text = "SƠ ĐỒ CẤU TRÚC HỆ THỐNG & LUỒNG DỮ LIỆU TOÀN DIỆN APP M&E SINH KẾ MCNV"
    p_title.font.name = "Arial"
    p_title.font.size = Pt(14.5)
    p_title.font.bold = True
    p_title.font.color.rgb = COLOR_NAVY_DARK
    p_title.alignment = PP_ALIGN.LEFT
    
    p_sub = tf_head.add_paragraph()
    p_sub.text = "Dự án PRO-POOR (Hướng Lập & Hướng Phùng, Quảng Trị) • Thể hiện đầy đủ 4 Trục: Nhập - Phân tích - Tìm kiếm - Truy xuất Data"
    p_sub.font.name = "Arial"
    p_sub.font.size = Pt(9.5)
    p_sub.font.bold = True
    p_sub.font.color.rgb = COLOR_STEEL
    p_sub.alignment = PP_ALIGN.LEFT

    # Author Pill on Right Header
    pill = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(10.35), Inches(0.33), Inches(2.45), Inches(0.58))
    pill.fill.solid()
    pill.fill.fore_color.rgb = COLOR_NAVY_DARK
    pill.line.fill.background()
    tf_pill = pill.text_frame
    tf_pill.word_wrap = True
    tf_pill.vertical_anchor = MSO_ANCHOR.MIDDLE
    p_pill1 = tf_pill.paragraphs[0]
    p_pill1.text = "CHUYÊN GIA TƯ VẤN"
    p_pill1.font.name = "Arial"
    p_pill1.font.size = Pt(8)
    p_pill1.font.color.rgb = RGBColor(0x94, 0xA3, 0xB8)
    p_pill1.alignment = PP_ALIGN.CENTER
    
    p_pill2 = tf_pill.add_paragraph()
    p_pill2.text = "Lộc Vũ Trung"
    p_pill2.font.name = "Arial"
    p_pill2.font.size = Pt(12)
    p_pill2.font.bold = True
    p_pill2.font.color.rgb = COLOR_WHITE
    p_pill2.alignment = PP_ALIGN.CENTER

    # -----------------------------------------------------------------
    # 6. THREE MAIN COLUMNS LAYOUT
    # -----------------------------------------------------------------
    top_col = Inches(1.15)
    w_col = Inches(3.72)
    h_col = Inches(5.35)
    
    col1_left = Inches(0.40)
    col2_left = Inches(4.80)
    col3_left = Inches(9.20)

    # -----------------------------------------------------------------
    # COLUMN 1: NGƯỜI THU THẬP DATA (FIELD DATA COLLECTOR)
    # -----------------------------------------------------------------
    # Col 1 Header
    c1_hdr = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, col1_left, top_col, w_col, Inches(0.70))
    c1_hdr.fill.solid()
    c1_hdr.fill.fore_color.rgb = COLOR_FOREST
    c1_hdr.line.fill.background()
    tf_c1_h = c1_hdr.text_frame
    tf_c1_h.word_wrap = True
    tf_c1_h.vertical_anchor = MSO_ANCHOR.MIDDLE
    p1 = tf_c1_h.paragraphs[0]
    p1.text = "1. NGƯỜI THU THẬP DATA"
    p1.font.name = "Arial"
    p1.font.size = Pt(12)
    p1.font.bold = True
    p1.font.color.rgb = COLOR_WHITE
    p1.alignment = PP_ALIGN.CENTER
    
    p1_sub = tf_c1_h.add_paragraph()
    p1_sub.text = "Cán bộ hiện trường • Khuyến nông viên • Cán bộ xã"
    p1_sub.font.name = "Arial"
    p1_sub.font.size = Pt(8.5)
    p1_sub.font.color.rgb = RGBColor(0xDC, 0xFC, 0xE7)
    p1_sub.alignment = PP_ALIGN.CENTER

    # Col 1 Body Box
    c1_body = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, col1_left, top_col + Inches(0.73), w_col, h_col - Inches(0.73))
    c1_body.fill.solid()
    c1_body.fill.fore_color.rgb = COLOR_WHITE
    c1_body.line.color.rgb = COLOR_BORDER
    c1_body.line.width = Pt(1)
    
    tf_c1 = c1_body.text_frame
    tf_c1.word_wrap = True
    tf_c1.margin_left = Inches(0.14)
    tf_c1.margin_right = Inches(0.14)
    tf_c1.margin_top = Inches(0.10)
    tf_c1.margin_bottom = Inches(0.08)

    # Function Badge 1: NHẬP DỮ LIỆU
    p_b1 = tf_c1.paragraphs[0]
    p_b1.text = "TRỤC CHỨC NĂNG 1: [NHẬP DỮ LIỆU - DATA INPUT]"
    p_b1.font.name = "Arial"
    p_b1.font.size = Pt(9.5)
    p_b1.font.bold = True
    p_b1.font.color.rgb = COLOR_GREEN_TXT
    p_b1.space_after = Pt(4)

    # Content bullets C1
    bullets_c1 = [
        ("Thiết bị sử dụng: ", "Smartphone Android (File APK cài trực tiếp, tự động OTA) & iPhone (iOS PWA WebApp)."),
        ("Hồ sơ hộ & Nhân khẩu: ", "Nhập liệu chủ hộ, phụ nữ hưởng lợi, phân loại nghèo, tự sinh mã Smart ID (H-HPHS-001, N-HPHS-001, T-HLKT-049)."),
        ("Chuẩn hóa 3 mô hình sinh kế: ", "Form động riêng cho Hộ cá thể (H), Tổ hợp tác (T) và Nông trại nhỏ (N - Mẫu HKD_3c)."),
        ("Thu thập bản đồ không gian GIS: ", "Chấm tọa độ Point (nhà/chuồng), đo tuyến Line (ống nước tự chảy), khoanh vùng Polygon (đất rẫy/ao cá)."),
        ("Đa phương tiện thông minh: ", "Chụp ảnh đóng dấu Watermark GPS (Tọa độ, Ngày giờ, Cán bộ, Mã hộ). Ghi âm & Whisper AI bóc băng phỏng vấn."),
        ("Nhật ký giám sát M&E 4 đợt: ", "Ghi nhận tiến độ, kết quả, khó khăn qua 4 mốc (Cấp phát, 3 tháng, 6 tháng, Nghiệm thu)."),
        ("TÍNH NĂNG SỐNG CÒN (OFFLINE-FIRST): ", "Hoạt động 100% ngoại tuyến trong vùng lõm sóng 4G. Dữ liệu lưu trong SQLite/IndexedDB, tự động đẩy lên máy chủ khi có mạng.")
    ]

    for prefix, body in bullets_c1:
        p = tf_c1.add_paragraph()
        p.space_after = Pt(3)
        p.line_spacing = 1.05
        
        run_dot = p.add_run()
        run_dot.text = "• "
        run_dot.font.name = "Arial"
        run_dot.font.size = Pt(8.5)
        run_dot.font.bold = True
        run_dot.font.color.rgb = COLOR_FOREST
        
        run_pfx = p.add_run()
        run_pfx.text = prefix
        run_pfx.font.name = "Arial"
        run_pfx.font.size = Pt(8.5)
        run_pfx.font.bold = True
        run_pfx.font.color.rgb = COLOR_NAVY_DARK if "OFFLINE-FIRST" not in prefix else COLOR_FOREST
        
        run_txt = p.add_run()
        run_txt.text = body
        run_txt.font.name = "Arial"
        run_txt.font.size = Pt(8.5)
        run_txt.font.color.rgb = COLOR_TEXT_MUTED if "OFFLINE-FIRST" not in prefix else COLOR_FOREST
        if "OFFLINE-FIRST" in prefix:
            run_txt.font.bold = True

    # -----------------------------------------------------------------
    # COLUMN 2: MÁY CHỦ + INTERNET (CENTRAL SERVER & SYNC)
    # -----------------------------------------------------------------
    # Col 2 Header
    c2_hdr = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, col2_left, top_col, w_col, Inches(0.70))
    c2_hdr.fill.solid()
    c2_hdr.fill.fore_color.rgb = COLOR_STEEL
    c2_hdr.line.fill.background()
    tf_c2_h = c2_hdr.text_frame
    tf_c2_h.word_wrap = True
    tf_c2_h.vertical_anchor = MSO_ANCHOR.MIDDLE
    p2 = tf_c2_h.paragraphs[0]
    p2.text = "2. MÁY CHỦ + INTERNET"
    p2.font.name = "Arial"
    p2.font.size = Pt(12)
    p2.font.bold = True
    p2.font.color.rgb = COLOR_WHITE
    p2.alignment = PP_ALIGN.CENTER
    
    p2_sub = tf_c2_h.add_paragraph()
    p2_sub.text = "Cloud VPS (Docker) • PostgreSQL 16 + PostGIS 3.4 • HTTPS/SSL"
    p2_sub.font.name = "Arial"
    p2_sub.font.size = Pt(8.5)
    p2_sub.font.color.rgb = RGBColor(0xBA, 0xE6, 0xFD)
    p2_sub.alignment = PP_ALIGN.CENTER

    # Col 2 Body Box
    c2_body = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, col2_left, top_col + Inches(0.73), w_col, h_col - Inches(0.73))
    c2_body.fill.solid()
    c2_body.fill.fore_color.rgb = COLOR_WHITE
    c2_body.line.color.rgb = COLOR_BORDER
    c2_body.line.width = Pt(1)
    
    tf_c2 = c2_body.text_frame
    tf_c2.word_wrap = True
    tf_c2.margin_left = Inches(0.14)
    tf_c2.margin_right = Inches(0.14)
    tf_c2.margin_top = Inches(0.10)
    tf_c2.margin_bottom = Inches(0.08)

    # Function Badge 2: HẠ TẦNG & CƠ CHẾ ĐỒNG BỘ
    p_b2 = tf_c2.paragraphs[0]
    p_b2.text = "HẠ TẦNG MÁY CHỦ & ĐỘNG CƠ ĐỒNG BỘ 2 CHIỀU"
    p_b2.font.name = "Arial"
    p_b2.font.size = Pt(9.5)
    p_b2.font.bold = True
    p_b2.font.color.rgb = COLOR_BLUE_TXT
    p_b2.space_after = Pt(4)

    # Content bullets C2
    bullets_c2 = [
        ("Môi trường Cloud VPS riêng biệt: ", "Gói Cloud VPS 2 vCPU, 4GB RAM, NVMe SSD tại Datacenter VN. Chạy Docker container (Node.js/FastAPI + PostgreSQL + Nginx)."),
        ("Động cơ đồng bộ 2 chiều (2-Way Sync): ", "Tự động phát hiện Wi-Fi/4G. Đẩy dữ liệu mới (Push) & kéo danh mục mới (Pull). Tích hợp thuật toán giải quyết xung đột dữ liệu."),
        ("CSDL Không gian PostGIS 3.4: ", "Lưu trữ quan hệ 3NF tối ưu. Xử lý hàm không gian ST_Area (tự tính diện tích đất) và ST_Length (đo chiều dài ống nước/đường rẫy)."),
        ("Thuật toán chống chồng lấp điểm: ", "Tích hợp Marker Clustering & Spiderfier (Mục 4.2 ToR) tự động gom cụm và bung tỏa khi nhiều hộ ở gần nhau hoặc cùng tọa độ."),
        ("Phân quyền 5 vai trò (RBAC): ", "Xác thực JWT Token, phân chia chặt chẽ quyền xem/sửa/xuất theo cấp: Admin, Quản lý dự án, Cán bộ hiện trường, Cán bộ xã, Viewer."),
        ("Bảo mật dữ liệu 100% nội bộ: ", "Đường truyền mã hóa SSL 256-bit. Dữ liệu hộ gia đình chỉ lưu trên máy chủ riêng của MCNV, không rò rỉ ra ngoài."),
        ("Tự động sao lưu định kỳ (Backup): ", "Cronjob 00:00 Chủ nhật: Nén pg_dump CSDL (.sql.gz), gửi email báo cáo Excel và đồng bộ đa tầng lên Google Drive.")
    ]

    for prefix, body in bullets_c2:
        p = tf_c2.add_paragraph()
        p.space_after = Pt(3)
        p.line_spacing = 1.05
        
        run_dot = p.add_run()
        run_dot.text = "• "
        run_dot.font.name = "Arial"
        run_dot.font.size = Pt(8.5)
        run_dot.font.bold = True
        run_dot.font.color.rgb = COLOR_BLUE_TXT
        
        run_pfx = p.add_run()
        run_pfx.text = prefix
        run_pfx.font.name = "Arial"
        run_pfx.font.size = Pt(8.5)
        run_pfx.font.bold = True
        run_pfx.font.color.rgb = COLOR_NAVY_DARK
        
        run_txt = p.add_run()
        run_txt.text = body
        run_txt.font.name = "Arial"
        run_txt.font.size = Pt(8.5)
        run_txt.font.color.rgb = COLOR_TEXT_MUTED

    # -----------------------------------------------------------------
    # COLUMN 3: NGƯỜI QUẢN LÝ DATA (MCNV MANAGEMENT & M&E)
    # -----------------------------------------------------------------
    # Col 3 Header
    c3_hdr = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, col3_left, top_col, w_col, Inches(0.70))
    c3_hdr.fill.solid()
    c3_hdr.fill.fore_color.rgb = COLOR_NAVY_DARK
    c3_hdr.line.fill.background()
    tf_c3_h = c3_hdr.text_frame
    tf_c3_h.word_wrap = True
    tf_c3_h.vertical_anchor = MSO_ANCHOR.MIDDLE
    p3 = tf_c3_h.paragraphs[0]
    p3.text = "3. NGƯỜI QUẢN LÝ DATA"
    p3.font.name = "Arial"
    p3.font.size = Pt(12)
    p3.font.bold = True
    p3.font.color.rgb = COLOR_WHITE
    p3.alignment = PP_ALIGN.CENTER
    
    p3_sub = tf_c3_h.add_paragraph()
    p3_sub.text = "Ban Quản lý Dự án • MCNV Admin • Chuyên gia M&E"
    p3_sub.font.name = "Arial"
    p3_sub.font.size = Pt(8.5)
    p3_sub.font.color.rgb = RGBColor(0xBA, 0xE6, 0xFD)
    p3_sub.alignment = PP_ALIGN.CENTER

    # Col 3 Body Box
    c3_body = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, col3_left, top_col + Inches(0.73), w_col, h_col - Inches(0.73))
    c3_body.fill.solid()
    c3_body.fill.fore_color.rgb = COLOR_WHITE
    c3_body.line.color.rgb = COLOR_BORDER
    c3_body.line.width = Pt(1)
    
    tf_c3 = c3_body.text_frame
    tf_c3.word_wrap = True
    tf_c3.margin_left = Inches(0.14)
    tf_c3.margin_right = Inches(0.14)
    tf_c3.margin_top = Inches(0.10)
    tf_c3.margin_bottom = Inches(0.08)

    # Function Badges C3: TÌM KIẾM - PHÂN TÍCH - TRUY XUẤT
    p_b3 = tf_c3.paragraphs[0]
    p_b3.text = "TRỤC 2, 3, 4: [TÌM KIẾM - PHÂN TÍCH - TRUY XUẤT]"
    p_b3.font.name = "Arial"
    p_b3.font.size = Pt(9.5)
    p_b3.font.bold = True
    p_b3.font.color.rgb = COLOR_INDIGO_TXT
    p_b3.space_after = Pt(4)

    # Content bullets C3
    bullets_c3 = [
        ("Thiết bị sử dụng: ", "Máy tính xách tay (Laptop/Mac), Desktop Web & Trình duyệt Tablet giao diện Responsive."),
        ("[TÌM KIẾM & BỘ LỌC ĐA TIÊU CHÍ]: ", "Tìm kiếm tức thì theo Smart ID, tên chủ hộ, tên phụ nữ, số ĐT. Bộ lọc đa tầng theo 2 xã (Hướng Phùng, Hướng Lập), 7 thôn, 3 loại mô hình (H/T/N), tiến độ giải ngân, trạng thái rủi ro. Lọc không gian trực tiếp trên bản đồ GIS."),
        ("[PHÂN TÍCH DỮ LIỆU & DASHBOARD M&E]: ", "Biểu đồ thời gian thực: Tiến độ giải ngân (tổng 454.5 triệu VND), cơ cấu mô hình sinh kế, tỷ lệ phụ nữ làm chủ hộ (>30%)."),
        ("Bản đồ nhiệt & Cảnh báo sớm: ", "Hiển thị Heatmap độ bao phủ hỗ trợ. AI quét từ khóa gắn cờ đỏ cảnh báo sớm nguy cơ: dịch bệnh, thiên tai, khô hạn, chậm mốc."),
        ("[TRUY XUẤT & XUẤT BÁO CÁO EXCEL/PDF]: ", "Kết xuất dữ liệu sang bảng tính Excel đầy đủ công thức theo chuẩn MCNV để đối chiếu số liệu nguồn."),
        ("Báo cáo giao ban & Nhà tài trợ: ", "Xuất báo cáo tổng hợp tiến độ M&E định dạng PDF chuẩn mực phục vụ họp điều hành và báo cáo các bên liên quan."),
        ("Tự động gửi Email báo cáo định kỳ: ", "Hệ thống tự động nén báo cáo gửi đến Email Quản lý dự án lúc 08:00 sáng Thứ Hai hàng tuần, đầu tháng và cuối quý.")
    ]

    for prefix, body in bullets_c3:
        p = tf_c3.add_paragraph()
        p.space_after = Pt(3)
        p.line_spacing = 1.05
        
        run_dot = p.add_run()
        run_dot.text = "• "
        run_dot.font.name = "Arial"
        run_dot.font.size = Pt(8.5)
        run_dot.font.bold = True
        run_dot.font.color.rgb = COLOR_INDIGO_TXT
        
        run_pfx = p.add_run()
        run_pfx.text = prefix
        run_pfx.font.name = "Arial"
        run_pfx.font.size = Pt(8.5)
        run_pfx.font.bold = True
        if "[TÌM KIẾM" in prefix or "[TRUY XUẤT" in prefix:
            run_pfx.font.color.rgb = COLOR_INDIGO_TXT
        elif "[PHÂN TÍCH" in prefix:
            run_pfx.font.color.rgb = COLOR_AMBER_TXT
        else:
            run_pfx.font.color.rgb = COLOR_NAVY_DARK
        
        run_txt = p.add_run()
        run_txt.text = body
        run_txt.font.name = "Arial"
        run_txt.font.size = Pt(8.5)
        run_txt.font.color.rgb = COLOR_TEXT_MUTED

    # -----------------------------------------------------------------
    # 7. CONNECTING ARROWS & FLOW CALLOUTS
    # -----------------------------------------------------------------
    # Flow 1: Col 1 <--> Col 2
    # Arrow Right (Upward sync)
    arr1_r = slide.shapes.add_shape(MSO_SHAPE.RIGHT_ARROW, Inches(4.16), Inches(2.35), Inches(0.60), Inches(0.24))
    arr1_r.fill.solid()
    arr1_r.fill.fore_color.rgb = COLOR_FOREST
    arr1_r.line.fill.background()
    
    # Label Arrow 1 Right
    lbl1_r = slide.shapes.add_textbox(Inches(4.10), Inches(1.85), Inches(0.72), Inches(0.48))
    tf_l1r = lbl1_r.text_frame
    tf_l1r.word_wrap = True
    tf_l1r.margin_left = tf_l1r.margin_right = tf_l1r.margin_top = tf_l1r.margin_bottom = 0
    p_l1r = tf_l1r.paragraphs[0]
    p_l1r.text = "ĐỒNG BỘ\n(Push Data)"
    p_l1r.font.name = "Arial"
    p_l1r.font.size = Pt(7.5)
    p_l1r.font.bold = True
    p_l1r.font.color.rgb = COLOR_FOREST
    p_l1r.alignment = PP_ALIGN.CENTER

    # Arrow Left (Downward pull)
    arr1_l = slide.shapes.add_shape(MSO_SHAPE.LEFT_ARROW, Inches(4.16), Inches(3.20), Inches(0.60), Inches(0.24))
    arr1_l.fill.solid()
    arr1_l.fill.fore_color.rgb = COLOR_STEEL
    arr1_l.line.fill.background()
    
    # Label Arrow 1 Left
    lbl1_l = slide.shapes.add_textbox(Inches(4.10), Inches(3.48), Inches(0.72), Inches(0.48))
    tf_l1l = lbl1_l.text_frame
    tf_l1l.word_wrap = True
    tf_l1l.margin_left = tf_l1l.margin_right = tf_l1l.margin_top = tf_l1l.margin_bottom = 0
    p_l1l = tf_l1l.paragraphs[0]
    p_l1l.text = "TẢI VỀ\n(Map/OTA)"
    p_l1l.font.name = "Arial"
    p_l1l.font.size = Pt(7.5)
    p_l1l.font.bold = True
    p_l1l.font.color.rgb = COLOR_STEEL
    p_l1l.alignment = PP_ALIGN.CENTER

    # Flow 2: Col 2 <--> Col 3
    # Arrow Right (Query / View)
    arr2_r = slide.shapes.add_shape(MSO_SHAPE.RIGHT_ARROW, Inches(8.56), Inches(2.35), Inches(0.60), Inches(0.24))
    arr2_r.fill.solid()
    arr2_r.fill.fore_color.rgb = COLOR_NAVY_DARK
    arr2_r.line.fill.background()
    
    # Label Arrow 2 Right
    lbl2_r = slide.shapes.add_textbox(Inches(8.50), Inches(1.85), Inches(0.72), Inches(0.48))
    tf_l2r = lbl2_r.text_frame
    tf_l2r.word_wrap = True
    tf_l2r.margin_left = tf_l2r.margin_right = tf_l2r.margin_top = tf_l2r.margin_bottom = 0
    p_l2r = tf_l2r.paragraphs[0]
    p_l2r.text = "TRUY VẤN\n(Query/View)"
    p_l2r.font.name = "Arial"
    p_l2r.font.size = Pt(7.5)
    p_l2r.font.bold = True
    p_l2r.font.color.rgb = COLOR_NAVY_DARK
    p_l2r.alignment = PP_ALIGN.CENTER

    # Arrow Left (Control / Approve)
    arr2_l = slide.shapes.add_shape(MSO_SHAPE.LEFT_ARROW, Inches(8.56), Inches(3.20), Inches(0.60), Inches(0.24))
    arr2_l.fill.solid()
    arr2_l.fill.fore_color.rgb = COLOR_STEEL
    arr2_l.line.fill.background()
    
    # Label Arrow 2 Left
    lbl2_l = slide.shapes.add_textbox(Inches(8.50), Inches(3.48), Inches(0.72), Inches(0.48))
    tf_l2l = lbl2_l.text_frame
    tf_l2l.word_wrap = True
    tf_l2l.margin_left = tf_l2l.margin_right = tf_l2l.margin_top = tf_l2l.margin_bottom = 0
    p_l2l = tf_l2l.paragraphs[0]
    p_l2l.text = "QUẢN TRỊ\n(RBAC/Config)"
    p_l2l.font.name = "Arial"
    p_l2l.font.size = Pt(7.5)
    p_l2l.font.bold = True
    p_l2l.font.color.rgb = COLOR_STEEL
    p_l2l.alignment = PP_ALIGN.CENTER

    # -----------------------------------------------------------------
    # 8. FOOTER SUMMARY BAR (RBAC & TECHNICAL COMMITMENTS)
    # -----------------------------------------------------------------
    footer_box = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(0.40), Inches(6.58), Inches(12.533), Inches(0.72))
    footer_box.fill.solid()
    footer_box.fill.fore_color.rgb = COLOR_WHITE
    footer_box.line.color.rgb = COLOR_STEEL
    footer_box.line.width = Pt(1)
    
    tf_foot = footer_box.text_frame
    tf_foot.word_wrap = True
    tf_foot.vertical_anchor = MSO_ANCHOR.MIDDLE
    tf_foot.margin_left = Inches(0.18)
    tf_foot.margin_right = Inches(0.18)
    tf_foot.margin_top = Inches(0.04)
    tf_foot.margin_bottom = Inches(0.04)
    
    # Line 1: RBAC 5 Roles
    pf1 = tf_foot.paragraphs[0]
    pf1.space_after = Pt(2)
    r1 = pf1.add_run()
    r1.text = "PHÂN QUYỀN 5 VAI TRÒ (RBAC): "
    r1.font.name = "Arial"
    r1.font.size = Pt(9)
    r1.font.bold = True
    r1.font.color.rgb = COLOR_NAVY_DARK
    
    r2 = pf1.add_run()
    r2.text = "1. Quản trị viên MCNV (Admin toàn quyền)  |  2. Quản lý Dự án (Theo dõi tổng thể & xuất báo cáo)  |  3. Cán bộ Hiện trường (Thu thập & giám sát theo xã phụ trách)  |  4. Cán bộ Xã/Khuyến nông (Xác nhận & hỗ trợ)  |  5. Khách xem (Viewer thống kê tổng hợp)."
    r2.font.name = "Arial"
    r2.font.size = Pt(8.5)
    r2.font.color.rgb = COLOR_TEXT_MUTED
    
    # Line 2: Technical Commitments
    pf2 = tf_foot.add_paragraph()
    r3 = pf2.add_run()
    r3.text = "CAM KẾT KỸ THUẬT & AN TOÀN DỮ LIỆU: "
    r3.font.name = "Arial"
    r3.font.size = Pt(9)
    r3.font.bold = True
    r3.font.color.rgb = COLOR_FOREST
    
    r4 = pf2.add_run()
    r4.text = "• 100% Hoạt động mượt mà ngoại tuyến (Offline-First)  • Chủ quyền dữ liệu và mã nguồn thuộc về MCNV 100%  • Tự động sao lưu kép CSDL hàng tuần (Google Drive & Email)  • Bảo hành kỹ thuật miễn phí 06 tháng  • Cam kết SLA phản hồi sự cố <= 2 giờ, khắc phục <= 8 giờ."
    r4.font.name = "Arial"
    r4.font.size = Pt(8.5)
    r4.font.bold = True
    r4.font.color.rgb = COLOR_FOREST

    # -----------------------------------------------------------------
    # 9. SAVE PPTX FILES
    # -----------------------------------------------------------------
    out_dir = r"C:\Users\User\OneDrive\Webapp\SinhKe_MCNV\De Xuat xay dung App"
    os.makedirs(out_dir, exist_ok=True)
    
    file_name = "So_Do_Cau_Truc_Va_Luong_Du_Lieu_App_SinhKe_MCNV.pptx"
    path_dest = os.path.join(out_dir, file_name)
    path_root = os.path.join(r"C:\Users\User\OneDrive\Webapp\SinhKe_MCNV", file_name)
    
    prs.save(path_dest)
    print("SUCCESS: Slide created at:", path_dest)
    
    try:
        prs.save(path_root)
        print("SUCCESS: Copied to root workspace at:", path_root)
    except Exception as e:
        print("Note on root copy:", e)

if __name__ == "__main__":
    build_architecture_slide()

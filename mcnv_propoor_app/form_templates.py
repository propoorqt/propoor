# -*- coding: utf-8 -*-
"""The project's paper forms as data: sections and fields in the order of the originals.

Field types: text, textarea, int, number, money, date, month, select, multiselect, checkbox, table,
computed. Table columns use the same types; a column or field with "formula" is calculated by the
server and cannot be typed. Raise "version" when a template changes meaning."""

LEVELS = ["Thấp", "Trung bình", "Cao"]
OPTION_EN = {
    "Thấp": "Low", "Trung bình": "Medium", "Cao": "High", "Nam": "Male", "Nữ": "Female",
    "Hộ nghèo": "Poor household", "Hộ cận nghèo": "Near-poor household", "Hộ đặc biệt khó khăn": "Extremely difficult household",
    "Khác": "Other", "Hộ gia đình": "Household", "Nhóm hộ": "Household group",
    "Trồng rau hữu cơ": "Organic vegetables", "Chăn nuôi gia súc": "Livestock", "Chăn nuôi gia cầm": "Poultry",
    "VAC (Vườn – Ao – Chuồng)": "Garden–pond–pen (VAC)", "Trồng cây ăn quả": "Fruit trees", "Sản xuất cây giống": "Seedling production",
    "Sản xuất vật tư nông nghiệp": "Farm input production", "Mô hình kết hợp": "Combined model",
}


def f(id, vi, en, type="text", **extra):
    return {"id": id, "label_vi": vi, "label_en": en, "type": type, **extra}


def table(id, vi, en, columns, **extra):
    return f(id, vi, en, "table", columns=columns, **extra)


def computed(id, vi, en, op, args=None, table=None, column=None, unit="money"):
    formula = {"op": op, "args": args} if args else {"op": op, "table": table, "column": column}
    return f(id, vi, en, "computed", formula=formula, unit=unit)


def total(id, vi, en, table_id, column="amount"):
    return computed(id, vi, en, "sum", table=table_id, column=column)


def amount(vi="Thành tiền (đ)", en="Amount (VND)"):
    return f("amount", vi, en, "money", formula={"op": "mul", "args": ["qty", "price"]})


def cost_columns(item_vi="Hạng mục", item_en="Item"):
    return [f("item", item_vi, item_en), f("unit", "ĐVT", "Unit"), f("qty", "Số lượng", "Quantity", "number"),
            f("price", "Đơn giá (đ)", "Unit price", "money"), amount()]


def section(title_vi, title_en, *fields):
    return {"title_vi": title_vi, "title_en": title_en, "fields": list(fields)}


COMMIT_HOUSEHOLD = ("Gia đình cam kết sử dụng đúng mục đích các nguồn lực được hỗ trợ, thực hiện đầy đủ phần đối ứng, "
                    "tham gia các hoạt động của dự án và chấp hành các quy định của Dự án PRO-POOR")
COMMIT_FARM = ("Cam kết sử dụng đúng mục đích nguồn lực được hỗ trợ, thực hiện đủ phần đối ứng, duy trì mô hình tối thiểu 03 năm, "
               "tạo điều kiện giám sát và chia sẻ kinh nghiệm với cộng đồng")
COMMIT_GROUP = ("Tổ hợp tác cam kết sử dụng đúng mục đích các nguồn lực được hỗ trợ, thực hiện đầy đủ phần đối ứng, "
                "quản lý công khai minh bạch tài sản và báo cáo theo yêu cầu của dự án")


def sign_off(commit_vi, commit_en):
    return [f("commitment", commit_vi, commit_en, "checkbox", required=True),
            f("signed_place", "Nơi lập", "Signed at"), f("signed_date", "Ngày lập", "Signed on", "date")]


HOUSEHOLD_PLAN = {
    "code": "household_plan", "version": 1, "subject": "household",
    "name_vi": "Kế hoạch phát triển sản xuất hộ gia đình", "name_en": "Household production development plan",
    "title_field": "woman_name",
    "signatures": ["Người hỗ trợ lập kế hoạch", "Xác nhận của tư vấn", "Đại diện hộ hưởng lợi", "Phê duyệt của MCNV"],
    "money_summary": [("activities", "amount"), ("activities", "mcnv"), ("activities", "household")],
    "sections": [
        section("I. THÔNG TIN CHUNG", "I. General information",
                f("woman_name", "Họ và tên phụ nữ hộ hưởng lợi", "Beneficiary woman", required=True, prefill="beneficiary_woman_name"),
                f("woman_birth_year", "Năm sinh (phụ nữ)", "Year of birth (woman)", "int", min=1900, max=2020),
                f("woman_education", "Trình độ học vấn (phụ nữ)", "Education (woman)"),
                f("head_name", "Họ và tên chủ hộ", "Household head", required=True, prefill="head_name"),
                f("head_birth_year", "Năm sinh (chủ hộ)", "Year of birth (head)", "int", min=1900, max=2020),
                f("head_education", "Trình độ học vấn (chủ hộ)", "Education (head)"),
                f("phone", "Số điện thoại", "Phone", prefill="phone"),
                f("members_total", "Tổng số nhân khẩu", "Household members", "int", required=True, max=50, prefill="member_count"),
                f("members_working", "Số nhân khẩu có khả năng lao động", "Members able to work", "int", max=50),
                f("poverty_status", "Tình trạng hộ", "Poverty status", "select", required=True, prefill="poverty_status",
                  options=["Hộ nghèo", "Hộ cận nghèo", "Hộ đặc biệt khó khăn", "Khác"]),
                f("children_total", "Số con", "Children", "int", max=30),
                f("children_under5", "Con dưới 5 tuổi", "Children under 5", "int", max=30),
                f("children_primary", "Con tuổi tiểu học", "Primary-school age", "int", max=30),
                f("children_secondary", "Con tuổi THCS", "Lower-secondary age", "int", max=30),
                f("children_high", "Con tuổi THPT", "Upper-secondary age", "int", max=30),
                f("children_adult", "Con đã trưởng thành", "Adult children", "int", max=30),
                table("current_income", "Thu nhập hiện tại", "Current income",
                      [f("source", "Nguồn", "Source", "select", options=["Chăn nuôi", "Trồng trọt", "Làm thuê", "Khác"]),
                       f("description", "Mô tả", "Description", "textarea"), f("value", "Thu nhập/năm (đ)", "Income per year", "money")],
                      rows=[{"source": s} for s in ["Chăn nuôi", "Trồng trọt", "Làm thuê"]]),
                total("current_income_total", "Tổng thu nhập hiện tại/năm", "Current income per year", "current_income", "value")),
        section("II. THÔNG TIN MÔ HÌNH SẢN XUẤT", "II. Production model",
                f("model_idea", "Mô hình / ý tưởng sản xuất", "Model / idea", "textarea", required=True, prefill="activity_vi"),
                f("model_reason", "Lý do lựa chọn mô hình", "Why this model", "textarea"),
                f("objective", "Mục tiêu", "Objective", "textarea", required=True),
                f("advantages", "Thuận lợi", "Advantages", "textarea"),
                f("difficulties", "Khó khăn", "Difficulties", "textarea"),
                table("timeline", "Thời gian thực hiện", "Timeline",
                      [f("period", "Thời gian", "Period"), f("work", "Nội dung", "Work", "textarea")])),
        section("III. KẾ HOẠCH HOẠT ĐỘNG", "III. Activity plan",
                table("activities", "Hoạt động / hạng mục hỗ trợ", "Activities and support items",
                      [f("item", "Hoạt động/Hạng mục", "Activity / item"), f("time", "Thời gian", "Time"), f("unit", "ĐVT", "Unit"),
                       f("qty", "Số lượng", "Quantity", "number"), f("price", "Đơn giá (đ)", "Unit price", "money"), amount(),
                       f("mcnv", "MCNV (đ)", "MCNV", "money"), f("household", "Hộ đối ứng (đ)", "Household share", "money")]),
                total("total_amount", "Tổng kinh phí", "Total cost", "activities"),
                total("total_mcnv", "MCNV hỗ trợ", "MCNV support", "activities", "mcnv"),
                total("total_household", "Hộ đối ứng", "Household contribution", "activities", "household")),
        section("IV. PHÂN TÍCH CHI PHÍ – LỢI ÍCH", "IV. Cost–benefit analysis",
                table("fixed_costs", "A1. Chi phí cố định", "A1. Fixed costs", cost_columns()),
                total("fixed_total", "Tổng chi phí cố định (A1)", "Fixed costs (A1)", "fixed_costs"),
                table("startup_costs", "A2. Chi phí ban đầu", "A2. Start-up costs", cost_columns()),
                total("startup_total", "Tổng chi phí ban đầu (A2)", "Start-up costs (A2)", "startup_costs"),
                table("operating_costs", "B. Chi phí sản xuất, kinh doanh trong 1 năm", "B. Operating costs for one year", cost_columns()),
                total("operating_total", "Tổng chi phí sản xuất (B)", "Operating costs (B)", "operating_costs"),
                table("income", "C. Thu nhập", "C. Income", cost_columns("Sản phẩm / nguồn thu", "Product / income source")),
                total("income_total", "Tổng thu nhập (C)", "Income (C)", "income"),
                computed("profit", "D. Lợi nhuận (C − B − A2)", "D. Profit (C − B − A2)", "sub",
                         ["income_total", "operating_total", "startup_total"])),
        section("V. KẾT QUẢ KỲ VỌNG", "V. Expected results",
                f("extra_income", "Tăng thêm thu nhập cho hộ (đ/năm)", "Additional income per year", "money"),
                f("jobs", "Tạo thêm việc làm (lao động)", "Jobs created", "int", max=100),
                f("payback", "Thời gian hoàn vốn dự kiến", "Expected payback period"),
                f("reinvest", "Tái đầu tư (đ)", "Reinvestment", "money"),
                f("nutrition_per_day", "Cải thiện dinh dưỡng bữa ăn (đ/ngày)", "Better meals per day", "money"),
                f("reserve", "Trích dự phòng (đ)", "Reserve", "money"),
                f("other_allocation", "Khoản khác (đ)", "Other allocation", "money"),
                f("other_results", "Các kết quả khác", "Other results", "textarea")),
        section("VI. PHÂN TÍCH RỦI RO VÀ BIỆN PHÁP", "VI. Risks and responses",
                table("risks", "Rủi ro", "Risks",
                      [f("risk", "Rủi ro", "Risk", "textarea"), f("likelihood", "Khả năng xảy ra", "Likelihood", "select", options=LEVELS),
                       f("impact", "Mức độ ảnh hưởng", "Impact", "select", options=LEVELS),
                       f("response", "Biện pháp phòng ngừa/giảm thiểu và xử lý", "Prevention and response", "textarea")])),
        section("VII. TỔ CHỨC THỰC HIỆN", "VII. Implementation",
                f("mcnv_tasks", "MCNV", "MCNV", "textarea"), f("advisor_tasks", "Cán bộ tư vấn kỹ thuật", "Technical advisor", "textarea"),
                f("household_tasks", "Hộ gia đình", "Household", "textarea")),
        section("VIII. CAM KẾT CỦA HỘ GIA ĐÌNH", "VIII. Household commitment",
                *sign_off(COMMIT_HOUSEHOLD, "The household commits to using the support as intended, contributing its share, "
                                            "taking part in project activities and following PRO-POOR rules")),
    ],
}

FARM_PLAN = {
    "code": "farm_plan", "version": 1, "subject": "household",
    "name_vi": "Kế hoạch phát triển nông trại (HKD_3c)", "name_en": "Farm development plan (HKD_3c)",
    "title_field": "model_name",
    "signatures": ["Hỗ trợ lập kế hoạch", "Đại diện hộ/nhóm hộ", "Xác nhận của UBND xã"],
    "money_summary": [("support_request", "amount"), ("support_request", "amount"), ("counterpart", "value")],
    "sections": [
        section("I. THÔNG TIN CHUNG", "I. General information",
                f("owner_name", "Họ và tên chủ nông trại", "Farm owner", required=True, prefill="head_name"),
                f("birth_date", "Ngày sinh", "Date of birth", "date"),
                f("gender", "Giới tính", "Gender", "select", options=["Nam", "Nữ"]),
                f("ethnicity", "Dân tộc", "Ethnicity", prefill="ethnicity"),
                f("phone", "Điện thoại", "Phone", prefill="phone"),
                f("address", "Địa chỉ (thôn, xã)", "Address", prefill="address"),
                f("form_type", "Hình thức thực hiện", "Form of operation", "select", required=True, options=["Hộ gia đình", "Nhóm hộ"]),
                f("members", "Số thành viên tham gia", "Participants", "int", max=500),
                f("model_name", "Tên mô hình nông trại", "Farm model name", required=True, prefill="activity_vi"),
                f("location", "Địa điểm thực hiện", "Location"),
                f("from_month", "Thực hiện từ tháng", "From month", "month"),
                f("to_month", "Đến tháng", "To month", "month")),
        section("II. MÔ TẢ MÔ HÌNH NÔNG TRẠI", "II. Farm model",
                f("production_types", "Loại hình sản xuất", "Production types", "multiselect",
                  options=["Trồng rau hữu cơ", "Chăn nuôi gia súc", "Chăn nuôi gia cầm", "VAC (Vườn – Ao – Chuồng)",
                           "Trồng cây ăn quả", "Sản xuất cây giống", "Sản xuất vật tư nông nghiệp", "Mô hình kết hợp", "Khác"]),
                f("production_other", "Loại hình khác (nêu rõ)", "Other type"),
                f("description", "Mô tả mô hình", "Description", "textarea", required=True),
                f("area", "Diện tích sản xuất", "Production area"), f("animals", "Số lượng vật nuôi", "Number of animals"),
                f("facility_area", "Diện tích nhà lưới/chuồng trại", "Net-house / pen area"),
                f("labour", "Lao động tham gia", "Workers", "int", max=500),
                f("strengths", "Điểm mạnh của mô hình", "Strengths", "textarea"),
                f("challenges", "Những khó khăn cần khắc phục", "Challenges", "textarea")),
        section("III. MỤC TIÊU VÀ KẾT QUẢ DỰ KIẾN", "III. Objectives and expected results",
                f("objective", "Mục tiêu", "Objective", "textarea", required=True),
                table("expected", "Kết quả dự kiến sau 12 tháng", "Expected after 12 months",
                      [f("indicator", "Chỉ tiêu", "Indicator"), f("current", "Hiện tại", "Now"), f("target", "Dự kiến", "Target")],
                      rows=[{"indicator": i} for i in ["Doanh thu/năm", "Lợi nhuận/năm", "Sản lượng sản phẩm",
                                                       "Lao động tham gia", "Thu nhập bình quân"]])),
        section("IV. KẾ HOẠCH HOẠT ĐỘNG", "IV. Activity plan",
                table("activities", "Hoạt động", "Activities",
                      [f("item", "Hoạt động", "Activity"), f("time", "Thời gian", "Time"),
                       f("who", "Người thực hiện", "Responsible"), f("result", "Kết quả dự kiến", "Expected result", "textarea")])),
        section("V. NHU CẦU HỖ TRỢ VÀ KHẢ NĂNG ĐỐI ỨNG", "V. Support request and own contribution",
                table("support_request", "Đề nghị hỗ trợ từ dự án", "Requested from the project", cost_columns()),
                total("support_total", "Tổng đề nghị hỗ trợ", "Total requested", "support_request"),
                table("counterpart", "Phần đối ứng của hộ/nhóm hộ", "Own contribution",
                      [f("item", "Nội dung đối ứng", "Contribution"), f("value", "Giá trị ước tính (đ)", "Estimated value", "money")],
                      rows=[{"item": i} for i in ["Đất đai", "Chuồng trại, nhà kho", "Công lao động", "Máy móc thiết bị", "Tiền mặt", "Khác"]]),
                total("counterpart_total", "Tổng đối ứng", "Total contribution", "counterpart", "value"),
                computed("grand_total", "Tổng giá trị mô hình", "Total model value", "add", ["support_total", "counterpart_total"]),
                computed("counterpart_pct", "Tỷ lệ đối ứng (%)", "Own contribution (%)", "pct",
                         ["counterpart_total", "grand_total"], unit="percent")),
        section("VI. PHÂN TÍCH CHI PHÍ – LỢI ÍCH", "VI. Cost–benefit analysis",
                table("investment", "Chi phí đầu tư", "Investment costs",
                      [f("item", "Hạng mục", "Item"), f("value", "Giá trị (đ)", "Value", "money")],
                      rows=[{"item": i} for i in ["Giống", "Vật tư sản xuất", "Thiết bị", "Lao động", "Chi phí khác"]]),
                total("investment_total", "Tổng chi phí", "Total cost", "investment", "value"),
                table("revenue", "Doanh thu dự kiến", "Expected revenue",
                      [f("item", "Sản phẩm", "Product"), f("qty", "Sản lượng", "Output", "number"),
                       f("price", "Đơn giá (đ)", "Unit price", "money"), amount("Doanh thu (đ)", "Revenue")]),
                total("revenue_total", "Tổng doanh thu", "Total revenue", "revenue"),
                computed("profit", "Lợi nhuận dự kiến", "Expected profit", "sub", ["revenue_total", "investment_total"]),
                f("reinvest", "Phân bổ lợi nhuận để tái đầu tư (đ)", "Profit reinvested", "money"),
                f("reserve", "Phân bổ quỹ dự phòng (đ)", "Reserve fund", "money")),
        section("VII. ĐÁNH GIÁ RỦI RO VÀ BIỆN PHÁP GIẢM THIỂU", "VII. Risk assessment",
                table("risks", "Rủi ro", "Risks",
                      [f("risk", "Rủi ro", "Risk"), f("level", "Mức độ", "Level", "select", options=LEVELS),
                       f("response", "Biện pháp giảm thiểu", "Mitigation", "textarea")],
                      rows=[{"risk": r} for r in ["Thiên tai", "Dịch bệnh", "Thiếu nước", "Giá cả thị trường", "Lao động", "Khác"]])),
        section("VIII. PHƯƠNG ÁN DUY TRÌ VÀ PHÁT TRIỂN", "VIII. Sustaining and growing",
                f("maintain_plan", "Kế hoạch duy trì sau khi kết thúc hỗ trợ", "Plan after support ends", "textarea"),
                f("expand_plan", "Kế hoạch mở rộng quy mô", "Expansion plan", "textarea")),
        section("IX. CAM KẾT CỦA HỘ/NHÓM HỘ", "IX. Commitment",
                *sign_off(COMMIT_FARM, "We commit to proper use of support, our full contribution, keeping the model for at least "
                                       "3 years, allowing monitoring and sharing experience")),
    ],
}

COOPERATIVE_PLAN = {
    "code": "cooperative_plan", "version": 1, "subject": "group",
    "name_vi": "Kế hoạch sản xuất – kinh doanh của Tổ hợp tác", "name_en": "Cooperative group business plan",
    "title_field": "group_name",
    "signatures": ["Hỗ trợ lập kế hoạch (Tư vấn kỹ thuật)", "Xác nhận của Tổ hợp tác", "Xác nhận của UBND xã", "Phê duyệt của MCNV"],
    "money_summary": [("activities", "amount"), ("activities", "mcnv"), ("activities", "group")],
    "sections": [
        section("I. THÔNG TIN CHUNG", "I. General information",
                f("group_name", "Tên tổ hợp tác", "Group name", required=True),
                f("address", "Địa chỉ", "Address"), f("established", "Thời gian thành lập", "Established", "month"),
                f("members_total", "Tổng số thành viên", "Members", "int", required=True, max=1000),
                f("members_women", "Thành viên nữ dân tộc thiểu số", "Ethnic-minority women members", "int", max=1000),
                f("members_poor", "Thành viên thuộc hộ nghèo", "Members from poor households", "int", max=1000),
                table("board", "Ban điều hành tổ hợp tác", "Management board",
                      [f("name", "Họ và tên", "Full name"), f("role", "Chức danh", "Role"), f("phone", "Số điện thoại", "Phone")],
                      rows=[{"role": r} for r in ["Tổ trưởng", "Tổ phó", "Thư ký kiêm Thủ quỹ"]])),
        section("II. MÔ HÌNH SẢN XUẤT – KINH DOANH", "II. Business model",
                f("model_name", "Tên mô hình", "Model name", required=True),
                f("description", "Mô tả ngắn gọn về mô hình", "Short description", "textarea", required=True),
                f("reason", "Lý do lựa chọn mô hình", "Why this model", "textarea"),
                f("market", "Khách hàng / thị trường mục tiêu", "Customers / target market", "textarea"),
                f("scale", "Quy mô thực hiện", "Scale", "textarea")),
        section("III. MỤC TIÊU VÀ KẾT QUẢ DỰ KIẾN", "III. Objectives and expected results",
                f("objective_general", "Mục tiêu chung", "Overall objective", "textarea", required=True),
                f("objective_specific", "Mục tiêu cụ thể", "Specific objectives", "textarea"),
                table("expected", "Kết quả dự kiến sau khi thực hiện", "Expected results",
                      [f("indicator", "Chỉ tiêu", "Indicator"), f("current", "Hiện tại", "Now"),
                       f("target", "Dự kiến 1 năm sau hỗ trợ", "One year after support", "textarea")],
                      rows=[{"indicator": i} for i in ["Số thành viên tham gia", "Quy mô", "Sản lượng", "Doanh thu/năm",
                            "Lợi nhuận dự kiến/năm", "Thu nhập bình quân của thành viên", "Số việc làm được tạo ra",
                            "Thị trường tiêu thụ", "Năng lực kỹ thuật", "Cơ chế quản lý"]])),
        section("IV. NGUỒN LỰC HIỆN CÓ VÀ KHẢ NĂNG ĐỐI ỨNG", "IV. Existing resources and contribution",
                f("resources", "Nguồn lực hiện có của THT", "Existing resources", "textarea"),
                table("contribution", "Nguồn lực đối ứng của THT", "Group contribution",
                      [f("item", "Nội dung", "Item"), f("description", "Mô tả", "Description", "textarea"),
                       f("value", "Giá trị ước tính (đ)", "Estimated value", "money")],
                      rows=[{"item": i} for i in ["Tiền mặt", "Công lao động", "Địa điểm", "Thiết bị, dụng cụ", "Nguyên vật liệu"]]),
                total("contribution_total", "Tổng giá trị đối ứng", "Total contribution", "contribution", "value")),
        section("V. HOẠT ĐỘNG VÀ CHI PHÍ ĐẦU TƯ", "V. Activities and investment",
                table("activities", "Hoạt động / hạng mục / vật tư", "Activities, items and materials",
                      cost_columns("Hoạt động/Hạng mục/Vật tư", "Activity / item")
                      + [f("mcnv", "MCNV (đ)", "MCNV", "money"), f("group", "THT đối ứng (đ)", "Group share", "money")]),
                total("total_amount", "Tổng kinh phí", "Total cost", "activities"),
                total("total_mcnv", "MCNV hỗ trợ", "MCNV support", "activities", "mcnv"),
                total("total_group", "THT đối ứng", "Group share", "activities", "group"),
                computed("funding_gap", "Chênh lệch chưa phân nguồn", "Cost not yet funded", "sub",
                         ["total_amount", "total_mcnv", "total_group"])),
        section("VI. PHÂN TÍCH CHI PHÍ – LỢI ÍCH", "VI. Cost–benefit analysis",
                table("revenue", "Doanh thu dự kiến/năm", "Expected yearly revenue",
                      [f("item", "Sản phẩm", "Product"), f("qty", "Sản lượng", "Output", "number"),
                       f("price", "Đơn giá (đ)", "Unit price", "money"), amount("Doanh thu (đ)", "Revenue")]),
                total("revenue_total", "Tổng doanh thu", "Total revenue", "revenue"),
                table("operating_costs", "Chi phí sản xuất/năm", "Yearly operating costs", cost_columns()),
                total("operating_total", "Tổng chi phí sản xuất", "Operating costs", "operating_costs"),
                computed("profit", "Lợi nhuận dự kiến/năm", "Expected yearly profit", "sub", ["revenue_total", "operating_total"]),
                f("profit_use", "Phương án sử dụng lợi nhuận", "Use of profit", "textarea"),
                f("advantages", "Thuận lợi", "Advantages", "textarea"), f("difficulties", "Khó khăn", "Difficulties", "textarea"),
                table("risks", "Phân tích rủi ro và biện pháp giảm thiểu", "Risks and mitigation",
                      [f("risk", "Rủi ro", "Risk", "textarea"), f("level", "Mức độ", "Level", "select", options=LEVELS),
                       f("response", "Biện pháp giảm thiểu", "Mitigation", "textarea")])),
        section("VII. PHƯƠNG ÁN DUY TRÌ VÀ PHÁT TRIỂN SAU HỖ TRỢ", "VII. Sustaining after support",
                f("keep_people", "Duy trì tổ chức và nhân lực", "Organisation and people", "textarea"),
                f("keep_production", "Duy trì sản xuất bằng nguồn thu của THT", "Production from own revenue", "textarea"),
                f("keep_assets", "Duy trì và mở rộng vườn vật liệu / tài sản", "Maintaining and growing assets", "textarea"),
                f("keep_quality", "Duy trì chất lượng sản phẩm", "Product quality", "textarea"),
                f("grow_market", "Phát triển thị trường", "Market development", "textarea"),
                f("grow_scale", "Tái đầu tư và mở rộng quy mô", "Reinvestment and scale", "textarea"),
                f("grow_capacity", "Tăng cường năng lực quản lý và tài chính", "Management and finance capacity", "textarea")),
        section("VIII. TỔ CHỨC THỰC HIỆN", "VIII. Implementation",
                f("group_tasks", "Tổ hợp tác", "Cooperative group", "textarea"), f("mcnv_tasks", "MCNV", "MCNV", "textarea"),
                f("advisor_tasks", "Đơn vị tư vấn kỹ thuật", "Technical advisor", "textarea"),
                f("commune_tasks", "UBND xã và đơn vị phối hợp", "Commune and partners", "textarea")),
        section("IX. CAM KẾT CỦA TỔ HỢP TÁC", "IX. Commitment",
                *sign_off(COMMIT_GROUP, "The group commits to proper use of support, its full contribution, transparent "
                                        "management of assets and reporting as the project requires")),
    ],
}

TEMPLATES = {t["code"]: t for t in (HOUSEHOLD_PLAN, FARM_PLAN, COOPERATIVE_PLAN)}

# -*- coding: utf-8 -*-
import hashlib
from sqlalchemy.orm import Session
from models import (
    Role, User, Commune, Village, Household,
    LivelihoodModel, MonitoringRound, GisFeature
)


def hash_password(password: str) -> str:
    return hashlib.sha256(f"mcnv_propoor_salt_{password}".encode("utf-8")).hexdigest()


def seed_database(db: Session):
    """Seed initial RBAC roles, users, communes, villages, and realistic MCNV PRO-POOR data."""
    if db.query(Role).count() > 0:
        return

    # 1. Seed 5 RBAC Roles
    roles_data = [
        Role(
            code="admin",
            name_vi="Quản trị viên (MCNV Admin)",
            name_en="System Administrator (MCNV Admin)",
            description_vi="Toàn quyền quản trị hệ thống, tài khoản, phân quyền, cấu hình và sao lưu dữ liệu.",
            description_en="Full system administration, user accounts, RBAC, configuration, and data backup.",
            permissions="view,create,edit,delete,export,manage_users,backup"
        ),
        Role(
            code="project_manager",
            name_vi="Quản lý Dự án (Project Manager)",
            name_en="Project Manager",
            description_vi="Theo dõi toàn diện dashboard, xem/xuất báo cáo tổng hợp 2 xã, điều phối cán bộ.",
            description_en="Full dashboard access, view/export summary reports across 2 communes, coordinate staff.",
            permissions="view,create,edit,export"
        ),
        Role(
            code="field_officer",
            name_vi="Cán bộ Hiện trường (Field Officer)",
            name_en="Field Officer",
            description_vi="Thu thập dữ liệu hộ, vẽ bản đồ GIS, chụp ảnh, ghi nhật ký giám sát tại xã được phân công.",
            description_en="Collect household data, GIS mapping, capture photos, record monitoring logs in assigned commune.",
            permissions="view,create,edit"
        ),
        Role(
            code="commune_staff",
            name_vi="Cán bộ Xã / Khuyến nông",
            name_en="Commune / Extension Staff",
            description_vi="Xem và xác nhận danh sách hộ, hỗ trợ giám sát tại địa bàn xã phụ trách.",
            description_en="View and verify household lists, support local monitoring in assigned commune.",
            permissions="view,edit"
        ),
        Role(
            code="viewer",
            name_vi="Khách / Chuyên gia Đánh giá (Viewer)",
            name_en="External Evaluator / Viewer",
            description_vi="Chỉ xem số liệu thống kê tổng hợp, không xem thông tin cá nhân chi tiết.",
            description_en="View aggregated statistics only; personal household details are masked.",
            permissions="view_summary"
        ),
    ]
    db.add_all(roles_data)
    db.flush()

    role_map = {r.code: r.id for r in roles_data}

    # 2. Seed Users
    users_data = [
        User(
            username="locvutrung",
            password_hash=hash_password("mcnv2026"),
            full_name="Lộc Vũ Trung",
            email="trung.locvu@mcnv-propoor.vn",
            phone="0912345678",
            role_id=role_map["admin"],
            assigned_commune="ALL"
        ),
        User(
            username="mcnv_pm",
            password_hash=hash_password("mcnv2026"),
            full_name="Nguyễn Văn Quản Lý",
            email="pm@mcnv.vn",
            phone="0912345679",
            role_id=role_map["project_manager"],
            assigned_commune="ALL"
        ),
        User(
            username="field_hp",
            password_hash=hash_password("mcnv2026"),
            full_name="Hồ Văn Cán Bộ (Hướng Phùng)",
            email="field.hp@mcnv.vn",
            phone="0987654321",
            role_id=role_map["field_officer"],
            assigned_commune="HP"
        ),
        User(
            username="commune_hl",
            password_hash=hash_password("mcnv2026"),
            full_name="Hồ Thị Khuyến Nông (Hướng Lập)",
            email="ext.hl@mcnv.vn",
            phone="0987654322",
            role_id=role_map["commune_staff"],
            assigned_commune="HL"
        ),
        User(
            username="viewer_me",
            password_hash=hash_password("mcnv2026"),
            full_name="Chuyên gia Đánh giá Độc lập",
            email="evaluator@mcnv.vn",
            phone="0900000001",
            role_id=role_map["viewer"],
            assigned_commune="ALL"
        ),
    ]
    db.add_all(users_data)
    db.flush()

    # 3. Seed Communes
    c_hp = Commune(code="HP", name_vi="Xã Hướng Phùng", name_en="Huong Phung Commune")
    c_hl = Commune(code="HL", name_vi="Xã Hướng Lập", name_en="Huong Lap Commune")
    db.add_all([c_hp, c_hl])
    db.flush()

    # 4. Seed 7 Villages
    villages_data = [
        Village(commune_id=c_hp.id, code="HS", name_vi="Thôn Hướng Sơn", name_en="Huong Son Village"),
        Village(commune_id=c_hp.id, code="HL", name_vi="Thôn Hướng Linh", name_en="Huong Linh Village"),
        Village(commune_id=c_hp.id, code="HM", name_vi="Thôn Hồ Mới", name_en="Ho Moi Village"),
        Village(commune_id=c_hp.id, code="CV", name_vi="Thôn Chênh Vênh", name_en="Chenh Venh Village"),
        Village(commune_id=c_hp.id, code="DC", name_vi="Thôn Doa Cũ", name_en="Doa Cu Village"),
        Village(commune_id=c_hl.id, code="KT", name_vi="Thôn Ka Tiêng - Tà Rùng", name_en="Ka Tieng - Ta Rung Village"),
        Village(commune_id=c_hl.id, code="TR", name_vi="Thôn Trăng - Tà Rùng", name_en="Trang - Ta Rung Village"),
    ]
    db.add_all(villages_data)
    db.flush()

    v_map = {v.code: v.id for v in villages_data}

    # 5. Seed Representative Sample Households (covering H, T, N across all 7 villages)
    samples = [
        ("N-HPHS-001", "N", "HS", "Hồ Văn La Ham", "Hồ Thị Mây", True, "Vân Kiều", "Hộ cận nghèo", 5, 16.7421, 106.6124, "Trồng cà phê chuyên canh 1.0 ha (HKD_3c)", "Coffee Farm 1.0 ha (HKD_3c)", 15000000, 85, False),
        ("H-HPHS-002", "H", "HS", "Hồ Thị Mưng", "Hồ Thị Mưng", True, "Vân Kiều", "Hộ nghèo", 4, 16.7435, 106.6140, "Nuôi 3 con lợn thịt & lợn nái", "Pig Raising (3 pigs)", 7000000, 90, False),
        ("H-HPHS-003", "H", "HS", "Hồ Văn Mỳ", "Hồ Thị Lan", False, "Vân Kiều", "Hộ nghèo", 6, 16.7440, 106.6152, "Nuôi dê sinh sản & trồng tràm", "Goat Raising & Acacia", 8000000, 75, False),
        ("T-HPHS-009", "T", "HS", "Hồ Văn Bình", "Hồ Thị Hoa", False, "Vân Kiều", "Hộ cận nghèo", 5, 16.7455, 106.6180, "Nhóm liên kết nuôi bò cỏ & đào ao cá", "Cooperative Cow & Fish Pond", 12000000, 80, False),
        ("H-HPHL-015", "H", "HL", "Hồ Văn Tuấn", "Hồ Thị Hồng", True, "Vân Kiều", "Hộ nghèo", 4, 16.7310, 106.6310, "Nuôi 1 bò cỏ sinh sản", "Breeding Cow (1 head)", 8000000, 60, True),
        ("N-HPHL-018", "N", "HL", "Hồ Văn Át", "Hồ Thị Mai", False, "Vân Kiều", "Hộ cận nghèo", 5, 16.7325, 106.6335, "Trang trại lợn giống tại chỗ (HKD_3c)", "Piglet Breeding Farm (HKD_3c)", 15000000, 95, False),
        ("H-HPHM-022", "H", "HM", "Hồ Thị Xuân", "Hồ Thị Xuân", True, "Pa Cô", "Hộ nghèo", 3, 16.7512, 106.6050, "Đàn gà thả vườn 60 con & vườn rau", "Free-range Chicken (60) & Garden", 6000000, 88, False),
        ("N-HPHM-025", "N", "HM", "Hồ Văn Đoàn", "Hồ Thị Cúc", False, "Vân Kiều", "Hộ cận nghèo", 5, 16.7530, 106.6088, "Mở rộng trang trại ao cá nước ngọt", "Freshwater Fish Farm Expansion", 15000000, 70, False),
        ("H-HPCV-031", "H", "CV", "Hồ Thị Păn", "Hồ Thị Păn", True, "Vân Kiều", "Hộ nghèo", 4, 16.7180, 106.5920, "Tiệm tạp hóa nhỏ & nuôi gà", "Small Grocery & Poultry", 5500000, 100, False),
        ("H-HPDC-035", "H", "DC", "Hồ Văn Nhờ", "Hồ Thị Đào", False, "Vân Kiều", "Hộ cận nghèo", 6, 16.7220, 106.5880, "Mở rộng trại lợn 10 con", "10-Pig Farm Expansion", 15000000, 82, False),
        ("T-HLKT-049", "T", "KT", "Hồ Văn Bình (KT)", "Hồ Thị Sen", True, "Vân Kiều", "Hộ nghèo", 5, 16.8120, 106.5710, "Nhóm hộ trồng lạc cao sản Ka Tiêng", "High-yield Peanut Cooperative", 11000000, 90, False),
        ("T-HLTR-052", "T", "TR", "Hồ Văn Thăm", "Hồ Thị Nhung", False, "Vân Kiều", "Hộ cận nghèo", 4, 16.8250, 106.5650, "Tổ Du lịch cộng đồng thác Tà Rùng", "Ta Rung Waterfall Ecotourism Group", 12000000, 92, False),
    ]

    for idx, s in enumerate(samples):
        (
            smart_id, mtype, vcode, head_name, woman_name, is_woman,
            eth, pov, members, lat, lng, act_vi, act_en, amt, prog, risk
        ) = s

        hh = Household(
            smart_id=smart_id,
            model_type=mtype,
            village_id=v_map[vcode],
            head_name=head_name,
            beneficiary_woman_name=woman_name,
            is_woman_headed=is_woman,
            ethnicity=eth,
            poverty_status=pov,
            member_count=members,
            phone=f"0987000{100 + idx}",
            lat=lat,
            lng=lng,
            status="Đang triển khai" if prog < 100 else "Hoàn thành"
        )
        db.add(hh)
        db.flush()

        lm = LivelihoodModel(
            household_id=hh.id,
            model_code=mtype,
            activity_name_vi=act_vi,
            activity_name_en=act_en,
            scale_description=act_vi,
            support_amount_vnd=amt,
            counterpart_description="Chuồng trại, công lao động, quỹ đất sẵn có",
            disbursement_status="Đã giải ngân"
        )
        db.add(lm)

        # Add Round 1 & Round 2 monitoring
        mr1 = MonitoringRound(
            household_id=hh.id,
            round_number=1,
            monitoring_date="2026-10-05",
            monitor_user_id=users_data[2].id,
            progress_percent=min(prog, 40),
            health_status="Ổn định",
            risk_flag=False,
            notes="Đã hoàn tất cấp phát con giống/vật tư đợt 1.",
            needs_support="Hướng dẫn kỹ thuật phòng dịch mùa lạnh"
        )
        mr2 = MonitoringRound(
            household_id=hh.id,
            round_number=2,
            monitoring_date="2026-11-01",
            monitor_user_id=users_data[2].id,
            progress_percent=prog,
            health_status="Cảnh báo thiếu nước" if risk else "Phát triển tốt",
            risk_flag=risk,
            notes="Cần bổ sung đường ống dẫn nước suối." if risk else "Vật nuôi/cây trồng sinh trưởng đúng tiến độ.",
            needs_support="Hỗ trợ ống dẫn nước" if risk else "Không"
        )
        db.add_all([mr1, mr2])

        # Add GIS Point feature
        gf = GisFeature(
            household_id=hh.id,
            feature_type="Point",
            geojson=f'{{"type":"Point","coordinates":[{lng},{lat}]}}',
            area_ha=1.0 if mtype == "N" else 0.0,
            length_m=0.0,
            label=f"{smart_id} - {head_name}"
        )
        db.add(gf)

    db.commit()


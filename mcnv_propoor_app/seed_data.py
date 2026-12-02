# -*- coding: utf-8 -*-
from sqlalchemy.orm import Session
from models import (
    Role, User, Commune, Village, Household,
    LivelihoodModel, MonitoringRound, GisFeature
)
from security import hash_password  # re-exported for main.py and existing imports
from field_data import FIELD_HOUSEHOLDS

# Households created before the H/T/N scheme was replaced with free-text livelihood groups
# (see import_field_households below) still have a single-letter model_type/model_code in
# older databases. fix_legacy_model_groups() upgrades them in place, keyed by their immutable
# Smart ID so it only ever touches these 12 original demo rows.
LEGACY_MODEL_GROUP_BY_SMART_ID = {
    "HPHS-001": "Trồng cà phê", "HPHS-002": "Nuôi lợn", "HPHS-003": "Mô hình kết hợp",
    "HPHS-009": "Mô hình kết hợp", "HPHL-015": "Nuôi bò", "HPHL-018": "Nuôi lợn",
    "HPHM-022": "Mô hình kết hợp", "HPHM-025": "Nuôi cá", "HPCV-031": "Mô hình kết hợp",
    "HPDC-035": "Nuôi lợn", "HLKT-049": "Trồng lạc", "HLTR-052": "Khác",
    # pre-2026-11-14 Smart IDs (model letter prefix) kept here too, for databases seeded before this change
    "N-HPHS-001": "Trồng cà phê", "H-HPHS-002": "Nuôi lợn", "H-HPHS-003": "Mô hình kết hợp",
    "T-HPHS-009": "Mô hình kết hợp", "H-HPHL-015": "Nuôi bò", "N-HPHL-018": "Nuôi lợn",
    "H-HPHM-022": "Mô hình kết hợp", "N-HPHM-025": "Nuôi cá", "H-HPCV-031": "Mô hình kết hợp",
    "H-HPDC-035": "Nuôi lợn", "T-HLKT-049": "Trồng lạc", "T-HLTR-052": "Khác",
}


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
            full_name="Cán bộ hiện trường (Hướng Phùng)",
            email="field.hp@mcnv.vn",
            phone="0987654321",
            role_id=role_map["field_officer"],
            assigned_commune="HP"
        ),
        User(
            username="commune_hl",
            password_hash=hash_password("mcnv2026"),
            full_name="Cán bộ khuyến nông (Hướng Lập)",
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

    # 5. Seed demo households (one per village, illustrating the dashboard/GIS features).
    # model_group is free text (see LEGACY_MODEL_GROUP_BY_SMART_ID above for why); Smart IDs
    # below already use the commune+village+sequence scheme with no model-letter prefix.
    samples = [
        ("HPHS-001", "Trồng cà phê", "HS", "Chủ hộ mẫu 01", "Phụ nữ mẫu 01", True, "Vân Kiều", "Hộ cận nghèo", 5, 16.7421, 106.6124, "Trồng cà phê chuyên canh 1.0 ha", "Coffee Farm 1.0 ha", 15000000, 85, False),
        ("HPHS-002", "Nuôi lợn", "HS", "Chủ hộ mẫu 02", "Chủ hộ mẫu 02", True, "Vân Kiều", "Hộ nghèo", 4, 16.7435, 106.6140, "Nuôi 3 con lợn thịt & lợn nái", "Pig Raising (3 pigs)", 7000000, 90, False),
        ("HPHS-003", "Mô hình kết hợp", "HS", "Chủ hộ mẫu 03", "Phụ nữ mẫu 03", False, "Vân Kiều", "Hộ nghèo", 6, 16.7440, 106.6152, "Nuôi dê sinh sản & trồng tràm", "Goat Raising & Acacia", 8000000, 75, False),
        ("HPHS-009", "Mô hình kết hợp", "HS", "Chủ hộ mẫu 04", "Phụ nữ mẫu 04", False, "Vân Kiều", "Hộ cận nghèo", 5, 16.7455, 106.6180, "Nhóm liên kết nuôi bò cỏ & đào ao cá", "Cooperative Cow & Fish Pond", 12000000, 80, False),
        ("HPHL-015", "Nuôi bò", "HL", "Chủ hộ mẫu 05", "Phụ nữ mẫu 05", True, "Vân Kiều", "Hộ nghèo", 4, 16.7310, 106.6310, "Nuôi 1 bò cỏ sinh sản", "Breeding Cow (1 head)", 8000000, 60, True),
        ("HPHL-018", "Nuôi lợn", "HL", "Chủ hộ mẫu 06", "Phụ nữ mẫu 06", False, "Vân Kiều", "Hộ cận nghèo", 5, 16.7325, 106.6335, "Trang trại lợn giống tại chỗ", "Piglet Breeding Farm", 15000000, 95, False),
        ("HPHM-022", "Mô hình kết hợp", "HM", "Chủ hộ mẫu 07", "Chủ hộ mẫu 07", True, "Pa Cô", "Hộ nghèo", 3, 16.7512, 106.6050, "Đàn gà thả vườn 60 con & vườn rau", "Free-range Chicken (60) & Garden", 6000000, 88, False),
        ("HPHM-025", "Nuôi cá", "HM", "Chủ hộ mẫu 08", "Phụ nữ mẫu 08", False, "Vân Kiều", "Hộ cận nghèo", 5, 16.7530, 106.6088, "Mở rộng trang trại ao cá nước ngọt", "Freshwater Fish Farm Expansion", 15000000, 70, False),
        ("HPCV-031", "Mô hình kết hợp", "CV", "Chủ hộ mẫu 09", "Chủ hộ mẫu 09", True, "Vân Kiều", "Hộ nghèo", 4, 16.7180, 106.5920, "Tiệm tạp hóa nhỏ & nuôi gà", "Small Grocery & Poultry", 5500000, 100, False),
        ("HPDC-035", "Nuôi lợn", "DC", "Chủ hộ mẫu 10", "Phụ nữ mẫu 10", False, "Vân Kiều", "Hộ cận nghèo", 6, 16.7220, 106.5880, "Mở rộng trại lợn 10 con", "10-Pig Farm Expansion", 15000000, 82, False),
        ("HLKT-049", "Trồng lạc", "KT", "Chủ hộ mẫu 11", "Phụ nữ mẫu 11", True, "Vân Kiều", "Hộ nghèo", 5, 16.8120, 106.5710, "Nhóm hộ trồng lạc cao sản Ka Tiêng", "High-yield Peanut Cooperative", 11000000, 90, False),
        ("HLTR-052", "Khác", "TR", "Chủ hộ mẫu 12", "Phụ nữ mẫu 12", False, "Vân Kiều", "Hộ cận nghèo", 4, 16.8250, 106.5650, "Tổ Du lịch cộng đồng thác Tà Rùng", "Ta Rung Waterfall Ecotourism Group", 12000000, 92, False),
    ]

    for idx, s in enumerate(samples):
        (
            smart_id, group, vcode, head_name, woman_name, is_woman,
            eth, pov, members, lat, lng, act_vi, act_en, amt, prog, risk
        ) = s

        hh = Household(
            smart_id=smart_id,
            model_type=group,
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
            status="Đang triển khai" if prog < 100 else "Hoàn thành",
            verified=True
        )
        db.add(hh)
        db.flush()

        lm = LivelihoodModel(
            household_id=hh.id,
            model_code=group,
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

        # Add GIS Point feature (mirrors the household's own location, like main.py's create_household)
        gf = GisFeature(
            household_id=hh.id,
            feature_type="Point",
            geojson=f'{{"type":"Point","coordinates":[{lng},{lat}]}}',
            area_ha=0.0,
            length_m=0.0,
            label=smart_id
        )
        db.add(gf)

    db.commit()


def fix_legacy_model_groups(db: Session):
    """One-time upgrade for databases seeded before the H/T/N scheme was replaced with the
    real 'Nhóm mô hình' categories (2026-11-14). Runs on every startup but only touches rows
    whose model_type is still a legacy value, so it is a no-op once applied."""
    changed = False
    for hh in db.query(Household).filter(Household.smart_id.in_(LEGACY_MODEL_GROUP_BY_SMART_ID.keys())).all():
        group = LEGACY_MODEL_GROUP_BY_SMART_ID[hh.smart_id]
        if hh.model_type == group:
            continue  # already upgraded
        hh.model_type = group
        for lm in hh.livelihood_models:
            lm.model_code = group
        changed = True
    if changed:
        db.commit()


def import_field_households(db: Session):
    """Import the 53 real beneficiary households from the MCNV intake workbook (field_data.py),
    skipping rows already imported (tracked by Household.import_ref). The source sheet has no
    GPS, support amount or phone data, so those are left blank/zero pending field verification;
    verified stays False until a field/commune officer confirms the record."""
    existing = {ref for (ref,) in db.query(Household.import_ref).filter(Household.import_ref.isnot(None)).all()}
    communes = {c.code: c for c in db.query(Commune).all()}
    villages = {(v.commune_id, v.code): v for v in db.query(Village).all()}

    added = 0
    for row in FIELD_HOUSEHOLDS:
        if row["import_ref"] in existing:
            continue
        commune = communes.get(row["commune"])
        village = villages.get((commune.id, row["village_code"])) if commune else None
        if not village:
            continue  # defensive: skip rather than crash startup on an unmapped village

        smart_id = _next_smart_id(db, commune.code, village.code)
        hh = Household(
            smart_id=smart_id,
            model_type=row["group"],
            village_id=village.id,
            head_name=row["head_name"],
            beneficiary_woman_name=row["woman_name"] or row["head_name"],
            is_woman_headed=row["is_woman_headed"],
            ethnicity="Vân Kiều",
            poverty_status="Hộ nghèo",
            phone="",
            lat=None,
            lng=None,
            status="Đang triển khai",
            verified=False,
            import_ref=row["import_ref"],
        )
        db.add(hh)
        db.flush()

        db.add(LivelihoodModel(
            household_id=hh.id,
            model_code=row["group"],
            activity_name_vi=row["activity"] or row["group"],
            activity_name_en=row["activity"] or row["group"],
            scale_description=row["notes"],
            support_amount_vnd=0,
            counterpart_description=row["counterpart"],
            disbursement_status="Chưa giải ngân",
        ))
        added += 1

    if added:
        db.commit()
    return added


def _next_smart_id(db: Session, commune_code: str, village_code: str) -> str:
    """Mirrors main.py's Smart ID scheme (no model-letter prefix): {Commune}{Village}-{seq:03d}."""
    existing = {sid for (sid,) in db.query(Household.smart_id).all()}
    n = max((int(sid.rsplit("-", 1)[-1]) for sid in existing if sid.rsplit("-", 1)[-1].isdigit()), default=0)
    while True:
        n += 1
        sid = f"{commune_code}{village_code}-{n:03d}"
        if sid not in existing:
            existing.add(sid)
            return sid


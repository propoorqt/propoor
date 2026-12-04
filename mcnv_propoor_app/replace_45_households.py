# -*- coding: utf-8 -*-
"""Replace all existing demo/69 households with the exact 45 individual households (HO)
from Đợt 1 (09/2026 - 3 households) and Đợt 2 (10/2026 - 42 households)."""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

from database import Base, SessionLocal, engine
from models import (
    FormSubmission, GisFeature, Household, LivelihoodModel, MePeriodicRecord, MediaAttachment,
    MnChildAllergy, MnIncident, MnMilkLog, MonitoringRound, SupportPackage, Village,
)

VILLAGE_SHORT_MAP = {
    "Xa Ry (điểm Chênh Vênh)": "HP08",
    "Hướng Sơn (điểm Ra Ly Rào)": "HP05",
    "Ra Ly Rào": "HP05",
    "Hồ": "HP04",
    "Xa Bai": "HP01",
    "Ka Tiêng": "HL01",
    "Tà Puồng": "HL01",
    "Trăng": "HL02",
}

MODEL_TYPE_MAP = {
    "Vườn rau": "Vườn rau",
    "Nuôi dê và trồng keo": "Mô hình kết hợp",
    "Trồng cà phê mít": "Trồng cà phê",
    "Nuôi lợn": "Nuôi lợn",
    "Nuôi bò": "Nuôi bò",
    "Kết hợp cá - lợn": "Mô hình kết hợp",
    "Kết hợp gà - lợn": "Mô hình kết hợp",
    "Nuôi gà": "Nuôi gà",
    "Nuôi ngan": "Nuôi gia cầm khác",
    "Nuôi cá": "Nuôi cá",
    "Kết hợp gà - ngô": "Mô hình kết hợp",
}


def replace_all_with_45_ho():
    Base.metadata.create_all(bind=engine)
    data_path = os.path.join(HERE, "data_45_ho.json")
    with open(data_path, encoding="utf-8") as f:
        rows_45 = json.load(f)

    db = SessionLocal()
    try:
        db.query(MnMilkLog).delete()
        db.query(MnChildAllergy).delete()
        db.query(MnIncident).delete()
        db.query(MePeriodicRecord).filter(MePeriodicRecord.household_id.isnot(None)).delete(synchronize_session=False)
        db.query(FormSubmission).filter(FormSubmission.household_id.isnot(None)).delete(synchronize_session=False)
        db.query(MediaAttachment).delete()
        db.query(MonitoringRound).delete()
        db.query(SupportPackage).delete()
        db.query(LivelihoodModel).delete()
        db.query(GisFeature).delete()
        deleted_hh = db.query(Household).delete()
        db.flush()

        v_by_short = {v.short_code: v for v in db.query(Village).all() if v.short_code}
        seq_by_vil = {}

        for idx, r in enumerate(rows_45, start=1):
            vshort = VILLAGE_SHORT_MAP[r["vil_raw"]]
            vil = v_by_short.get(vshort)
            if not vil:
                raise RuntimeError(f"Missing Village with short_code={vshort}")
            seq_by_vil[vshort] = seq_by_vil.get(vshort, 0) + 1
            smart_id = f"{vshort}-HO-{seq_by_vil[vshort]:02d}"
            mtype = MODEL_TYPE_MAP[r["model_raw"]]
            is_w = (r["head"].lower() == r["woman"].lower())
            batch = int(r["batch"])

            hh = Household(
                smart_id=smart_id,
                target_group_code="HO",
                cha_id=smart_id,
                model_type=mtype,
                village_id=vil.id,
                head_name=r["head"],
                beneficiary_woman_name=r["woman"],
                is_woman_headed=is_w,
                ethnicity="Vân Kiều",
                poverty_status="Hộ nghèo",
                member_count=4,
                phone="",
                status="Đang triển khai" if batch == 1 else "Chờ giải ngân",
                verified=True,
                import_ref=f"DOT{batch}-{idx:03d}",
                current_cycle=1,
                current_stage="cap_phat" if batch == 1 else "lap_ke_hoach",
                household_status="tot",
            )
            db.add(hh)
            db.flush()

            act_vi = f"{r['model_raw']} — {r['vil_raw']}" if batch == 2 else r["desc"]
            batch_lbl = "Đợt 1 (09/2026)" if batch == 1 else "Đợt 2 (10/2026)"
            db.add(LivelihoodModel(
                household_id=hh.id,
                model_code=mtype,
                activity_name_vi=act_vi,
                activity_name_en=r["model_raw"],
                scale_description=f"{batch_lbl} — {r['vil_raw']}",
                support_amount_vnd=int(r["mcnv"]),
                counterpart_description=r["note"],
                disbursement_status="Đã giải ngân" if batch == 1 else "Chưa giải ngân",
            ))

            db.add(SupportPackage(
                household_id=hh.id,
                funding_source="MCNV",
                support_cash_vnd=float(r["mcnv"]),
                support_inkind_desc=r["model_raw"],
                support_inkind_value_vnd=0.0,
                counterpart_vnd=float(r["counterpart"]),
                disbursement_status="da_giai_ngan_1" if batch == 1 else "chua_giai_ngan",
            ))

        db.commit()
        total = db.query(Household).count()
        print(f"Replaced {deleted_hh} old households with {total} HO households (Dot 1 + Dot 2).")
    finally:
        db.close()


if __name__ == "__main__":
    replace_all_with_45_ho()

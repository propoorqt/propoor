#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Author: Lộc Vũ Trung
Idempotent synchronization script for PRO-POOR MCNV Quảng Trị (45 individual households):
  - Aligns all 42 Batch 2 (Đợt 2) households across households, livelihood_models,
    support_packages, household_production_plans, and me_periodic_records using the
    approved data_45_ho.json & data_ho_plans.json (total MCNV 499,380,003 VND +
    Counterpart 173,583,000 VND; overall activity ACT-2026-03 MCNV 499,380,003 VND,
    excluding separate transport/common costs).
  - Fixes the swapped Hồ Thị Xuân production plan links (Batch 1 Hồ Ka Păn vs Batch 2 Hồ Văn Nhục).
  - Updates Hồ Thị Doan (Batch 1, HP05-HO-01, head Hồ Văn Mỳ) to 1,960,000 VND MCNV
    (1 male breeding goat only) and updates Batch 1 totals (9,690,000 VND MCNV).
  - Removes "Tổ dân cư" everywhere across households/plans/activities/THT teams using
    the clean format "Xa Bai - thôn Hướng Linh".
  - Writes a detailed before -> after entry into audit_logs.
"""
import argparse
import datetime
import json
import os
import re
import sqlite3
import sys


def fmt_vnd(n: int) -> str:
    return f"{int(round(n)):,}".replace(",", ".")


def norm(s: str) -> str:
    return re.sub(r"\s+", " ", (s or "").strip().lower())


def sync_db(db_path: str, app_dir: str) -> None:
    d45_path = os.path.join(app_dir, "data_45_ho.json")
    dp_path = os.path.join(app_dir, "data_ho_plans.json")
    with open(d45_path, "r", encoding="utf-8") as f:
        d45 = json.load(f)
    with open(dp_path, "r", encoding="utf-8") as f:
        dp = json.load(f)

    assert len(d45) == 45, f"Expected 45 households in data_45_ho.json, got {len(d45)}"
    assert len(dp) == 42, f"Expected 42 Batch 2 plans in data_ho_plans.json, got {len(dp)}"

    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    cur = conn.cursor()

    try:
        cur.execute("BEGIN")

        # Snapshot before totals for audit log
        before_lm = cur.execute(
            "SELECT COALESCE(SUM(lm.support_amount_vnd), 0) FROM livelihood_models lm "
            "JOIN households h ON h.id=lm.household_id WHERE h.target_group_code='HO'"
        ).fetchone()[0]
        before_pp_mcnv, before_pp_cp = cur.execute(
            "SELECT COALESCE(SUM(mcnv_support_vnd), 0), COALESCE(SUM(counterpart_vnd), 0) "
            "FROM household_production_plans"
        ).fetchone()

        # Verify the 45 HO households in DB (IDs 1..45)
        ho_rows = list(cur.execute(
            "SELECT id, smart_id, beneficiary_woman_name, head_name FROM households "
            "WHERE target_group_code='HO' AND archived_at IS NULL ORDER BY id"
        ))
        assert len(ho_rows) == 45, f"Expected 45 active HO households in DB, got {len(ho_rows)}"

        # ── Step 1: Fix the swapped Hồ Thị Xuân production plans (Batch 1 ID=3 vs Batch 2 ID=9) ──
        hh_xuan_d1 = cur.execute(
            "SELECT id FROM households WHERE target_group_code='HO' AND beneficiary_woman_name='Hồ Thị Xuân' AND head_name='Hồ Ka Păn'"
        ).fetchone()
        hh_xuan_d2 = cur.execute(
            "SELECT id FROM households WHERE target_group_code='HO' AND beneficiary_woman_name='Hồ Thị Xuân' AND head_name='Hồ Văn Nhục'"
        ).fetchone()
        assert hh_xuan_d1 and hh_xuan_d2, "Could not locate both Hồ Thị Xuân households"
        hid_xuan_d1 = hh_xuan_d1["id"]
        hid_xuan_d2 = hh_xuan_d2["id"]

        plan_nhuc = cur.execute(
            "SELECT id, household_id, cycle_label FROM household_production_plans WHERE woman_name='Hồ Thị Xuân' AND head_name='Hồ Văn Nhục' ORDER BY id"
        ).fetchall()
        # Identify the Đợt 2 plan (Chu kỳ 1) vs the Đợt 1 plan (Đợt 1 - 2026)
        p_d2 = next((p for p in plan_nhuc if "Chu kỳ" in (p["cycle_label"] or "")), None)
        p_d1 = next((p for p in plan_nhuc if "Đợt 1" in (p["cycle_label"] or "")), None)
        if p_d2 and p_d1 and (p_d2["household_id"] != hid_xuan_d2 or p_d1["household_id"] != hid_xuan_d1):
            cur.execute("UPDATE household_production_plans SET household_id=? WHERE id=?", (hid_xuan_d2, p_d2["id"]))
            cur.execute("UPDATE household_production_plans SET household_id=? WHERE id=?", (hid_xuan_d1, p_d1["id"]))
            print(f"Swapped Hồ Thị Xuân plans: plan {p_d2['id']} -> hid {hid_xuan_d2} (Đợt 2), plan {p_d1['id']} -> hid {hid_xuan_d1} (Đợt 1)")

        # ── Step 2: Update Batch 1 (3 households: indices 0, 1, 2 in d45) ──
        batch1_specs = [
            {
                "d45": d45[0],  # Hồ Thị Hùi
                "smart_id": "HP08-HO-01",
                "model_type": "Vườn rau",
                "category": "Trồng trọt",
                "model_title": d45[0]["desc"],
                "budget_rows": [
                    {
                        "stt": "1",
                        "item": "Vật tư làm vườn rau (7,4m x 3,2m) + hạt giống rau",
                        "unit": "Gói",
                        "qty": "1",
                        "price": fmt_vnd(2845000),
                        "source": "MCNV",
                        "y1": "09/2026",
                        "y2": "",
                        "y3": "",
                        "total": fmt_vnd(2845000),
                    }
                ],
            },
            {
                "d45": d45[1],  # Hồ Thị Doan — 1,960,000 VND (1 male breeding goat only)
                "smart_id": "HP05-HO-01",
                "model_type": "Nuôi dê",
                "category": "Chăn nuôi Dê",
                "model_title": "Hỗ trợ 01 con dê đực phối giống (hộ đã có sẵn 02 dê cái và chuồng trại)",
                "budget_rows": [
                    {
                        "stt": "1",
                        "item": "Hỗ trợ 01 con dê đực phối giống",
                        "unit": "Con",
                        "qty": "1",
                        "price": fmt_vnd(1960000),
                        "source": "MCNV",
                        "y1": "09/2026",
                        "y2": "",
                        "y3": "",
                        "total": fmt_vnd(1960000),
                    },
                    {
                        "stt": "2",
                        "item": "Hộ đối ứng 02 dê cái sẵn có & chuồng trại",
                        "unit": "Gói",
                        "qty": "1",
                        "price": fmt_vnd(5000000),
                        "source": "Hộ đối ứng",
                        "y1": "09/2026",
                        "y2": "",
                        "y3": "",
                        "total": fmt_vnd(5000000),
                    },
                ],
            },
            {
                "d45": d45[2],  # Hồ Thị Xuân (Hồ Ka Păn)
                "smart_id": "HP05-HO-02",
                "model_type": "Trồng cà phê",
                "category": "Trồng trọt",
                "model_title": d45[2]["desc"],
                "budget_rows": [
                    {
                        "stt": "1",
                        "item": "Phân bón và 100 cây giống cà phê mít (1.500 m²)",
                        "unit": "Gói",
                        "qty": "1",
                        "price": fmt_vnd(4885000),
                        "source": "MCNV",
                        "y1": "09/2026",
                        "y2": "",
                        "y3": "",
                        "total": fmt_vnd(4885000),
                    },
                    {
                        "stt": "2",
                        "item": "Hộ đối ứng công lao động & một phần phân bón",
                        "unit": "Gói",
                        "qty": "1",
                        "price": fmt_vnd(1500000),
                        "source": "Hộ đối ứng",
                        "y1": "09/2026",
                        "y2": "",
                        "y3": "",
                        "total": fmt_vnd(1500000),
                    },
                ],
            },
        ]

        for spec in batch1_specs:
            item = spec["d45"]
            hh = cur.execute("SELECT id FROM households WHERE smart_id=?", (spec["smart_id"],)).fetchone()
            assert hh, f"Missing Batch 1 household {spec['smart_id']}"
            hid = hh["id"]
            loc = item["vil_raw"]
            scale = f"Đợt 1 (09/2026) — {loc}"
            mcnv = int(item["mcnv"])
            cp = int(item["counterpart"])
            tot = int(item["total"])

            cur.execute(
                "UPDATE households SET head_name=?, beneficiary_woman_name=?, model_type=? WHERE id=?",
                (item["head"], item["woman"], spec["model_type"], hid),
            )
            cur.execute(
                "UPDATE livelihood_models SET activity_name_vi=?, scale_description=?, support_amount_vnd=?, counterpart_description=? WHERE household_id=?",
                (item["desc"], scale, mcnv, item["note"], hid),
            )
            cur.execute(
                "UPDATE support_packages SET support_cash_vnd=?, counterpart_vnd=? WHERE household_id=?",
                (float(mcnv), float(cp), hid),
            )
            cur.execute(
                """UPDATE household_production_plans
                   SET category=?, woman_name=?, head_name=?, village_name=?, commune_name=?,
                       model_title=?, mcnv_support_vnd=?, counterpart_vnd=?, total_invest_vnd=?,
                       year1_vnd=?, year2_vnd=0, year3_vnd=0, budget_rows_json=?, cycle_label='Đợt 1 - 2026'
                   WHERE household_id=?""",
                (
                    spec["category"], item["woman"], item["head"], loc, item["commune"],
                    spec["model_title"], mcnv, cp, tot, tot,
                    json.dumps(spec["budget_rows"], ensure_ascii=False), hid,
                ),
            )
            cur.execute(
                "UPDATE me_periodic_records SET value_num=?, value_text=?, note=? WHERE household_id=? AND indicator_code='CS-C02'",
                (float(mcnv), item["note"], item["desc"], hid),
            )
            cur.execute(
                "UPDATE me_periodic_records SET value_text=?, note=? WHERE household_id=? AND indicator_code='CS-HO01'",
                (f"{spec['model_type']}: {item['desc']}", scale, hid),
            )

        # ── Step 3: Update all 42 Batch 2 households (IDs 4..45 matching d45[3..44] & dp[0..41]) ──
        # Match by (woman_name, head_name) against Batch 2 DB rows (id >= 4)
        b2_db = list(cur.execute(
            "SELECT id, smart_id, beneficiary_woman_name, head_name FROM households "
            "WHERE target_group_code='HO' AND archived_at IS NULL AND id >= 4 ORDER BY id"
        ))
        assert len(b2_db) == 42, f"Expected 42 Batch 2 households in DB, got {len(b2_db)}"

        for stt_idx in range(42):
            f_ho = d45[stt_idx + 3]
            f_pl = dp[stt_idx]
            db_hh = b2_db[stt_idx]
            hid = db_hh["id"]

            # Sanity-check exact woman identity before writing
            assert norm(db_hh["beneficiary_woman_name"]) == norm(f_ho["woman"]), (
                f"Order mismatch at STT {stt_idx+1}: DB hid={hid} '{db_hh['beneficiary_woman_name']}' vs JSON '{f_ho['woman']}'"
            )

            loc = f_pl["village_name"]
            commune = f_pl["commune_name"]
            mcnv = int(f_pl["mcnv_support_vnd"])
            cp = int(f_pl["counterpart_vnd"])
            tot = int(f_pl["total_invest_vnd"])
            scale = f"Đợt 2 (10/2026) — {loc}"
            act_name = f"{f_ho['model_raw']} — {loc}"

            cur.execute(
                "UPDATE households SET head_name=?, beneficiary_woman_name=? WHERE id=?",
                (f_ho["head"], f_ho["woman"], hid),
            )
            cur.execute(
                "UPDATE livelihood_models SET activity_name_vi=?, scale_description=?, support_amount_vnd=?, counterpart_description=? WHERE household_id=?",
                (act_name, scale, mcnv, f_ho["note"], hid),
            )
            cur.execute(
                "UPDATE support_packages SET support_cash_vnd=?, counterpart_vnd=? WHERE household_id=?",
                (float(mcnv), float(cp), hid),
            )
            cur.execute(
                """UPDATE household_production_plans
                   SET category=?, woman_name=?, head_name=?, village_name=?, commune_name=?,
                       model_title=?, mcnv_support_vnd=?, counterpart_vnd=?, total_invest_vnd=?,
                       year1_vnd=?, year2_vnd=0, year3_vnd=0, budget_rows_json=?
                   WHERE household_id=?""",
                (
                    f_pl["category"], f_pl["woman_name"], f_pl["head_name"], loc, commune,
                    f_pl["model_title"], mcnv, cp, tot, tot,
                    json.dumps(f_pl["budget_rows"], ensure_ascii=False), hid,
                ),
            )
            cur.execute(
                "UPDATE me_periodic_records SET value_num=?, value_text=?, note=? WHERE household_id=? AND indicator_code='CS-C02'",
                (float(mcnv), f_ho["note"], act_name, hid),
            )
            cur.execute(
                "UPDATE me_periodic_records SET note=? WHERE household_id=? AND indicator_code='CS-HO01'",
                (scale, hid),
            )

        # ── Step 4: Update budget_items, project_activities & remove "Tổ dân cư" in THT/activities ──
        cur.execute(
            "UPDATE budget_items SET planned_vnd=9690000, disbursed_vnd=9690000 "
            "WHERE dot_ho_tro='ACT-2026-02' AND source='MCNV'"
        )
        cur.execute(
            "UPDATE budget_items SET planned_vnd=6500000, disbursed_vnd=6500000 "
            "WHERE dot_ho_tro='ACT-2026-02' AND source!='MCNV'"
        )
        cur.execute(
            "UPDATE budget_items SET planned_vnd=499380003, disbursed_vnd=499380003 "
            "WHERE dot_ho_tro='ACT-2026-03' AND source='MCNV'"
        )
        cur.execute(
            "UPDATE budget_items SET planned_vnd=173583000, disbursed_vnd=173583000 "
            "WHERE dot_ho_tro='ACT-2026-03' AND source!='MCNV'"
        )
        cur.execute(
            "UPDATE project_activities SET location_detail='Chênh Vênh - thôn Xa Ry & Ra Ly Rào - thôn Hướng Sơn', "
            "budget_planned=16190000, budget_actual=9690000, notes='MCNV: 9.690.000đ | Đối ứng: 6.500.000đ' "
            "WHERE code='ACT-2026-02'"
        )
        cur.execute(
            "UPDATE project_activities SET budget_planned=672963003, budget_actual=499380003, "
            "notes='MCNV: 499.380.003đ (đã gồm 8.272.003đ vắc-xin/thú y trong kế hoạch hộ; chưa gồm vận chuyển/chi chung) | Đối ứng: 173.583.000đ' "
            "WHERE code='ACT-2026-03'"
        )
        cur.execute(
            "UPDATE project_activities SET location_detail='Hồ - thôn Hồ Mới' WHERE code='ACT-2026-05'"
        )
        cur.execute(
            "UPDATE tht_teams SET village_name='Hồ - thôn Hồ Mới' WHERE code='THT-01'"
        )

        # ── Step 5: Verify zero "Tổ dân cư" remains anywhere and totals match to the dong ──
        after_lm = cur.execute(
            "SELECT COALESCE(SUM(lm.support_amount_vnd), 0) FROM livelihood_models lm "
            "JOIN households h ON h.id=lm.household_id WHERE h.target_group_code='HO'"
        ).fetchone()[0]
        after_sp_cash, after_sp_cp = cur.execute(
            "SELECT COALESCE(SUM(sp.support_cash_vnd), 0), COALESCE(SUM(sp.counterpart_vnd), 0) "
            "FROM support_packages sp JOIN households h ON h.id=sp.household_id WHERE h.target_group_code='HO'"
        ).fetchone()
        after_pp_mcnv, after_pp_cp, after_pp_tot = cur.execute(
            "SELECT COALESCE(SUM(mcnv_support_vnd), 0), COALESCE(SUM(counterpart_vnd), 0), COALESCE(SUM(total_invest_vnd), 0) "
            "FROM household_production_plans"
        ).fetchone()

        after_bi_mcnv = cur.execute(
            "SELECT COALESCE(SUM(planned_vnd), 0) FROM budget_items WHERE target_group_code='HO' AND source='MCNV'"
        ).fetchone()[0]
        after_bi_cp = cur.execute(
            "SELECT COALESCE(SUM(planned_vnd), 0) FROM budget_items WHERE target_group_code='HO' AND source!='MCNV'"
        ).fetchone()[0]

        assert after_lm == 509070003, f"lm total mismatch: {after_lm}"
        assert round(after_sp_cash) == 509070003, f"sp cash mismatch: {after_sp_cash}"
        assert round(after_sp_cp) == 180083000, f"sp cp mismatch: {after_sp_cp}"
        assert after_pp_mcnv == 509070003, f"pp mcnv mismatch: {after_pp_mcnv}"
        assert after_pp_cp == 180083000, f"pp cp mismatch: {after_pp_cp}"
        assert after_pp_tot == 689153003, f"pp tot mismatch: {after_pp_tot}"
        assert after_bi_mcnv == 509070003, f"budget_items HO MCNV mismatch: {after_bi_mcnv}"
        assert after_bi_cp == 180083000, f"budget_items HO CP mismatch: {after_bi_cp}"

        # Check zero "tổ dân cư" across all tables
        for (tbl,) in cur.execute("SELECT name FROM sqlite_master WHERE type='table'"):
            if tbl == "audit_logs":
                continue
            cols = [c[1] for c in cur.execute(f"PRAGMA table_info([{tbl}])")]
            for row in cur.execute(f"SELECT * FROM [{tbl}]"):
                for col, val in zip(cols, row):
                    if isinstance(val, str) and "tổ dân cư" in val.lower():
                        raise AssertionError(f"Leftover 'Tổ dân cư' in {tbl}.{col} id={row[0]}: {val}")

        # Log audit trail
        admin = cur.execute("SELECT id FROM users WHERE username='locvutrung'").fetchone()
        admin_id = admin["id"] if admin else 1
        detail = (
            f"Đồng bộ 45 hộ cá thể theo 2 file chốt Đợt 2 & chỉnh hộ Hồ Thị Doan (HP05-HO-01: 8.427.000đ -> 1.960.000đ, 01 dê đực) "
            f"& chuẩn hóa tên thôn (bỏ chữ Tổ dân cư). "
            f"Trước: LM={fmt_vnd(before_lm)}đ, Plans MCNV={fmt_vnd(before_pp_mcnv)}đ / ĐƯ={fmt_vnd(before_pp_cp)}đ. "
            f"Sau: LM=SP=Plans MCNV={fmt_vnd(after_pp_mcnv)}đ / ĐƯ={fmt_vnd(after_pp_cp)}đ / Tổng={fmt_vnd(after_pp_tot)}đ."
        )
        cur.execute(
            "INSERT INTO audit_logs (user_id, action, target_table, target_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            (admin_id, "bulk_sync_45_ho", "household_production_plans", None, detail, datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")),
        )

        conn.commit()
        print("SUCCESS:", detail)
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--db", required=True, help="Path to mcnv_propoor.db")
    ap.add_argument("--app-dir", default="/Users/locvutrunggmail.com/Webapp/SinhKe_MCNV/mcnv_propoor_app")
    args = ap.parse_args()
    sync_db(args.db, args.app_dir)

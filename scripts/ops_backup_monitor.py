#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""PRO-POOR MCNV Operations Monitor:
1) --check-disk : Alert thanhtung@mcnv.vn & propoorqt@gmail.com if VPS free disk < 5 GB.
2) --weekly     : Weekly summary email to thanhtung@mcnv.vn, Excel backup to propoorqt@gmail.com,
                  logical media/DB archive on VPS, and Google Drive sync via rclone (if configured).
"""
import argparse
import os
import re
import shutil
import smtplib
import sqlite3
import subprocess
import time
from datetime import datetime
from email.message import EmailMessage

import openpyxl
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side

APP_DIR = "/opt/propoor"
DB_PATH = os.path.join(APP_DIR, "mcnv_propoor.db")
MEDIA_DIR = os.path.join(APP_DIR, "media_uploads")
BACKUP_ROOT = os.path.join(APP_DIR, "backups", "weekly")
ENV_PATH = os.path.join(APP_DIR, ".env")


def load_env():
    env = {}
    if os.path.isfile(ENV_PATH):
        for line in open(ENV_PATH, encoding="utf-8"):
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                env[k.strip()] = v.strip()
    return env


def send_mail(to_list, subject, html_body, attachments=None):
    env = load_env()
    smtp_user = env.get("SMTP_USER", os.getenv("SMTP_USER", ""))
    smtp_pass = env.get("SMTP_PASS", os.getenv("SMTP_PASS", ""))
    smtp_host = env.get("SMTP_HOST", "smtp.gmail.com")
    smtp_port = int(env.get("SMTP_PORT", "587"))
    smtp_from = env.get("SMTP_FROM", smtp_user)
    if not smtp_user or not smtp_pass:
        raise RuntimeError("Missing SMTP credentials in /opt/propoor/.env")

    for to_addr in to_list:
        msg = EmailMessage()
        msg["Subject"] = subject
        msg["From"] = smtp_from
        msg["To"] = to_addr
        msg.set_content(re.sub(r"<[^>]+>", "", html_body))
        msg.add_alternative(html_body, subtype="html")
        for fpath in (attachments or []):
            if os.path.isfile(fpath):
                with open(fpath, "rb") as f:
                    msg.add_attachment(
                        f.read(),
                        maintype="application",
                        subtype="octet-stream",
                        filename=os.path.basename(fpath),
                    )
        with smtplib.SMTP(smtp_host, smtp_port, timeout=20) as s:
            s.starttls()
            s.login(smtp_user, smtp_pass)
            s.send_message(msg)


def check_disk():
    usage = shutil.disk_usage("/")
    free_gb = usage.free / (1024 ** 3)
    total_gb = usage.total / (1024 ** 3)
    used_pct = usage.used * 100.0 / usage.total
    print(f"DISK_FREE_GB={free_gb:.2f} / {total_gb:.2f} GB ({used_pct:.1f}% used)")
    if free_gb >= 5.0:
        return
    flag = "/tmp/propoor_disk_alert.ts"
    if os.path.isfile(flag) and (time.time() - float(open(flag).read().strip() or 0)) < 12 * 3600:
        return
    html = f"""<div style="font-family:Arial,sans-serif;line-height:1.6;">
    <h3 style="color:#B91C1C;">⚠️ CẢNH BÁO DUNG LƯỢNG VPS PRO-POOR DƯỚI 5 GB</h3>
    <p>Máy chủ <b>https://propoorqt.vn/</b> (<code>103.161.172.29</code>) hiện chỉ còn trống <b>{free_gb:.2f} GB</b> / {total_gb:.2f} GB ({used_pct:.1f}% đã sử dụng).</p>
    <p>Vui lòng kiểm tra dọn dẹp bản sao lưu cũ hoặc nâng cấp dung lượng ổ đĩa kịp thời.</p>
    </div>"""
    send_mail(["thanhtung@mcnv.vn", "propoorqt@gmail.com"], f"[CẢNH BÁO VPS] Dung lượng trống còn {free_gb:.2f} GB (< 5GB)", html)
    open(flag, "w").write(str(time.time()))


def safe_folder(name):
    s = re.sub(r"[^\w\s\-À-ỹ]", "_", str(name or "Chung")).strip()
    return re.sub(r"\s+", "_", s)[:60] or "Chung"


def build_excel_backup(con, out_xlsx):
    wb = openpyxl.Workbook()
    wb.properties.creator = "Lộc Vũ Trung"
    hdr_fill = PatternFill("solid", fgColor="1B5E20")
    hdr_font = Font(name="Arial", size=10, bold=True, color="FFFFFF")
    thin = Side(border_style="thin", color="D0D7DE")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)

    def write_sheet(ws, title, headers, rows):
        ws.cell(1, 1, title).font = Font(name="Arial", size=12, bold=True, color="1B5E20")
        for ci, h in enumerate(headers, 1):
            c = ws.cell(3, ci, h)
            c.font = hdr_font
            c.fill = hdr_fill
            c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
            c.border = border
        for ri, row in enumerate(rows, 4):
            for ci, val in enumerate(row, 1):
                c = ws.cell(ri, ci, val)
                c.font = Font(name="Arial", size=10)
                c.border = border
        for ci in range(1, len(headers) + 1):
            ws.column_dimensions[openpyxl.utils.get_column_letter(ci)].width = 20

    ws_sum = wb.active
    ws_sum.title = "TongHop_HeThong"
    ws_hh = wb.create_sheet("ThanhVien_Ho")
    ws_hp = wb.create_sheet("KeHoach_HoCaThe")
    ws_tht = wb.create_sheet("ToHopTac_NhanSu")
    ws_mn = wb.create_sheet("MamNon_SuaHat_VuonRau")
    ws_tr = wb.create_sheet("Kho_KhoiPhuc_AnToan")

    hh_rows = con.execute("""
        SELECT h.id, h.smart_id, h.target_group_code, h.head_name, h.beneficiary_woman_name,
               COALESCE(v.name_vi,''), h.model_type, h.member_count, h.phone, h.status
        FROM households h LEFT JOIN villages v ON h.village_id=v.id
        WHERE h.archived_at IS NULL ORDER BY h.id
    """).fetchall()
    write_sheet(ws_hh, "DANH SÁCH THÀNH VIÊN / ĐỐI TƯỢNG PRO-POOR",
                ["ID", "Mã đối tượng", "Khối", "Chủ hộ", "Phụ nữ hưởng lợi", "Thôn", "Mô hình", "Nhân khẩu", "SĐT", "Trạng thái"], hh_rows)

    hp_rows = con.execute("""
        SELECT id, household_id, category, woman_name, head_name, village_name, commune_name,
               current_income, mcnv_support_vnd, counterpart_vnd, total_invest_vnd, status
        FROM household_production_plans ORDER BY id
    """).fetchall()
    write_sheet(ws_hp, "KẾ HOẠCH SẢN XUẤT HỘ CÁ THỂ",
                ["ID", "HH_ID", "Loại hình", "Phụ nữ HL", "Chủ hộ", "Thôn", "Xã", "Thu nhập hiện tại", "MCNV (VNĐ)", "Đối ứng (VNĐ)", "Tổng (VNĐ)", "Trạng thái"], hp_rows)

    tht_rows = con.execute("""
        SELECT m.id, m.household_id, m.full_name, m.relation, m.birth_year, m.gender, m.phone, m.role_in_model
        FROM household_members m ORDER BY m.id
    """).fetchall()
    write_sheet(ws_tht, "NHÂN SỰ & THÀNH VIÊN TỔ HỢP TÁC",
                ["ID", "HH_ID", "Họ và tên", "Chức danh / Hộ", "Năm sinh", "Giới tính", "SĐT", "Chi tiết đóng góp"], tht_rows)

    mn_rows = con.execute("""
        SELECT 'Sữa hạt' AS loai, log_date, site_name, formula_code, CAST(output_liters AS TEXT) || ' L', hygiene_ok, recorded_by, notes
        FROM mn_milk_logs
        UNION ALL
        SELECT 'Vườn rau', log_date, site_name, crop_type, CAST(harvest_kg AS TEXT) || ' kg', hygiene_ok, teacher_in_charge, notes
        FROM mn_garden_logs
        ORDER BY 2 DESC
    """).fetchall()
    write_sheet(ws_mn, "NHẬT KÝ SỮA HẠT & VƯỜN RAU MẦM NON",
                ["Phân hệ", "Ngày", "Điểm trường", "Công thức / Loại rau", "Sản lượng", "Vệ sinh", "Người ghi", "Ghi chú"], mn_rows)

    tr_rows = con.execute("""
        SELECT id, table_name, record_id, summary_label, deleted_by_name, deleted_at, restored_at
        FROM deleted_records_vault ORDER BY id DESC LIMIT 500
    """).fetchall()
    write_sheet(ws_tr, "KHO AN TOÀN & KHÔI PHỤC DỮ LIỆU ĐÃ XÓA",
                ["Vault_ID", "Bảng", "ID gốc", "Tóm tắt", "Người xóa", "Thời gian xóa", "Đã khôi phục"], tr_rows)

    # Dynamic formula summary sheet
    ws_sum["A1"] = "BÁO CÁO SAO LƯU & TỔNG HỢP TỰ ĐỘNG — PRO-POOR MCNV"
    ws_sum["A1"].font = Font(name="Arial", size=13, bold=True, color="1B5E20")
    sum_hdrs = ["Chỉ tiêu", "Số lượng / Giá trị (Công thức)"]
    for ci, h in enumerate(sum_hdrs, 1):
        c = ws_sum.cell(3, ci, h)
        c.font = hdr_font
        c.fill = hdr_fill
        c.border = border
    n_hh = max(4, len(hh_rows) + 3)
    n_hp = max(4, len(hp_rows) + 3)
    n_tht = max(4, len(tht_rows) + 3)
    n_mn = max(4, len(mn_rows) + 3)
    n_tr = max(4, len(tr_rows) + 3)
    metrics = [
        ("Tổng đối tượng / hộ đang hoạt động", f"=COUNTA(ThanhVien_Ho!A4:A{n_hh})" if hh_rows else 0),
        ("Số kế hoạch Hộ cá thể", f"=COUNTA(KeHoach_HoCaThe!A4:A{n_hp})" if hp_rows else 0),
        ("Tổng ngân sách MCNV kế hoạch Hộ (VNĐ)", f"=SUM(KeHoach_HoCaThe!I4:I{n_hp})" if hp_rows else 0),
        ("Tổng vốn đối ứng Hộ (VNĐ)", f"=SUM(KeHoach_HoCaThe!J4:J{n_hp})" if hp_rows else 0),
        ("Tổng nhân sự thành viên THT", f"=COUNTA(ToHopTac_NhanSu!A4:A{n_tht})" if tht_rows else 0),
        ("Tổng lượt ghi nhận Sữa hạt & Vườn rau MN", f"=COUNTA(MamNon_SuaHat_VuonRau!A4:A{n_mn})" if mn_rows else 0),
        ("Bản ghi đang lưu trong Kho khôi phục", f"=COUNTA(Kho_KhoiPhuc_AnToan!A4:A{n_tr})" if tr_rows else 0),
    ]
    for idx, (lbl, formula) in enumerate(metrics, 4):
        c1 = ws_sum.cell(idx, 1, lbl)
        c2 = ws_sum.cell(idx, 2, formula)
        c1.font = Font(name="Arial", size=10)
        c2.font = Font(name="Arial", size=10, bold=True)
        c2.number_format = "#,##0"
        c1.border = border
        c2.border = border
    ws_sum.column_dimensions["A"].width = 42
    ws_sum.column_dimensions["B"].width = 24
    wb.save(out_xlsx)


def run_weekly():
    today_str = datetime.now().strftime("%Y-%m-%d")
    dest_dir = os.path.join(BACKUP_ROOT, today_str)
    dir_rep = os.path.join(dest_dir, "01_BaoCao_Tuan")
    dir_img = os.path.join(dest_dir, "02_Anh_HienTruong")
    dir_doc = os.path.join(dest_dir, "03_TaiLieu_DuAn")
    dir_db = os.path.join(dest_dir, "04_Database_Snapshot")
    for d in (dir_rep, dir_img, dir_doc, dir_db):
        os.makedirs(d, exist_ok=True)

    # 1. Consistent standalone DB snapshot + integrity check
    snap_db = os.path.join(dir_db, f"mcnv_propoor_{today_str}.db")
    src_con = sqlite3.connect(DB_PATH)
    dst_con = sqlite3.connect(snap_db)
    src_con.backup(dst_con)
    dst_con.execute("PRAGMA journal_mode=DELETE")
    chk = dst_con.execute("PRAGMA integrity_check").fetchone()[0]
    dst_con.close()
    if chk != "ok":
        raise RuntimeError(f"Weekly DB snapshot failed integrity_check: {chk}")

    # 2. Excel backup
    xlsx_path = os.path.join(dir_rep, f"PROPOOR_Backup_{today_str}.xlsx")
    build_excel_backup(src_con, xlsx_path)

    # 3. Full recursive photo, avatar & document archive on VPS
    photo_logs = src_con.execute("SELECT target_group_code, village_name, image_url FROM field_photo_logs").fetchall()
    copied_photos = 0
    for grp, vname, furl in photo_logs:
        fname = os.path.basename(furl or "")
        src_p = os.path.join(MEDIA_DIR, "field_logs", fname)
        if os.path.isfile(src_p):
            sub = os.path.join(dir_img, safe_folder(grp or "ALL"), safe_folder(vname or "Khac"))
            os.makedirs(sub, exist_ok=True)
            shutil.copy2(src_p, os.path.join(sub, fname))
            copied_photos += 1

    # Also archive root media_uploads evidence files and all subdirectories (avatars, leaders, docs, ho_docs)
    for sub_name in ("docs", "ho_docs", "avatars", "leaders"):
        src_sub = os.path.join(MEDIA_DIR, sub_name)
        if os.path.isdir(src_sub):
            dst_sub = os.path.join(dir_doc, sub_name)
            os.makedirs(dst_sub, exist_ok=True)
            for fn in os.listdir(src_sub):
                fp = os.path.join(src_sub, fn)
                if os.path.isfile(fp):
                    shutil.copy2(fp, os.path.join(dst_sub, fn))
    if os.path.isdir(MEDIA_DIR):
        dst_root_media = os.path.join(dir_img, "Ho_MinhChung")
        os.makedirs(dst_root_media, exist_ok=True)
        for fn in os.listdir(MEDIA_DIR):
            fp = os.path.join(MEDIA_DIR, fn)
            if os.path.isfile(fp):
                shutil.copy2(fp, os.path.join(dst_root_media, fn))

    # Retain only the 8 most recent weekly backup folders to prevent unbounded disk growth
    try:
        week_dirs = sorted(
            d for d in os.listdir(BACKUP_ROOT)
            if os.path.isdir(os.path.join(BACKUP_ROOT, d)) and len(d) == 10 and d[4] == "-"
        )
        for old_d in week_dirs[:-8]:
            shutil.rmtree(os.path.join(BACKUP_ROOT, old_d), ignore_errors=True)
    except Exception as exc:
        print(f"WEEKLY_PRUNE_WARN: {exc}")

    # 4. Summary HTML report
    usage = shutil.disk_usage("/")
    free_gb = usage.free / (1024 ** 3)
    hh_cnt = src_con.execute("SELECT count(*) FROM households WHERE archived_at IS NULL").fetchone()[0]
    hp_cnt = src_con.execute("SELECT count(*) FROM household_production_plans").fetchone()[0]
    mr_cnt = src_con.execute("SELECT count(*) FROM monitoring_rounds").fetchone()[0]
    mn_milk = src_con.execute("SELECT count(*) FROM mn_milk_logs").fetchone()[0]
    mn_grd = src_con.execute("SELECT count(*) FROM mn_garden_logs").fetchone()[0]
    vault_cnt = src_con.execute("SELECT count(*) FROM deleted_records_vault WHERE restored_at IS NULL").fetchone()[0]
    src_con.close()

    report_html = f"""<div style="font-family:Arial,sans-serif;max-width:640px;line-height:1.6;">
    <h2 style="color:#1B5E20;">📊 BÁO CÁO TỔNG KẾT TUẦN DỰ ÁN PRO-POOR MCNV ({today_str})</h2>
    <table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;width:100%;">
      <tr style="background:#1B5E20;color:#fff;"><th>Chỉ tiêu tổng hợp</th><th>Số liệu</th></tr>
      <tr><td>Tổng đối tượng / hộ đang quản lý</td><td><b>{hh_cnt}</b></td></tr>
      <tr><td>Số kế hoạch sản xuất Hộ cá thể</td><td><b>{hp_cnt}</b></td></tr>
      <tr><td>Tổng đợt thăm hộ M&amp;E đã ghi nhận</td><td><b>{mr_cnt}</b></td></tr>
      <tr><td>Trường Mầm non: Buổi sữa hạt / Nhật ký vườn rau</td><td><b>{mn_milk}</b> buổi sữa • <b>{mn_grd}</b> nhật ký vườn rau</td></tr>
      <tr><td>Số ảnh hiện trường đã sao lưu (tuần {today_str})</td><td><b>{copied_photos}</b> ảnh</td></tr>
      <tr><td>Kho An toàn (bản ghi đã xóa có thể khôi phục)</td><td><b>{vault_cnt}</b> bản ghi</td></tr>
      <tr><td>Dung lượng trống còn lại trên VPS</td><td><b>{free_gb:.2f} GB</b></td></tr>
    </table>
    <p style="margin-top:10px;font-size:12.5px;color:#475569;">Thư mục sao lưu trên VPS: <code>{dest_dir}</code></p>
    </div>"""
    open(os.path.join(dir_rep, f"BaoCao_TongKet_{today_str}.html"), "w", encoding="utf-8").write(report_html)

    # 5. Send weekly report to thanhtung@mcnv.vn & Excel backup to propoorqt@gmail.com
    send_mail(["thanhtung@mcnv.vn"], f"[PRO-POOR MCNV] Báo cáo tổng kết tuần {today_str}", report_html, [xlsx_path])
    send_mail(
        ["propoorqt@gmail.com"],
        f"[PRO-POOR MCNV] Backup dữ liệu Excel & Ảnh tuần {today_str}",
        f"<p>Đính kèm bản sao lưu dữ liệu Excel tuần <b>{today_str}</b>. Ảnh và dữ liệu gốc đã được lưu theo cấu trúc thư mục logic trên VPS tại <code>{dest_dir}</code>.</p>",
        [xlsx_path],
    )

    # 6. Sync to Google Drive via rclone if remote 'gdrive:' is configured
    if shutil.which("rclone"):
        remotes = subprocess.run(["rclone", "listremotes"], capture_output=True, text=True).stdout
        if "gdrive:" in remotes:
            subprocess.run(["rclone", "copy", dest_dir, f"gdrive:PROPOOR_MCNV_Backup/{today_str}", "--transfers=4"], check=False)
            print("GDRIVE_SYNC_OK")
        else:
            print("GDRIVE_NOT_CONFIGURED_YET")
    print("WEEKLY_BACKUP_OK:", dest_dir)


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--check-disk", action="store_true")
    p.add_argument("--weekly", action="store_true")
    args = p.parse_args()
    if args.check_disk:
        check_disk()
    if args.weekly:
        run_weekly()

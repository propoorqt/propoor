@echo off
rem MCNV PRO-POOR M&E - start the application on this computer only.
rem To let other devices connect, change the passwords first, then use --host 0.0.0.0
rem behind an HTTPS reverse proxy (see README.md). Keep a single process: do not add --workers.
rem Recommended: keep backups on another drive, e.g.  set MCNV_BACKUP_DIR=E:\MCNV_Backups
cd /d "%~dp0"
echo Open http://localhost:8000/login in the browser. Close this window to stop the app.
python -m uvicorn main:app --host 127.0.0.1 --port 8000
pause

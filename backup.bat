@echo off
chcp 65001 >nul
setlocal
set "NOTE=%~1"
if "%NOTE%"=="" (
    set /p NOTE="Nhap ghi chu backup (de trong de tu dong theo ngay gio): "
)
if "%NOTE%"=="" (
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\backup_to_github.ps1"
) else (
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\backup_to_github.ps1" -Message "%NOTE%"
)
echo.
pause

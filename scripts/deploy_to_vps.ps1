<#
.SYNOPSIS
    Deploy Pro Poor app: Local -> GitHub (propoorqt/propoor) -> VPS (propoor.lvtcenter.it.com)
#>
param(
    [string]$Message = ""
)

$ErrorActionPreference = "Stop"
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$AppDir = Join-Path $RepoRoot "mcnv_propoor_app"
$VpsHost = "root@36.50.26.99"
$VpsDir = "/opt/propoor"

Write-Host "=== STEP 1: Backup & Push to GitHub (propoorqt/propoor) ===" -ForegroundColor Cyan
if ([string]::IsNullOrWhiteSpace($Message)) {
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot "backup_to_github.ps1")
} else {
    & powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot "backup_to_github.ps1") -Message $Message
}
if ($LASTEXITCODE -ne 0) { throw "GitHub push failed." }

Write-Host "=== STEP 2: Snapshot live DB on VPS ===" -ForegroundColor Cyan
$ts = Get-Date -Format "yyyyMMdd_HHmmss"
ssh -o StrictHostKeyChecking=no $VpsHost "mkdir -p $VpsDir/backups && cp -f $VpsDir/mcnv_propoor.db $VpsDir/backups/pre_deploy_$ts.db"
if ($LASTEXITCODE -ne 0) { throw "VPS DB backup failed." }

Write-Host "=== STEP 3: Package & Upload App Code (excluding live data) ===" -ForegroundColor Cyan
$tarPath = Join-Path $env:TEMP "propoor_deploy_$ts.tar.gz"
Push-Location $AppDir
try {
    tar --exclude="__pycache__" --exclude="*.pyc" --exclude="*.db" --exclude="*.db.*" --exclude="media_uploads" --exclude="backups" --exclude="private_data" --exclude=".venv" -czf $tarPath .
}
finally {
    Pop-Location
}

scp -o StrictHostKeyChecking=no $tarPath "${VpsHost}:/tmp/propoor_deploy.tar.gz"
Remove-Item $tarPath -Force -ErrorAction SilentlyContinue

Write-Host "=== STEP 4: Extract, Install Deps & Restart propoor.service ===" -ForegroundColor Cyan
ssh -o StrictHostKeyChecking=no $VpsHost "tar -xzf /tmp/propoor_deploy.tar.gz -C $VpsDir && rm -f /tmp/propoor_deploy.tar.gz && $VpsDir/.venv/bin/pip install -q -r $VpsDir/requirements.txt && systemctl restart propoor.service && sleep 2 && systemctl is-active propoor.service"
if ($LASTEXITCODE -ne 0) { throw "VPS deploy/restart failed." }

Write-Host "=== STEP 5: Verify https://propoor.lvtcenter.it.com/ ===" -ForegroundColor Green
$resp = Invoke-WebRequest -Uri "https://propoor.lvtcenter.it.com/api/health" -UseBasicParsing -TimeoutSec 15
Write-Host "Health check HTTP $($resp.StatusCode): $($resp.Content)" -ForegroundColor Green

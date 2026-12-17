#!/usr/bin/env bash
# Deploy Pro Poor app from macOS/Linux: Local -> GitHub (propoorqt/propoor) -> VPS (propoorqt.vn)
set -euo pipefail

MSG="${1:-}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
APP_DIR="$REPO_ROOT/mcnv_propoor_app"
VPS_HOST="root@103.161.172.29"
VPS_DIR="/opt/propoor"

cd "$REPO_ROOT"

echo "=== STEP 1: Backup & Push to GitHub (propoorqt/propoor) ==="
BRANCH="$(git rev-parse --abbrev-ref HEAD)"
if [[ -z "$BRANCH" || "$BRANCH" == "HEAD" ]]; then
  echo "ERROR: Detached HEAD state; cannot determine branch to push." >&2
  exit 1
fi

git add -A
if [[ -n "$(git status --porcelain)" ]]; then
  if [[ -z "$MSG" ]]; then
    MSG="backup: auto-save $(date '+%Y-%m-%d %H:%M')"
  fi
  git commit -m "$MSG"
fi
git push -u origin "$BRANCH"

echo "=== STEP 2: Online verified snapshot of live DB on VPS ==="
TS="$(date '+%Y%m%d_%H%M%S')"
ssh -o StrictHostKeyChecking=no -o ConnectTimeout=15 "$VPS_HOST" \
  "mkdir -p $VPS_DIR/backups && python3 -c \"import sqlite3; s=sqlite3.connect('$VPS_DIR/mcnv_propoor.db'); d=sqlite3.connect('$VPS_DIR/backups/pre_deploy_${TS}.db'); s.backup(d); assert d.execute('PRAGMA integrity_check').fetchone()[0]=='ok'; d.close(); s.close(); print('PRE_DEPLOY_BACKUP_OK')\""

echo "=== STEP 3: Package & Upload App Code (excluding live data) ==="
TAR_PATH="/tmp/propoor_deploy_${TS}.tar.gz"
trap 'rm -f "$TAR_PATH"' EXIT

# COPYFILE_DISABLE=1 prevents macOS tar from bundling ._* AppleDouble files
COPYFILE_DISABLE=1 tar \
  --exclude="__pycache__" \
  --exclude="*.pyc" \
  --exclude="*.db" \
  --exclude="*.db.*" \
  --exclude="*.db-wal" \
  --exclude="*.db-shm" \
  --exclude="media_uploads" \
  --exclude="backups" \
  --exclude="private_data" \
  --exclude=".venv" \
  -C "$APP_DIR" -czf "$TAR_PATH" .

scp -o StrictHostKeyChecking=no "$TAR_PATH" "${VPS_HOST}:/tmp/propoor_deploy.tar.gz"

echo "=== STEP 4: Extract, Install Deps & Restart propoor.service ==="
ssh -o StrictHostKeyChecking=no -o ConnectTimeout=15 "$VPS_HOST" \
  "tar -xzf /tmp/propoor_deploy.tar.gz -C $VPS_DIR && rm -f /tmp/propoor_deploy.tar.gz && $VPS_DIR/.venv/bin/pip install -q -r $VPS_DIR/requirements.txt && systemctl restart propoor.service && sleep 6 && systemctl is-active propoor.service"

echo "=== STEP 5: Verify https://propoorqt.vn/ ==="
HTTP_CODE="$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 https://propoorqt.vn/)"
echo "Health check HTTP $HTTP_CODE"
[[ "$HTTP_CODE" == "200" ]]

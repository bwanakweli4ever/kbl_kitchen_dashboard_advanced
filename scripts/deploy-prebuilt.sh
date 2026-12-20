#!/usr/bin/env bash
# Deploy the kitchen dashboard WITHOUT building on the server.
#
# The server has 1 CPU and 2 GB of memory; `next build` there takes 10+ minutes at full CPU,
# pushes it into swap and slows the shop website and the backend. This script builds on this
# machine instead and uploads only the finished .next folder. On the server it just swaps the
# folder and restarts the app (a few seconds). The previous build is kept as .next-prev.
#
# Usage:   scripts/deploy-prebuilt.sh            (deploys the current branch, which must be pushed)
# Rollback on the server:
#   cd /var/www/kbl_kitchen_dashboard_advanced && rm -rf .next && mv .next-prev .next && pm2 restart kblbites_kitchen
set -euo pipefail

KEY="${KBL_SSH_KEY:-$HOME/Desktop/CodeHub/aws_key.pem}"
SERVER="${KBL_SERVER:-ubuntu@54.91.206.99}"
APP_DIR="/var/www/kbl_kitchen_dashboard_advanced"
PM2_NAME="kblbites_kitchen"

on_server() { ssh -i "$KEY" -o BatchMode=yes -o ConnectTimeout=15 "$SERVER" "$@"; }

cd "$(dirname "$0")/.."
BRANCH="$(git branch --show-current)"
COMMIT="$(git rev-parse --short HEAD)"
[ -z "$(git status --porcelain -- app components hooks lib public next.config.* package.json)" ] \
  || { echo "Commit your changes first."; exit 1; }

# 1. Build with the exact Next.js version the server runs, so the output matches its runtime.
SERVER_NEXT="$(on_server "cd $APP_DIR && node -p \"require('next/package.json').version\"")"
LOCAL_NEXT="$(node -p "require('next/package.json').version")"
if [ "$SERVER_NEXT" != "$LOCAL_NEXT" ]; then
  echo "Installing next@$SERVER_NEXT locally to match the server (not saved to package.json)…"
  npm install --no-save --no-audit --no-fund "next@$SERVER_NEXT" >/dev/null
fi

# 2. Public build settings (NEXT_PUBLIC_*) come from the server's .env.local; they are baked into
#    the browser code. Only those lines are read, and nothing is written to disk here.
PUBLIC_ENV="$(on_server "grep -E '^NEXT_PUBLIC_[A-Z0-9_]+=' $APP_DIR/.env.local || true")"
echo "Building $BRANCH @ $COMMIT locally…"
rm -rf .next
env $PUBLIC_ENV NODE_ENV=production ./node_modules/.bin/next build

# 3. Upload the build (without the local build cache).
TARBALL="$(mktemp -t kitchen-next).tgz"
COPYFILE_DISABLE=1 tar --no-xattrs --exclude='.next/cache' -czf "$TARBALL" .next
echo "Uploading $(du -h "$TARBALL" | cut -f1)…"
scp -q -i "$KEY" "$TARBALL" "$SERVER:/tmp/kitchen-next.tgz"
rm -f "$TARBALL"

# 4. Swap folders and restart. Source files are moved to the same commit so the server stays readable.
on_server "set -e
cd $APP_DIR
git fetch -q origin '$BRANCH'
git checkout -q -B '$BRANCH' 'origin/$BRANCH'
rm -rf .next-new && mkdir .next-new && tar -xzf /tmp/kitchen-next.tgz -C .next-new --strip-components=1
rm -f /tmp/kitchen-next.tgz
[ -d .next/cache ] && mv .next/cache .next-new/cache || true
rm -rf .next-prev && mv .next .next-prev && mv .next-new .next
pm2 restart $PM2_NAME --update-env >/dev/null
echo \"Deployed \$(git log --oneline -1)\""

sleep 4
curl -s -o /dev/null -w "kitchen.kblbites.com -> HTTP %{http_code}\n" -m 20 https://kitchen.kblbites.com/

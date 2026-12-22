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

# kitchen.kblbites.com moved to this server on 21 Dec 2026. The old AWS server (54.91.206.99) still
# runs a copy, but deploying there does not change the live site.
SERVER="${KBL_SERVER:-root@109.123.253.219}"
SSH_OPTS=(-o BatchMode=yes -o ConnectTimeout=15)
# Without KBL_SSH_KEY your normal SSH keys are used.
[ -z "${KBL_SSH_KEY:-}" ] || SSH_OPTS+=(-i "$KBL_SSH_KEY")
APP_DIR="/var/www/kbl_kitchen_dashboard_advanced"
PM2_NAME="kblbites_kitchen"

# Everything runs as the app's own user (ubuntu), so its files and its PM2 keep the right owner.
on_server() { printf '%s' "$1" | ssh "${SSH_OPTS[@]}" "$SERVER" 'sudo -u ubuntu -H bash -lc "$(cat)"'; }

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
ssh "${SSH_OPTS[@]}" "$SERVER" "sudo -u ubuntu tee /tmp/kitchen-next.tgz >/dev/null" < "$TARBALL"
rm -f "$TARBALL"

# 4. Swap folders and restart. Source files are moved to the same commit so the server stays readable.
on_server "set -e
cd $APP_DIR
# Only keeps the source files readable; the uploaded build is what runs.
(git fetch -q origin '$BRANCH' && git checkout -q -B '$BRANCH' 'origin/$BRANCH') || echo 'Note: source files on the server were not updated.'
rm -rf .next-new && mkdir .next-new && tar -xzf /tmp/kitchen-next.tgz -C .next-new --strip-components=1
rm -f /tmp/kitchen-next.tgz
[ -d .next/cache ] && mv .next/cache .next-new/cache || true
rm -rf .next-prev && mv .next .next-prev && mv .next-new .next
pm2 restart $PM2_NAME --update-env >/dev/null
echo 'Deployed $BRANCH @ $COMMIT'"

sleep 4
# Make sure the public site really serves this build (a wrong server would look fine otherwise).
CHUNK="$(ls .next/static/chunks/app/page-*.js | head -1 | xargs basename)"
if curl -s -m 20 https://kitchen.kblbites.com/ | grep -q "$CHUNK"; then
  echo "Live: https://kitchen.kblbites.com serves this build."
else
  echo "WARNING: https://kitchen.kblbites.com does not serve this build ($CHUNK)."; exit 1
fi

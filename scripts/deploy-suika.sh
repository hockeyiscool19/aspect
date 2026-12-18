#!/bin/bash
# Builds the viewer for /aspect/ and deploys it to https://suikasoftware.com/aspect/.
#
#   npm run deploy:suika            # from a clean checkout of main
#   ALLOW_ANY=1 npm run deploy:suika   # from another branch, or with uncommitted changes
#
# suikasoftware.com is Caddy on the fde-lite exe.dev VM, serving /home/exedev/app/dist; any folder with an
# index.html is its own page, so no Caddy change is needed. Needs ssh access to fde-lite.exe.xyz.
# Uploads to a staging folder, then swaps it in, keeping the previous version as aspect.prev.
# To roll back: ssh fde-lite.exe.xyz 'cd /home/exedev/app/dist && mv aspect aspect.bad && mv aspect.prev aspect'
set -euo pipefail
cd "$(dirname "$0")/.."

HOST=fde-lite.exe.xyz
D=/home/exedev/app/dist
URL=https://suikasoftware.com/aspect/

BRANCH=$(git rev-parse --abbrev-ref HEAD)
DIRTY=$(git status --porcelain)
if [ -z "${ALLOW_ANY:-}" ]; then
  [ "$BRANCH" = main ] || { echo "On $BRANCH, not main. Set ALLOW_ANY=1 to deploy it anyway."; exit 1; }
  [ -z "$DIRTY" ] || { echo "Uncommitted changes. Commit them or set ALLOW_ANY=1."; exit 1; }
fi
REV=$(git rev-parse --short HEAD)
[ -z "$DIRTY" ] || REV="$REV+dirty"

echo "Building $REV ($BRANCH) for /aspect/"
npm run build -- --base /aspect/
[ -f dist/index.html ] || { echo "Build wrote no dist/index.html"; exit 1; }

echo "Uploading to $HOST"
ssh "$HOST" "rm -rf $D/.aspect.new && mkdir -p $D/.aspect.new"
scp -qr dist/. "$HOST:$D/.aspect.new/"
ssh "$HOST" "cd $D && rm -rf aspect.prev && { [ -d aspect ] && mv aspect aspect.prev || true; } && mv .aspect.new aspect && chmod -R a+rX aspect"

# The site falls back to its home page for missing files, so check the bundle is JavaScript, not just 200.
JS=$(ls dist/assets/*.js | head -1)
JS=${JS#dist/}
FAIL=0
for p in "" "$JS" fixture/vault/ fixture/vault-before/; do
  CODE=$(curl -s -o /dev/null -w '%{http_code}' "$URL$p")
  printf '%s /aspect/%s\n' "$CODE" "$p"
  [ "$CODE" = 200 ] || FAIL=1
done
TYPE=$(curl -s -o /dev/null -w '%{content_type}' "$URL$JS")
case "$TYPE" in *javascript*) ;; *) echo "Bundle served as $TYPE"; FAIL=1 ;; esac
[ "$FAIL" = 0 ] || { echo "Deploy check failed. Roll back with the command at the top of this script."; exit 1; }
echo "Deployed $REV to $URL"

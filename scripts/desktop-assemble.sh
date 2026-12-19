#!/usr/bin/env bash
# Assembles what the desktop app ships into desktop/resources/ (see desktop/electron-builder.config.mjs):
#   dsh/      @deepseek-ai/dsh at the pinned version, installed from npm (the DSH host)
#   plugin/   the Agentry API (packed from AGENTRY_API_REF) plus the two chat packages it needs beside it
#   web/      the Next.js standalone server of this repo (AGENTRY_WEB_REF) with server.mjs
# Nothing here reads or copies a .env file, and the DSH root the app uses at run time is an empty directory.
# API and web are built from git refs with `git archive`, so a checkout's own lib/ and .next stay untouched.
#
# Environment (all optional):
#   AGENTRY_API_REPO / AGENTRY_WEB_REPO   source checkouts (defaults ~/code/dsh-agents-api and this repo)
#   AGENTRY_API_REF   default feat/local-edition-stage1 (until that branch is merged; then develop)
#   AGENTRY_WEB_REF   default develop
#   DSH_ROOT          DSH checkout the API build links its types from (default ~/code/dsh-pinned); build time only
#   DSH_VERSION       default 0.3.0-rc.4 (the DSH pin; Electron must stay in DSH's fingerprint table, see desktop/runtime-check.mjs)
#   CHAT_VERSION      default 4.45.0 (peers `chat` and `@chat-adapter/telegram`)
#   AGENTRY_DESKTOP_BUILD   build cache (default /tmp/agentry-desktop-build)
set -eo pipefail
export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH
WEB_REPO=${AGENTRY_WEB_REPO:-$(cd "$(dirname "$0")/.." && pwd)}
API_REPO=${AGENTRY_API_REPO:-$HOME/code/dsh-agents-api}
API_REF=${AGENTRY_API_REF:-feat/local-edition-stage1}
WEB_REF=${AGENTRY_WEB_REF:-develop}
DSH_VERSION=${DSH_VERSION:-0.3.0-rc.4}
CHAT_VERSION=${CHAT_VERSION:-4.45.0}
export DSH_ROOT=${DSH_ROOT:-$HOME/code/dsh-pinned} # the API build links DSH's types; only the build uses it
BUILD=${AGENTRY_DESKTOP_BUILD:-/tmp/agentry-desktop-build}
OUT=$WEB_REPO/desktop/resources
mkdir -p "$BUILD"

build_cached() { # name repo ref install-and-build-cmd
  local name=$1 repo=$2 ref=$3 cmd=$4 head dir=$BUILD/$1
  head=$ref:$(git -C "$repo" rev-parse "$ref")
  if [ "${AGENTRY_DESKTOP_REBUILD:-}" = 1 ] || [ "$(cat "$dir/.built-from" 2>/dev/null)" != "$head" ]; then
    echo "Building $name from $head ..."
    rm -rf "$dir"; mkdir -p "$dir"
    git -C "$repo" archive "$ref" | tar -x -C "$dir"
    (cd "$dir" && eval "$cmd")
    echo "$head" > "$dir/.built-from"
  fi
}
[ -e "$BUILD/agentry-sandbox" ] || ln -s "$HOME/code/agentry-sandbox" "$BUILD/agentry-sandbox" # the API's client link
build_cached api "$API_REPO" "$API_REF" 'pnpm install --frozen-lockfile --offline >/dev/null && pnpm build >/dev/null 2>&1 || test -f lib/index.js'
build_cached web "$WEB_REPO" "$WEB_REF" 'pnpm install --frozen-lockfile --offline >/dev/null && AGENTRY_WEB_STANDALONE=1 pnpm build >/dev/null'
[ -f "$BUILD/api/lib/index.js" ] || { echo "API build failed" >&2; exit 1; }
[ -d "$BUILD/web/.next/standalone" ] || { echo "Web standalone build failed" >&2; exit 1; }

rm -rf "$OUT"; mkdir -p "$OUT/dsh" "$OUT/plugin" "$OUT/web"

echo "DSH $DSH_VERSION ..."
printf '{"name":"agentry-dsh","private":true,"dependencies":{"@deepseek-ai/dsh":"%s"}}\n' "$DSH_VERSION" > "$OUT/dsh/package.json"
(cd "$OUT/dsh" && npm install --omit=dev --no-audit --no-fund >/dev/null)

echo "API and chat packages ..."
TGZ=$(cd "$BUILD/api" && npm pack --silent --pack-destination "$BUILD" 2>/dev/null | tail -1)
printf '{"name":"agentry-plugin","private":true,"dependencies":{"@agentry/api":"file:%s","chat":"%s","@chat-adapter/telegram":"%s"}}\n' \
  "$BUILD/$TGZ" "$CHAT_VERSION" "$CHAT_VERSION" > "$OUT/plugin/package.json"
(cd "$OUT/plugin" && npm install --omit=dev --no-audit --no-fund >/dev/null)
for f in lib/sqlite/schema.sql profiles/local.patch.yml scripts/local-key.ts; do
  [ -f "$OUT/plugin/node_modules/@agentry/api/$f" ] || { echo "The packed API lacks $f (build the API from a ref that lists it in package.json files)" >&2; exit 1; }
done

echo "Web ..."
W=$BUILD/web
cp -a "$W/.next/standalone/." "$OUT/web/"
mkdir -p "$OUT/web/.next"; cp -a "$W/.next/static" "$OUT/web/.next/static"
cp -a "$W/public" "$OUT/web/public"
cp "$W/server.mjs" "$W/server-gzip.mjs" "$OUT/web/"

# No .env anywhere in what ships.
if find "$OUT" -maxdepth 6 -name '.env*' -not -path '*/node_modules/*' | grep -q .; then echo "A .env file is in the bundle" >&2; exit 1; fi
du -sh "$OUT"/dsh "$OUT"/plugin "$OUT"/web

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
#   AGENTRY_SANDBOX_REF    the ref of it that is packed for E2B and Daytona (default develop)
#   AGENTRY_SANDBOX_REPO   the sandbox client the API links (`link:../agentry-sandbox`, default ~/code/agentry-sandbox)
#   AGENTRY_API_REF   default develop (the local edition is merged there)
#   AGENTRY_WEB_REF   default develop
#   DSH_ROOT          DSH checkout the API build links its types from (default ~/code/dsh-pinned); build time only
#   DSH_VERSION       default 0.4.0-rc.1 (the DSH pin; Electron must stay in DSH's fingerprint table, see desktop/runtime-check.mjs)
#   CHAT_VERSION      default 4.45.0 (peers `chat` and `@chat-adapter/telegram`)
#   PLAYWRIGHT_MCP_VERSION   default 0.0.80 (the browser tool of This computer, installed beside the API)
#   NPM_VERSION   default 11.21.3 (what the app installs agents with, shipped beside the API)
#   AGENTRY_DESKTOP_BUILD   build cache (default /tmp/agentry-desktop-build)
#   AGENTRY_NO_SCREEN=1   leave out the Linux screen helper (cua-driver 0.85.0, MIT, Cua AI) and DSH's adapter for it. Otherwise the
#                   helper is downloaded from trycua/cua's GitHub releases and checked against a pinned SHA-256 (a mismatch stops the build).
#   NODE_WIN_VERSION  the node.exe shipped for Windows (default 24.22.3: DSH's engines are ^24.22.3 || >=26.13.1)
#
# Usage: scripts/desktop-assemble.sh [--target linux|win32] [--with-office]
#   --target        what the bundles are installed for (default linux, win32 on a Windows shell). win32 installs the DSH
#                   closure and the API plugin with `--os=win32 --cpu=x64`, makes the web server's node_modules plain
#                   (no pnpm links, see scripts/desktop-flatten-modules.mjs) and adds resources/node/node.exe, downloaded
#                   from nodejs.org and checked against the published SHASUMS256.txt (a mismatch stops the build).
#   --with-office   ships @deepseek-ai/libreoffice-kit-* (Office to PDF/image runtime, 190 to 250 MB). Off by default (owner
#                   decision 2026-12-20): the app starts without it, the Office PDF route answers 503 and the preview
#                   panel falls back to a download card (see docs/desktop.md).
set -eo pipefail
export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH
TARGET=linux; OFFICE=0
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) TARGET=win32 ;; esac
while [ $# -gt 0 ]; do
  case $1 in
    --target) TARGET=$2; shift 2 ;;
    --target=*) TARGET=${1#--target=}; shift ;;
    --with-office) OFFICE=1; shift ;;
    *) echo "usage: $0 [--target linux|win32] [--with-office]" >&2; exit 2 ;;
  esac
done
case $TARGET in linux|win32) ;; *) echo "unknown target: $TARGET (linux or win32)" >&2; exit 2 ;; esac
NPM_TARGET=(); [ "$TARGET" = win32 ] && NPM_TARGET=(--os=win32 --cpu=x64)
NODE_WIN_VERSION=${NODE_WIN_VERSION:-24.22.3}
PNPM_OFFLINE=(--offline); [ -n "${CI:-}" ] && PNPM_OFFLINE=() # a CI runner has no store to start from
WEB_REPO=${AGENTRY_WEB_REPO:-$(cd "$(dirname "$0")/.." && pwd)}
API_REPO=${AGENTRY_API_REPO:-$HOME/code/dsh-agents-api}
SANDBOX_REPO=${AGENTRY_SANDBOX_REPO:-$HOME/code/agentry-sandbox}
SANDBOX_REF=${AGENTRY_SANDBOX_REF:-develop}
API_REF=${AGENTRY_API_REF:-develop}
WEB_REF=${AGENTRY_WEB_REF:-develop}
DSH_VERSION=${DSH_VERSION:-0.4.0-rc.1}
CHAT_VERSION=${CHAT_VERSION:-4.45.0}
PLAYWRIGHT_MCP_VERSION=${PLAYWRIGHT_MCP_VERSION:-0.0.80} # the browser tool of This computer (Apache-2.0, the version the sandbox image ships)
NPM_VERSION=${NPM_VERSION:-11.21.3} # installs agents from a button in the app (Artistic-2.0); 12 asks before running an agent's install step
export DSH_ROOT=${DSH_ROOT:-$HOME/code/dsh-pinned} # the API build links DSH's types; only the build uses it
BUILD=${AGENTRY_DESKTOP_BUILD:-/tmp/agentry-desktop-build}
OUT=$WEB_REPO/desktop/resources
mkdir -p "$BUILD"

# A name that is not defined stops the app before anything starts, and the unit tests do not run main.mjs.
UNDEFINED=$("$WEB_REPO/node_modules/.bin/tsc" --noEmit --allowJs --checkJs --skipLibCheck --target esnext --module nodenext --types node "$WEB_REPO"/desktop/*.mjs 2>/dev/null | grep -E 'error TS(2304|2448|2552|18004):' || true)
[ -z "$UNDEFINED" ] || { echo "The desktop app uses names that are not defined:" >&2; echo "$UNDEFINED" >&2; exit 1; }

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
[ -e "$BUILD/agentry-sandbox" ] || ln -s "$SANDBOX_REPO" "$BUILD/agentry-sandbox" # the API's client link
build_cached api "$API_REPO" "$API_REF" 'pnpm install --frozen-lockfile ${PNPM_OFFLINE[*]} >/dev/null && pnpm build >/dev/null 2>&1 || test -f lib/index.js'
build_cached sandbox "$SANDBOX_REPO" "$SANDBOX_REF" 'pnpm install --frozen-lockfile ${PNPM_OFFLINE[*]} >/dev/null && node scripts/pack.mjs dist/pack'
build_cached web "$WEB_REPO" "$WEB_REF" 'pnpm install --frozen-lockfile ${PNPM_OFFLINE[*]} >/dev/null && AGENTRY_WEB_STANDALONE=1 pnpm build >/dev/null'
[ -f "$BUILD/api/lib/index.js" ] || { echo "API build failed" >&2; exit 1; }
[ -d "$BUILD/web/.next/standalone" ] || { echo "Web standalone build failed" >&2; exit 1; }

rm -rf "$OUT"; mkdir -p "$OUT/dsh/plugin" "$OUT/web"

echo "DSH $DSH_VERSION ..."
# Linux: DSH's cua-driver adapter (experimental, not part of the dsh package) is installed beside it, for the screen.
CUA_ADAPTER=
if [ "$TARGET" = linux ] && [ "${AGENTRY_NO_SCREEN:-0}" != 1 ]; then CUA_ADAPTER=$(printf ',"@deepseek-ai/dsh-experimental-computer-use-cua-driver-mcp":"%s"' "$DSH_VERSION"); fi
# Chats in an isolated sandbox run through DSH's remote providers (the API's `./sandbox-runtime`), which the dsh package leaves out.
REMOTE=$(printf ',"@deepseek-ai/%s":"'"$DSH_VERSION"'"' dsh-ssh dsh-fs-ssh dsh-subprocess-ssh dsh-sandbox-ssh)
printf '{"name":"agentry-dsh","private":true,"dependencies":{"@deepseek-ai/dsh":"%s"%s%s}}\n' "$DSH_VERSION" "$REMOTE" "$CUA_ADAPTER" > "$OUT/dsh/package.json"
(cd "$OUT/dsh" && npm install "${NPM_TARGET[@]}" --omit=dev --no-audit --no-fund >/dev/null)
if [ "$OFFICE" = 0 ]; then
  rm -rf "$OUT"/dsh/node_modules/@deepseek-ai/libreoffice-kit-*
  echo "Office runtime left out (default; --with-office ships it)"
fi

# Trim what DSH does not need at run time here (smoke-tested 2026-12-20: app starts, serves, runs a terminal):
#   - the browser UI packages (dsh-client-ui-*, dsh-experimental-client-ui-*): DSH's own web UI is built into
#     dsh-web-frontend/dist; Agentry never shows it
#   - node-pty prebuilds of other platforms (node-pty loads prebuilds/<platform>-<arch> only)
PTY_KEEP=linux-x64; [ "$TARGET" = win32 ] && PTY_KEEP=win32-x64
DSH_MODULES=$OUT/dsh/node_modules
rm -rf "$DSH_MODULES"/@deepseek-ai/dsh-client-ui-* "$DSH_MODULES"/@deepseek-ai/dsh-experimental-client-ui-*
# Speech to text runs on this (the model itself is downloaded when the person sets voice up).
SHERPA=sherpa-onnx-linux-x64; [ "$TARGET" = win32 ] && SHERPA=sherpa-onnx-win-x64
[ -d "$DSH_MODULES/$SHERPA" ] || { echo "The speech engine $SHERPA is missing" >&2; exit 1; }
if [ -d "$DSH_MODULES/node-pty/prebuilds" ]; then
  (cd "$DSH_MODULES/node-pty/prebuilds" && for d in *; do [ "$d" = "$PTY_KEEP" ] || rm -rf "$d"; done)
fi
[ -e "$DSH_MODULES/node-pty/prebuilds/$PTY_KEEP" ] || { echo "node-pty has no prebuild for $PTY_KEEP" >&2; exit 1; }

echo "API and chat packages ..."
TGZ=$(cd "$BUILD/api" && npm pack --silent --pack-destination "$BUILD" 2>/dev/null | tail -1)
printf '{"name":"agentry-plugin","private":true,"dependencies":{"@agentry/api":"file:%s","chat":"%s","@chat-adapter/telegram":"%s","@playwright/mcp":"%s","npm":"%s"}}\n' \
  "$BUILD/$TGZ" "$CHAT_VERSION" "$CHAT_VERSION" "$PLAYWRIGHT_MCP_VERSION" "$NPM_VERSION" > "$OUT/dsh/plugin/package.json"
# The API sits inside `dsh` without its DSH peers: it then uses DSH's own copies. With a copy of its own it got another version
# (rc.5 beside rc.4 in 0.8.17), and could not find the remote providers above.
(cd "$OUT/dsh/plugin" && npm install "${NPM_TARGET[@]}" --legacy-peer-deps --omit=dev --no-audit --no-fund >/dev/null)
for f in lib/sqlite/schema.sql profiles/local.patch.yml profiles/cua-mcp.patch.yml scripts/local-key.ts; do
  [ -f "$OUT/dsh/plugin/node_modules/@agentry/api/$f" ] || { echo "The packed API lacks $f (build the API from a ref that lists it in package.json files)" >&2; exit 1; }
done

node "$WEB_REPO/scripts/desktop-check-modules.mjs" "$OUT"

# The sandbox service in one file, for sandboxes at E2B and Daytona (desktop/hosted-sandboxes.mjs).
mkdir -p "$OUT/sandbox"; cp -a "$BUILD/sandbox/dist/pack/." "$OUT/sandbox/"

# Agentry Link's parts, for Share this computer (desktop/share-windows.mjs).
echo "Link ..."
LINK=$BUILD/sandbox/link
mkdir -p "$OUT/link/assets" "$OUT/link/linux"
cp "$LINK"/*.mjs "$OUT/link/"; rm -f "$OUT"/link/{main,update,electron-builder.config}.mjs
cp -a "$LINK/ui" "$LINK/capture" "$OUT/link/"; cp "$LINK/assets/icon.png" "$OUT/link/assets/"
cp "$LINK"/linux/{side,programs,allowed,desktop,limited,parts,stop-key}.mjs "$OUT/link/linux/"
node -e 'const { dependencies: d } = require(process.argv[1]); const windows = process.argv[2] === "win32"; console.log(JSON.stringify({ name: "agentry-link-parts", private: true, type: "module", dependencies: { ws: d.ws, ...(windows ? { koffi: d.koffi } : {}) } }))' "$LINK/package.json" "$TARGET" > "$OUT/link/package.json"
(cd "$OUT/link" && npm install "${NPM_TARGET[@]}" --omit=dev --no-audit --no-fund >/dev/null)
if [ "$TARGET" = win32 ]; then (cd "$LINK" && node scripts/driver.mjs) && cp -a "$LINK/driver" "$OUT/link/"; fi

echo "Web ..."
W=$BUILD/web
cp -a "$W/.next/standalone/." "$OUT/web/"
mkdir -p "$OUT/web/.next"; cp -a "$W/.next/static" "$OUT/web/.next/static"
cp -a "$W/public" "$OUT/web/public"
cp "$W/server.mjs" "$W/server-gzip.mjs" "$OUT/web/"
if [ "$TARGET" = win32 ]; then
  # A pnpm tree of links does not run on Windows as copied: make it plain, and swap the Linux sharp binaries for the Windows one.
  SHARP=$(ls "$OUT/web/node_modules/.pnpm" | sed -n 's/^@img+sharp-linux-x64@\(.*\)$/\1/p' | head -1)
  node "$WEB_REPO/scripts/desktop-flatten-modules.mjs" "$OUT/web" --drop '^@img/sharp-(libvips-)?linux'
  # Turbopack leaves .next/node_modules links into the pnpm store, which this bundle does not ship: a dangling link stops electron-builder.
  find "$OUT/web/.next" -xtype l -delete
  if [ -n "$SHARP" ]; then
    SH=$BUILD/sharp-win32-$SHARP; rm -rf "$SH"; mkdir -p "$SH"
    printf '{"name":"sharp-win32","private":true,"dependencies":{"sharp":"%s"}}\n' "$SHARP" > "$SH/package.json"
    (cd "$SH" && npm install --os=win32 --cpu=x64 --omit=dev --ignore-scripts --no-audit --no-fund >/dev/null)
    mkdir -p "$OUT/web/node_modules/@img"; cp -a "$SH/node_modules/@img/sharp-win32-x64" "$OUT/web/node_modules/@img/"
  fi
  [ -z "$(find "$OUT/web/node_modules" -type l | head -1)" ] || { echo "The web node_modules still has links" >&2; exit 1; }

  echo "node.exe $NODE_WIN_VERSION ..."
  NODE_ZIP=node-v$NODE_WIN_VERSION-win-x64.zip
  NODE_DIST=https://nodejs.org/dist/v$NODE_WIN_VERSION
  NC=$BUILD/node-cache/$NODE_WIN_VERSION; mkdir -p "$NC"
  curl -fsSL "$NODE_DIST/SHASUMS256.txt" -o "$NC/SHASUMS256.txt"
  [ -f "$NC/$NODE_ZIP" ] || curl -fsSL "$NODE_DIST/$NODE_ZIP" -o "$NC/$NODE_ZIP"
  WANT=$(awk -v f="$NODE_ZIP" '$2==f {print $1}' "$NC/SHASUMS256.txt")
  GOT=$(sha256sum "$NC/$NODE_ZIP" | awk '{print $1}')
  if [ -z "$WANT" ] || [ "$WANT" != "$GOT" ]; then rm -f "$NC/$NODE_ZIP"; echo "node.exe download does not match SHASUMS256.txt (want '$WANT', got '$GOT')" >&2; exit 1; fi
  mkdir -p "$OUT/node"
  python3 -I - "$NC/$NODE_ZIP" "node-v$NODE_WIN_VERSION-win-x64/node.exe" "$OUT/node/node.exe" <<'PY'
import sys, zipfile
z, member, dest = sys.argv[1:4]
with zipfile.ZipFile(z) as f, open(dest, 'wb') as out:
    out.write(f.read(member))
PY
  [ -s "$OUT/node/node.exe" ] || { echo "node.exe missing after extraction" >&2; exit 1; }
fi

# The screen helper for DSH's cua-driver adapter (Linux x64 only: Windows and macOS use DSH's own providers).
rm -rf "$OUT/cua"
if [ "$TARGET" = linux ] && [ "${AGENTRY_NO_SCREEN:-0}" != 1 ]; then
  CC=$BUILD/cua-cache; mkdir -p "$CC" "$OUT/cua"
  CUA_FILE=cua-driver-rs-0.85.0-linux-x86_64-binary.tar.gz; CUA_URL=https://github.com/trycua/cua/releases/download/cua-driver-rs-v0.85.0/$CUA_FILE
  CUA_SHA=7fd27976b23f5986e9471a4536b68afa52cce120eb6eb179e5bfd31e5526e1ac
  echo "screen helper $CUA_FILE ..."
  [ -f "$CC/$CUA_FILE" ] || curl -fsSL "$CUA_URL" -o "$CC/$CUA_FILE"
  GOT=$(sha256sum "$CC/$CUA_FILE" | awk '{print $1}')
  if [ "$GOT" != "$CUA_SHA" ]; then rm -f "$CC/$CUA_FILE"; echo "screen helper download does not match its pinned SHA-256 (got '$GOT')" >&2; exit 1; fi
  python3 -I - "$CC/$CUA_FILE" "$OUT/cua" <<'PY'
import os, sys, tarfile
archive, dest = sys.argv[1:3]
with tarfile.open(archive) as t:
    members = {os.path.basename(m.name): m for m in t.getmembers() if m.isfile()}
    for name in ['cua-driver', 'cua-cursor-theme']:
        path = os.path.join(dest, name)
        with open(path, 'wb') as out: out.write(t.extractfile(members[name]).read())
        os.chmod(path, 0o755)
    # GNOME on Wayland needs the helper extension that comes in the same archive (install.sh, run once by the person).
    helper = [m for m in t.getmembers() if m.isfile() and 'wayland-helper/' in m.name]
    if not helper: sys.exit('the screen helper archive has no wayland-helper')
    for m in helper:
        path = os.path.join(dest, m.name[m.name.index('wayland-helper/'):])
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'wb') as out: out.write(t.extractfile(m).read())
        os.chmod(path, 0o755 if path.endswith('.sh') else 0o644)
PY
  cp "$WEB_REPO/desktop/third_party/cua-driver/LICENSE.md" "$OUT/cua/LICENSE.md"
  du -sh "$OUT/cua"
fi

# No .env anywhere in what ships.
if find "$OUT" -maxdepth 6 -name '.env*' -not -path '*/node_modules/*' | grep -q .; then echo "A .env file is in the bundle" >&2; exit 1; fi
du -sh "$OUT"/dsh "$OUT"/dsh/plugin "$OUT"/web
[ "$TARGET" = win32 ] && du -sh "$OUT"/node
echo "target=$TARGET office=$OFFICE"


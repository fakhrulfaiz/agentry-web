#!/usr/bin/env bash
# Agentry local loopback launcher (docs/local-desktop-agentry.md).
# Starts one Agentry on this machine and stops it all on Ctrl+C / exit. Default (--sqlite), no Docker at all:
#   - Agentry API: DSH profile "agents" with the local patch (profiles/local.patch.yml in the API repo):
#     a SQLite file, one owner "local", one generated key, no Composio row, Telegram by polling only
#   - Agentry Web: node server.mjs in apikey mode
# With --postgres (the Stage 0 behaviour) it starts its own throwaway Postgres container instead
# ("agentry-local-pg-<random>", tmpfs data) and the plain "agents" profile with a dev key.
# Prints the web URL and the sign-in key. Nothing of the real install (ports 3000/3080/3090, its
# Postgres, its ~/.dsh, its keys) is read, reused or touched. Ports are free loopback ports.
#
# Usage: scripts/local-launch.sh [--sqlite | --postgres]
# Environment (all optional):
#   AGENTRY_LOCAL_HOME         data directory (default: a new /tmp/agentry-local.XXXXXX); removed on exit.
#                              The SQLite file, the sign-in key (data/local-key, 0600) and the secrets key live
#                              here, so with AGENTRY_LOCAL_KEEP=1 and the same directory the next start finds
#                              the same data and the same key
#   AGENTRY_LOCAL_KEEP=1       keep the data directory on exit
#   AGENTRY_LOCAL_BUILD        build cache (default /tmp/agentry-local-build): API and web built from a git
#                              ref (default develop) with git archive, so the owner's lib/ and .next are untouched
#   AGENTRY_API_REF / AGENTRY_WEB_REF   git ref to build (default develop)
#   AGENTRY_FEATURES_DISABLE   passed to the API (e.g. bots)
#   AGENTRY_CODING_TOOLS       passed to the API (e.g. claude-code,codex,gemini,opencode: coding tools to switch on)
#   AGENTRY_HOST_HOME / AGENTRY_HOST_PATH   passed to the API: the real home and PATH This computer works with
#   AGENTRY_LOCAL_WEB_HOST     address the web listens on (default 127.0.0.1; 0.0.0.0 to reach it over Tailscale)
#   AGENTRY_API_REPO / AGENTRY_WEB_REPO / DSH_ROOT   source checkouts (defaults ~/code/...)
#   AGENTRY_LOCAL_PG_IMAGE     Postgres image (default postgres:17, must already be local)
#   AGENTRY_LOCAL_REBUILD=1    rebuild the cached API and web builds
# An agent running this should start it with: hc run --bg scripts/local-launch.sh
set -eo pipefail
MODE=sqlite
case "${1:-}" in
  ""|--sqlite) MODE=sqlite ;;
  --postgres) MODE=postgres ;;
  *) echo "Usage: $0 [--sqlite | --postgres]" >&2; exit 2 ;;
esac
export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH

WEB_REPO=${AGENTRY_WEB_REPO:-$(cd "$(dirname "$0")/.." && pwd)}
API_REPO=${AGENTRY_API_REPO:-$HOME/code/dsh-agents-api}
export DSH_ROOT=${DSH_ROOT:-$HOME/code/dsh-pinned}
BUILD=${AGENTRY_LOCAL_BUILD:-/tmp/agentry-local-build}
API_REF=${AGENTRY_API_REF:-develop}
WEB_REF=${AGENTRY_WEB_REF:-develop}
PG_IMAGE=${AGENTRY_LOCAL_PG_IMAGE:-postgres:17}
RAND=$(od -An -N4 -tx1 /dev/urandom | tr -d ' \n')
PG_NAME=agentry-local-pg-$RAND
LOCAL_HOME=${AGENTRY_LOCAL_HOME:-$(mktemp -d /tmp/agentry-local.XXXXXX)}
mkdir -p "$LOCAL_HOME" "$BUILD"
PIDS=()

free_port() { node -e "const s=require('net').createServer().listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})"; }
hex() { od -An -N"$1" -tx1 /dev/urandom | tr -d ' \n'; }

cleanup() {
  trap - EXIT INT TERM
  echo; echo "Stopping ..."
  # Only what this script started: its own process groups and its own container.
  for pid in "${PIDS[@]}"; do kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true; done
  sleep 1
  for pid in "${PIDS[@]}"; do kill -KILL -- "-$pid" 2>/dev/null || true; done
  [ "$MODE" = postgres ] && docker rm -f "$PG_NAME" >/dev/null 2>&1 || true
  [ "${AGENTRY_LOCAL_KEEP:-}" = 1 ] || rm -rf "$LOCAL_HOME"
}
trap cleanup EXIT INT TERM

# --- Builds (cached, from a git ref; never the owner's lib/ or .next) -----------------------
build_cached() { # name repo ref install-and-build-cmd
  local name=$1 repo=$2 ref=$3 cmd=$4 head dir=$BUILD/$1
  head=$ref:$(git -C "$repo" rev-parse "$ref")
  if [ "${AGENTRY_LOCAL_REBUILD:-}" = 1 ] || [ "$(cat "$dir/.built-from" 2>/dev/null)" != "$head" ]; then
    echo "Building $name from $head ..."
    rm -rf "$dir"; mkdir -p "$dir"
    git -C "$repo" archive "$ref" | tar -x -C "$dir"
    (cd "$dir" && eval "$cmd")
    echo "$head" > "$dir/.built-from"
  fi
}
[ -e "$BUILD/agentry-sandbox" ] || ln -s "$HOME/code/agentry-sandbox" "$BUILD/agentry-sandbox" # the API's client link
build_cached api "$API_REPO" "$API_REF" 'pnpm install --frozen-lockfile --offline >/dev/null && pnpm build >/dev/null 2>&1 || test -f lib/index.js'
build_cached web "$WEB_REPO" "$WEB_REF" 'pnpm install --frozen-lockfile --offline >/dev/null && pnpm build >/dev/null'
[ -f "$BUILD/api/lib/index.js" ] || { echo "API build failed" >&2; exit 1; }

# --- Postgres (--postgres only) -------------------------------------------------------------------------
if [ "$MODE" = postgres ]; then
  PG_PORT=$(free_port); PG_PASS=$(hex 12)
  docker run -d --name "$PG_NAME" --label agentry-local=1 -p "127.0.0.1:$PG_PORT:5432" --tmpfs /var/lib/postgresql/data \
    -e POSTGRES_USER=agentry -e POSTGRES_PASSWORD="$PG_PASS" -e POSTGRES_DB=agentry "$PG_IMAGE" >/dev/null
  for _ in $(seq 60); do
    docker exec "$PG_NAME" pg_isready -U agentry -d agentry -h 127.0.0.1 >/dev/null 2>&1 && break; sleep 1
  done
  docker exec "$PG_NAME" pg_isready -U agentry -d agentry -h 127.0.0.1 >/dev/null || { echo "Postgres did not start" >&2; exit 1; }
fi

# --- Own DSH home with one profile ---------------------------------------------------------------------
API_PORT=$(free_port); WEB_PORT=$(free_port)
DATA=$LOCAL_HOME/data; mkdir -p -m 700 "$DATA"
H=$LOCAL_HOME/home; DSH_HOME=$LOCAL_HOME/dsh; PROFILE=$DSH_HOME/profiles/agents
mkdir -p "$H" "$PROFILE/node_modules/@agentry" "$LOCAL_HOME/uploads" "$LOCAL_HOME/learning" "$LOCAL_HOME/office"
ln -sfn "$BUILD/api" "$PROFILE/node_modules/@agentry/api"
cat > "$PROFILE/package.json" <<'JSON'
{ "name": "dsh-profile-agents", "private": true,
  "dsh": { "profile": { "bundles": ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app", "@agentry/api"], "patchReload": "off" } } }
JSON
printf '[]\n' > "$PROFILE/cordis.yml"
# A secrets key that survives restarts (saved keys are sealed with it); mode 0600, never printed.
[ -s "$DATA/secrets-key" ] || { umask 077; hex 32 > "$DATA/secrets-key"; }
if [ "$MODE" = sqlite ]; then
  [ -f "$BUILD/api/profiles/local.patch.yml" ] || { echo "The built API has no profiles/local.patch.yml (use AGENTRY_API_REF=<a ref with the local edition>)" >&2; exit 1; }
  cp "$BUILD/api/profiles/local.patch.yml" "$PROFILE/cordis.patch.yml"
  # The one sign-in key: made once, kept in data/local-key (0600), reused on the next start.
  eval "$(node "$BUILD/api/scripts/local-key.ts" "$DATA")"; API_KEY=$KEY; KEY_HASH=$HASH
else
  printf '[]\n' > "$PROFILE/cordis.patch.yml"
  API_KEY=agk_$(hex 24)
fi

if [ "$MODE" = sqlite ]; then
  AUTH_ENV=(AGENTRY_DATABASE_FILE="$DATA/agentry.db" AGENTRY_LOCAL_KEY_HASH="$KEY_HASH")
else
  AUTH_ENV=(AGENTRY_DATABASE_URL="postgres://agentry:$PG_PASS@127.0.0.1:$PG_PORT/agentry" AGENTRY_DEV_KEY="$API_KEY")
fi

# DSH loads $DSH_ROOT/.env for every name the environment does not define (the real install's database URL, keys,
# model key). Define each of those names as empty here so none of it reaches this throwaway API (names only are read).
BLANK_ENV=()
if [ -f "$DSH_ROOT/.env" ]; then
  while IFS= read -r name; do BLANK_ENV+=("$name="); done < <(sed -n 's/^[[:space:]]*\(export[[:space:]]\+\)\?\([A-Za-z_][A-Za-z0-9_]*\)=.*/\2/p' "$DSH_ROOT/.env")
fi

# --- API ----------------------------------------------------------------------------------------------
(
  cd "$DSH_ROOT"
  # A clean environment: the real install's keys and URLs never leak in.
  exec setsid env -i PATH="$PATH" HOME="$H" DSH_HOME="$DSH_HOME" DSH_ROOT="$DSH_ROOT" \
    "${BLANK_ENV[@]}" "${AUTH_ENV[@]}" AGENTRY_SECRETS_KEY="$(cat "$DATA/secrets-key")" \
    AGENTRY_UPLOADS_DIR="$LOCAL_HOME/uploads" AGENTRY_SELF_LEARNING_DIR="$LOCAL_HOME/learning" \
    AGENTRY_OFFICE_RUNTIME="$LOCAL_HOME/office/primary-runtime" AGENTRY_WORKSPACES="$LOCAL_HOME/workspaces" \
    ${AGENTRY_FEATURES_DISABLE:+AGENTRY_FEATURES_DISABLE="$AGENTRY_FEATURES_DISABLE"} \
    ${AGENTRY_CODING_TOOLS:+AGENTRY_CODING_TOOLS="$AGENTRY_CODING_TOOLS"} \
    ${AGENTRY_HOST_HOME:+AGENTRY_HOST_HOME="$AGENTRY_HOST_HOME"} ${AGENTRY_HOST_PATH:+AGENTRY_HOST_PATH="$AGENTRY_HOST_PATH"} \
    node_modules/.bin/tsx apps/cli/src/bin.ts --profile agents --no-open --host 127.0.0.1 --port "$API_PORT"
) > "$LOCAL_HOME/api.log" 2>&1 &
PIDS+=($!)

# --- Web ----------------------------------------------------------------------------------------------
(
  cd "$BUILD/web"
  exec setsid env -i PATH="$PATH" HOME="$H" NODE_ENV=production AGENTRY_WEB_AUTH=apikey \
    AGENTRY_API_URL="http://127.0.0.1:$API_PORT" AGENTRY_WEB_SESSION_SECRET="$(hex 32)" \
    node server.mjs -p "$WEB_PORT" -H "${AGENTRY_LOCAL_WEB_HOST:-127.0.0.1}"
) > "$LOCAL_HOME/web.log" 2>&1 &
PIDS+=($!)

for _ in $(seq 120); do
  curl -fs "http://127.0.0.1:$API_PORT/v1/agents/features" -H "Authorization: Bearer $API_KEY" >/dev/null 2>&1 && break; sleep 1
done
curl -fs "http://127.0.0.1:$API_PORT/v1/agents/features" -H "Authorization: Bearer $API_KEY" >/dev/null || { echo "API did not start; see $LOCAL_HOME/api.log" >&2; tail -20 "$LOCAL_HOME/api.log" >&2; exit 1; }
for _ in $(seq 60); do curl -fs "http://127.0.0.1:$WEB_PORT/login" >/dev/null 2>&1 && break; sleep 1; done

echo
echo "Agentry local is running."
echo "  Web:  http://127.0.0.1:$WEB_PORT"
echo "  Key:  $API_KEY"
if [ "$MODE" = postgres ]; then echo "  API:  http://127.0.0.1:$API_PORT   Postgres: $PG_NAME (port $PG_PORT)"
else echo "  API:  http://127.0.0.1:$API_PORT   Database: $DATA/agentry.db (SQLite, no Docker)"; fi
echo "  Data: $LOCAL_HOME   (logs: api.log, web.log)"
echo "Ctrl+C stops it."; [ "$MODE" = sqlite ] && echo "  Key file: $DATA/local-key (mode 0600)"
printf 'WEB_PORT=%s\nAPI_PORT=%s\nPG_PORT=%s\nPG_NAME=%s\nKEY=%s\nAPI_PID=%s\nWEB_PID=%s\n' "$WEB_PORT" "$API_PORT" "$PG_PORT" "$PG_NAME" "$API_KEY" "${PIDS[0]}" "${PIDS[1]}" > "$LOCAL_HOME/run.env"
wait

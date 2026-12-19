#!/usr/bin/env bash
# Agentry local loopback launcher (Stage 0 of docs/local-desktop-agentry.md).
# Starts one throwaway Agentry on this machine and stops it all on Ctrl+C / exit:
#   - Postgres: its own container "agentry-local-pg-<random>" (tmpfs data) on a free loopback port
#   - Agentry API: DSH profile "agents" (no channels, no sandbox URL), a free loopback port
#   - Agentry Web: node server.mjs in apikey mode, a free loopback port
# Prints the web URL and the sign-in key. Nothing of the real install (ports 3000/3080/3090, its
# Postgres, its ~/.dsh, its keys) is read, reused or touched.
#
# Environment (all optional):
#   AGENTRY_LOCAL_HOME         data directory (default: a new /tmp/agentry-local.XXXXXX); removed on exit
#   AGENTRY_LOCAL_KEEP=1       keep the data directory on exit
#   AGENTRY_LOCAL_BUILD        build cache (default /tmp/agentry-local-build): API and web built from the
#                              develop branch with git archive, so the owner's lib/ and .next are untouched
#   AGENTRY_FEATURES_DISABLE   passed to the API (e.g. bots)
#   AGENTRY_API_REPO / AGENTRY_WEB_REPO / DSH_ROOT   source checkouts (defaults ~/code/...)
#   AGENTRY_LOCAL_PG_IMAGE     Postgres image (default postgres:17, must already be local)
#   AGENTRY_LOCAL_REBUILD=1    rebuild the cached API and web builds
# An agent running this should start it with: hc run --bg scripts/local-launch.sh
set -eo pipefail
export PATH=$HOME/.nvm/versions/node/v24.19.0/bin:$PATH

WEB_REPO=${AGENTRY_WEB_REPO:-$(cd "$(dirname "$0")/.." && pwd)}
API_REPO=${AGENTRY_API_REPO:-$HOME/code/dsh-agents-api}
export DSH_ROOT=${DSH_ROOT:-$HOME/code/dsh-pinned}
BUILD=${AGENTRY_LOCAL_BUILD:-/tmp/agentry-local-build}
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
  docker rm -f "$PG_NAME" >/dev/null 2>&1 || true
  [ "${AGENTRY_LOCAL_KEEP:-}" = 1 ] || rm -rf "$LOCAL_HOME"
}
trap cleanup EXIT INT TERM

# --- Builds (cached, from the develop branch; never the owner's lib/ or .next) -----------------------
build_cached() { # name repo install-and-build-cmd
  local name=$1 repo=$2 cmd=$3 head dir=$BUILD/$1
  head=$(git -C "$repo" rev-parse develop)
  if [ "${AGENTRY_LOCAL_REBUILD:-}" = 1 ] || [ "$(cat "$dir/.built-from" 2>/dev/null)" != "$head" ]; then
    echo "Building $name from develop ($head) ..."
    rm -rf "$dir"; mkdir -p "$dir"
    git -C "$repo" archive develop | tar -x -C "$dir"
    (cd "$dir" && eval "$cmd")
    echo "$head" > "$dir/.built-from"
  fi
}
[ -e "$BUILD/agentry-sandbox" ] || ln -s "$HOME/code/agentry-sandbox" "$BUILD/agentry-sandbox" # the API's client link
build_cached api "$API_REPO" 'pnpm install --frozen-lockfile --offline >/dev/null && pnpm build >/dev/null 2>&1 || test -f lib/index.js'
build_cached web "$WEB_REPO" 'pnpm install --frozen-lockfile --offline >/dev/null && pnpm build >/dev/null'
[ -f "$BUILD/api/lib/index.js" ] || { echo "API build failed" >&2; exit 1; }

# --- Postgres ------------------------------------------------------------------------------------------
PG_PORT=$(free_port); PG_PASS=$(hex 12)
docker run -d --name "$PG_NAME" --label agentry-local=1 -p "127.0.0.1:$PG_PORT:5432" --tmpfs /var/lib/postgresql/data \
  -e POSTGRES_USER=agentry -e POSTGRES_PASSWORD="$PG_PASS" -e POSTGRES_DB=agentry "$PG_IMAGE" >/dev/null
for _ in $(seq 60); do
  docker exec "$PG_NAME" pg_isready -U agentry -d agentry -h 127.0.0.1 >/dev/null 2>&1 && break; sleep 1
done
docker exec "$PG_NAME" pg_isready -U agentry -d agentry -h 127.0.0.1 >/dev/null || { echo "Postgres did not start" >&2; exit 1; }

# --- Own DSH home with one profile ---------------------------------------------------------------------
API_PORT=$(free_port); WEB_PORT=$(free_port)
API_KEY=agk_$(hex 24)
H=$LOCAL_HOME/home; DSH_HOME=$LOCAL_HOME/dsh; PROFILE=$DSH_HOME/profiles/agents
mkdir -p "$H" "$PROFILE/node_modules/@agentry" "$LOCAL_HOME/uploads" "$LOCAL_HOME/learning" "$LOCAL_HOME/office"
ln -sfn "$BUILD/api" "$PROFILE/node_modules/@agentry/api"
cat > "$PROFILE/package.json" <<'JSON'
{ "name": "dsh-profile-agents", "private": true,
  "dsh": { "profile": { "bundles": ["@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app", "@agentry/api"], "patchReload": "off" } } }
JSON
printf '[]\n' > "$PROFILE/cordis.yml"; printf '[]\n' > "$PROFILE/cordis.patch.yml"

# --- API ----------------------------------------------------------------------------------------------
(
  cd "$DSH_ROOT"
  # A clean environment: the real install's keys and URLs never leak in.
  exec setsid env -i PATH="$PATH" HOME="$H" DSH_HOME="$DSH_HOME" DSH_ROOT="$DSH_ROOT" \
    AGENTRY_DATABASE_URL="postgres://agentry:$PG_PASS@127.0.0.1:$PG_PORT/agentry" \
    AGENTRY_DEV_KEY="$API_KEY" AGENTRY_SECRETS_KEY="$(hex 32)" \
    AGENTRY_UPLOADS_DIR="$LOCAL_HOME/uploads" AGENTRY_SELF_LEARNING_DIR="$LOCAL_HOME/learning" \
    AGENTRY_OFFICE_RUNTIME="$LOCAL_HOME/office/primary-runtime" AGENTRY_WORKSPACES="$LOCAL_HOME/workspaces" \
    ${AGENTRY_FEATURES_DISABLE:+AGENTRY_FEATURES_DISABLE="$AGENTRY_FEATURES_DISABLE"} \
    node_modules/.bin/tsx apps/cli/src/bin.ts --profile agents --no-open --host 127.0.0.1 --port "$API_PORT"
) > "$LOCAL_HOME/api.log" 2>&1 &
PIDS+=($!)

# --- Web ----------------------------------------------------------------------------------------------
(
  cd "$BUILD/web"
  exec setsid env -i PATH="$PATH" HOME="$H" NODE_ENV=production AGENTRY_WEB_AUTH=apikey \
    AGENTRY_API_URL="http://127.0.0.1:$API_PORT" AGENTRY_WEB_SESSION_SECRET="$(hex 32)" \
    node server.mjs -p "$WEB_PORT" -H 127.0.0.1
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
echo "  API:  http://127.0.0.1:$API_PORT   Postgres: $PG_NAME (port $PG_PORT)"
echo "  Data: $LOCAL_HOME   (logs: api.log, web.log)"
echo "Ctrl+C stops it."
printf 'WEB_PORT=%s\nAPI_PORT=%s\nPG_PORT=%s\nPG_NAME=%s\nKEY=%s\nAPI_PID=%s\nWEB_PID=%s\n' "$WEB_PORT" "$API_PORT" "$PG_PORT" "$PG_NAME" "$API_KEY" "${PIDS[0]}" "${PIDS[1]}" > "$LOCAL_HOME/run.env"
wait

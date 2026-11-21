#!/usr/bin/env bash
# Host side of Administration -> Updates. Run every minute from cron (./install.sh --enable-updater).
# The editor only drops a request file in ./update; this script (running as you, on the host) does the work:
#   git pull --ff-only, docker compose up -d --build, wait for the editor to answer, and roll back to the previous commit if it does not.
# Nothing the editor writes is ever executed or used as a path: the request is just "go" plus an id made of [A-Za-z0-9_-].
set -u; umask 000
ROOT=$(cd "$(dirname "$0")/.." && pwd); cd "$ROOT" || exit 1
SHARED="${VESTMENT_UPDATE_DIR:-$ROOT/update}"                 # shared with the container: only mktemp+rename writes go here
WORK="${VESTMENT_UPDATER_HOME:-$HOME/.vestment-updater}"      # private to this user: lock and log
mkdir -p "$SHARED" "$WORK"; chmod 700 "$WORK"; chmod 777 "$SHARED" 2>/dev/null
[ -f "$SHARED/updater.env" ] && [ ! -L "$SHARED/updater.env" ] && { set -a; . "$SHARED/updater.env"; set +a; }   # optional: GB_BIND, COMPOSE_PROJECT_NAME ...
exec 9>"$WORK/lock"; command -v flock >/dev/null 2>&1 && { flock -n 9 || exit 0; }
LOG="$WORK/update.log"; DC="${VESTMENT_COMPOSE:-docker compose}"; SERVICE="${VESTMENT_SERVICE:-ghost-editor}"
now() { date -u +%Y-%m-%dT%H:%M:%SZ; }
clean() { printf '%s' "$1" | tr -d '"\\\n\r' | cut -c1-280; }
publish() { local t; t=$(mktemp "$SHARED/.tmp.XXXXXX") || return 1; cat > "$t"; chmod 666 "$t"; mv -f "$t" "$SHARED/$1"; }   # mktemp is O_EXCL; mv replaces a planted symlink instead of following it
say() { printf '%s %s\n' "$(now)" "$1" >> "$LOG"; tail -n 60 "$LOG" | publish update.log; }

printf '{"at":"%s","commit":"%s"}\n' "$(now)" "$(git rev-parse HEAD 2>/dev/null)" | publish watcher.json
REQ="$SHARED/request.json"; [ -f "$REQ" ] || exit 0
ID=$(head -c 2000 "$REQ" 2>/dev/null | sed -n 's/.*"id"[[:space:]]*:[[:space:]]*"\([A-Za-z0-9_-]\{1,40\}\)".*/\1/p' | head -1)
rm -f "$REQ"; [ -n "$ID" ] || exit 0
: > "$LOG"; START=$(now); FROM=$(git rev-parse HEAD 2>/dev/null); TO=""
status() { printf '{"id":"%s","state":"%s","step":"%s","from":"%s","to":"%s","startedAt":"%s","finishedAt":"%s","message":"%s"}\n' "$ID" "$1" "$(clean "$2")" "$FROM" "$TO" "$START" "${4:-}" "$(clean "$3")" | publish status.json; }
finish() { status "$1" "$2" "$3" "$(now)"; say "$3"; [ "$1" = done ]; exit $?; }
wait_up() { local i; for i in $(seq 1 "${VESTMENT_WAIT_TRIES:-60}"); do $DC exec -T "$SERVICE" node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4747)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" >/dev/null 2>&1 && return 0; sleep "${VESTMENT_WAIT_SLEEP:-2}"; done; return 1; }
build() { GB_COMMIT=$(git rev-parse HEAD) GB_BUILT=$(now) $DC up -d --build >>"$LOG" 2>&1; }

status running "Fetching" "Update requested"; say "Update $ID requested; currently at ${FROM:0:7}"
git fetch --quiet origin >>"$LOG" 2>&1 || finish failed "Fetching" "Could not reach GitHub (git fetch failed). Nothing was changed."
git pull --ff-only --quiet >>"$LOG" 2>&1 || finish failed "Pulling" "git pull refused (local changes or diverged history). Nothing was changed: fix the clone on the server and try again."
TO=$(git rev-parse HEAD)
[ "$TO" != "$FROM" ] || finish done "Done" "Already up to date"
status running "Building" "Building ${TO:0:7} (this takes a minute or two)"; say "Pulled ${FROM:0:7}..${TO:0:7}; building"
if build && { status running "Starting" "Waiting for the editor to answer"; wait_up; }; then finish done "Done" "Updated ${FROM:0:7} to ${TO:0:7}"; fi
say "The new version did not come up; rolling back to ${FROM:0:7}"; status running "Rolling back" "The new version did not start; rolling back"
git reset --keep "$FROM" >>"$LOG" 2>&1; TO="$FROM"
if build && wait_up; then finish failed "Rolled back" "The update did not start, so ${FROM:0:7} was restored. See the log."; fi
finish failed "Rollback failed" "The update did not start and the rollback also failed: run docker compose logs $SERVICE on the server."

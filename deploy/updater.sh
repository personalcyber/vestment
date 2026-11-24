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
# --wait returns when the editor's own HEALTHCHECK (Dockerfile) passes and fails if it does not within the timeout.
build() { GB_COMMIT=$(git rev-parse HEAD) GB_BUILT=$(now) $DC up -d --build --wait --wait-timeout "${VESTMENT_WAIT_TIMEOUT:-120}" >>"$LOG" 2>&1; }

status running "Fetching" "Update requested"; say "Update $ID requested; currently at ${FROM:0:7}"
git fetch --quiet origin >>"$LOG" 2>&1 || finish failed "Fetching" "Could not reach GitHub (git fetch failed). Nothing was changed."
git pull --ff-only --quiet >>"$LOG" 2>&1 || finish failed "Pulling" "git pull refused (local changes or diverged history). Nothing was changed: fix the clone on the server and try again."
TO=$(git rev-parse HEAD)
[ "$TO" != "$FROM" ] || finish done "Done" "Already up to date"
# Rollback image: keep the image that is running now (under a name per Compose project, so two clones on one host do not share it),
# and take an update backup of the database with the current image before anything is replaced.
IMAGE="${VESTMENT_IMAGE:-ghost-editor:latest}"; PREV=""
CID=$($DC ps -q "$SERVICE" 2>/dev/null | head -1); PROJ=""
[ -n "$CID" ] && PROJ=$(docker inspect -f '{{index .Config.Labels "com.docker.compose.project"}}' "$CID" 2>/dev/null)
if [[ "$PROJ" =~ ^[a-z0-9][a-z0-9_-]*$ ]] && docker tag "$(docker inspect -f '{{.Image}}' "$CID" 2>/dev/null)" "ghost-editor-rollback:$PROJ" >>"$LOG" 2>&1; then PREV="ghost-editor-rollback:$PROJ"; else say "No running editor image to keep; a rollback would rebuild ${FROM:0:7}"; fi
BACKUP=""
if docker image inspect "$IMAGE" >/dev/null 2>&1; then
  status running "Backing up" "Backing up the database before updating"
  BNAME="pre-update-$(date -u +%Y%m%dT%H%M%SZ)-${FROM:0:7}.db"
  if OUT=$($DC run --rm -T --no-deps -e "GB_BACKUP_NAME=$BNAME" "$SERVICE" node - < "$ROOT/deploy/backup.cjs" 2>>"$LOG") && [[ "$OUT" == BACKUP_OK\ * || "$OUT" == BACKUP_SKIPPED\ * ]]; then
    say "$OUT"; [[ "$OUT" == BACKUP_OK\ * ]] && BACKUP="$BNAME"
  else
    git reset --keep "$FROM" >>"$LOG" 2>&1; TO="$FROM"
    finish failed "Backing up" "Could not back up the database, so the update was stopped. Nothing was changed. See the log."
  fi
else say "No editor image yet; skipping the update backup"; fi
status running "Building" "Building and starting ${TO:0:7} (this takes a minute or two)"; say "Pulled ${FROM:0:7}..${TO:0:7}; building"
if build; then finish done "Done" "Updated ${FROM:0:7} to ${TO:0:7}"; fi
say "The new version did not come up; rolling back to ${FROM:0:7}"; status running "Rolling back" "The new version did not start; rolling back"
git reset --keep "$FROM" >>"$LOG" 2>&1; TO="$FROM"
NOTE=""; [ -n "$BACKUP" ] && NOTE=" The database was not restored; the backup taken before the update is backups/$BACKUP in the data volume."
# The kept image comes back without a build; with none, rebuild the old commit.
if [ -n "$PREV" ] && docker tag "$PREV" "$IMAGE" >>"$LOG" 2>&1 && $DC up -d --no-build --wait --wait-timeout "${VESTMENT_WAIT_TIMEOUT:-120}" >>"$LOG" 2>&1; then
  finish failed "Rolled back" "The update did not start, so ${FROM:0:7} was restored from the kept image.$NOTE See the log."; fi
say "The kept image did not start (or there was none); rebuilding ${FROM:0:7}"
if build; then finish failed "Rolled back" "The update did not start, so ${FROM:0:7} was restored.$NOTE See the log."; fi
finish failed "Rollback failed" "The update did not start and the rollback also failed: run docker compose logs $SERVICE on the server."

#!/usr/bin/env bash
# Host side of Administration -> Updates. Run every minute from cron (./install.sh --enable-updater).
# The editor only drops a request file in ./update; this script (running as you, on the host) does the work:
#   git pull --ff-only, docker compose up -d --build, wait for the editor to answer, and roll back to the previous commit if it does not.
# Nothing the editor writes is ever executed or used as a path: the request is "go", an id made of [A-Za-z0-9_-], and an optional
# target that is checked against a strict pattern here (main, or a release tag vYYYY.WW) before it is used, always quoted.
# A release target tries the signed container image from GHCR first (cosign-verified, see docs/DEPLOY.md) and falls back to a source build.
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
HASTARGET=0; grep -q '"target"' "$REQ" 2>/dev/null && HASTARGET=1
TARGET=$(head -c 2000 "$REQ" 2>/dev/null | sed -n 's/.*"target"[[:space:]]*:[[:space:]]*"\([^"]\{0,60\}\)".*/\1/p' | head -1)
rm -f "$REQ"; [ -n "$ID" ] || exit 0
: > "$LOG"; START=$(now); FROM=$(git rev-parse HEAD 2>/dev/null); TO=""
status() { printf '{"id":"%s","state":"%s","step":"%s","from":"%s","to":"%s","startedAt":"%s","finishedAt":"%s","message":"%s"}\n' "$ID" "$1" "$(clean "$2")" "$FROM" "$TO" "$START" "${4:-}" "$(clean "$3")" | publish status.json; }
FROM_REF=$(git symbolic-ref -q --short HEAD 2>/dev/null || true)
# Put the clone back exactly where it was (same branch, or the same detached commit).
restore_git() { if [ -n "$FROM_REF" ]; then git checkout -q "$FROM_REF" >>"$LOG" 2>&1; else git checkout -q --detach "$FROM" >>"$LOG" 2>&1; fi; git reset --keep "$FROM" >>"$LOG" 2>&1; TO="$FROM"; }
finish() { status "$1" "$2" "$3" "$(now)"; say "$3"; [ "$1" = done ]; exit $?; }
# --wait returns when the editor's own HEALTHCHECK (Dockerfile) passes and fails if it does not within the timeout.
build() { local rel=""; [[ "$TARGET" =~ ^v[0-9]{4}\.[0-9]{2}$ ]] && rel="$TARGET"; GB_RELEASE="$rel" GB_COMMIT=$(git rev-parse HEAD) GB_BUILT=$(now) $DC up -d --build --wait --wait-timeout "${VESTMENT_WAIT_TIMEOUT:-120}" >>"$LOG" 2>&1; }

status running "Fetching" "Update requested"; say "Update $ID requested; currently at ${FROM:0:7}"
if [ "$HASTARGET" = 1 ] && ! [[ "$TARGET" =~ ^(main|v[0-9]{4}\.[0-9]{2})$ ]]; then finish failed "Refused" "The update target is not valid (only main or a release such as v2026.50). Nothing was changed."; fi
git fetch --quiet --tags --force origin >>"$LOG" 2>&1 || finish failed "Fetching" "Could not reach GitHub (git fetch failed). Nothing was changed."
if [[ "$TARGET" == v* ]]; then
  git rev-parse -q --verify "refs/tags/$TARGET^{commit}" >/dev/null 2>&1 || finish failed "Fetching" "Release $TARGET does not exist on GitHub. Nothing was changed."
  git checkout -q --detach "refs/tags/$TARGET" >>"$LOG" 2>&1 || finish failed "Checking out" "Could not switch to $TARGET (local changes?). Nothing was changed: fix the clone on the server and try again."
else
  if [ "$TARGET" = main ] && [ "$FROM_REF" != main ]; then git checkout -q main >>"$LOG" 2>&1 || finish failed "Checking out" "Could not switch to main (local changes?). Nothing was changed."; fi
  git pull --ff-only --quiet >>"$LOG" 2>&1 || { restore_git; finish failed "Pulling" "git pull refused (local changes or diverged history). Nothing was changed: fix the clone on the server and try again."; }
fi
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
    restore_git
    finish failed "Backing up" "Could not back up the database, so the update was stopped. Nothing was changed. See the log."
  fi
else say "No editor image yet; skipping the update backup"; fi
# A release can come as a signed image. The signature is checked on the digest that is then run (never on a tag that could move),
# and any problem (no image, no cosign, bad signature) means a source build, never an unverified image.
PULLED=0
pull_image() {
  local repo="${VESTMENT_IMAGE_REPO:-ghcr.io/personalcyber/vestment}" ref digest
  [[ "$repo" =~ ^[a-z0-9._/:-]+$ ]] || { say "VESTMENT_IMAGE_REPO is not a valid image name; building from source"; return 1; }
  ref="$repo:$TARGET"; status running "Pulling" "Pulling the signed image for $TARGET"
  docker pull -q "$ref" >>"$LOG" 2>&1 || { say "Could not pull $ref; building from source"; return 1; }
  digest=$(docker inspect -f '{{index .RepoDigests 0}}' "$ref" 2>/dev/null); [[ "$digest" =~ ^[a-z0-9._/:-]+@sha256:[0-9a-f]+$ ]] || { say "The pulled image has no digest; building from source"; return 1; }
  if [ "${VESTMENT_VERIFY:-1}" != 0 ]; then
    command -v cosign >/dev/null 2>&1 || { say "cosign is not installed, so the image cannot be verified; building from source (install cosign, or set VESTMENT_VERIFY=0 in update/updater.env to skip the check)"; return 1; }
    cosign verify "$digest" --certificate-identity-regexp "${VESTMENT_COSIGN_IDENTITY:-^https://github.com/personalcyber/vestment/\.github/workflows/release\.yml@.*}" --certificate-oidc-issuer https://token.actions.githubusercontent.com >>"$LOG" 2>&1 \
      || { say "The image signature did NOT verify; refusing to run it and building from source"; return 1; }
    say "Image signature verified ($digest)"
  else say "Signature check is switched off (VESTMENT_VERIFY=0)"; fi
  docker tag "$digest" "$IMAGE" >>"$LOG" 2>&1
}
deploy() { if [ "$PULLED" = 1 ]; then $DC up -d --no-build --wait --wait-timeout "${VESTMENT_WAIT_TIMEOUT:-120}" >>"$LOG" 2>&1; else build; fi; }
if [[ "$TARGET" == v* ]] && [ "${VESTMENT_PULL_IMAGE:-1}" != 0 ] && pull_image; then PULLED=1; fi
status running "Building" "Starting ${TO:0:7} (this takes a minute or two)"; say "Moved ${FROM:0:7}..${TO:0:7}${TARGET:+ ($TARGET)}; $([ "$PULLED" = 1 ] && echo "starting the verified image" || echo building)"
if deploy; then finish done "Done" "Updated ${FROM:0:7} to ${TO:0:7}"; fi
say "The new version did not come up; rolling back to ${FROM:0:7}"; status running "Rolling back" "The new version did not start; rolling back"
restore_git
NOTE=""; [ -n "$BACKUP" ] && NOTE=" The database was not restored; the backup taken before the update is backups/$BACKUP in the data volume."
# The kept image comes back without a build; with none, rebuild the old commit.
if [ -n "$PREV" ] && docker tag "$PREV" "$IMAGE" >>"$LOG" 2>&1 && $DC up -d --no-build --wait --wait-timeout "${VESTMENT_WAIT_TIMEOUT:-120}" >>"$LOG" 2>&1; then
  finish failed "Rolled back" "The update did not start, so ${FROM:0:7} was restored from the kept image.$NOTE See the log."; fi
say "The kept image did not start (or there was none); rebuilding ${FROM:0:7}"
if build; then finish failed "Rolled back" "The update did not start, so ${FROM:0:7} was restored.$NOTE See the log."; fi
finish failed "Rollback failed" "The update did not start and the rollback also failed: run docker compose logs $SERVICE on the server."

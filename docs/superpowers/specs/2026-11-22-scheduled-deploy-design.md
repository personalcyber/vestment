# Scheduled deploy (keep event pages fresh)

Status: awaiting approval. Size: small project, short design.

## Intent and why
Calendar and event sections are rendered into the theme at build time (`gcal.warm()` in `app.ts`, run by the deploy pipeline). A deployed site therefore goes stale in two ways: the Google feed changes, or time passes and past events should drop off. Today only a manual deploy fixes it. Goal: the editor redeploys a theme to its site on a schedule, only when the built output actually changed.

## Goals
- Per theme (linked site): enable, interval, mode, status, "Run now".
- Reuse the existing deploy pipeline; no second code path for uploading.
- Skip the upload when the build output is identical to the last deploy.
- Every automatic run is audit-logged and visible in the UI.

## Non-goals
- Cron expressions, per-section schedules, multi-site fan-out.
- Runtime (visitor-side) refresh, or events stored as Ghost content (considered, rejected: see Approaches).
- AI assistant / MCP tool for this (the assistant is told it cannot deploy).

## Anti-goals (failure even if it "works")
- Publishing half-finished edits nobody chose to publish.
- Replacing a different theme that is live on the site (FR-DP-04 still holds).
- Hammering Ghost with identical uploads, or retrying a broken deploy forever.

## Approaches considered
1. **In-editor scheduler, redeploy through the pipeline (chosen).** Simple, reuses everything. Cost: a full zip upload per real change; editor must be running.
2. External cron calling `POST /api/themes/:id/deploy`: already works, no UI or change detection. Stays available, documented.
3. Visitor-side JS fetching events from the editor: fresh, but needs a public endpoint, no SEO, no-JS gap.
4. Events as Ghost content read via `{{#get}}`: cheap updates, but breaks self-contained sections; far larger change.

## Design
**Data.** New additive table `auto_deploys(theme_id PK, enabled, every_hours, mode, last_run, last_hash, last_status, last_note, fails, next_due)`. `mode` is `pinned` (default) or `current`. Added to `migrate.ts` so it moves with the install (no secrets in it).

**Scheduler.** One `setInterval` (60 s, `unref`, like `runPurge`) in `createApp`. For each enabled row with `next_due <= now`: run `autoDeploy(themeId)`, then set `next_due = now + every_hours`.

**autoDeploy.**
1. Source document: `pinned` uses the doc of the newest `versions` row with kind `deploy` (written by every manual deploy); if none exists, or mode is `current`, use the working copy.
2. Build with a forced feed refresh, hash the file map. Equal to `last_hash` → record "unchanged", no upload.
3. Otherwise call the existing `startDeploy` with `activate=true`, `confirmReplace=false`, and the source doc. A `live_theme` 409 means another theme is live: record "skipped: another theme is live", do not replace it.
4. Store `last_hash` after every deploy, manual ones included, so a manual deploy resets change detection.
5. Failure: record the error, `fails += 1`; at 3 consecutive failures set `enabled=0` and note why. Success resets `fails`.
6. Audit entries `deploy.auto.done|unchanged|skipped|failed|paused`, actor `system`.

**Intervals.** 1 h, 6 h, 12 h, 24 h, 7 d (minimum 1 h). Default 24 h.

**API and access.** `GET/PUT /api/themes/:id/auto-deploy` and `POST /api/themes/:id/auto-deploy/run`. Both need `theme.deploy` on the site; add `ROUTE_RULES` entries (a test enforces coverage). Scheduler runs as system and skips principal checks.

**UI.** In the deploy dialog, a "Keep this site up to date" block: toggle, interval, mode ("Only refresh calendar data" / "Publish my latest edits too"), last run, next run, result, Run now, and a paused banner with a re-enable button.

## Constraints
- `node:sqlite`, additive migrations only; zod v3; logical-property CSS in any new UI.
- Build output must be deterministic for hashing: the builder must confirm no timestamps or random ids reach the file map (else strip them from the hash, not the output).

## Calls I made (change any)
- Default mode `pinned`, because of the half-finished-edits risk.
- Pause after 3 consecutive failures.
- Minimum interval 1 h; no time-of-day setting.
- No new env var or host cron; runs inside the editor process.

## Left to the builder
Exact UI layout, hash function, naming of audit fields, how `startDeploy` accepts a document override.

## Tests
Injected clock; unchanged build uploads nothing; changed feed uploads once; pinned mode ignores later edits, current mode includes them; other live theme is skipped and not replaced; 3 failures pause; manual deploy resets the hash; route rules and migrate round trip; two builds of one input hash equal.

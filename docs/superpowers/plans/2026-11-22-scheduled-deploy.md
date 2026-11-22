# Scheduled Deploy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The editor redeploys a theme to its linked Ghost site on a schedule, only when the built output changed, so calendar and event pages stay fresh.

**Architecture:** A new `apps/server/src/autoDeploy.ts` holds the per-theme schedule row, content hashing and the run/decision logic, with every side effect injected (testable without Ghost). `app.ts` wires it: `startDeploy` gains a document override and an `auto` flag, three routes expose it, one 60 s timer runs due rows. A small React block in the deploy dialog controls it.

**Tech Stack:** TypeScript ESM, Hono, `node:sqlite`, vitest, React (Vite), Playwright e2e scripts.

**Spec:** `docs/superpowers/specs/2026-11-22-scheduled-deploy-design.md`

## Global Constraints

- Additive migrations only (`CREATE TABLE IF NOT EXISTS`); `node:sqlite`; zod v3.
- Intervals are exactly 1, 6, 12, 24, 168 hours; default 24; default mode `pinned`.
- Pause (enabled = 0, status `paused`) after 3 consecutive failures.
- An automatic run never replaces a different live theme (FR-DP-04), never writes a `deploy` version row, and never runs with `confirmReplace`.
- Configure and run-now need `theme.deploy` on the site; every new route needs a `ROUTE_RULES` entry (`coverage.test.ts` enforces it).
- Audit actions: `deploy.auto.done|unchanged|skipped|failed|paused`, actor `system`.
- Any new CSS uses logical properties only. Commit trailers: `Co-Authored-By` and `Claude-Session` as in CLAUDE.md. Work on branch `scheduled-deploy`; do not open a PR (the user asks for that).

## Review Focus

1. Google unreachable while a run is due: building would drop the events, so the run must be skipped, never pushed (Task 1 and Task 2 tests).
2. A pinned run must not write a `deploy` version, or the pin drifts to the working copy (Task 2 test).
3. Moving an install must not leave schedules enabled on the new editor, or two editors push to one site (Task 3 test).
4. A manual deploy in flight when a run is due: skip quietly, do not count a failure (Task 1 and Task 2 tests).
5. Theme with no linked site, or an editor that was off for days: skip with a note, and run once, not once per missed slot (Task 1 and Task 2 tests).

---

### Task 1: Schedule store and run logic

**Files:**
- Modify: `apps/server/src/db.ts` (add table next to `deploys`, line ~24)
- Create: `apps/server/src/autoDeploy.ts`
- Test: `apps/server/test/autodeploy.test.ts`

**Interfaces:**
- Produces (all exported from `autoDeploy.ts`):
  - `AUTO_INTERVALS = [1, 6, 12, 24, 168] as const`; `type AutoMode = "pinned" | "current"`; `type AutoStatus = "done" | "unchanged" | "skipped" | "failed" | "paused"`.
  - `interface AutoRow { themeId: string; enabled: boolean; everyHours: number; mode: AutoMode; lastRun: number | null; lastHash: string | null; lastStatus: AutoStatus | null; lastNote: string | null; fails: number; nextDue: number | null }`
  - `hashFiles(files: Files): string` (`Files` from `@ghost-editor/core`)
  - `getAuto(db: DatabaseSync, themeId: string): AutoRow`
  - `putAuto(db, themeId, patch: Partial<{ enabled: boolean; everyHours: number; mode: AutoMode }>, now: number): AutoRow`
  - `recordHash(db, themeId: string, hash: string): void`
  - `dueThemeIds(db, now: number): string[]`
  - `interface AutoDeps { source(mode: AutoMode): Theme | null; prepare(doc: Theme): Promise<{ hash: string; warnings: string[] }>; deploy(doc: Theme): Promise<{ result: "done" } | { result: "other-live-theme"; liveTheme: string } | { result: "busy" } | { result: "no-site" } | { result: "failed"; error: string }>; audit(action: string, detail: Record<string, unknown>): void }` — `deploy` is responsible for calling `recordHash` itself (the pipeline does, Task 2); `source` returns null when no document exists.
  - `runAuto(db, themeId: string, deps: AutoDeps, now: number): Promise<AutoRow>`

- [ ] **Step 1: Write failing tests** in `autodeploy.test.ts` using `openDb(":memory:")`, a themes row inserted directly, and fake `AutoDeps`:
  - `getAuto` on a theme with no row returns `{ enabled: false, everyHours: 24, mode: "pinned", fails: 0, lastHash: null, ... }`.
  - `putAuto` with `{ enabled: true, everyHours: 6 }` at `now=1000` gives `nextDue = 1000 + 6*3600_000`; `everyHours: 5` throws; `dueThemeIds` returns the id only when `nextDue <= now` and enabled.
  - `hashFiles` is equal for two Maps with the same entries in different insertion order, and differs when one byte of one file differs.
  - `runAuto`: prepare hash equals `lastHash` → `lastStatus "unchanged"`, `deploy` not called, `nextDue = now + interval`.
  - hash differs → `deploy` called once with the prepared doc, `lastStatus "done"`, `fails` 0.
  - `prepare` returns a non-empty `warnings` → `lastStatus "skipped"`, note contains the warning text, `deploy` not called, `fails` unchanged.
  - `deploy` returns `busy`, `other-live-theme` (note names the live theme), `no-site` → `skipped`, `fails` unchanged.
  - `deploy` returns `failed` three times (calling `runAuto` three times) → fails 1, 2, 3; after the third `enabled === false`, `lastStatus "paused"`, audit `deploy.auto.paused`; a `done` in between resets `fails` to 0.
  - `nextDue` far in the past (editor off for days) → one `runAuto` sets `nextDue = now + interval` (single catch-up).
  - `source` returns null → `skipped` with a note, no throw.
- [ ] **Step 2: Run** `npx vitest run apps/server/test/autodeploy.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement.** Table `auto_deploys(theme_id TEXT PRIMARY KEY REFERENCES themes(id) ON DELETE CASCADE, enabled INTEGER NOT NULL DEFAULT 0, every_hours INTEGER NOT NULL DEFAULT 24, mode TEXT NOT NULL DEFAULT 'pinned', last_run INTEGER, last_hash TEXT, last_status TEXT, last_note TEXT, fails INTEGER NOT NULL DEFAULT 0, next_due INTEGER)`. `hashFiles`: sha256 over files sorted by path, feeding path, a length prefix and the bytes (strings as UTF-8). `putAuto` upserts, sets `nextDue = now + everyHours*3600_000` whenever it enables or changes the interval, and resets `fails` to 0 when it enables. `runAuto` order: `source` → `prepare` → warnings skip → hash compare → `deploy`; every outcome sets `last_run`, `next_due`, `last_status`, `last_note` and calls `deps.audit`. Plain-words notes.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat: scheduled deploy store and run logic` (add `db.ts`, `autoDeploy.ts`, test).

### Task 2: Wire into the server

**Files:**
- Modify: `apps/server/src/app.ts` (`startDeploy` ~line 940, `DeployIn` ~1026, new routes near `handleDeploy`, timer near `runPurge` line ~1051, return at ~1593)
- Modify: `apps/server/src/access.ts` (ROUTE_RULES, before the generic `WRITE .../themes/:id` rule)
- Test: `apps/server/test/api.test.ts` (new `describe("scheduled deploy")` reusing `setup()`, the mock Ghost and `mockUrl`; extend the mock's themes list so the deployed slug can be reported as active)

**Interfaces:**
- Consumes: Task 1 exports.
- Produces:
  - `startDeploy(themeId, siteId, activate, confirmReplace, by, applyRoutes?, createPages?, opts?: { doc?: Theme; auto?: boolean })`: with `opts.doc` the build, slug and menu/redirect steps use that doc instead of the working copy; with `opts.auto` the `saving` step is `skip`ped (note "Automatic run: saved versions left as they are") so no `versions` row is written. After the `uploading` step succeeds, if `sid === row.site_id`, call `recordHash(db, themeId, hashFiles(built.files))` (manual deploys too).
  - Routes: `GET /api/themes/:id/auto-deploy` → `AutoRow` JSON (camelCase); `PUT` body `{ enabled?, everyHours?, mode? }` validated by zod (`everyHours` one of `AUTO_INTERVALS`) → `AutoRow`; `POST /api/themes/:id/auto-deploy/run` → `AutoRow` after one `runAuto` ignoring due time.
  - `createApp` returns `Object.assign(app, { autoDeployTick: (at?: number) => Promise<void> })`; the timer calls it every 60 s (`unref`), guarded so a tick never overlaps a running one. Add `AppDeps.autoDeployTickMs?: number` (0 disables the timer; tests use 0).
  - The `AutoDeps` wiring: `source` is `loadTheme` doc for `current`, or the newest `versions` row with `kind='deploy'` parsed with `Theme.parse` for `pinned` (falling back to the working copy when none); `prepare` runs `warmAll(doc, sid, true)` then `build` + `addManifest` + `hashFiles`, returning the warnings; `deploy` calls `startDeploy(..., true, false, "system", false, false, { doc, auto: true })`, awaits `done`, maps status `failed` → `failed`, the 409 `live_theme` HttpError → `other-live-theme`, the 409 "already running" → `busy`, a theme with no `site_id` → `no-site`; `audit` calls the existing `audit("system", "deploy.auto." + action, detail)`.

- [ ] **Step 1: Write failing tests** in the new describe:
  - GET returns the defaults; PUT `{ enabled: true, everyHours: 6, mode: "current" }` round-trips; `everyHours: 5` → 400.
  - An `editor`-role member gets 403 on PUT and on `/run` (look at `access.test.ts` for how members are created).
  - After a manual deploy (`confirmReplace: true`, mock reports the slug active), `/run` → `lastStatus "unchanged"` and no upload request received. This also proves build hashing is deterministic.
  - Pinned: edit the working copy via `/commands` after the manual deploy; `/run` stays `unchanged`; switch to `current`; `/run` → `done` and an upload happened. After the pinned run, no new `versions` row with kind `deploy` exists (count before and after).
  - Feed change: theme with a section using `googleCalendar`, `fetchIcs` dep returning feed A, manual deploy, then feed B → `/run` → `done`; then `fetchIcs` throws → `/run` → `skipped` with no upload (see `gcal.test.ts` for the dep).
  - Another theme live (mock lists a different active theme, no prior manual deploy of this slug) → `skipped`, no upload, no 409 surfaced.
  - A manual deploy in flight (start with `wait: false`, then `/run`) → `skipped`, `fails` 0.
  - Site unlinked (`siteId` null) → `/run` → `skipped`, no throw.
  - Three failing uploads (mock returns 500 for upload) → `paused`, `enabled false`.
  - `autoDeployTick(at)` with two enabled themes, only one due → only that one runs; a second tick call with the same `at` does not re-run it.
- [ ] **Step 2: Run** `npx vitest run apps/server/test/api.test.ts -t "scheduled deploy"`. Expected: FAIL (404 routes).
- [ ] **Step 3: Implement** as in Interfaces. `access.ts` rule: `R("WRITE", /^\/api\/themes\/([^/]+)\/auto-deploy(\/run)?$/, "theme", "theme.deploy")` placed before the generic theme write rule. The hash is taken after `addManifest` so model edits count.
- [ ] **Step 4: Run** the focused tests, then `npx vitest run apps/server/test/access.test.ts apps/server/test/coverage.test.ts` and `npx tsc --noEmit`. Expected: PASS, no type errors.
- [ ] **Step 5: Commit** `feat: scheduled deploy routes, timer and pipeline hooks`.

### Task 3: Move an install

**Files:**
- Modify: `apps/server/src/migrate.ts` (collect near line 35, import near line 107)
- Test: `apps/server/test/migrate.test.ts`

**Interfaces:** Consumes the `auto_deploys` table. Produces export/import of its rows with theme ids remapped like `versions`.

- [ ] **Step 1: Write failing test:** enable a schedule on a theme, export, import into a fresh app, assert the row exists with the same `everyHours` and `mode` but `enabled === false` and `nextDue` null.
- [ ] **Step 2: Run** `npx vitest run apps/server/test/migrate.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** collect `data.auto_deploys` inside the `g.themes` branch; on import insert only for imported theme ids with `enabled=0`, `fails=0`, `next_due=NULL`, `last_hash` kept. Own call: schedules come across switched off, so two editors never push to one site; the UI tells the user.
- [ ] **Step 4: Run** the migrate tests. Expected: PASS.
- [ ] **Step 5: Commit** `feat: schedules travel with an install move, switched off`.

### Task 4: Deploy dialog block, e2e and docs

**Files:**
- Create: `apps/web/src/AutoDeploy.tsx`, `scripts/e2e-m60.cjs`
- Modify: `apps/web/src/Editor.tsx` (inside the deploy modal after the routes checkbox, ~line 411, only when `view.siteId`), `apps/web/src/styles.css` (logical properties only), `docs/USER-GUIDE.md`, `docs/SPEC.md` (next free FR-DP number), `docs/DEPLOY.md` (cron alternative: `POST /api/v1/themes/:id/deploy` with an API token), `CLAUDE.md` (add `m60` to the self-contained script list)

**Interfaces:** Consumes the three routes from Task 2 via the existing `api` helper in `apps/web`. Produces `AutoDeploy({ themeId, disabled }: { themeId: string; disabled: boolean })`.

- [ ] **Step 1: Write `e2e-m60.cjs`** modelled on `scripts/e2e-m48.cjs` (spawn own server on port 4860, mock Ghost whose themes list reports the deployed slug active, create site and theme through the API, Playwright): open Deploy, tick "Keep this site up to date", choose "Every 6 hours", Save; reload and see it persisted; click Run now and see "Nothing changed" or "Deployed" text; no page errors. Run it now and confirm it FAILS (control missing): `NODE_PATH=/home/johntheadmin/.npm/_npx/e41f203b7505f1fb/node_modules node scripts/e2e-m60.cjs`.
- [ ] **Step 2: Implement `AutoDeploy.tsx`:** toggle, interval select (1 hour, 6 hours, 12 hours, daily, weekly), mode select ("Only refresh calendar data" for pinned, "Publish my latest edits too" for current), last run, next run, last result in words, Run now button, a paused banner with a re-enable button, and a one-line note that schedules arrive switched off after moving an install. Controls disabled when `disabled` (viewer/editor roles, same rule as the Deploy button).
- [ ] **Step 3: Rebuild and re-run:** `npm run build:web`, the e2e script, `npx tsc --noEmit`. Expected: `E2E-M60 PASS`.
- [ ] **Step 4: Docs.** USER-GUIDE paragraph (what it does, the two modes, why runs can say "skipped", pause after 3 failures); SPEC requirement; DEPLOY.md cron alternative; CLAUDE.md list.
- [ ] **Step 5: Full suite** `npx vitest run`. Expected: all pass (report any pre-existing failure by name).
- [ ] **Step 6: Commit** `feat: keep-this-site-up-to-date control, e2e and docs`.

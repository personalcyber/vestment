# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

A self-hosted visual editor for Ghost themes. npm workspaces, ESM, Node ≥ 22.17 (uses the experimental `node:sqlite`). Terms are defined in `GLOSSARY.md` (use its words; "editor", "site", "theme" and "live" each have two senses there). The spec is `docs/SPEC.md`, the plan and per-milestone status `docs/ROADMAP.md`, the honest list of what is and isn't proven `docs/NFR-AUDIT.md`. Everything has only ever been tested against mock Ghost / LLM / Google servers.

## Commands

```bash
npm install && npm run build:web        # web build is served by the server from apps/web/dist
npm run dev:server                      # tsx apps/server/src/main.ts → http://127.0.0.1:4747, data in ./data
npm run dev:web                         # Vite, proxies /api
npm test                                # vitest: packages/*/test + apps/server/test (includes the gscan validator gate)
npx vitest run apps/server/test/api.test.ts -t "public API v2"     # one file / one test
./install.sh                            # guided server install: asks questions, writes .env, starts Docker (+ Caddy or a Cloudflare tunnel); --yes/--dry-run for scripts
npm run typecheck                       # = npx tsc --noEmit (one root tsconfig covers core, server, web)
node scripts/sweep.cjs [type-or-prefix…]   # ~10 min: every section × 3 widths × light/dark; exit 1 on any finding
node scripts/alignment-audit.cjs [type…]   # off-centre content inside centred containers (needs the sweep fixtures: GB_SWEEP_DIR=<dir>, see sweep below); exit 1 on any finding
npx tsx scripts/missing-classes.ts      # gb- classes used in markup with no CSS rule
npx tsx scripts/css-collisions.ts       # CSS classes defined by more than one section
node scripts/docs-screenshots-pages.cjs   # regenerates docs/img 22, 23, 26 (speed test, SEO audit, bulk editor pages); the full docs-screenshots.cjs is stale past step 15
node scripts/install-screenshots.cjs    # regenerates docs/img/27-30 (runs the real install.sh in a pty with stand-in docker/git/curl)
```

Browser scripts (`scripts/e2e-*.cjs`) need Playwright, which is **not** a repo dependency: run with `NODE_PATH=/opt/node-tools/node_modules node scripts/<name>.cjs`. Two kinds:
- **Fresh-server** scripts (`e2e`, `m1`, `m1b`, `m2`, `m2b`, `m3`, `m4`, `m9`, `m16`, `m18`, `m25`, `m26`, `m28`, `m29`, `m30`, `m33`, `m34`, `m41`, `m62`, `m63`, `m66`, `m67`, `m68`) expect an empty server already running on :4747 and create the owner account themselves. Start one per script: `rm -rf /tmp/x; VESTMENT_DATA=/tmp/x PORT=4747 npx tsx apps/server/src/main.ts &`, run the script, kill it.
- **Self-contained** scripts (`m5`–`m8`, `m10`–`m15`, `m17`, `m19`–`m24`, `m27`, `m31`, `m32`, `m35`, `m36`, `m37`, `m38`, `m39`, `m40`, `m42`, `m43`, `m44`, `m45`, `m46`, `m47`, `m48`, `m49`, `m50`, `m51`, `m52`, `m53`, `m54`, `m55`, `m56`, `m57`, `m58`, `m59`, `m60`, `m61`, `m64`, `m65`, `m71`) spawn their own server/mocks or render generated theme output directly.
The editor has no native `confirm`/`prompt`: drive its dialogs with `answer`/`autoAccept` from `scripts/ui-dialogs.cjs`. Run them from the repo root. Rebuild the web app (`npm run build:web`) before UI scripts. To run a script in another engine: `GB_BROWSER=webkit|firefox NODE_OPTIONS="-r ./scripts/pw-browser.cjs" NODE_PATH=… node scripts/<name>.cjs` (`sweep.cjs` takes `GB_SWEEP_DIR` for its fixtures: `npx tsx scripts/fixtures-sweep.ts <dir>`).

## Architecture

**One model, many surfaces.** A theme is a JSON document (`packages/core/src/model.ts`) edited only through pure commands (`commands.ts` → `applyCommand`; atomic, validated by re-parsing the whole `Theme`, one undo step per batch). The editor UI, the in-app AI assistant, the MCP server (`POST /mcp`) and the REST API (`/api/v1/tools/<name>`, OpenAPI generated from it) all drive the same `Command` union through one tool registry (`apps/server/src/tools.ts`). Adding a capability usually means: a command in core, a tool in `tools.ts` (+ an entry in `TOOL_EXAMPLES` in `app.ts`, which a test checks), and a UI control.

**Sections are data-driven.** `packages/core/src/registry.ts` collects `SectionDef`s (`sections/*.ts`): zod schema (extending `Common`), `render(settings, ctx)` returning Handlebars-ready HTML, and `css`. The engine (`engine.ts`, `buildTheme`) turns a `Theme` into a Ghost theme file map (templates, CSS, `MAIN_JS`, routes.yaml, robots.txt, llms.txt, custom-*.hbs). `preview.ts` renders those same Handlebars templates in-process with emulated Ghost helpers (`foreach`, `get`, `prev_post`, …) for the editor preview. Settings forms in the editor are generated from the zod schemas (`introspect.ts`); keys ending in `Icon` get the icon picker, `image`/`photo`/`avatar` get the image picker.

Rules that bite when adding or changing sections:
- Section CSS is only emitted when the section is on a page, so anything shared between sections must live in `css.ts` (`SHARED_CSS`, `MEMBERS_FORM_CSS`, base). `library.test.ts` fails if any `gb-*` class in generated markup lacks a CSS rule (JS-only hooks are allow-listed in its `HOOKS` regex). Use a unique class prefix per section.
- CSS must use logical properties only (lint test) so RTL works. Text colours come from tokens (`--gb-text/--gb-muted/--gb-link/--gb-ok…`), never `--gb-brand` for text (`--gb-link` adapts to light/dark/pale brands); status colours via tokens.
- Every section must pass Ghost's real validator (`gscan`) on every page it allows (`library.test.ts`); post-only data (`{{#post}}`, `prev_post`, comments) must be wrapped in `{{#post}}`.
- Escape all user text with `esc()`; `url()` for hrefs (rejects `javascript:` etc.). Visitor-facing words go through `ctx.t()` and `DEFAULT_STRINGS`.
- Template literals in `mainJs.ts` (`MAIN_JS`, the theme's client script, used by `engine.ts`) eat backslashes: regexes there need doubled `\\s`.
- `Common` settings (width, background, sizing, phone-only padding, reveal, hide-on) apply to every page section via `helpers.ts::wrap()`.
- Buttons: use `button()`/`btnParts()` from `sections/helpers.ts` (icons before/after/only); icon set is generated (`scripts/gen-icons.mjs`, Lucide).

**Custom page templates.** `theme.pages` has the fixed page types plus `custom-<slug>` keys (zod `catchall`), with names/accent colour in `theme.customTemplates`; a `superRefine` keeps them in sync. Anything iterating pages should use `Object.keys/values(theme.pages)`, not `PAGE_TYPES`; section-fit checks map `custom-*` to the `page` kind.

**Server (`apps/server/src/app.ts` holds the remaining routes: themes and theme import, build/preview/export, deploy and scheduled deploy, the services layer, MCP, public API v1).** Domain routes live in `mountXRoutes({ … })` modules that `createApp` calls with only the helpers they need, at the spot the routes used to be: `formsRoutes.ts` (forms, waitlist, `/e/missing`), `imageRoutes.ts` (assets, fonts, integrations, photo/logo search), `auditRoutes.ts` (SEO audit and fixes), `siteRoutes.ts` (site connections, live data, site settings, bulk edit, sample content), `aiRoutes.ts` (assistant model settings and chat), `templateRoutes.ts` (starter gallery), `themeStoreRoutes.ts` (Wardrobe of saved sections, version history), `auditLogRoutes.ts` (audit log views, export, purge), `speedRoutes.ts` (page-speed test), plus the older `userRoutes`/`mfaRoutes`/`passkeyRoutes`/`tokenRoutes`/`migrateRoutes`. A module returns the few helpers others still need (for example `conn`, `llmConfig`, `readAsset`). Hono runs the first matching route, so registration order is behaviour: `apps/server/test/routes.test.ts` pins the full route list against `routes.snap.txt`. Moving routes must leave it unchanged; for an intended route change run `npx vitest run apps/server/test/routes.test.ts -u` and commit the snapshot. Pass helpers that are defined later in `createApp` (for example `kvGet`, `llmConfig`, `staffToken`) as small wrappers (`(k) => kvGet(k)`) so they are looked up when used. Hono + `node:sqlite` (`db.ts` migrations are additive `CREATE IF NOT EXISTS`). Auth is session cookie + `x-gb-csrf` header, or the bearer API token (sha256 stored). Credentials are AES-256-GCM encrypted with a KEK (`crypto.ts`). `ghost.ts` is a hand-rolled Admin API client (JWT HS256). Deploy is a background 9-step pipeline with soft-failing optional steps and a 409 `live_theme` confirmation before replacing the live theme. Public (unauthenticated) endpoints are only `/f/:formId` (forms/waitlist/RSVP; entries failing the automatic checks are stored with `status=spam`, not dropped) and `/f/:formId/t` (signed time-to-submit token), `/e/missing` (404 beacon) and `/api/health`; they are origin-checked against connected sites, size-capped and rate-limited. Content-addressed uploads are validated by magic bytes (`imageInfo` in core; SVG deliberately refused). `build()` in `app.ts` minifies for deploy/export; previews are unminified and served with a restrictive CSP and iframe sandbox (no inline scripts).

**Audit / SEO.** `audit.ts` crawls a live site and emits issues; fixes are suggested then applied only after approval (text via LLM, redirects/headings applied to the linked theme, og_image/settings to Ghost). Findings that live in the theme use `focus.ts` (`findSectionFor`, `missingAlts`, `headingCommands`) to select the offending section in the editor.

**Web app (`apps/web`).** Vite + React, no router/state library; `Editor.tsx` (editor shell) and `App.tsx` (dashboard shell) hold the screens' state; their panels and modals live in `editor/` and `dashboard/`, shared UI primitives in `ui/` (`docs/DESIGN-STANDARD.md`). It talks to `/api` only and imports just two dependency-free files from core by relative path (`contrast.ts`, `pagecheck.ts`) — don't import `@ghost-editor/core` itself into the browser bundle.

**Phone check / sweep share one definition** of page checks (`packages/core/src/pagecheck.ts`, shipped as source text and run via `new Function`). Screenshots (`screenshots.ts`) need an optional Playwright + Chromium and block every request except the page's own theme files.

## Conventions and gotchas

- Licence: the product is Apache-2.0 (`LICENSE`, `NOTICE`, `"license"` in every package.json); `apps/server/test/licenses.test.ts` fails on any dependency that is not permissive (documented exceptions: libvips LGPL via sharp, caniuse-lite CC-BY, see `docs/THIRD-PARTY.md`).
- Editor UI (`apps/web`) follows `docs/DESIGN-STANDARD.md`: tokens in `styles.css`, no new literal colours/radii/px font sizes, no native `confirm`/`prompt`/`alert`, no inline `style`, no plain `<button>` (use `Button`, or mark a deliberately raw one `/* ui-raw: why */` in its tag; in browser scripts select it as `button:is(.primary,.ui-btn--primary)`). `apps/server/test/uistandard.test.ts` enforces this (every count in `apps/web/ui-legacy.json` is 0; a new violation fails the test). A runtime-dependent inline style needs a `/* ui-dynamic: why */` comment on the same line.
- zod is pinned to v3 everywhere (a v4 install once shadowed it); keep one copy.
- Tests build real theme output and assert on it; browser scripts use generated fixtures (`scripts/fixtures-*.ts`) rather than mocks of the engine.
- Env vars are listed in `docs/DEPLOY.md` (`VESTMENT_PUBLIC_URL` is required for forms/RSVP/404 reports to work on deployed themes).
- Commit trailers used in this repo: `Co-Authored-By` and `Claude-Session`; develop on the branch given by the environment and push it directly.
- Move an install: `migrate.ts` (collect/export/import, decrypt then re-encrypt secrets under the target KEK), `bundle.ts` (passphrase seal), `migrateRoutes.ts` (`/api/migrate/*`, public `/api/auth/setup-import` only while no users exist). New tables or secrets need adding to `migrate.ts`; `migrate.test.ts` covers the round trip.
- Ports: `docker-compose.yml` publishes nothing; `docker-compose.override.yml` (auto-loaded) publishes 4747 for none mode. `install.sh` sets `COMPOSE_FILE=docker-compose.yml` for caddy/tunnel so those never publish; their health check runs inside the container (`dc exec`).
- In-app update: `updates.ts` (status + request file only; the editor never runs git or Docker), `deploy/updater.sh` (host cron job: pull, rebuild, health check, rollback; tested with stand-in git/docker in `updater.test.ts`), `./install.sh --enable-updater`. Builds carry their commit via `GB_COMMIT` (Dockerfile ARG); rebuild commands should pass it.
- Accounts: `auth.ts` (principals, sessions), `access.ts` (`ROUTE_RULES` decides every `/api` route; add one for any new route, a test enforces it), `userRoutes.ts`, `mfaRoutes.ts`, `passkeyRoutes.ts`, `tokenRoutes.ts`, `auditlog.ts` (hash chain). `e2e-m40` needs `http://localhost:4747`.
- Form CAPTCHA: `captcha.ts` (self-hosted proof-of-work challenge, Turnstile/hCaptcha verification; secrets are `integration_*` kv keys, the default provider is kv `captcha_default`), challenge route `GET /f/:formId/captcha` in `formsRoutes.ts`, widget markup in `sections/forms.ts` (the provider script address is in the markup, never in `MAIN_JS`, so a theme without CAPTCHA names no other host; NFR-02 test). Browser check `scripts/e2e-m71.cjs` (self-contained).

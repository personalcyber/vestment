# Theme importer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let an editor pull a GhostBuilder-built theme (sections, design settings, pictures) back from a mapped Ghost site as an editable copy, for a second editor or recovery.

**Architecture:** Every deploy and export adds a root-level `ghostbuilder.json` manifest (format version, stored theme model, picture metadata) to the zip. A new server service lists a site's installed themes, downloads one through Ghost's Admin API, validates the zip and manifest, restores the pictures into the asset store by content hash and creates a linked local theme. One tool serves the UI, REST and MCP.

**Tech Stack:** TypeScript (ESM, Node >= 22.17), zod v3, fflate (already used for zipping), Hono, `node:sqlite`, vitest, React (apps/web).

**Spec:** `docs/superpowers/specs/2026-11-20-theme-importer-design.md`

## Global Constraints

- Manifest file is `ghostbuilder.json` at the zip root, never under `assets/` (Ghost serves `assets/` publicly).
- Manifest content: `{ format: 1, generator, theme: <stored model>, images: { "<hash>.<ext>": { alt, credit } } }`; the importer refuses a `format` greater than 1.
- No credentials, tokens, keys or session data in the manifest.
- Import only creates a new local theme (a copy, linked to the site); it never overwrites a theme and never activates anything on Ghost.
- A theme with no manifest is reported as not importable; no guessing from generated HTML.
- The manifest holds the stored model, not the build-time one (`withCal` bakes calendar events into a copy); previews never include it.
- The zip must still pass Ghost's validator (gscan) with the extra root file.
- Zip limits (builder's call, suggested): 50 MB total uncompressed, 5,000 entries; pictures re-checked with `imageInfo`; SVG refused; entry names with `..`, a leading `/` or backslashes are rejected.
- Every new `/api` route needs a `ROUTE_RULES` entry (a test enforces it); new tools need a `TOOL_EXAMPLES` entry in `app.ts` (a test checks it).
- CSS and UI follow existing conventions (logical properties only); commit trailers `Co-Authored-By` and `Claude-Session`.

## Review Focus

1. A zip with an entry like `../x` or `/etc/x`, or backslashes: rejected, nothing written to disk or the database.
2. A zip declaring a huge uncompressed size or too many entries: rejected before inflating.
3. A manifest whose `theme` fails the `Theme` schema, or whose `format` is newer: clear message, no theme created.
4. A picture in the zip that is not a supported image (or is an SVG): skipped with a warning; the theme still imports.
5. Importing the same theme twice, or a name that already exists: the second copy gets a numeric suffix; the first is untouched.
6. A site theme without a manifest: listed as not importable; direct import returns 422. Ghost refusing the download (403/404): a clear message, not a 500.

---

### Task 1: Manifest module (core)

**Files:**
- Create: `packages/core/src/manifest.ts`
- Modify: `packages/core/src/index.ts` (export it)
- Test: `packages/core/test/manifest.test.ts`

**Interfaces:**
- Produces:
  - `export const MANIFEST_FILE = "ghostbuilder.json"` and `export const MANIFEST_FORMAT = 1`
  - `export type ImageMeta = { alt: string; credit: string }`
  - `export function withManifest(files: Files, theme: Theme, imageMeta: (file: string) => ImageMeta | undefined): void`: adds `ghostbuilder.json` to `files` (images listed are the `asset:` files the theme references that exist under `assets/images/`).
  - `export type ReadResult = { ok: true; theme: Theme; images: Map<string, { bytes: Uint8Array } & ImageMeta> } | { ok: false; reason: "not-a-zip" | "no-manifest" | "unsafe" | "too-large" | "bad-manifest" | "newer-format"; message: string }`
  - `export function readManifest(zip: Uint8Array, limits?: { bytes?: number; entries?: number }): ReadResult`
- Consumes: `Theme` (model.ts), `Files` (engine.ts), fflate `unzipSync`.

- [ ] **Step 1: Write the failing tests** in `manifest.test.ts`: (a) round trip: build a template theme, `withManifest`, `zipFiles`, `readManifest` returns `ok` with an equal `theme` and the referenced picture bytes and alt text; (b) the manifest file is at the root and absent from `assets/`; (c) one test per Review Focus line 1 to 3 (entry `../evil`, absolute entry, declared size above the limit, entries above the limit, `format: 2`, invalid theme) each returning the matching `reason`; (d) a zip with no manifest returns `no-manifest`; random bytes return `not-a-zip`.
- [ ] **Step 2: Run** `npx vitest run packages/core/test/manifest.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** both functions. `readManifest` uses `unzipSync(zip, { filter })` where the filter rejects unsafe names and entries over the size limit using `originalSize` before inflating, and counts entries; parse JSON, check `format`, validate `theme` with `Theme.parse` (use `safeParse`), and collect only the images the manifest names from `assets/images/`.
- [ ] **Step 4: Run** the same command. Expected: PASS. Then `npx tsc --noEmit`.
- [ ] **Step 5: Commit** `feat(core): theme manifest module`.

### Task 2: Embed the manifest on deploy and export (server)

**Files:**
- Modify: `apps/server/src/app.ts` (`exportZip` ~line 835, the deploy `building` step ~line 880)
- Test: `apps/server/test/api.test.ts` (extend) and `apps/server/test/library.test.ts` (gscan with manifest)

**Interfaces:**
- Consumes: `withManifest`, `MANIFEST_FILE` (Task 1); `loadTheme(id).doc` (the stored model); the `assets` table (`alt`, `credit`).
- Produces: `const addManifest = (files: Files, doc: Theme) => void` inside `app.ts`, used by both paths; the stored `doc`, not `withCal(doc)`, goes into the manifest.

- [ ] **Step 1: Write failing tests:** export zip for a theme with a picture contains `ghostbuilder.json` at the root, `readManifest` of it returns the theme with its alt text; the manifest's `theme` equals the stored model (no baked calendar events); the file is not under `assets/`; a deploy to the mock Ghost uploads a zip that contains it; `validateTheme` (gscan) still passes with it.
- [ ] **Step 2: Run** `npx vitest run apps/server/test/api.test.ts -t manifest`. Expected: FAIL.
- [ ] **Step 3: Implement** `addManifest` and call it after `build(...)` in `exportZip` and in the deploy `building` step (before validation and zipping). Previews and `build()` itself stay unchanged.
- [ ] **Step 4: Run** the new tests and `npx vitest run apps/server/test/library.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(server): include the theme manifest in deploys and exports`.

### Task 3: List and import service, routes and access rules (server)

**Files:**
- Modify: `apps/server/src/ghost.ts` (add `downloadTheme`), `apps/server/src/app.ts` (routes, `importSiteTheme`), `apps/server/src/access.ts` (rule)
- Test: `apps/server/test/theme-import.test.ts` (new); extend the mock Ghost in `apps/server/test/helpers.ts` or the file that owns the mock to serve `GET /themes/` and `GET /themes/<name>/download/`

**Interfaces:**
- Consumes: `readManifest` (Task 1); `storeAsset(buf, meta)`, `createThemeRecord` internals and `uid/run/now` helpers in `app.ts`; `ghost.themes(c)` (exists).
- Produces:
  - `ghost.downloadTheme(c: GhostConn, name: string): Promise<Uint8Array>` calling `GET /themes/<name>/download/`; a 403/404 becomes a `GhostError` whose message says the site refused the download.
  - `GET /api/sites/:id/themes` returns `{ themes: { name: string; active: boolean; importable: boolean; reason?: string }[] }` (inspect each theme's zip once per request; skip Ghost's built-in `casper`/`source`).
  - `POST /api/sites/:id/themes/import` body `{ name: string }` returns `201 { theme, warnings: string[] }` (the same view as `POST /api/themes`).
  - Service `importSiteTheme(siteId: string, name: string, by: string): Promise<{ theme: unknown; warnings: string[] }>`.
  - Access: `R("WRITE", /^\/api\/sites\/([^/]+)\/themes\/import$/, "site", "theme.edit")` placed before the generic site rule; the GET list falls under `site.manage`.

- [ ] **Step 1: Write failing tests** with the mock Ghost serving a manifest-bearing zip (built with Task 1/2 helpers) and a plain zip: list marks one importable and one not (with the reason); import creates a theme linked to the site whose model equals the manifest's and whose picture exists in the asset store under the same file name with alt text restored; nothing is activated (mock records no `activate` call); importing twice yields names `X` and `X 2` (or a similar numeric suffix) and leaves the first untouched; a manifest-less zip returns 422; a mock download 404 returns a clear 4xx/5xx message not a crash; an SVG or corrupt image in the zip is skipped with a warning and the import succeeds; a viewer-role user is refused (use the pattern in `access.test.ts`).
- [ ] **Step 2: Run** `npx vitest run apps/server/test/theme-import.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `downloadTheme`, `importSiteTheme` (download, `readManifest`, map each failure `reason` to an HTTP status and message, store pictures with `storeAsset` and the manifest's alt/credit, create the theme row and history row, write an audit entry `theme.imported`), the two routes and the access rule. Name clash: append a numeric suffix to the theme name until unique among local themes.
- [ ] **Step 4: Run** the new tests plus `npx vitest run apps/server/test/access.test.ts apps/server/test/coverage.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(server): list and import themes installed on a mapped site`.

### Task 4: Tool, REST v1 and OpenAPI

**Files:**
- Modify: `apps/server/src/tools.ts` (add to `Services` and the registry), `apps/server/src/app.ts` (wire the service, `TOOL_EXAMPLES` entries, the `/api/v1/tools/...` path comes from the registry)
- Test: the existing tool/OpenAPI tests (`api.test.ts`, `openapi.test.ts`); add one assertion each

**Interfaces:**
- Consumes: `importSiteTheme` (Task 3) and a `listSiteThemes(siteId)` service wrapping the list route's logic.
- Produces: tools `list_site_themes { siteId }` (readOnly) and `import_site_theme { siteId, name }` (not read-only, not destructive); `Services.listSiteThemes(siteId: string): Promise<unknown>` and `Services.importSiteTheme(siteId: string, name: string, by: string): Promise<unknown>`.

- [ ] **Step 1: Write failing assertions:** both tools appear in `GET /api/v1/tools` and the OpenAPI document; `POST /api/v1/tools/import_site_theme` with a bearer token creates the theme; the `TOOL_EXAMPLES` completeness test passes.
- [ ] **Step 2: Run** `npx vitest run apps/server/test/api.test.ts apps/server/test/openapi.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the registry entries, `Services` members, their wiring in `app.ts`, and the `TOOL_EXAMPLES` entries (`list_site_themes: { siteId: "SITE_ID" }`, `import_site_theme: { siteId: "SITE_ID", name: "my-theme" }`).
- [ ] **Step 4: Run** the same command plus `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(server): list_site_themes and import_site_theme tools`.

### Task 5: Editor panel, browser check and docs

**Files:**
- Modify: `apps/web/src/Editor.tsx` or the site screen component that owns `SiteModal` (find it with `grep -n SiteModal apps/web/src`), `docs/USER-GUIDE.md`, `docs/SPEC.md`, `docs/ROADMAP.md`, `docs/NFR-AUDIT.md`, `README.md`, `CLAUDE.md` (only if a command changes)
- Test: a self-contained browser script `scripts/e2e-m49.cjs` (next free number) using the mock Ghost, like the other `m*` scripts

**Interfaces:**
- Consumes: `GET /api/sites/:id/themes`, `POST /api/sites/:id/themes/import` (Task 3).
- Produces: a **Themes on this site** panel in the site screen: each theme's name, an *active* badge, *importable* or "No manifest: redeploy once from the editor that built it", an **Import** button that opens the new theme, and a short line that the site's own settings (title, navigation, brand colour) are shown from the existing site settings view.

- [ ] **Step 1: Write the browser script:** log in, open the mapped site, open the panel, see one importable and one non-importable theme, click Import, land in the editor with the imported theme and its picture; the non-importable row has no active Import button.
- [ ] **Step 2: Run** `NODE_PATH=... node scripts/e2e-m49.cjs`. Expected: FAIL (panel missing).
- [ ] **Step 3: Implement** the panel with the existing modal and button styles; show errors from the API inline.
- [ ] **Step 4: Run** the script, `npm run build:web`, `npx tsc --noEmit`, then the full `npx vitest run`. Expected: all PASS.
- [ ] **Step 5: Docs:** a USER-GUIDE section "Moving to a second editor or recovering" (redeploy once from the editor that built the theme; what is and is not carried over; credentials are not), a SPEC requirement, a ROADMAP line, and an NFR-AUDIT note that this is proven only against the mock Ghost and the real `GET /themes/<name>/download/` call must be checked on a real site.
- [ ] **Step 6: Commit** `feat(web): Themes on this site panel with import; docs`.

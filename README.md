# Ghost-Editor

Self-hosted visual theme editor for [Ghost](https://ghost.org). Build a site from pre-made sections, edit it in place, and deploy to Ghost by Admin API or ZIP download. Spec: [`docs/SPEC.md`](docs/SPEC.md). Plan: [`docs/ROADMAP.md`](docs/ROADMAP.md) (optimized from `docs/roadmap-original.md`; see its review table for what changed and why).

## Status: M0 complete; M1 (click-in-place editor) in progress

| Area | State |
|---|---|
| Theme model, command layer, undo/redo, version snapshots | done |
| Design system → CSS tokens (colors, radius, spacing, shadow, buttons, dark mode, RTL, custom CSS) | done |
| 26 sections (hero, text+image, features, pricing, comparison, FAQ, testimonials, stats, logos, team, timeline, steps, video, gallery, newsletter, banner, text, spacer, post feed/header/content, …), 7 page types, Ghost theme output + `routes.yaml`; every section gated by `gscan` on every allowed page | done (library target 250+ is M1–M5) |
| **Ghost validator gate** (`gscan`) on every export/deploy | done |
| Images embedded in the theme (content-addressed, magic-byte checked) | done |
| Auth (username+password), API token, audit log, CSRF defence | done |
| Ghost keys encrypted at rest (AES-256-GCM), never returned | done |
| Deploy via Admin API (JWT): 8 recorded steps (save, build, validate, upload, activate, menu, redirects, accent colour), runs in the background so editing continues, asks before replacing a live theme, optional steps soft-fail; ZIP download | done |
| Public API v1: deploy, create+publish post, list deploys, OpenAPI | done |
| Web editor: dashboard, sites, click-in-place selection, **double-click inline text editing**, settings panel, design panel, phone preview, **drag-reorder**, **copy/paste/duplicate/delete shortcuts + `?` sheet**, **My sections**, **version history (save/restore)**, **right-click menu**, **light/dark preview**, **item editor for cards/plans/questions with Layers (add/reorder/duplicate/remove)**, URL-based theme routing, **page menu with each page's address**, **copy/paste style**, **Motion (scroll reveal) and Advanced (hide on phone/desktop) setting groups**, **live Ghost posts/menu/title in the preview** (sanitized), **menu + redirects panel (pushed on deploy)**, deploy dialog with live progress | done; element-level copy/paste across pages still open |
| Dashboard: search, sort, favorites, "live on <site>" badges, last-deploy status; **Ghost settings editor** (title, description, accent, social, code injection → saved straight to Ghost); **catalog of Ghost's free themes** (import → deploy as-is / ZIP) | done (see limits below) |
| AI assistant, MCP, site audit, menus, forms, search, i18n UI, … | not started (M1–M5) |

## Run

Requires Node ≥ 22.17.

```bash
npm install
npm run build:web
npm run dev:server        # http://127.0.0.1:4747 ; data in ./data
```

First visit creates the owner account and shows the API token once. For development with hot reload run `npm run dev:server` and `npm run dev:web` (proxies `/api`).

Configuration (env): `PORT`, `HOST` (default `127.0.0.1`; put a TLS proxy in front to expose), `GHOSTBUILDER_DATA`, `GHOSTBUILDER_KEK` (32-byte hex/base64 key-encryption key; otherwise a `0600` key file is generated in the data dir), `GHOSTBUILDER_SECURE_COOKIES=1` behind HTTPS.

## Test

```bash
npm test            # unit + API + gscan validator gate (mock Ghost Admin API)
npm run typecheck
node scripts/e2e.cjs     # browser smoke test against a running, fresh server (needs playwright)
node scripts/e2e-m1.cjs  # M1 editor features (inline edit, shortcuts, drag, My sections, history); fresh server
node scripts/e2e-m1b.cjs # context menu, dark preview, item editor, Layers; fresh server
node scripts/e2e-m2.cjs  # page menu, copy/paste style, Motion/Advanced, live Ghost data (own mock Ghost); fresh server
node scripts/e2e-m2b.cjs # menu + redirects, live-theme confirmation, background deploy (own mock Ghost); fresh server
node scripts/e2e-m2c.cjs # catalog import/deploy, dashboard, Ghost settings; spawns its own server + mock Ghost + catalog mirror
```

## Layout
`packages/core` model · commands · section registry · theme engine · preview · ZIP  
`apps/server` Hono API · SQLite (`node:sqlite`) · crypto · Ghost client · validator  
`apps/web` Vite + React editor

## Known limitations / decisions
- Spec lists "seven Ghost pages" including `pages`; M0 implements home, posts, post, page, tag, author + error (404). Needs clarification of the 7th.
- Forms/waitlist need a runtime endpoint (a static Ghost theme cannot receive POSTs); planned in M3 as a public ingest endpoint (see roadmap finding #6).
- SVG uploads are rejected (can carry script); a sanitizing path can be added later.
- `gscan` still reports one warning (custom font settings); tracked for M3 (FR-DS-05).
- **Catalog:** imported Ghost themes are deploy-only (their templates can't be edited in the section editor, which can only edit themes it generated). The importer is allow-listed to six official repos, downloads from `GHOSTBUILDER_CATALOG_BASE` (default `https://codeload.github.com/TryGhost`; point it at a mirror for offline use), and defends against zip-slip, oversize archives and zip bombs. It was tested against a locally generated archive in GitHub's layout and **not against real GitHub** (outbound access to those repos was unavailable while building). The repo list should be checked against Ghost's current free themes.
- Imported/deleted themes: the `deploys` table no longer has a foreign key (it now serves both kinds of theme); there is no migration for databases created by earlier development builds.
- `node:sqlite` is experimental in Node 22.
- Menu, redirects and accent-colour writes follow Ghost's documented Admin API but are verified only against a mock. The accent-colour/menu step retries once with the staff token if Ghost returns 403; that fallback is unverified. Ghost menus are one level deep, so dropdown nesting (FR-MN-01) is not implemented.

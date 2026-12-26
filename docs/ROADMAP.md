# Vestment — Optimized Roadmap (v2)

Supersedes `roadmap-original.md`. Same scope as `SPEC.md`; resequenced by dependency.

## 1. Review findings (what was wrong with v1)

| # | Problem in v1 | Fix in v2 |
|---|---|---|
| 1 | **Secrets, auth, audit log sat in P5**, but P0 already stores Ghost Admin keys and deploys. Shipping P0–P4 would store keys unencrypted. | Moved to **M0**: local auth, AES-256-GCM key store, API token, audit log (FR-AC-01, FR-SEC-01..04). |
| 2 | **Image transport / self-containment (NFR-02) in P5**; it shapes the theme output format. | Moved to **M0/M1**: images are theme assets from day one. |
| 3 | **AI chat build in P0**, before a section model exists. The AI only edits the same section/design model the UI edits (FR-ED-18), so building it first means building it twice. | AI moved after the model + editor: **M4** (pluggable LLM, tool-calls over the model, then MCP/API on the same tool surface). |
| 4 | **No explicit theme-engine milestone**, the true critical path (model → valid Ghost theme). | New **M0 core**: schema → Handlebars templates → `routes.yaml` → CSS tokens → `gscan` gate. |
| 5 | **Section library treated as phase-bound lumps** ("25 → 75 → 250"). | Library is a **data-driven registry** (schema + template + CSS + screenshot test per section). Sections ship continuously across M1–M5; `FR-LIB-02` is a CI gate on every section. |
| 6 | **Forms / waitlist have no runtime.** A deployed Ghost theme is static, so forms and waitlists need an endpoint to POST to. v1 and SPEC are silent; this conflicts with NFR-02. | New decision: the install exposes a small public **form-ingest endpoint** (CORS, rate-limited, honeypot). Newsletter forms use Ghost's own members API (no editor dependency). Waitlist/contact forms degrade to a `mailto`/Ghost-member fallback if the editor is offline. Placed in **M3**. |
| 7 | **Search (FR-SR)** needs a Content API key inside the theme. Not noted. | Use Ghost's built-in search/Content API key injection at deploy; scheduled in **M3**. |
| 8 | **i18n, RTL, dark mode, phone-only settings retrofitted in P4/P5.** All three are cheap in the token/CSS layer and expensive later. | Designed into the **M0 design system** (logical CSS properties, `[data-theme]` palettes, string table `{{t}}`, breakpoint-scoped settings). UI for them comes later. |
| 9 | **Version history** and **dashboard / theme catalog / account actions (FR-AC-02/03/04)** are missing from v1 phases (SPEC points at "P1 note"). | Version snapshots in **M0** (cheap with SQLite); dashboard + starter-theme gallery in **M2** (originally "Ghost free-theme import"; revised by the owner). |
| 10 | **Publishing split across P0 and P2** with deploy robustness separated from deploy. | One **Deploy** track: M0 = ZIP + Admin API upload; M2 = pipeline progress, multi-theme safety, metadata, redirects. |
| 11 | **API phasing (FR-API-03)** says menu links wait for P4 and waitlist/missing-pages come later, but exit criteria of P3 imply a complete API. | API is one OpenAPI doc generated from the **same tool registry** as MCP/AI; endpoints are enabled as their features land. |
| 12 | Exit criteria are not testable. | Every milestone has a **demo script + automated gate** (below). |
| 13 | "Cross-cutting" NFR verification deferred to P5. | NFR gates run in CI from M0: validator-clean, no-editor-dependency render test, no key leak test. |

## 2. Principles
1. **One model, many surfaces.** Theme = JSON document (design system + pages + sections). Editor UI, AI, MCP, REST API and import all mutate it through the same command layer (so undo, version history, audit and human+AI co-editing come for free).
2. **Every milestone ships a working, validator-clean, deployable theme.** CI gate: `gscan` passes on every generated fixture.
3. **Sections are data.** Adding a section = adding a definition file, not touching the engine.
4. **Security first, not last.**

## 3. Milestones

### M0 — Walking skeleton (core loop, end to end)  *← built first*
- Monorepo, TypeScript, tests, CI.
- Store: SQLite (`node:sqlite`) + local object store (content-addressed files).
- Auth: single owner, username+password (scrypt), session cookie; per-install API token (rotatable); audit log. *(FR-AC-01, FR-SEC-01..04)*
- Secrets: AES-256-GCM, KEK from env/keyfile; keys never serialized to clients. *(FR-SEC-01/02)*
- Theme model + command layer + versions/snapshots + undo/redo log. *(FR-ED-10, versions)*
- Design system → CSS tokens (colors, fonts, spacing, radius, shadow, dark palette, button system). *(FR-DS-01/02/03)*
- Section registry with starter sections (header, footer, hero, feature grid, pricing, FAQ, CTA, post feed, post header).
- Theme engine → full Ghost theme (templates for 7 page types, partials, `routes.yaml`, `package.json` with `config.custom`), images embedded. *(FR-GH-03, FR-IMG-06)*
- **Validator gate** via `gscan`. *(FR-DP-06)*
- Deploy: ZIP download + Ghost Admin API upload/activate (JWT auth). *(FR-DP-01/05, FR-GH-01)*
- Minimal web editor: site list, section list, add/reorder/edit settings, preview, deploy.
- **Gate:** create theme via API → `gscan` clean → ZIP → (mock) Ghost accepts upload; no secrets in any response.

### M1 — Click-in-place editor  *(in progress)*
**Done:** inline text edit, drag-reorder, shortcuts, Wardrobe, version history UI, right-click menu, light/dark preview, item editor + Layers, page menu with addresses, copy/paste style, Motion + Advanced groups, 26 sections. **Also done:** section copy/paste that survives switching theme or reloading (kept in the browser), copy/paste of single list items between lists, sections and themes, library well past ~75 (116). **M1 complete.**

WYSIWYG iframe preview with live Ghost data, selection overlay, on-page settings panel (Content→Style→Layout→Motion→Advanced), Layers, page menu, copy/paste/drag, right-click, undo/redo UI, Wardrobe, shortcuts, light/dark + device preview, version history UI. *(FR-ED-*)*. Library grows to ~75.
**Gate:** Playwright e2e edits a heading in place → persisted → deploys valid.

### M2 — Ghost integration & publishing  *(started)*
**Done:** live Ghost data in the preview; managed menu + redirects; live-theme confirmation; background deploy pipeline; accent colour on deploy; Ghost settings editor; Ghost icon/logo/cover upload (FR-GH-10); sample content add/remove (FR-GH-11); shared blog/tag/author layout (FR-GH-04, layout only); opt-in routes.yaml with backup; Apple-touch icon + theme-colour (FR-GH-08, partial); dashboard with live badges, search, sort, favorites and thumbnails (FR-AC-02); account actions (FR-AC-04); starter portfolio replacing the Ghost-theme catalog (FR-AC-03). Also done: deploy creates pages for custom templates and adds a Blog menu link (FR-GH-03/07); web manifest + SVG monogram favicon (FR-GH-08); tag colour pill and tag icon on post-feed cards, with richer preview sample data (FR-GH-05, partial). **Also done:** tag colours and icons in the post header, topics and tag header, and author location/website/social/cover in the author header (FR-GH-05; checked on sample data, gscan and the live dev Ghost 6.77). **M2 remaining:** none known beyond real-Ghost verification of those. (Dropdown menus and per-template brand colour were done under M3 and M5; deploy against a real Ghost has now run once, including the custom events page; the automatic Blog menu link has not been checked live.)

Ghost data binding/preview, author/tag/archive shared design, deploy pipeline with progress, multi-theme safety, accent/favicons/sample About on deploy, redirects, dashboard (multi-site), **Ghost free theme import (v6+)**, Ghost settings passthrough, sample content. *(FR-GH, FR-DP, FR-AC-02/03)* Library ~150.

### M3 — Depth: site features  *(started)*
**Done:** forms, contact and waitlists with a hardened public endpoint, submission management and Ghost member creation (FR-FORM-01/02, FR-WL-01/02/04/05, partial FR-WL-03); search shortcuts (FR-SR-01); code blocks (FR-CB-01..03); load-more and infinite pagination (FR-POST-03); translatable strings and RTL (FR-I18N-01/02/04). **Also done:** image library with Unsplash/Pexels/Logo.dev/Ghost sources, usage tracking, alt text incl. AI, real image dimensions, lightbox (FR-IMG-01..05, 07 partial). **Also done:** post sidebars and TOC columns (FR-POST-01/02), section height and phone-only settings (FR-DS-08/10), visible photo credits. **Also done:** custom fonts — Ghost font variables plus uploaded font files (FR-DS-05). **Also done:** one-level dropdown menus (FR-MN). **Also done:** button system extras (corners, arrow, invert hover) and library at 82 sections incl. Events, Community and Info categories. **Also done:** per-button icons (FR-DS-02/11, Lucide subset). library now 112 sections (Commerce, Portfolio, Docs, Media added) and icons on nearly every button. **Next:** more sections toward ~220.

Menus/headers/footer-from-menu, forms + ingest endpoint, waitlist, image library (Unsplash/Pexels/Logo.dev), search, code blocks, i18n strings UI + RTL, section sizing, phone-only settings, post chrome (TOC, sidebars, pagination, share, progress). *(FR-MN, FR-FORM, FR-WL, FR-IMG, FR-SR, FR-CB, FR-I18N, FR-POST)* Library ~220.

### M4 — SEO + AI + API  *(AI/MCP started)*
**Done:** SEO site audit with AI-drafted, human-approved fixes written to Ghost (FR-SEO-01, 02 partial, 04 partial, 06 partial); MCP server and in-editor AI assistant on one shared tool registry (FR-AI-01/04/05, NFR-07 partial); **Also done:** REST endpoint for every tool + OpenAPI generated from the registry, add-menu-link and signups endpoints (FR-API-01/02/03, FR-WL-06), breadcrumb + FAQ structured data and robots.txt in the theme (FR-SEO-08/10 partial), `#`-link build warnings, speed test (FR-SEO-13/PERF-02), show-in-editor (FR-SEO-05 partial), sharing-image and broken-link→redirect fixes (FR-SEO-03/12 partial), missing-page (404) events (FR-API-02), assistant tools for audit, speed, menu and missing pages (FR-AI-02/03 partial). alt text written from the SEO panel (FR-SEO-06), cookie consent (an llms.txt route was tried and withdrawn: Ghost cannot serve it) with Consent Mode v2 (FR-SEO-09/11 partial). assistant vision input (FR-AI-01/03), heading fixes and more show-in-editor targets (FR-SEO-05/07), site-settings tools (FR-AI-02), OpenAPI examples. **Also done:** third-party embeds (video, map, booking, hero video) wait for cookie consent (FR-FORM-03), and the assistant can only suggest live-site settings changes that a person applies (FR-AI-02). **Also done:** audit fixes inside a post's or page's own content (alt text on its pictures with optional AI drafting, heading levels), written to the post's Lexical document in Ghost after approval and checked on the dev Ghost 6.77 (FR-SEO-06/07). **Also done:** missing pictures/files on pages are reported like missing pages (FR-API-02). **M4 remaining:** a Google PageSpeed run (a real Ollama run is done: Qwen models work well, see `docs/NFR-AUDIT.md`; OpenRouter, Claude Code and Hermes are still untried) (the Ghost side has now run once). **Next milestone:** M5 polish and hardening.

Site audit + auto-fix, schema, robots.txt, consent mode, speed test; pluggable LLM (Ollama default, OpenRouter, OpenAI-compatible, Claude Code/Hermes harness), assistant chat build, agent tools, **MCP server**, REST + OpenAPI generated from the tool registry. *(FR-SEO, FR-AI, FR-API)*

### M5 — Polish & hardening
Motion, glows, tabs, expandable features, backgrounds, per-template brand color, phone verification screenshots, dark-mode sweep, perf (lazy/WebP/no-CLS), library to 250–300, NFR audit end-to-end, packaging (Docker image, docs).

**Done:** glow/dots/grid backgrounds, tabs, expandable features, header and footer layouts, all-sections contrast/overflow/tap-target sweep (clean; 2,045 pages in the latest run), colour-contrast warnings in the editor, lazy/sized-image checks, CSS/JS minify, NFR audit (`docs/NFR-AUDIT.md`), Dockerfile + compose + deploy guide (**the image now builds and runs; not yet verified on a clean machine**). **Also done:** phone check in the editor and optional 2× screenshots (phone verification); custom page templates with their own accent colour (FR-DS-04); readable brand-derived link colour. **Also done:** a real deploy to a dev Ghost 6.77 (staff-token handling for settings/routes/redirects, brand colour, menu, post feed), a frame option (full or contained) on every section, footer layouts/backgrounds/social icons, header options with an announcement bar, section backgrounds (gradient, image, video), card image positions, hero layouts and a featured-posts carousel, a month calendar carousel that follows today, a two-columns section, and Google Calendar import for the calendar and event list (tested on mocks only). **Also done:** the all-sections sweep now covers picture/video backgrounds, contained frames, card picture positions, hero layouts, every footer background and the header (1,176 pages, clean), and the editor's browser scripts pass in WebKit and Firefox. **Also done:** Lighthouse on the dev Ghost (home, post, author, tag, blog: Performance 98–100 except a post with an external picture, Accessibility 100) with the issues it found fixed, and WebP/srcset picture sizes via Ghost's own resizing. **Also done:** a bulk editor for live posts and pages (tags, access and tiers, status, featured, excerpts with AI drafts, review, audit log, undo, sort and filter), dashboard site cards with a theme switcher, sign-up call-to-actions that open Ghost's sign-up portal, full-height heroes, solid cards on coloured backgrounds, a cover-image section background, the event list layouts, and a dropdown that stays open and paints over the hero (all tested on mocks, with browser checks in Chromium, WebKit and Firefox where noted). **Open:** library is 184 sections (target 250–300), Docker image on a clean machine, Lighthouse on other starters/Ghost versions, Safari, real Ollama/OpenRouter and Google Calendar runs.

### Theme import for a second editor or recovery *(done, FR-DP-08)*
Manifest in every deployed and exported zip; **Themes on this site** panel, REST and MCP tools; imports as a copy. Themes already live need one redeploy first. Proven against a mock Ghost only (see NFR-AUDIT).

### Deployment — guided install *(done, FR-DP-07)*
`install.sh` (prompts or `--yes` variables → `.env` → Docker Compose), compose profiles `caddy` (xcaddy image with the DNS plugin for Cloudflare, Route 53, DigitalOcean or Namecheap) and `tunnel` (cloudflared). Not yet proven with a real certificate, a real tunnel, or on a clean host (see `docs/NFR-AUDIT.md`).

### Weekly release and update channels *(done, issue #186)*
`.github/workflows/release.yml` (weekly: gate, signed GHCR image, tag, release notes from `CHANGELOG.md`, rolling `weekly` tag), channel setting in Administration → Updates and `install.sh --channel`, ref-validated update requests, `deploy/updater.sh` pulls and cosign-verifies the release image with a source-build fallback. See `docs/DEPLOY.md` "Update channels". Proven with stand-in git/docker/cosign and a mock GitHub only (see NFR-AUDIT).

### Editor design standard *(done)*
`docs/DESIGN-STANDARD.md`: tokens, shared UI primitives, accessibility/copy/feedback rules, lint tests (`uistandard.test.ts`, all counts at 0). **Done:** doc, tokens, contrast test; `Button`/`Field`/`Icon`, the layer stack, `Modal`, `confirmDialog`/`promptDialog` (no native dialogs left), `Tabs`, `Banner`, `Toast`, `EmptyState`, `Loading` in `apps/web/src/ui/`; `Editor.tsx` and `App.tsx` split into `editor/` and `dashboard/`; browser checks `e2e-m62`/`e2e-m63`. **Also done:** all 201 plain, primary, danger and link buttons moved to `Button` (lint-enforced). **Not done:** table empty-state rows.

### AI theme creation *(done, issue #302)*
Theme brief (`brief.ts`, stored on the theme, `setBrief` command), the gate on `edit_theme`, tools `get_theme_brief` / `update_theme_brief` / `check_theme_quality`, anti-generic check (`antiGeneric.ts`), brief card in the assistant panel, confidence threshold under AI & agents. See FR-AI-06 and `docs/NFR-AUDIT.md`.

## 4. Traceability
Every FR in SPEC §5 appears in exactly one milestone above; FR-AC-05 dropped as in SPEC. Gaps called out in v1 (FR-AC-02/03/04, versions, form runtime, search key) now have homes.

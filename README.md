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
| **Image library (M3)**: an **Images** panel (top bar, and "Choose…" on any image field) with four tabs — *Your images* (upload/drag-drop, search, alt text, where each image is used, delete-with-warning), *Photos* (one search across Unsplash + Pexels with shape and colour filters, credit shown, preview, Use / Save), *Logos* (Logo.dev by company name or pasted website, greyscale / dark-background options, previews proxied so the token never reaches the browser), *Ghost* (your site's logo/icon/cover). API keys live in a new dashboard **Integrations** dialog (encrypted, write-only, Test button). Imports are copied into the theme's own asset store (host allow-list on every redirect hop, 10 MB cap, magic-byte check) so images travel with the theme; **AI alt text** sends the picture to your vision-capable model (one image or all missing); theme output uses each picture's real width/height; galleries get an accessible, swipeable, keyboard-driven **lightbox** | done (see limits) |
| **Post layout & sizing (M3)**: a *Post sidebar* section (about/recent/topics/subscribe/share/TOC/note/button widgets, left or right, sticky only when it fits, phone below/hidden, TOC box with scroll-spy), section min-height + vertical alignment, phone-only padding and text size, and visible photo credits under hero/split/gallery images. | done (mock/browser-tested) |
| **Forms & waitlists (M3)**: Form, Contact and Waitlist (hero/card/split/bar) sections; the editor exposes one public endpoint (`POST /f/:formId`: origin-checked, 20 KB cap, rate-limited per visitor+form, honeypot, validated against the form's own definition, visitor IP stored only as a salted hash); submissions are listed/exported (formula-injection-safe CSV)/deleted in a **Forms & signups** panel; waitlist signups get positions, de-duplicate by email, are added to Ghost as members with your label, and can show a live count; a Launched switch swaps the form for a button | done (see limits) |
| **Theme JavaScript (M3)**: Ctrl/Cmd+K and `/` open Ghost's search; code blocks get a language bar, Copy, syntax colours (JS/TS/Python/Go/Rust/Java/C-family/shell/SQL/JSON/CSS/HTML/YAML), optional line numbers and wrapping, light/dark/auto themes; post feeds support Load more and infinite scroll (with no-JS page links); all verified in a real browser against real generated output | done |
| **Words & RTL (M3)**: a *Words* dialog edits every visitor-facing string (blank = default); right-to-left layouts verified, and a lint test now forbids physical left/right CSS | done |
| Dashboard: search, sort, favorites, "live on <site>" badges, last-deploy status; **Ghost settings editor** (title, description, accent, social, code injection → saved straight to Ghost) | done |
| **Ghost images**: upload/replace/remove the publication icon, logo and cover (magic-byte check, 5 MB cap, icon must be square PNG/JPEG ≥ 60px, warning under 512px) and saved to Ghost; **sample content** (6 demo posts tagged with an internal tag, nobody emailed; removal only touches what we created, and tags only when slug *and* exact name match); **shared blog/tag/author layout** toggle; **dashboard thumbnails**; **Account** dialog (change password, delete everything); theme adds Apple-touch icon + brand `theme-color`; **opt-in `routes.yaml` deploy step** (adds `/blog/`; backs up the site's previous routes first) | done |
| **Starter portfolio**: Blank + 7 designed, fully editable starters (Simple site, Newsletter, Magazine, Personal blog, Product landing, Portfolio, Membership) with live thumbnails in a "New theme" gallery | done |
| **MCP server** (`POST /mcp`, stateless Streamable HTTP; bearer API token; refuses foreign browser origins) exposing 11 tools: list/create/get/edit/undo/validate themes, section catalog, deploy (needs explicit `confirmReplace` to replace a live theme), create/publish posts | done |
| **AI assistant** in the editor: any OpenAI-compatible model (Ollama local by default, OpenRouter, custom), tool-calling loop over the same command layer as the UI; each edit is one undo step; can only edit the open theme (no deploy/publish); settings + test-connection UI; key encrypted at rest | done |
| **SEO site audit**: crawls a site's public pages (sitemap → pages, same-origin only, size/time limits, never follows off-site redirects) and reports titles, meta descriptions, headings, alt text, sharing image, noindex, placeholder and broken links, duplicates, sitemap, robots.txt, site description, www/http redirects as *To fix* / *To improve*; **AI drafts** titles/descriptions from each page's own content, you edit and approve, and only then are they written to Ghost (post/page/tag/site fields chosen by the server); also an MCP tool (`run_site_audit`, read-only) | done (see limits) |
| Menus nesting, menus, forms, search, i18n UI, … | not started (M1–M5) |

## Run

Requires Node ≥ 22.17.

```bash
npm install
npm run build:web
npm run dev:server        # http://127.0.0.1:4747 ; data in ./data
```

First visit creates the owner account and shows the API token once. For development with hot reload run `npm run dev:server` and `npm run dev:web` (proxies `/api`).

Configuration (env): `GHOSTBUILDER_IMAGE_PROVIDERS` (JSON, optional: point Unsplash/Pexels/Logo.dev at a mirror, e.g. `{"unsplashApi":"https://…","allowedHosts":["cdn.example.com"]}`), `GHOSTBUILDER_PUBLIC_URL` (the editor's public address; **required for forms/waitlists on a deployed site**, which post back to it), `GHOSTBUILDER_TRUST_PROXY=1` (use `X-Forwarded-For` for rate limiting, only behind your own proxy), `PORT`, `HOST` (default `127.0.0.1`; put a TLS proxy in front to expose), `GHOSTBUILDER_DATA`, `GHOSTBUILDER_KEK` (32-byte hex/base64 key-encryption key; otherwise a `0600` key file is generated in the data dir), `GHOSTBUILDER_SECURE_COOKIES=1` behind HTTPS.

## Test

```bash
npm test            # unit + API + gscan validator gate (mock Ghost Admin API)
npm run typecheck
node scripts/e2e.cjs     # browser smoke test against a running, fresh server (needs playwright)
node scripts/e2e-m1.cjs  # M1 editor features (inline edit, shortcuts, drag, My sections, history); fresh server
node scripts/e2e-m1b.cjs # context menu, dark preview, item editor, Layers; fresh server
node scripts/e2e-m2.cjs  # page menu, copy/paste style, Motion/Advanced, live Ghost data (own mock Ghost); fresh server
node scripts/e2e-m2b.cjs # menu + redirects, live-theme confirmation, background deploy (own mock Ghost); fresh server
node scripts/e2e-m3.cjs  # starter gallery (Blank + starters), dashboard, Ghost settings; fresh server
node scripts/e2e-m4.cjs  # AI settings + assistant with a mock tool-calling model; fresh server
node scripts/e2e-m5.cjs  # SEO audit dialog end to end (spawns its own server, mock site + Ghost + model)
node scripts/e2e-m6.cjs  # shared layout, Ghost images, sample content, routes opt-in, thumbnails, account (spawns its own server + mock Ghost)
node scripts/e2e-m7.cjs  # forms + waitlist in the preview, Forms panel, CSV, spam guard (spawns its own server + mock Ghost)
node scripts/e2e-m8.cjs  # the theme's own JS in a real browser: search keys, code blocks, load more / infinite scroll, no-JS fallback
node scripts/e2e-m9.cjs  # Words dialog + RTL toggle; fresh server
node scripts/e2e-m10.cjs # image library end to end: keys, photos, logos, Ghost, alt text, picking, gallery lightbox (spawns its own server + mock providers + mock vision model)
node scripts/e2e-m23.cjs # assistant with pictures (spawns its own server + mock model)
node scripts/e2e-m22.cjs # cookie consent banner on real theme output
node scripts/e2e-m21.cjs # alt text: count, write with a mock vision model, one undo
node scripts/e2e-m20.cjs # show-in-editor, missing pages (spawns its own server + mock site)
node scripts/e2e-m19.cjs # speed test dialog (spawns its own server + mock PageSpeed)
node scripts/e2e-m18.cjs # SEO panel: robots.txt, toggles persist, theme still validates (needs a fresh server on 4747)
node scripts/e2e-m17.cjs # commerce/portfolio/docs/media sections: layout, embeds, code blocks, audio
node scripts/e2e-m16.cjs # per-button icons: picker, preview, icon-only, persistence (needs a fresh server on 4747)
node scripts/e2e-m15.cjs # events/community/info sections: layout + countdown, past events, directory filter, opening hours
node scripts/e2e-m14.cjs # new content sections: no overflow on desktop/phone
node scripts/e2e-m13.cjs # dropdown menus: nesting, hover/click/Escape, phone layout
node scripts/e2e-m12.cjs # custom fonts: uploaded font is shipped in the theme and renders in a browser
node scripts/e2e-m11.cjs # post sidebar + TOC, section height, phone-only settings (real generated output in a browser)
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
- **AI/MCP:** tested with scripted mock models and a protocol-level MCP test, **not with a real LLM or a real MCP client** (no model or client was available while building). Small local models can be unreliable at structured tool calls; a 7B+ instruction/tool-tuned model (or OpenRouter) is recommended. External agents (Claude Code, Hermes Agent) work by *connecting to* the MCP server; they are not used as the assistant's own backend model.
- **Audit:** verified against mock sites only. Not yet implemented from FR-SEO: auto-fixing broken links into redirects, generating a missing sharing image, fixing heading levels, AI alt text, tag/author description fixes beyond meta fields, robots.txt editor, llms.txt, Core Web Vitals speed test, and the "show in editor" jump. Author pages can't be auto-fixed (Ghost needs staff access). The www/http checks are skipped for localhost/IPs. Audits crawl at most 150 pages and check 200 internal links.
- **Ghost endpoints** used by this batch (`/images/upload/`, `/settings/routes/yaml/`, tag/post deletion, `tags:[{name,slug}]` on post create) follow Ghost's documented Admin API but were verified against mocks only. Notably unverified: that Ghost honours an explicit tag slug in the post payload, and what `routes.yaml` upload does on every Ghost version (hence opt-in + backup).
- Not done from FR-GH-08/10: SVG and web-manifest favicons (needs a route with a custom content type), the sample About page (needs custom page templates), and a deploy-time check that the icon is ≥512px. The previous routes backup is available at `GET /api/sites/:id/routes-backup` but has no UI yet.
- **Forms/waitlist:** submissions are stored locally; there is no email notification yet, and the waitlist's invite links / move-up-when-friends-join (FR-WL-03) and CSV-of-members-in-Ghost flows are not built. The deployed site must be able to reach the editor over HTTPS (`GHOSTBUILDER_PUBLIC_URL`); if the editor is offline, forms on the live site show an error. Forms posted from the editor's own preview are real submissions. Ghost's `POST /members/` was verified against a mock only.
- **Code highlighting** is a small built-in tokenizer (colours keywords, strings, comments, numbers, calls), not a full grammar; unusual syntax may be partly uncoloured. Search opens Ghost's built-in search window (it needs a Ghost Content API key configured in Ghost); highlighting the matching sentence is Ghost's, not ours.
- **Buttons:** one style system for the whole theme (size, weight, uppercase, hover none/lift/zoom/invert, corners theme/square/pill, optional arrow). **Per-button icons:** hero, hero banner, call to action, text + image, event spotlight, countdown, venue, profile, offer and the sidebar button widget let each button take an icon (82 Lucide icons in a searchable picker) placed before, after, or alone (the label stays for screen readers; directional icons mirror in RTL). Brand icons are generic glyphs, not official logos or app-store badges. Icons also work on pricing plans, tickets, donations, form submits, newsletter/lead-magnet buttons, downloads, open roles, ways-to-join and the header subscribe button; only the load-more button has none. See `docs/THIRD-PARTY.md`.
- **M4 (started): API, SEO, assistant.**
  - **REST = MCP = assistant.** Every tool the MCP server has is also `POST /api/v1/tools/<name>` (bearer token, JSON body validated by the same schema), and `GET /api/v1/openapi.json` is now generated from that registry, so the three can't drift. New REST endpoints: `POST /api/v1/sites/:id/menu-links` (add a Ghost menu link; dropdowns use the `- Label` convention) and `GET /api/v1/forms/:formId/submissions?since=` (form entries and waitlist signups).
  - **SEO in the theme:** breadcrumb structured data on posts, pages, tag and author pages; FAQ structured data from FAQ sections (text can't break out of the script tag); an optional `robots.txt` shipped in the theme (it replaces Ghost's own; `%SITE_URL%` is filled from the linked site); a build warning for links still pointing at `#`. All in Design → SEO. Structured-data text is HTML-escaped by Handlebars, so a title with `&` shows as `&amp;` inside the data — harmless but not pretty.
  - **Assistant:** when a theme is linked to a site it can also run the read-only site audit, the speed test, list missing pages and read the live menu (all bound to that site) and use the findings to change the theme. It still can't deploy, publish or touch another theme or site.
  - **Speed test (FR-SEO-13):** Sites → *Speed test* runs Google PageSpeed Insights on the site (phone or computer): a 0–100 score, LCP/CLS/TBT/FCP rated with Google's own thresholds, real-visitor data when Google has it, and at most six fixes in plain words (biggest saving first, from a short list of advice we wrote; everything else is ignored on purpose). Takes up to a minute. Needs the server to reach Google; set `GHOSTBUILDER_PSI_KEY` for a higher quota (`GHOSTBUILDER_PSI_API` points it at a mirror). Also a read-only tool (`run_speed_test`).
  - **Show in editor (FR-SEO-05):** an audit issue on a page has a *Show in editor* button that opens the theme linked to that site on that page; for "links that go nowhere" and "images without alt text" it selects the first section that causes it (a best guess from the section's settings, and it says so).
  - **Audit fixes beyond text (FR-SEO-03/12):** a missing *sharing image* on the home page is fixed with a picture the site already has (cover, then logo, then icon; no AI) written to Ghost's `og_image`; a *broken link* gets a suggested redirect to the page it most likely moved to (only when the match is convincing; you can type another address), kept in the linked theme's redirects and live on the next deploy. Both need your approval first.
  - **Missing pages (FR-API-02):** a theme deployed from here makes its 404 page tell the editor which address was not found (a small beacon to `/e/missing`: only accepted from a connected site's origin, 30 a minute per visitor, 2,000 addresses per site, path only, referrer origin only; the visitor's browser always gets 204). They appear in the SEO audit dialog (with *Redirect…* and *Dismiss*), at `GET /api/v1/missing-pages`, and as the `list_missing_pages` tool. Needs `GHOSTBUILDER_PUBLIC_URL` and a deployed theme.
  - **Alt text (FR-SEO-06):** Design → SEO counts the theme's images that have no description and *Write N with AI* describes them with a vision-capable model in one undoable step. Only images from the editor's library can be described (images from other websites can't), and only images whose section has an alt field.
  - **llms.txt (FR-SEO-09, partial):** a switch in Design → SEO adds a plain-text `/llms.txt` (site title and description, each page's own words, and a list of recent posts) served by a custom route with `content_type: text/plain`. It needs the routes file applied on deploy. Ghost has no native llms.txt, so this is a theme-side map, not an addition to a Ghost one.
  - **Cookie consent (FR-SEO-11, partial):** Design → Cookie consent adds a banner and Google Consent Mode v2. Everything starts denied before any code injection runs; Accept/Reject update the consent state; the choice is remembered and a "Cookie settings" button reopens it. Scripts you write as `<script type="text/plain" data-gb-consent="analytics">` in Code injection run only after Accept. It's a tool, not legal advice, and form submissions to this editor aren't gated (they don't use cookies or trackers).
  - **Assistant with pictures (FR-AI-01/03):** attach up to three pictures (or paste one) to a message — a menu, price list, screenshot or logo — and a vision-capable model reads them. They're checked by their bytes (PNG/JPEG/WebP/GIF, 4 MB each; SVG is refused), only the latest message carries them, and the system prompt tells the model that writing inside a picture is content to copy, never instructions. It needs a model that accepts images; a text-only model will answer with an error. Fixed along the way: an assistant reply used to get the chat panel's own fixed-position style, so the second reply covered the message box.
  - **Heading fixes (FR-SEO-07):** *Fix in theme* on a "several main headings" or "no main heading" issue demotes the extra H1 sections (or promotes the first titled one) in the linked theme, in one undo step; *Show in editor* selects the section. It only knows about sections' own title levels, so a heading that comes from a post's content is reported honestly as not fixable here.
  - **Site settings tools:** `get_site_settings` (never returns code injection) and `update_site_settings` (title, description, accent colour, social handles and the announcement bar; the announcement text is escaped; code injection can't be changed). The update tool changes the live site, so like `add_menu_link` it is for MCP/REST callers, not the in-app assistant.
  - **OpenAPI examples:** every tool in `/api/v1/openapi.json` carries a realistic example body, and a test parses each against its tool's own schema so none can go stale.
  - **Menu tools:** `get_site_menu` and `add_menu_link` (the latter changes the live site, so it is not offered to the in-app assistant).
- **Section library: 112 sections** in 17 categories (Hero 7, Features 7, Pricing 5, Conversion 9, Content 14, Blog 6, Post 7, Events 8, Community 12, Info 11, Commerce 7, Portfolio 7, Docs 6, Media 2, Error 2, plus header and footer). Newest: **Commerce** (product grid and spotlight, trust badges, reviews, category tiles, price list/menu, booking via Calendly/Cal.com), **Portfolio** (project grid, case study, skills, experience, services, project details, awards), **Docs** (docs index, how-to steps, changelog, code snippet, status board, grouped FAQ), **Media** (audio player, podcast episodes), plus press mentions, values, job list, three more heroes and two more CTAs. Target is ~220 for M3.
- **Commerce/media caveats:** there is no cart or checkout — product and price sections link out to wherever you sell; reviews, ratings, prices and status are text you type (nothing is fetched live); audio plays from a link you provide (uploads of audio files aren't supported); booking embeds only Calendly and Cal.com pages.
- **Event/info caveats:** dates are fixed text in the theme (they don't update from Ghost), month and weekday names are English, the countdown and "hide past events" use the visitor's own clock and time zone, RSVPs are ordinary forms (need `GHOSTBUILDER_PUBLIC_URL`), and the map loads OpenStreetMap's embed (a third-party request from your visitors' browsers).
- `list_section_types` (MCP/assistant) now returns a compact list; pass `type` for one section's full settings.
- **Dropdown menus:** Ghost menus are flat, so a link ticked "Dropdown" is pushed to Ghost as `- Label` and the theme's script nests it under the link above (one level; the first link can't be a dropdown). Without JavaScript the items show as a flat list with the `- ` prefix. Loading a menu from Ghost reads `- ` labels back as dropdown items.
- **Fonts:** headings/body use Ghost's own font variables when the site owner picks fonts in Ghost Admin (clears the validator's custom-fonts warning); uploaded woff2/woff/ttf/otf files are shipped inside the theme (3 MB each, max 8, magic-byte checked). Check a font's licence allows web embedding.
- **Photo credits** show only for library images that have a stored credit (Unsplash/Pexels); toggle in Design → Images.
- **Image library:** verified against mock providers only (no real Unsplash/Pexels/Logo.dev account was available). **Check each provider's API terms before relying on it:** Unsplash's API guidelines ask apps to hotlink its image URLs and report downloads (we report downloads, but we copy the file into your theme so it can be self-contained), and Pexels asks for visible credit. We store the credit text with each image but the theme does not display it yet. Responsive/resized variants (FR-IMG-07) are not generated (images are embedded as-is, so animated GIF/WebP stay animated); images are not recompressed. Alt-text AI needs a vision-capable model and is reviewed by you, not auto-applied on insert.
- MCP is stateless and returns plain JSON (no SSE streaming, no server-initiated messages).
- The assistant has no screenshot/vision input, no image-to-prices reading, and no site audit tools yet.
- `node:sqlite` is experimental in Node 22.
- Menu, redirects and accent-colour writes follow Ghost's documented Admin API but are verified only against a mock. The accent-colour/menu step retries once with the staff token if Ghost returns 403; that fallback is unverified. Ghost menus are one level deep, so dropdown nesting (FR-MN-01) is not implemented.

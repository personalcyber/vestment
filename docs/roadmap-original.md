# Ghost-Editor — Suggested Build Phases

Phasing derived from the Ectobuilder changelog (`references/ectobuilder-changelog-2026.txt`) — roughly the order Ectobuilder shipped capabilities, reframed for a self-hosted build. Each phase should leave a deployable, theme-validating result.

Legend: *(date)* = first appeared in the Ectobuilder changelog that month. Requirements pointers are to `spec/SPEC.md`.

---

## P0 — Foundation  *(changelog: May–June 2026)* The minimum "visual builder → deploy to Ghost" loop.
- Setup wizard: ask what the site is for, build a theme with AI *(FR-OB-01)*
- Visual builder: pick sections, drag-reorder, side-panel settings *(FR-OB-02)*
- Theme design system: brand colors, fonts, spacing, radius, shadow *(FR-DS-01)*
- Ghost passthrough: choose which settings show in Ghost Admin *(FR-OB-03, FR-GH-09)*
- Connect Ghost + deploy + ZIP download + preview link *(FR-OB-05, FR-DP-01, FR-DP-05)*
- Baseline section library (~25 types: heroes, pricing, testimonials, galleries, maps, video, events, podcast episodes, membership tiers) *(FR-OB-04, FR-LIB)*
- Picture library: upload + bundled Unsplash/Pexels/Logo.dev *(FR-IMG-01, FR-IMG-02, FR-IMG-03)*
- Chat assistant that builds/changes the theme *(FR-AI-01)*
- **Theme validation gate** (every theme passes Ghost's validator) *(FR-DP-06, FR-OB — check)*
- **Exit criteria:** a non-developer can build and deploy a valid Ghost theme from scratch, with images and settings bound to Ghost.

## P1 — Editor 2.0  *(changelog: late June – Oct 07 2026)* The modern, code-free, click-in-place editor.
- New editor: click any text/picture to edit; 250+ sections with real screenshots, brand-wide apply *(FR-ED-01, FR-LIB-01)*
- On-page settings panel + fixed settings order + copy/paste style *(FR-ED-02/03)*
- Layers panel, page menu, grouped pages, "This page" panel *(FR-ED-13/14/20)*
- Copy/paste & drag-reorder elements and sections across pages/themes *(FR-ED-06/07)*
- Add-below + contextual add bars *(FR-ED-08)*
- My sections (save/reuse), rename sections *(FR-ED-16/17)*
- Version history (deploy/daily/manual + restore) *(FR-ED-… P1)* — note in SPEC FR-DP-02/§5.4
- Right-click menu, undo/redo, keyboard-shortcut sheet, foldable groups *(FR-ED-09/10/11/12)*
- 75-section batch: post pages + designed blog/tag/author archive pages *(FR-GH-03/04, FR-POST)*
- **Exit:** click-in-place editing is the default and legacy themes still open.

## P2 — Publishing & SEO  *(changelog: Oct 08–13 2026)* Make a deploy professional and make the site search-ready.
- Deploy pipeline with per-step progress; keep editing while it runs *(FR-DP-02)*
- Deploy robustness: skip-empty-redirects, large themes, reload-notice, refusal messages *(FR-DP-03/04)*
- Deploy sets Ghost accent + generates favicons + sample About *(FR-GH-08)*
- Redirects managed in-editor; shared blog/tag/author design; tag colors/icons *(FR-… §5.5/5.11)*
- **Site audit + auto-fix + SEO tab** *(FR-SEO-01/02/03/04/05/06/07/08/09/10/12)*
- Cookie consent + Google Consent Mode v2; comments; rich results (breadcrumbs + FAQ schema); missing-page reporting *(FR-SEO-11, FR-POST-05)*
- Reading progress bar, lightbox, AI alt, plan→tier link *(FR-OPT-… Oct 14 / FR-POST-05, FR-DS, FR-POST-01)*
- Reading chrome: post sidebars, TOC-on-phone, contents column, even grids *(FR-POST-01/02/04)*
- **Exit:** deploying a theme produces a searchable, consent-compliant, schema-rich site; deploy is Admin-API or ZIP-download only.

## P3 — AI + API  *(changelog: Oct 08 & Oct 24 2026)* Turn the editor into an automatable surface.
- Chat build from a business description (incl. reading prices from a picture) *(FR-AI-01)*
- **MCP server**: external assistant builds/edits/deploys themes, writes/publishes posts *(FR-AI-04)*
- Agent: edit any page/post by address; change menu/settings/announcement; create+publish a page; don't resend the whole post for small edits *(FR-AI-02/03)*
- **Public API** via the shared connector token; OpenAPI reference; **no Zapier/Make** *(FR-API-01/02)*
- 2× screenshots for docs; return-to-page after upgrade *(FR-AI-03)*
- **API v1 endpoint set:** deploy a theme, create + publish a Ghost post, fetch new deploys *(FR-API-03)*
- **Exit:** a headless agent (Claude, etc.) can build and publish via MCP/API.

## P4 — Feature depth  *(changelog: through Oct 21–Nov 2026)* The component library and integrations.
- Menus/headers: menu panel + icons + spacing + phone menus + per-template header + footer-from-menu + no-cut dropdowns; header settings *(FR-MN-01..08, FR-GH-07/10)*
- Form builder + placements; waitlist (4 variants, members, CSV, Launched switch, API) *(FR-FORM-01/02, FR-WL-01..06)*
- Image library: Photos/Logos/Ghost tabs, Unsplash+Pexels, Logo.dev, AI alt/descriptions, lightbox, self-contained transport *(FR-IMG-01..07)*
- Full-text search + built-in search/filter sections *(FR-SR-01..03)*
- Code blocks (coloring, language bar/copy, theming) *(FR-CB-01..03)*
- i18n: editable strings UI + RTL; **no translation service** *(FR-I18N-01..04)*
- Section sizing, phone-only settings, button system + Zoom, per-template brand color *(FR-DS-08/09/10/02/04)*
- **Exit:** a marketing-grade site has every section family and integration.

## P5 — Polish & self-hosting  *(changelog: Nov 2026 + our NFRs)* Editor feel and the self-hosted differences.
- Smooth motion (slide/fade, gliding outline), glows/grain, background shapes, expandable features, auto-rotating & scroll-following tabs, gradient backgrounds *(FR-ED-19, FR-DS-07/12, FR-… §5.2.12/13)*
- Dark-mode correctness across sections; centered logo clouds; button hover/focus inheritance *(FR-DS-02/03, FR-MN-02)*
- Menu normalization + refusal messages; www/http audit checks *→ FR-SEO-04*
- **Self-hosted core:** local auth *(FR-AC-01)*, encrypted-at-rest keys/tokens *(FR-SEC-01..04), pluggable LLM *(FR-AI-04, NFR-07)*, embedded images *(FR-IMG-06, NFR-02)*, audit logging *(FR-SEC-04)*, public API + MCP *(FR-API-01/02, FR-AI-04)*
- **Exit:** a single user (username + password) can run the whole product from one host over multiple Ghost sites, with LLM default = Ollama, deploy by Admin API or ZIP download, and every theme it produces self-contained and validator-clean.

---

### Cross-cutting (every phase)
- NFR-01..07 (portability, self-containment, validity, security, performance, compatibility, AI independence) apply throughout; P5 is when we verify them end-to-end for a self-hosted instance.
- Each phase ends with: theme passes Ghost validator, deploys cleanly, images travel with the theme, and (from P3) the API/MCP surface is exercised.

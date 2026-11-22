# Vestment — Master Specification

**Version:** 0.1 (planning draft) **Source of truth:** Ectobuilder changelog, first version April 2026 → Nov 12 2026 (`references/ectobuilder-changelog-2026.txt`). **Goal:** a *self-hosted* visual CMS/theme editor for Ghost that reproduces Ectobuilder's capabilities. Every capability below is a **Functional Requirement (FR)** with a short description and acceptance criteria, grouped by domain. A capability is *complete* when its acceptance criteria pass.

> **How to read the self-hosted notes.** Ectobuilder is a SaaS (its servers hold your Ghost keys, run its AI, enforce its plans, host your images). Where a capability depends on that, a `**Self-hosted:**` line says how the self-hosted edition behaves instead. SaaS-only features (billing, the free tier, Ectobuilder's account window) are marked `**Optional / SaaS:**` and may be dropped or replaced by local auth.

---

## 1. Vision & problem statement

**Problem.** Ghost is excellent at publishing but leaves a website's *visual layer* — contact forms, dropdown menus, a table of contents, dark mode, breadcrumbs, a cookie banner, the sectioned look of a modern marketing page — to the theme developer. Building a Ghost theme by hand is code-heavy.

**Solution.** A visual editor where a non-developer assembles a site from **pre-built sections**, edits everything **in place on the page**, and **deploys** the result to a Ghost installation with one click. It binds directly to Ghost's own data (posts, tags, authors, members, paid tiers) so content always works, and it can be driven by a natural-language **AI assistant** and a **public API**.

**Product model.** A *theme* is a complete, deployable Ghost theme (a folder of template files + assets + `routes.yaml`, matching Ghost's theme structure). A theme contains a **design system** (brand colors, fonts, spacing, radius, shadow, dark/palettes), a set of **sections** (the page-building blocks), and per-template **page definitions**. Editing, previewing and versioning all operate on *one* theme. A *deploy* ships that theme into a linked Ghost instance, updating its pages, menu and redirects.

---

## 2. Scope

**In scope (must-have):** the visual editor and section library; the theme design system; Ghost data binding and the seven Ghost pages + custom templates; menus & headers; forms; the image library; search; code blocks; motion; publishing/deploy; SEO & site audit; security; a public API; an AI assistant (incl. MCP).

**Decisions locked (v0.2):** single user managing themes on **multiple** sites (each site is one Ghost connection); **username + password** authentication; starting points = **a bundled portfolio of designed, editable starter themes plus a Blank theme** (revised: replaces the earlier plan to import Ghost's free themes from GitHub); **no Zapier/Make**; image/logo sources **Unsplash, Pexels and Logo.dev** are bundled; LLM **default = Ollama** (local) with OpenRouter and agent harnesses (Claude Code, Hermes Agent) as options; deploy by **Admin API or ZIP download** only.

**Dropped (SaaS-only, out of scope):** billing plans / free-preview-then-pay; Ectobuilder SSO, branded account emails and account window; Ectobuilder's third-party theme dashboard and per-theme guides; Ectobuilder-update opt-in; Zapier/Make automations; any translation service / one-click language catalogue (user fills the editable strings).

---

## 3. System overview (high-level architecture)

Components, for a self-hosted deployment:

- **Editor UI** (web front-end, SPA) — the visual editor, section library, settings panels, preview, deploy panel, AI chat. Renders themes live.
- **Theme engine** — converts a theme's section/design model into a valid **Ghost theme** (templates, partials, `routes.yaml`, a compiled stylesheet/CSS with the design system, JS for interactive parts) and validates it against Ghost's **theme validator**.
- **Deploy service** — packages a theme and ships it to a linked Ghost instance by **Admin API** (a *staff token* unlocks settings-level changes) or as a **ZIP download** the user uploads themselves; those two are the only deploy channels. Runs the pipeline: save → build → upload → update pages → menu → redirects.
- **Ghost connector** — per-theme connection to a Ghost install: reads/writes content, menu, tags, authors, members, settings; fetches posts/tags/authors for live preview.
- **Image service** — stores uploaded images/Photos/Logos; serves them in the editor and, on deploy, embeds them so the theme travels self-contained.
- **Secrets & keys store** — stores per-theme Ghost Admin-URL + API key + optional staff token, **encrypted at rest** and never returned to the browser.
- **LLM / AI service** — the AI assistant & agent; **default provider = Ollama (local)**; **OpenRouter** and **agent harnesses (Claude Code, Hermes Agent)** are alternative call targets, plus any local OpenAI-compatible endpoint.
- **MCP server** — exposes the editor as a Model-Context-Protocol server so external assistants (Claude, etc.) can build/edit/deploy themes and publish posts.
- **Public API + auth** — REST API with a **per-install API token** (shared with the MCP connector; no Zapier/Make bridges). **Authentication = username + password** for a single owner user serving multiple sites.
- **SEO / audit service** — crawls the linked Ghost site's public pages, runs checks, and applies fixes back to Ghost.

---

## 4. Users, roles & authentication

- **4.1 Owner** — the single user, authenticated with **username + password**; owns every site, theme, key and the API token. One deployment may hold **multiple Ghost connections** (one or more themes per site).
- **4.2 External integrations** — any process holding the API token or an MCP connection may build, edit and deploy or publish Ghost posts (no third-party automation bridges).
- **4.3 External assistants / integrations** — any process holding the API token can call the public API and MCP server.
- **4.4 Ghost roles** — the editor acts *as* the linked Ghost user (content editor or admin, depending on the key/token level). A **Ghost staff token** unlocks changing *Ghost's own* settings; it is optional.

---

## 5. Functional requirements

### 5.1 The visual editor (core)

- **FR-ED-01 Click-in-place editing.** Click any text, image or button on the page and change where it is. Editor is a WYSIWYG over the rendered theme. Acceptance: a user changes a heading and the change is reflected in storage immediately, no code visible.
- **FR-ED-02 On-the-page settings panel.** The clicked element's settings open in a small panel directly beside it, so the page keeps full screen width; a settings panel order is fixed: **Content → Style → Layout → Motion → Advanced**, with changed groups marked and copy-style/paste-style between sections. (FR-ED-03)
- **FR-ED-03 Settings copy/paste.** Copy a section's style and paste it onto another section.
- **FR-ED-04 Section library.** A library of pre-built sections browsed by category, each with a **real screenshot** preview. Category filters (e.g. Whole page / Post lists / Headers / Pagination & topics for blog; chips on other categories). Replace action suggests same-job sections first; library search finds a section by *what it shows* (video, two buttons, map…). **Target size: 250–300 sections.**
- **FR-ED-05 Categories & library UX.** Categories unified so related blocks live together (a single Hero category; a single Blog category with per-page default opens — whole layouts on blog/tag/author, post lists elsewhere). The Add-section button stays on its line between sections while scrolling; the library opens on "Wardrobe" when any exist.
- **FR-ED-06 Drag to reorder.** Reorder sections, and reorder headings/text/buttons/cards via a grip on the selection bar.
- **FR-ED-07 Copy & paste.** Right-click or Ctrl/Cmd+C/V for any element *and* any section, **across pages and across themes**, carrying its styles.
- **FR-ED-08 Add-below & contextual add bars.** Add a text/subtitle/heading/button/icon under any element; Add-plan / Add-question / Add-logo sit in the small bar above the selection so adding a card/plan/stat is one click.
- **FR-ED-09 Right-click context menu.** In-editor context menu with the common actions.
- **FR-ED-10 Undo / delete-recover.** Undo after deleting a section; global undo/redo.
- **FR-ED-11 Keyboard shortcuts sheet.** Press `?` for a shortcuts reference.
- **FR-ED-12 Foldable settings groups.** Motion/Behavior/Reuse groups start folded and stay as the user leaves them; the panel is shorter by default.
- **FR-ED-13 Layers panel.** See the page as a list of sections and the elements inside them, with a breadcrumb to step out; names parts plainly (Post list, Post card, Menu, Tab, Plan).
- **FR-ED-14 Page menu.** Groups the seven Ghost pages and custom templates and shows each one's address; "This page" panel shows a custom template's description (AI-writable) plus a link to the live page.
- **FR-ED-15 Light/dark & device preview.** Preview light vs dark and phone vs desktop from the top bar.
- **FR-ED-16 Wardrobe.** Save a section you like and reuse it in any theme; saved sections persist per account *(self-hosted: persisted in the local store)*.
- **FR-ED-17 Rename sections.** Double-click or F2 to rename a section in the Sections panel.
- **FR-ED-18 AI co-editing.** The AI assistant and a human can edit the same theme at the same time.
- **FR-ED-19 Smooth animation.** Adding/moving/duplicating/deleting a section (and cards, plans, questions) slides the neighbors into place and fades in the new one; the selection outline glides between elements; settings groups grow open.
- **FR-ED-20 Post / section search-in-editor.** The page menu and library search navigate the structure.

### 5.2 Section & component library (capability catalogue)

Deliver the library covering, at minimum, the section families Ectobuilder has shipped:

- **5.2.1 Heroes** — centered-with-picture, split headline, newsletter sign-up, ratings, app download, portrait, photo collage, numbers, event, checklist, hero with social proof, and the 13 later heroes (Nov-ish). One unified Hero category.
- **5.2.2 Calls to action & feature sections** — call-to-action; feature lists; **expandable features** in three animated layouts (two panels, three panels, cards), each opening in turn or on visitor choice, collapsing to an **accordion on phones**.
- **5.2.3 Pricing & comparison** — pricing tables / plans; link a **plan to a Ghost tier** (prices filled from Ghost, button opens Ghost signup for that tier); comparison tables with an optional "Best choice"-style badge on a column.
- **5.2.4 Social proof** — testimonial cards, ratings, logos / logo clouds, "as seen in" strips (from Logo.dev or user-supplied), awards & badges, metrics/stats, before/after.
- **5.2.5 Content blocks** — how-it-works/steps, FAQ / FAQ-beside-a-heading / toggle cards (also generate FAQ schema), timeline, news/blog feeds.
- **5.2.6 Media** — image gallery, video, **background video/picture section**, maps (OpenFreeMap styles: light/dark/brand tint/colorful, with zoom/labels/places, and a *Form-with-map* variant), photo-with-card (card position/look: solid/glass/dark/brand, width, photo shade).
- **5.2.7 Navigation & chrome** — header/masthead (with dropdowns & mega menus not cut off), footer with columns, menu section.
- **5.2.8 Commerce / booking** — booking section (Calendly, Cal.com, any booking provider) every "Book a time" button opens; careers; waitlist (see FR-WL-*).
- **5.2.9 Reading & post chrome** — post header variants, table of contents, reading progress bar, share links, comments, author bio / author header, related & recommended posts, post sidebars (FR-POST-*).
- **5.2.10 Forms & conversion** — general form section (FR-FORM-*), contact section (ways-to-reach-you; ways-beside-a-quote; form-beside-details), newsletter opt-in, cookie-consent banner, announcement bar.
- **5.2.11 Error / info** — 404 "Not found" page, changelog section, integrations section.
- **5.2.12 Layout & decorative** — background shape / painted panel behind content; glows (Aurora, Mesh, Dusk, Spotlight) + film grain; tabs (pills / underline / accent / outline; auto-rotating; add/remove tabs; scroll-following tabs).
- **5.2.13 Eyebrows** — an eyebrow line above a title; eyebrow icon / brand-logo; eyebrow can be an H1/H2 for SEO without changing its look.
- **5.2.14 Post feeds** — configurable feeds: whole-page blog list, post lists, post cards with size/style controls, sticky sidebars, "Load more" / page-numbers / infinite scroll.

**FR-LIB-01** The library contains ≥250 section variants with real screenshot previews and working settings. **FR-LIB-02** Every section renders valid Ghost-compatible output that passes Ghost's theme validator.

### 5.3 Theme design system (styling)

- **FR-DS-01 Global appearance.** Brand color, fonts, spacing, corner radius and shadow set once and applied to every section at once; **saved color palettes** reusable across themes.
- **FR-DS-02 Button system.** One button style used everywhere (corners, size, weight, uppercase/normal case, icon/brand-logo before/after — e.g. a Google Play button gets its logo alone). Button **hover & focus** behavior (clear color change, keyboard outline, stronger **Lift**, plus a **Zoom** hover option in Style → Buttons). Words inside a button take the button's colors so a Primary button never hides its own text. A header link set to button type inherits corners/size/weight/shadow/hover.
- **FR-DS-03 Dark mode.** Light/dark switch for visitors in header, footer or both, with a dark palette tinted by the accent color; dark mode looks right across sections (brand-colored text stays readable, illustrations/screenshot switch to dark variants, dark bands/cards/dividers/form controls correct).
- **FR-DS-04 Per-template brand color.** A custom template can have its own accent used for its buttons/links/accents (dark button text on light colors). Set on the template panel.
- **FR-DS-05 Custom fonts.** Upload your own fonts and use them anywhere in the theme.
- **FR-DS-06 Custom CSS & code injection.** Custom CSS plus custom code at the end of `<head>` and `<body>`.
- **FR-DS-07 Section backgrounds & title alignment.** A section background can be a color, a gradient, or a (background) photo/video; gradients run once across the whole section and the text color follows the background to stay readable; titles align left or centered.
- **FR-DS-08 Section sizing.** Section height small/medium/large/full-screen, content placed top/middle/bottom; **content width** Narrow / Wide (past page width) / Full (edge to edge); custom per-section spacing above/below in pixels; per-section "keep this column in view" toggle.
- **FR-DS-09 Text & heading control.** Change a heading's level (H1–H4) and size; text width S→Full (a hero's heading and intro resize together); paragraph **strength** 90% / 75% / 60% lighter via Text settings; separate Text-color and Highlight buttons in the text toolbar.
- **FR-DS-10 Phone-only settings.** Separate spacing, columns and text size for phones.
- **FR-DS-11 Icons.** Lucide plus Tabler, Heroicons, Iconoir and Phosphor duotone for icons and buttons.
- **FR-DS-12 Motion.** Expandable feature animations, auto-rotating/scroll tabs, page transitions (fade/slide where the browser supports them), section motion, four timer line styles.
- **FR-DS-13 Visual correctness.** Every section verified on phone (no overflow, no cramping, no cut-off); photo/logo strips that don't move can be swiped.

### 5.4 Ghost integration & data binding

- **FR-GH-01 Connect Ghost.** Connect a Ghost site from Settings (no popup). Each theme keeps its own Ghost connection, so several sites can be edited from one account.
- **FR-GH-02 Live binding.** Posts, tags, authors, members, newsletters and paid plans use Ghost's own data, so content just works. In preview, the connected Ghost's real posts are shown instead of samples.
- **FR-GH-03 The seven Ghost pages + custom templates.** Edit all seven Ghost page types (home, posts, post, page, pages, tag, author) plus any custom template.
- **FR-GH-04 Author/tag pages.** Author pages can have their own design (starting from a copy of the Blog design); tag pages keep the Blog design; all three archive pages can **share one design** so the layout never jumps between them.
- **FR-GH-05 Author & tag detail.** Author details: location, website, X, Facebook, cover photo, post count. Tag colors (painted from Ghost's tag settings) and tag icons (a tag as an icon on the post picture).
- **FR-GH-06 "Shows on".** A section can show on every archive page, or only on blog / tag / author pages.
- **FR-GH-07 Deploy-time page generation.** Pages for custom templates are created and published in Ghost on deploy; a **Blog** link is added to the Ghost menu on first deploy.
- **FR-GH-08 Deploy sets Ghost metadata.** On deploy: Ghost's accent color is set to the brand color (staff token), favicons are generated from the publication icon (96 px, SVG, Apple touch, web-manifest; upload 512×512+ for sharp results), and Ghost's sample About page takes the theme's About design without a warning.
- **FR-GH-09 Ghost settings without code.** Expose chosen theme settings in *Ghost Admin* so they can be changed later without opening the editor; change site title, description, accent color, social accounts and **Ghost code injection** from the editor's Settings.
- **FR-GH-10 Icon / logo / cover.** Upload, replace or remove the publication icon, logo and cover from Settings → Ghost settings (with a staff token); drag a file onto a row.
- **FR-GH-11 Sample content.** (Pro feature) Fill the Ghost site with sample posts and tags to judge every page, then remove them with one click; nobody is emailed.
- **FR-GH-12 Bulk content editor.** From a site card, list the live posts or pages (search, filters, sortable by title, published or updated date); change tags, access (public, members, paid, specific tiers), status, featured, excerpts and SEO fields (meta title, meta description, sharing image, featured-image alt text) for the ticked items, or edit one item on its own; excerpts, and fixes for each item's SEO problems (flagged in a column and filter using the audit's limits), can be drafted by the configured AI model from the text and featured image. Always a review step first, writes use the item's current version (no overwriting simultaneous edits), every change and undo is audited, and a batch can be undone field by field.
- **FR-GH-13 Site cards.** A site card shows the live theme, connection status and open-site and admin links, offers a theme switcher (relinking needs edit rights on the target site) and keeps everyday actions on one row with the rest in a menu.

### 5.5 Menus & headers

- **FR-MN-01 Menu panel.** Edit the Ghost menu beside the page: add, rename, reorder links; pick pages, posts and tags from the site; drag a link right to nest it in a dropdown; a link can just open its dropdown. A dropdown child is recognised by a label prefix (`>`, `|`, `»` or `- `) so menus edited in Ghost Admin work too. Changes save straight to Ghost **on deploy** (no separate save button); undo puts it back as it is in Ghost.
- **FR-MN-02 Menu icons.** Any menu link can have an icon (with or without its label, in three sizes).
- **FR-MN-03 Menu spacing.** Tight / normal / wide.
- **FR-MN-04 Phone menus.** Every header has a menu button that opens the full menu on phones; dropdowns/mega-menus in masthead headers are not cut off.
- **FR-MN-05 Header per template.** A custom template can have its own header while the rest of the site keeps the shared one.
- **FR-MN-06 Footer columns.** Footer-column sections take their links from the Ghost footer menu (put links under a heading, each heading becomes a column); a switch *Links come from: Ghost menu / As designed* keeps a footer's own links. Footer columns are remembered when you switch to one list and back; an Add-column button sits above a selected column.
- **FR-MN-07 Header settings.** Logo size; header height slim/normal/tall; menu text size; a search button; a light/dark switch; Sign in and Subscribe buttons. A header link set to a button type inherits button styling.
- **FR-MN-08 Menu robustness.** A link typed without `https://` gets it added; if Ghost refuses a menu, the message names the offending link and why. A footer link added to a footer list takes the style of its neighbors.

### 5.6 Forms

- **FR-FORM-01 Form builder.** Add, remove and reorder fields; choose each field's type, whether required, and its placeholder or options. After sending, show a thank-you message or redirect to another page.
- **FR-FORM-02 Form placements.** Contact forms (ways-to-reach-you; ways-beside-a-quote; form-beside-details), newsletter opt-in and the waitlist form (FR-WL-*).
- **FR-FORM-03 Forms that wait for consent.** Tracking/form integrations respect the cookie consent state (see FR-SEO-11).

### 5.7 Images

- **FR-IMG-01 Images panel.** An **Images** button in the left bar; the replace-picture window opens to it. Four tabs: **Your images, Photos, Logos, Ghost** — with **Unsplash, Pexels and Logo.dev bundled**.
- **FR-IMG-02 Free Photos.** One search across Unsplash and Pexels, with shape and color filters in a wide view; preview a photo larger, use it, or save it to Your images. *(operator sets each provider's API key; a built-in local picker is the fallback).*
- **FR-IMG-03 Logos.** Search any company by name or website and drop its logo in (Logo.dev) for logo rows and "as seen in" strips; logo cloud with full-color/greyscale filters for light/dark backgrounds. *(operator sets a Logo.dev key; pasting a logo URL or uploading is the fallback).*
- **FR-IMG-04 Ghost images.** Use the Ghost logo, icon and cover anywhere in the theme.
- **FR-IMG-05 Your images.** Upload/replace/remove; each image shows where it's used and asks before deleting one still on a page; **AI writes the description (alt)** of every image added. Panel sits beside the page (two across); expand opens a wide filtered view with popular searches.
- **FR-IMG-06 Image transport.** Uploaded pictures **travel with the theme** (embedded on deploy) so the site does not depend on the editor to show them.
- **FR-IMG-07 Format support.** Animated GIF and WebP stay animated on the site; responsive WebP images; **no layout shift** — every image gets width/height on deploy so its space is held while it loads. The **lightbox** opens a full-size, swipeable viewer.

### 5.8 Search

- **FR-SR-01 Full-text search.** A Search button in the header opens a search window; visitors open it with **Ctrl+K** or **/**.
- **FR-SR-02 Search depth.** Search within posts (not just titles) and show the matching sentence with the words highlighted.
- **FR-SR-03 Search & filter sections.** Built-in search and filter section blocks that follow the theme design; post-feed filters can combine several tags at once; filter menus stay closed on the page while editing (as visitors first see them).

### 5.9 Code blocks

- **FR-CB-01 Language coloring.** Code in posts is colored by language in the theme's own colors.
- **FR-CB-02 Language bar & copy.** Each block shows its language and copies in one click.
- **FR-CB-03 Theming & layout.** Dark, light, or matching the page; optional line numbers and wrapping for long lines; in dark mode a code block is a step lighter than the page.

### 5.10 Localization

- **FR-I18N-01 Translatable strings.** Translate every word the theme shows visitors (search, sharing, comments, the picture viewer, code blocks, reading time).
- **FR-I18N-02 Translate every string.** Every visible theme string is editable in place (search, sharing, comments, the picture viewer, code blocks, reading time). **No translation service, no one-click 40-language catalogue** — the user fills the strings themselves.
- **FR-I18N-04 RTL.** Right-to-left layouts for Arabic, Hebrew, Persian and Urdu.

### 5.11 Reading chrome & post feeds

- **FR-POST-01 Post sidebars.** Two new post sections with a sidebar on the right or left side: start from recent posts, your tags, a subscribe box; add share links, table of contents, a note, a button, or site name/description. The sidebar can stay in view while scrolling, and can sit below the post or hide on phones.
- **FR-POST-02 Table of contents.** TOC on phones/tablets (hide / fold behind an "On this page" bar / show open); add to the contents column (share links, subscribe box, button, site name/description) which scroll with the list; a long TOC scrolls on its own and keeps the reading heading in view.
- **FR-POST-03 Pagination.** "More posts" via page links, a Load-more button, or loading the next posts as readers scroll (infinite).
- **FR-POST-04 Even grids.** Posts without a picture keep their place, with a block in the tag's color, so grids stay even.
- **FR-POST-05 Sharing & reading UX.** Share buttons for X, LinkedIn, Facebook, Threads, Bluesky, Reddit and more; comments (Ghost or third-party, one design); reading progress bar (thin/normal); related & recommended posts; post headers (incl. author profile and centered variants; tag headers with picture/centered).

### 5.12 Publishing & deploy

- **FR-DP-01 One-click deploy.** Ship the finished theme to the Ghost site with one click — no zip, no upload, no FTP.
- **FR-DP-02 Deploy pipeline & progress.** A panel under the Deploy button shows each step (**saving → building → uploading to Ghost → updating pages → menu → redirects**) with timing; the user can keep editing while it runs. A version is saved on every deploy.
- **FR-DP-03 Deploy robustness.** Skip the redirects step (no "redirects file" warning) when the theme has no redirects of its own; large themes deploy without hitting a size limit; if the editor is open in an old tab, a deploy asks to reload it; clearer messages when the site host refuses a theme upload.
- **FR-DP-04 Multi-theme safety.** When more than one theme is connected to the same Ghost site, warn on connect and ask before a deploy replaces the theme that's live; the dashboard shows which theme is live and where; a deploy bar in Settings shows when changes aren't live.
- **FR-DP-05 Download (deploy channel).** A **ZIP download** is a first-class deploy channel — the user either runs the deploy or uploads the ZIP to a Ghost site of their own.
- **FR-DP-07 Guided install.** `./install.sh` walks an administrator through setup (HTTPS through Caddy with DNS-verified certificates for Cloudflare, Route 53, DigitalOcean or Namecheap, a Cloudflare tunnel, or neither), writes the environment file, starts the containers and checks health; it can be re-run and used for upgrades, and has a non-interactive mode.
- **FR-DS-14 Page background.** Any page or page template can have a background picture that stays fixed or scrolls with the page, with a fade, a light/dark tone (a dark picture switches see-through sections to light text) and a focal point. Sections with Background *None* are see-through; *Glass* is a translucent blurred panel. Set with the `setPageBackground` command (UI, AI, MCP and REST), stored per page in `pageBackgrounds`.
- **FR-DP-08 Theme import.** Every deployed or exported theme carries a root-level manifest (`vestment.json`: format version, the theme model, picture metadata; no credentials, never under `assets/`). On a mapped site the editor lists the installed themes and imports one that has a manifest as a new local copy linked to the site, restoring its pictures by content hash; it never overwrites a theme or changes the site. Downloaded zips are validated (names, sizes, schema). Available in the UI, REST and MCP (`list_site_themes`, `import_site_theme`).
- **FR-DP-09 Scheduled deploy.** A theme linked to a site can be redeployed on a schedule (1, 6, 12, 24 or 168 hours) so calendar and event sections stay current. Each run rebuilds with a fresh Google feed and uploads only when the built files differ from the last deploy; it never replaces a different live theme, never writes a saved version, never touches the menu, redirects or Ghost settings (the default *pinned* mode deploys the version pinned by the last successful manual deploy to the theme's own site, and does nothing until there is one), skips rather than publish a page whose calendars could not be read, and pauses after three consecutive failures. Configuring or running it needs `theme.deploy` on the site; every run is in the audit log as `deploy.auto.*`. Schedules are included in a move but arrive switched off, and relinking a theme to another site switches its schedule off.
- **FR-DP-06 Validation.** Every theme is checked against **Ghost's theme validator** before it is handed to the user or deployed.

### 5.13 SEO & site audit

- **FR-SEO-01 Site audit.** A new tab in Settings reads **every public page** of the Ghost site and lists what keeps it out of search: missing/too-long descriptions & titles, heading problems, images without alt text, broken links, sitemap errors, and empty tag/ author details. Each issue is marked **To fix** or **To improve**, with a button that jumps to where it's fixed.
- **FR-SEO-02 Auto-fix.** AI writes meta descriptions, SEO titles, tag descriptions and the site description (reading each page as a visitor sees it plus the site's own description; it does **not** invent features or prices). Each fix can be reviewed, edited or unticked, then applied, and is saved to Ghost at once.
- **FR-SEO-03 Auto-fix beyond copy.** Broken links become redirects to the page they most likely moved to (review each; live on next deploy); a missing sharing image is made from the homepage's first screen and set in Ghost; a page with no main heading gets one and extra H1s become H2s.
- **FR-SEO-04 New audit checks.** Links still pointing at `#` or empty; a site description that's too short; a site icon under 512 px; whether the site opens with and without `www` and from `http://` (with a link to the redirect guide).
- **FR-SEO-05 Show-in-editor.** An audit issue on a page opens that page's design in the editor with the offending element (e.g. a placeholder link) selected and scrolled into view.
- **FR-SEO-06 Alt text.** Automatic alt text; **AI alt in one click** for screen readers and search; Settings → SEO → Images shows how many images have none and **Write it now** describes them all. Missing alt is reported whether automatic alt is on or not.
- **FR-SEO-07 Title levels & eyebrows.** A section's title can be H1–H4 from its Layout settings (size unchanged); an eyebrow can be an H1/H2 for search engines.
- **FR-SEO-08 Schema / rich results.** Breadcrumbs on posts, pages and tag pages; FAQs from toggle cards in posts.
- **FR-SEO-09 llms.txt.** The words of custom pages are added to Ghost's `llms.txt` so AI search engines can read them.
- **FR-SEO-10 robots.txt & empty links.** A `robots.txt` editor in Settings → SEO; on deploy, empty links are removed and links still pointing at `#` are listed so they can be fixed.
- **FR-SEO-11 Consent-aware SEO.** Cookie consent / Google Consent Mode v2 with tracking and forms waiting for consent.
- **FR-SEO-12 Sharing image.** The blog page gets the site's sharing image so links to it show a picture.
- **FR-SEO-13 Speed test.** Core Web Vitals for your site from Google with the few fixes worth doing in plain words (pairs with FR-PERF-*).

### 5.14 Security

- **FR-SEC-01 Encrypted key & token storage.** Ghost Admin API keys and staff tokens are stored **encrypted at rest (AES-256-GCM)** and **never returned to the browser**. *Self-hosted: the app's own keyring/KMS or an operator-provided KEK; migrate legacy keys.*
- **FR-SEC-02 Optional staff token.** Changing **Ghost's own settings** requires a staff token, which is optional; without it, content/menu operations use the normal Admin API key.
- **FR-SEC-03 Token transport.** The API token (shared with the AI connector) is the single credential for the public API/MCP; it can be rotated.
- **FR-SEC-04 Audit logging.** Structured, hash-chained log of sign-ins, access changes, deploys, key changes and API/MCP calls; per-site visibility, filters, export, retention.

### 5.15 Automation & API

- **FR-API-01 Public API.** Deploy themes; create and publish Ghost posts; add menu links; and fetch new deploys, waitlist signups and missing pages — using a **per-install API token** (the same token the MCP connector uses). Ships an OpenAPI reference (`/api/v1/openapi.json`). **No Zapier/Make or other third-party automation bridges.**
- **FR-API-02 Webhooks / fetch endpoints.** Retrieve the new-deploy / waitlist / missing-page events the API exposes.
- **FR-API-03 Phased endpoint set.** The API ships in this order: **v1 = deploy a theme, create + publish a Ghost post, fetch new deploys**; **v2 = add a menu link** (once the menu panel exists, P4); **later = fetch waitlist signups** (once waitlist exists, P4) and **fetch missing pages** (once 404 capture exists, P2). The OpenAPI reference (`/api/v1/openapi.json`) lists exactly what is live at each stage.

### 5.16 AI assistant & MCP

- **FR-AI-01 Assistant chat build.** Describe a business in a chat and get a **complete theme**; the editor can read prices from a picture you provide.
- **FR-AI-02 Agent capabilities.** Open and edit any page/post **by its address**; read and change the Ghost menu (icons, dropdowns), site settings and the announcement bar (with the staff token). **Create + publish a page in one step**, and edit and publish pages as well as posts; small edits to a post do not resend the whole post.
- **FR-AI-03 Assistant scope & speed.** The assistant can change **any section setting the editor offers**, edit footer columns, **run the site audit and speed test**, take screenshots you drop on a page, and capture **2×-resolution** screenshots of pages for blogs/docs. After an app update, the user is returned to the page they were on.
- **FR-AI-04 MCP server.** Expose the editor over **Model Context Protocol** so an external assistant (Claude, etc.) can build and edit themes, deploy them, and write/publish posts. *LLM is pluggable: **default = Ollama (local)**; **OpenRouter** and **agent harnesses (Claude Code, Hermes Agent)** are also valid call targets.*
- **FR-AI-05 Human + AI concurrency.** A human and the AI may edit the same theme at once (shared with FR-ED-18).

### 5.17 Waitlist

- **FR-WL-01 Four waitlist sections.** Hero, card, split layout, and slim bar, in the library under **Waitlist**.
- **FR-WL-02 Signups as members.** Signups join the Ghost site **as members with a label of your choice**, so they can be emailed from Ghost later.
- **FR-WL-03 Growth extras.** Optional live count of people waiting; each person's place in line; invite links that move people up when friends join.
- **FR-WL-04 Manage signups.** View signups in the editor and download them as CSV.
- **FR-WL-05 Launched switch.** Flipping **Launched** turns the form into a button to the product.
- **FR-WL-06 API hook.** Waitlist signups are retrievable via the public API (FR-API-02).

### 5.18 Performance

- **FR-PERF-01 Responsive images.** Responsive WebP; the first big picture loads first and the rest **lazy-load** as they scroll into view; fonts do not hold up the page (no render-blocking); comments lazy-load as readers reach them.
- **FR-PERF-02 Speed test.** Expose Core Web Vitals from Google with plain-words fixes (paired with FR-SEO-13).
- **FR-PERF-03 No layout shift.** Images carry width/height; page transitions only where supported. *(see FR-IMG-07, FR-DS-12)*

### 5.19 Auth & account (single user, multi-site)

- **FR-AC-01 Accounts and sign-in.** Multiple users (owner, admin, user) invited by one-time link; sign-in by password, password + TOTP, or passkey; optional policy requiring a second factor; per-user sessions and API tokens. *(Revised: was single owner.)*
- **FR-AC-06 Roles and site access.** Per-site viewer, editor and manager roles; unseen resources answer 404.
- **FR-AC-02 Multi-site dashboard.** A local dashboard listing the user's sites/themes with live thumbnails, which site each theme is live on, plus sorting, search and favorites (heart icon).
- **FR-AC-03 Theme starters.** *(Revised by the owner, replacing the Ghost-free-themes catalog.)* A **portfolio of designed starter themes** ships with the product, each a complete, fully editable theme built from the editor's own sections, plus a **Blank** theme for starting from scratch. A "New theme" gallery shows live previews. No importing of third-party Ghost themes; no per-theme guides.
- **FR-AC-06 Move an installation.** The owner can export a passphrase-sealed bundle (`.vestment-bundle`: AES-256-GCM over a zip, scrypt-derived key) of users and access, sites and their keys, themes with history, Wardrobe and pictures, settings and optionally form entries, and import it into a fresh install (setup screen) or a running one (Administration). Secrets are decrypted only inside the sealed bundle and re-encrypted under the target install's own key on import. Passkeys, sessions, invitations, the audit log and reports are never exported; import never overwrites, is previewable, and is audited (`migrate.export`, `migrate.import`).
- **FR-AC-07 Update from the admin panel.** The owner sees the running commit, the newest commit on the configured GitHub branch and the changes between (cached, can be disabled with `VESTMENT_UPDATE_CHECK=0`), and can request an update (recent re-authentication, session only, audited as `update.request`). The editor never touches Docker or git: it writes a request file that a host-side updater (`deploy/updater.sh`, cron) acts on with `git pull --ff-only` and a compose rebuild, rolling back to the previous commit if the editor does not come up; progress and the log are shown in the panel.
- **FR-AC-04 Account actions.** Change password and delete account (local).
- **FR-AC-05 (dropped, SaaS).** ~~Ectobuilder's 17 finished themes and per-theme guides~~ — out of scope; replaced by the bundled starter portfolio in FR-AC-03.

### 5.20 Onboarding & first version (April–June 2026 baseline)

- **FR-OB-01 Setup wizard.** Asks what the site is for, then builds a Ghost theme with AI.
- **FR-OB-02 Visual builder baseline.** Pick sections from a library, reorder by dragging, edit words/pictures/settings in a side panel.
- **FR-OB-03 Ghost passthrough baseline.** Choose which settings the theme exposes in Ghost Admin.
- **FR-OB-04 Baseline library.** Begin around 25 section types and grow to ≥250.
- **FR-OB-05 Publish baseline.** Download a ZIP **or** deploy to Ghost.
- **FR-OB-06 Picture library baseline.** Upload own images or pick free photos from Unsplash.

---

## 6. Non-functional requirements

- **NFR-01 Portability.** **Single-user** install serving **multiple sites** (each a Ghost connection); runs on a standard Node.js host or container; local persistence (SQLite + a local object store) is sufficient for the single-user case.
- **NFR-02 Self-containment.** A deployed theme must not depend on the editor to render (images travel with it; FR-IMG-06).
- **NFR-03 Validity.** All emitted themes pass Ghost's theme validator (FR-DP-06).
- **NFR-04 Security.** Encrypted-at-rest credentials, no key echo to the browser, audit log (FR-SEC-*).
- **NFR-05 Performance.** Meet the image-lazy-load and no-layout-shift goals in §5.18; the editor UI must stay responsive during a running deploy.
- **NFR-06 Compatibility.** Renders correctly on phone, tablet and desktop; RTL for Arabic/Hebrew/Persian/Urdu; dark mode everywhere.
- **NFR-07 AI independence.** Default LLM is **Ollama (local)**; the editor must also accept **OpenRouter** and **agent harnesses (Claude Code, Hermes Agent)** as call targets, plus any local OpenAI-compatible endpoint.

---

## 7. Locked design decisions (SaaS → self-hosted)

| Topic | Decision |
|---|---|
| **Users / sites** | **Single user** managing **multiple sites** (each a Ghost connection); no multi-tenant SSO. |
| **Authentication** | **Username + password** (no SSO, no plans, no Ectobuilder account window or emails). |
| **Theme starters** | **Bundled portfolio of editable starter themes + a Blank theme** (revised; supersedes importing Ghost's free themes); no per-theme guides. |
| **LLM** | **Default Ollama (local)**; **OpenRouter** and **agent harnesses (Claude Code, Hermes Agent)** optional. |
| **Deployment** | **Admin API push or ZIP download** only. |
| **Image / logo sources** | **Unsplash, Pexels, Logo.dev** bundled (operator supplies API keys). |
| **Automations / API** | **REST + OpenAPI** (per-install token shared with MCP); **no Zapier/Make**. |
| **Secrets** | Encrypted at rest (AES-256-GCM) via an operator/host KEK; never returned to the browser. |
| **Store** | **SQLite + a local object store** (single-user default; owner can scale to Postgres/object storage later). |
| **Translation** | Editable strings UI only; **no translation service, no one-click catalogue**. |

---

## 8. High-level data model

- **Account / Operator** → **Theme** (1:many)
- **Theme** owns: **DesignSystem** (colors, fonts, spacing, radius, shadow, palettes, dark palette, per-template brand color), **Section**[] (type + settings + nested elements/cards/plans/tabs), **Page**[] across the 7 Ghost page types + **CustomTemplate**[], **Menu** (nested, from Ghost), **GhostConnection** (URL + key + optional staff token, encrypted), **Deploy**[] (per-deploy pipeline record + saved version), **Version**[] (deploy + daily + manual snapshot), **Image**[] (local, tracked usage), plus **AuditReport** and **WaitlistSignup**[].
- **Ghost-side entities consumed:** posts, tags, authors, members, paid tiers/levels, site settings, code injection.

---

## 9. Capabilities traceability (→ changelog provenance)

Every capability above derives from the Ectobuilder changelog (`references/ectobuilder-changelog-2026.txt`). Reverse-chronological highlights:

- **Nov 12** smooth slide/fade editor motion; unified Hero & Blog categories.
- **Nov 09–08** duplicate-address audit; per-template brand color.
- **Nov 06** paragraph strength, in-page text-color menu, eyebrow-as-heading, footer link style inheritance.
- **Nov 05** site-audit auto-fixes + new checks; SEO width/height no-shift; title levels; FAQ one-line responsive.
- **Nov 04** favicons from publication icon; icon/logo/cover upload.
- **Nov 03** button hover/focus + Zoom, button text color inheritance, Add-section pill.
- **Nov 02** menu `https://` normalization + Ghost-refusal messages.
- **Oct 29** new Clarity-based themes; eyebrow icons; hero no-frame/blend; background shape/panel; replace-suggests-same-job; library search by content; rename sections; unified integrations/analytics; real Ghost logo in header.
- **Oct 28** 13 new heroes; Add-section pill + My-sections default; Logos tab filters; button-link fix; animated GIF/WebP; faster/capable AI; "return to page" after upgrade.
- **Oct 27** copy/paste elements; drag reorder; more icon sets (Tabler/Heroicons/ Iconoir/Phosphor); theme-wide buttons; contextual settings; expandable-feature heights; human+AI co-editing.
- **Oct 26** right-click menu; move/zoom pictures; map styles + form-with-map; glow backgrounds + grain; photo-with-card; robots.txt; deploy sets accent + sample About; sticky-column switch.
- **Oct 25** Images panel + Photos/Logos/Ghost tabs; Unsplash/Pexels; Logo.dev; AI image descriptions; expandable features; contact layouts; deploy progress; new settings panel order + copy style; Style groups; background glow/photo + title alignment; filter-menu closed; long-labels not cut.
- **Oct 24** site audit + auto-fix + SEO tab; menu-on-deploy + footer columns from menu; dark-mode fixes; centered logo clouds; deploy skips redirects; **public API (beta)** + 2× screenshots + per-theme guides.
- **Oct 23** menu panel + icons + footer-from-menu + spacing + phone menus + per-template header + no-cut dropdowns; staff token + announcement bar + Ghost-settings change; **encrypted key storage**; add-below + contextual add bars; text width; content-width visible; logo links; showcase w/ scroll-screenshot; tabs; gradient + readable text; phone-verified sections; author/tag headers + author detail + own author design + "Shows on"; post pagination; even grids; post sidebars + TOC-on-phone + contents column + scroll-TOC; no-edit-stop on section bar; element-scoped settings; Layers/plain names; grouped page menu; theme structure + routes.yaml warning; sample content; 404 rename; AI page-by-address + menu/settings/announcement + publish pages + small-edit optimization.
- **Oct 22** "This page" panel + missing-description count; Logo panel + Logo bar; guides/contact link; dashboard logo; connect-without-popup; deploy bar; large-theme deploy; reload-notice.
- **Oct 21** waitlists; full-text header search (Ctrl+K /); code blocks (coloring, language bar/copy, theming); section height/spacing/background; phone-only settings; heading levels; button rows; fill-screen; custom width + saved palettes; header settings; Layers; copy/paste sections; Wardrobe; version history (deploy/daily/manual + restore); light/dark preview; undo+shortcut sheet+foldable groups; separate Text/Highlight; Settings→Features reorganized; heart/archive icons; form builder + custom fonts + custom CSS + code injection + page transitions + i18n/40-lang/RTL; multi-theme safety + live-theme dashboard + refusal messages + analytics-removal notice; AI create+publish page + publish pages; password/delete account + password-reset + redesigned emails + loading screen + US English.
- **Oct 19** scroll-following tabs; new feature/magazine layouts.
- **Oct 14** reading progress bar; fill-screen heroes; llms.txt page text; AI alt text; plan→Ghost tier link; Ectobuilder-update opt-in; account in left rail; changed-since-deploy indicator.
- **Oct 13** light/dark switch (header/footer, tinted); share buttons; lightbox; speed test; faster themes (WebP/lazy/fonts/comments); images travel with theme.
- **Oct 12** cookie consent + Consent Mode v2; comments; missing-page reporting (incl. AI-fabricated URLs); rich results (breadcrumbs + FAQ schema).
- **Oct 11** shared blog/tag/author design; built-in search & filter; redirects management; tag colors & icons.
- **Oct 07–10** **new editor** (click to edit, 250+ sections w/ screenshots, brand-system-wide; default, legacy themes still open); **MCP / AI connector** (Oct 08); custom-template pages on deploy (Oct 08); booking providers (Oct 09); new pricing (Oct 10).
- **Sept 2026** unlimited custom pages on Free; fixed homepage 404s.
- **Aug 2026** clearer long-label settings; comparison-table badge; tidied builder windows.
- **July 2026** 20 new sections; on-page editing; multi-tag feeds; clearer icons + switches.
- **June 2026** 75 new sections; post pages; designed archive pages; real posts in preview; picture library; dashboard; templates gallery; Ectobuilder AI; preview link + one-click deploy; Google/email sign-in + branded emails; Pro plan; per-theme Ghost connection; app renamed to Ectobuilder.
- **May 2026** the visual builder; theme design settings; Ghost settings without code; connect + deploy; Unsplash; chat-assistant build; theme-validation check.
- **April 2026** first version: setup wizard + ~25 section types + starter gallery + save/reopen + ZIP/deploy.

---

## 10. Suggested build phases

See `spec/roadmap.md` for the phasing (P0 → P6). At a glance:
- **P0 Foundation** — setup wizard + baseline builder + design system + connect/deploy + theme validation + baseline library + ZIP/preview link. *(May–June)*
- **P1 Editor 2.0** — click-in-place editor, 250+ sections, Wardrobe, version history, Layers, copy/paste, right-click, drag. *(late June–Oct 07)*
- **P2 Publishing + SEO** — deploy pipeline + progress, one-click deploy robustness, redirects, site audit + auto-fix, schema, consent. *(Oct 12–13)*
- **P3 AI + API** — chat build, MCP, agent page/post actions, public API. *(Oct 08/24)*
- **P4 Depth** — menus/headers, forms, image library, search, code blocks, i18n, waitlist, reading chrome. *(through Nov)*
- **P5 Polish** — motion, glows, per-template theming, phone verification. *(Nov)*
- **P6 Self-hosting** — local auth + secrets + pluggable LLM + embedded images.

---

## 11. Decisions & open items

**Locked this revision (from the owner):**

1. **Authentication & users** — username + password, **single user** managing themes on **multiple sites** (each a Ghost connection).
2. **LLM** — **default Ollama (local)**; **OpenRouter** and **agent harnesses (Claude Code, Hermes Agent)** optional.
3. **Image/logo providers** — **bundle Unsplash, Pexels and Logo.dev** (operator supplies the API keys).
4. **Theme starters** — *revised:* a bundled portfolio of editable starter themes plus a Blank theme (replaces the Ghost-free-themes catalog).
5. **Automations** — **REST + OpenAPI only; no Zapier/Make**.
6. **Deployment** — **Admin API push or ZIP download** only.
7. **Dropped (SaaS-only)** — billing plans, SSO, branded account emails/account window, Ectobuilder's third-party theme dashboard and per-theme guides, Ectobuilder-update opt-in.
8. **Store** — **SQLite + a local object store** (locked by the owner; can scale to Postgres/object storage later if needed).

9. **API surface (v1)** — deploy a theme, create + publish a Ghost post, fetch new deploys (per FR-API-03's phasing); menu links, waitlist signups and missing pages follow in P4.

**Nothing else is open.** All §11 items are locked; remaining scope differences live in the build phasing (`spec/roadmap.md`).


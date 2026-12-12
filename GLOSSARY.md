# Glossary

The words this project uses, and what each one means. Everyday words first; the code name is in parentheses only where it differs. Where one word is used two ways, the entry says which meaning wins and what to write for the other. Detail lives in `docs/USER-GUIDE.md` (how to use it) and `docs/SPEC.md` (what it must do).

Naming: the product is **Vestment**. Internal names stay as they were on purpose: the npm scope `@ghost-editor/*`, the `gb-` CSS class prefix, the docker project `ghost-editor-test` and the `ghostbuilder.db` file. Do not rename them.

## Building a theme

**Theme** — the document you edit in Vestment: pages, sections, design and menu, stored as JSON (`Theme` in `packages/core/src/model.ts`). Not the same as the *deployed theme*, the built files Ghost runs. Say "theme" for the document, "deployed theme" or "built theme" for the files.

**Starter** — a ready-made theme to begin from (`templates.ts`). Shown in the template gallery.

**Page** — one of the page types a theme has: home, posts, post, page, tag, author, error, plus custom ones. Each holds an ordered list of sections. Not a Ghost "page" (content); say "Ghost page" for that.

**Custom page template** — an extra page type named `custom-<slug>`, with its own name and accent colour (`theme.customTemplates`). Appears in Ghost's page settings as a template choice.

**Section** — a block placed on a page: hero, post list, pricing table, event feed and about 180 more. Defined once in the registry (`SectionDef`: settings schema, `render`, `css`) and turned into Handlebars at build time.

**Settings** — the choices on one section (text, images, layout). The form for them is generated from the section's zod schema.

**Common settings** — the settings every section shares: width, background, spacing, phone padding, reveal, hide-on.

**Design system** — the theme-wide look: colours, fonts, corners, spacing, dark mode. One place, applied everywhere.

**Command** — one validated edit to a theme (`Command`, applied by `applyCommand`). The editor, the AI assistant, MCP and the REST API all change a theme only through commands. A batch is one undo step.

**Tool** — a command or action exposed to the assistant, MCP and REST API through one registry (`tools.ts`).

**Build** — turning a theme into a Ghost theme file map (`buildTheme` in `engine.ts`): templates, CSS, JS, `routes.yaml` and the rest. Deploy and export minify; the editor preview does not.

**Preview** — the in-editor render of the page, made with emulated Ghost helpers (`preview.ts`). It is not the live site, and it shows no Ghost editor cards.

**Phone check** — an automatic check of a page at phone width for overflow and other faults (`pagecheck.ts`). Shares its definition with the sweep script.

**gscan** — Ghost's own theme validator. Every build must pass it.

**View tools** — editor controls for small windows: hide the side panels, Editor zoom (100/90/80/70%), and a desktop preview scaled to fit.

## Sites and deploying

**Site** — a Ghost site connected to Vestment, with its address and encrypted keys (`sites`). Always means the connection. Say "live site" or "public site" for what visitors see.

**Template** — a theme with no site: a reusable design that never holds site data (no deploy schedule, deploys, form entries or connection details). It cannot be deployed. Applying it to a site makes a *site theme*, a copy; the two never change each other. The copy records its template and the template's version at that moment (`origin_template_id`, `origin_head`) plus a `fork-base` snapshot, so a later sync can merge. Deleting the template does not affect the copy.

**Site theme** — a theme linked to a site, made by applying a template or a starter, by importing the site's theme, or by the one-time split of older linked themes. It cannot be moved to another site; to reuse a design, save it as a template.

**Linked site** — the site a site theme belongs to. A theme links to at most one site; one site can have several themes.

**Deploy** — build the theme, validate it, upload it to its linked site and activate it, then update menu, redirects and accent colour. A background pipeline of steps, some of which may fail without stopping the rest.

**Live theme** — the theme currently active on a Ghost site. Replacing a different live theme asks for confirmation (409 `live_theme`).

**Scheduled deploy** — a per-theme timer that redeploys on an interval (1, 6, 12, 24 hours or 7 days), only when the built output changed. For pages that depend on calendars.

**Pinned / current (scheduled deploy modes)** — *pinned* publishes the version last deployed by hand; *current* publishes the latest edits.

**Version** — a saved snapshot of a theme's document. A deploy writes one so the exact published state can be restored.

**Calendar feed** — a Google Calendar ICS source behind an event or calendar section. Its events are baked into the page at build time, so the page is stale until the next deploy.

**Export** — download the built theme as a ZIP to upload by hand.

## Content and checks

**Bulk edit** — change tags, access, featured state or excerpts across many Ghost posts and pages at once, with a review step and undo.

**SEO audit** — a crawl of the live site that lists issues. Fixes are suggested first and applied only after approval.

**Speed test** — a page-speed report for the live site.

**Form** — a visitor-facing form (contact, waitlist, RSVP) built from a section. Submissions arrive at the public endpoint `/f/:formId` and are read in the editor.

**Redirects / routes** — the `routes.yaml` and redirect rules a deploy writes to Ghost.

## People and access

**Owner** — the instance-wide top account. Can do everything, including install-level settings.

**Admin** — an instance-wide account that manages users, sites and settings.

**User** — a regular account with no instance-wide power; reaches only the sites it has been given a role on.

**Site role** — what a user may do on one site: *viewer* (look), *editor* (edit themes and read form submissions), *manager* (also deploy, manage the site, and manage who has access). Not to be confused with "the editor" screen: say "editor role" for the role and "editor" or "theme editor" for the screen.

**Principal** — whoever is making a request: a signed-in person (session cookie plus CSRF header) or an API token.

**API token** — a personal bearer token for scripts and MCP clients. It can be limited to read-only.

**Route rules** — the single table that decides which role or permission each `/api` route needs. A route without a rule is refused.

## Automation and AI

**Assistant** — the in-editor AI helper. It works by issuing commands and cannot deploy.

**Assistant model** — the language model behind the assistant (any OpenAI-compatible provider; Ollama by default). Only owners and admins can change it.

**MCP** — Model Context Protocol. Vestment serves it at `POST /mcp` so outside agents can build and edit themes with an API token.

**REST API** — `/api/v1/tools/<name>` plus a generated OpenAPI file; the same tools as the assistant and MCP.

## Running it

**Updater** — the host cron job that pulls, rebuilds, health-checks and rolls back (`deploy/updater.sh`). The editor only requests an update; it never runs git or Docker itself.

**Update backup** — the copy of the database the host updater takes before it replaces the editor. Rolling back restores the code, not the database; the backup is kept for restoring by hand. Not a *Version* of a theme and not a *Migrate* export.

**Migrate** — move an install to another server: export, re-encrypt secrets under the target key, import. Schedules arrive switched off.

**Install setting** — an environment variable that configures this editor install (`VESTMENT_*`, `OLLAMA_*`), set in `.env` or the host's environment. Not the same as a section's *settings*; say "install setting" for these.

**KEK** — the key-encryption key that protects stored credentials (AES-256-GCM).

**Audit log** — the tamper-evident record of who did what (hash chain). Automatic runs are recorded with actor `system`. Not the same as an *SEO audit*.

**Token** — a named CSS custom property for a colour, space, radius, type size, shadow, z-index or duration in the editor's `styles.css`. See `docs/DESIGN-STANDARD.md`.

**Primitive** — a small shared editor UI component (`Button`, `Field`, `Modal`, …) in `apps/web/src/ui/`.

**Ratchet** — a test that records today's count of violations and fails if the count rises (or falls without the record being updated), so legacy debt can only shrink.

## Words to watch

| Word | Say this | Not this |
|---|---|---|
| editor | "editor role" or "theme editor" | "editor" alone |
| site | "site" for the Ghost connection; "live site" for visitors' view | "site" for both |
| theme | "theme" for the document; "deployed theme" for Ghost's files | "theme" for both |
| live | "live theme" or "live site" | "live" alone |
| settings | "settings" for one section's choices; "install setting" for an environment variable | "settings" for both |
| audit | "SEO audit" or "audit log" | "audit" alone |
| page | "page" (a theme page type) or "Ghost page" (content) | "page" alone when it matters |

<p align="center"><img src="docs/img/vestment-logo.svg" alt="Vestment" width="140"></p>

<h1 align="center">Vestment for Ghost</h1>

<p align="center"><i>Dress your site.</i></p>

<p align="center"><b>Vestment is a visual theme builder for <a href="https://ghost.org">Ghost</a>. Arrange sections and blocks, edit your routes, and export a theme you can upload.</b><br>
Build a site from a library of ready-made sections, edit it in place, check it against Ghost's own validator, and deploy it to your Ghost site with one click.</p>

<p align="center"><img src="docs/img/05-editor.png" alt="The Vestment editor: the page on the left, the settings for the selected section on the right" width="860"></p>

---

## What it is

Ghost themes are normally hand-written Handlebars templates. Vestment lets anyone design one visually. You pick a starter, add sections (heroes, post lists, pricing tables, event feeds, galleries and about 180 more), click any text to edit it where it stands, tune one design system (colours, fonts, corners, spacing, dark mode), and press **Deploy**. Vestment builds a real Ghost theme, runs it through `gscan` (Ghost's official theme validator), uploads it through the Admin API, activates it, and updates your navigation, redirects and accent colour at the same time. Or you can download the ZIP and upload it yourself.

It runs as one small Node.js process with a SQLite file and a folder of images. Nothing is sent to a third party unless you turn a feature on. It can manage several Ghost sites, several people (with roles, two-step sign-in and passkeys), and it can be driven by an AI assistant, an MCP client or a plain REST API as well as by hand.

## Contents

- [Highlights](#highlights)
- [The section library](#the-section-library)
- [How it works](#how-it-works)
- [Quick start](#quick-start)
- [Configuration](#configuration)
- [Accounts, roles and security](#accounts-roles-and-security)
- [Automation: API, MCP and the AI assistant](#automation-api-mcp-and-the-ai-assistant)
- [Development](#development)
- [Project layout](#project-layout)
- [Glossary](GLOSSARY.md)
- [Honest limits](#honest-limits)
- [Documentation](#documentation)

## Highlights

**Design and edit**
- **Click-in-place editor.** Select a section on the page, edit its settings in a generated form, double-click text to type directly, drag to reorder, copy/paste/duplicate with the keyboard, undo and redo every change, and keep named version snapshots. A phone preview and a **phone check** (overflow, contrast, tap size, small text) show problems and jump to them.
- **One design system.** Colours with contrast warnings, heading and body fonts (system, or your own uploaded font files), corner radius, spacing, shadow, button style, card-image position, light/dark/auto dark mode, right-to-left layouts, custom CSS, cookie consent with Google Consent Mode v2, favicon and web-manifest options, SEO helpers (breadcrumb and FAQ structured data, `robots.txt`, `llms.txt`).
- **Sixteen starters** (Blank, Simple site, Newsletter, Magazine, Personal blog, Product landing, Portfolio, Membership publication, Social club, Podcast, Café & restaurant, Help centre & docs, Literary, Nonprofit & cause, Event & conference, Photography journal), all fully editable, plus **custom page templates** (`custom-*.hbs`) with their own sections and accent colour, and **Wardrobe** to save and reuse your own.
- **Words dialog.** Every visitor-facing string (buttons, labels, messages) can be reworded or translated.
- **Real navigation.** Edit the Ghost menu beside the page. Two-level **dropdown menus** are recognised from Ghost's flat list by a label prefix (`>`, `|`, `»` or `- `), so a menu typed in Ghost Admin works too, with style options (card, plain or accent panel; caret or chevron; fade or slide; width) and keyboard navigation.
- **Image library.** Upload (optimised and size-checked), search free photos (Unsplash, Pexels), logos (Logo.dev), and **reuse pictures already on your Ghost site**. Alt text can be written for you by a vision model. Pictures are content-addressed, checked by their bytes, and travel inside the theme.
- **Events from Google Calendar.** Set one public Google Calendar under *Design → Events calendar* and every events list (event list, month calendar, the sidebar and feed sections) merges its events with the ones you type, sorts them, hides past events and shows only as many as you choose.
- **Forms and waitlists.** Contact, general forms, RSVP and waitlist sections post to a small public endpoint on Vestment (origin-checked, size-capped, rate-limited, spam-guarded). Entries are listed and exported as CSV in the editor.

**Ship and maintain**
- **Validated deploys.** A background pipeline saves, builds, validates with `gscan`, uploads, activates, then sets the menu, redirects and accent colour. It asks before replacing the live theme and records every step. Each deploy is kept so you can see what went live.
- **Ghost settings and site content.** Edit the site title, description, accent colour, social links, code injection, publication logo, icon and cover straight in Ghost. **Copy posts, pages and tags (with their pictures) from one connected site to another.**
- **SEO audit and speed test.** Crawl a live site for title, description, heading, alt-text, link and sharing-image problems, apply approved fixes (text via a model, redirects and headings in the theme, images to Ghost), and run Google PageSpeed Insights.
- **Dashboard.** Themes with thumbnails, search, favourites, "live on site" badges and last-deploy status; connected Ghost sites as cards (open site and Ghost admin links, live theme, connection-test result, a **theme switcher** to link a different theme, one row of quick actions and a More menu).
- **Bulk editor for live content.** Search, filter and sort a site's posts or pages, then change tags, access (including tiers), status, featured and excerpts for many at once, or click one title to edit it, with AI-drafted excerpts, a review step, an audit-log entry and one-click undo.

## The section library

More than **180 section types**, every one data-driven (a typed settings form, server-side rendering to Handlebars, and its own CSS), responsive, dark-mode aware, right-to-left safe, motion-reduced for visitors who ask, and checked against `gscan`. A selection by category:

| Category | Examples |
|---|---|
| **Hero** (14) | typewriter headline, with sign-up form, with social proof, carousel, marquee, video, spotlight, stack |
| **Blog** (20) | post feed, editorial grid, magazine shelf, film strip, numbered posts, post lists with a sidebar of **events, recommendations, a join card, a notice board or tabs** |
| **Post** (14) | header, content, byline, sidebar with table of contents, series, related posts, next/previous |
| **Content** (21) | text, columns, split, callout, quote, scroll-lit words, terminal, comparison, timeline |
| **Features** (16) | icon grids, bento, alternating rows, accordions, flip cards, expanding panels |
| **Events** (13) | event list (**list, cards, timeline or table**), **ticker**, **up next with countdown**, **ticket stubs**, month calendar, schedule, speakers, venue, RSVP, add to calendar |
| **Media** (11) | gallery, masonry, image carousel, before/after slider, polaroid wall, **photo deck**, **story circles**, **vinyl player**, **contact sheet**, **image scrubber**, audio player |
| **Conversion** (11) | newsletter, pricing, offers, donation, promo code, sticky call to action, lead magnet |
| **Community / Info / Commerce / Portfolio / Docs** | team, testimonials, directory, opening hours, map, products, job list, case studies, changelog, API endpoints, FAQ groups |

Every section also takes common settings: width, background (colour, gradient, image, video or the **publication cover image**), padding, minimum height, reveal-on-scroll and hide-on-phone or desktop.

## How it works

```
        ┌────────── editor UI (React) ──────────┐
        │  AI assistant · MCP client · REST API │    all four drive the same layer
        └───────────────────┬───────────────────┘
                            ▼
      commands (pure, atomic, validated)  ──►  Theme document (JSON, zod schema)
                            │
        ┌───────────────────┼───────────────────────┐
        ▼                   ▼                       ▼
   live preview       theme engine            history & versions
 (Handlebars,       (templates, CSS, JS,     (undo/redo, snapshots)
  emulated Ghost     routes, robots, ZIP)
  helpers)                  │
                            ▼
                gscan validator gate ──► Ghost Admin API (JWT) ──► your site
```

- **One model, many surfaces.** A theme is a JSON document edited only through small pure commands. The editor, the in-app assistant, the MCP server and the REST API all use one tool registry, so anything one can do the others can too. Every edit is one undo step.
- **Sections are data.** A section is a zod schema, a render function that returns Handlebars-ready HTML, and a block of CSS. The settings form in the editor is generated from the schema.
- **The preview is the product.** The editor renders the same templates the deployed theme uses, with Ghost's helpers (`foreach`, `get`, `prev_post`, …) emulated in-process.
- **Safe by construction.** Escaped output, rejected `javascript:` links, magic-byte image checks (SVG deliberately refused), AES-256-GCM for stored credentials, a restrictive CSP on previews, and a lint that forbids physical left/right CSS so right-to-left works.

## Quick start

Requires **Node.js 22.17 or newer** (it uses the built-in `node:sqlite`).

**With Docker, guided (recommended for a server)**

```bash
git clone https://github.com/personalcyber/vestment && cd vestment
./install.sh
```

It asks a few questions, writes `.env`, and starts the editor with HTTPS through Caddy (certificate verified by DNS) or a Cloudflare tunnel. Step by step, with screenshots: [`docs/INSTALL.md`](docs/INSTALL.md); every setting: [`docs/DEPLOY.md`](docs/DEPLOY.md#guided-install-recommended).

**With Docker, by hand**

```bash
git clone https://github.com/personalcyber/vestment && cd vestment
docker compose up -d
```

**Without Docker**

```bash
npm ci
npm run build:web
VESTMENT_DATA=./data npx tsx apps/server/src/main.ts     # http://127.0.0.1:4747
```

Open <http://localhost:4747>, create the owner account and **save the recovery code**. Then:

1. **Connect a Ghost site**: its address and an Admin API key (*Ghost Admin → Settings → Integrations → Add custom integration*). A staff access token is optional and unlocks a few settings Ghost reserves for staff.
2. **Create a theme** from a starter (or Blank).
3. **Edit** it: add sections, click text, open *Design system…*.
4. **Deploy** to the site (or download the ZIP).

Put it behind a TLS-terminating reverse proxy before exposing it; see [`docs/DEPLOY.md`](docs/DEPLOY.md) for the proxy, cookie, backup and upgrade notes. For development: `npm run dev:server` and `npm run dev:web` (Vite, proxies `/api`).

## Configuration

Everything is optional. The common settings (full table in [`docs/DEPLOY.md`](docs/DEPLOY.md)):

| Variable | Purpose |
|---|---|
| `VESTMENT_DATA` | Folder for the database, uploaded images and the key file (default `./data`) |
| `VESTMENT_PUBLIC_URL` | The public address of this editor. **Required for forms, waitlists and 404 reports to work on a deployed site** |
| `VESTMENT_SECURE_COOKIES` / `VESTMENT_TRUST_PROXY` | Set to `1` behind an https reverse proxy |
| `VESTMENT_KEK` | The 32-byte key that encrypts saved credentials (otherwise generated into `data/kek.key`; back it up) |
| `OLLAMA_URL` / `OLLAMA_MODEL` | The default model for the AI assistant (any OpenAI-compatible endpoint works) |

API keys for photo, logo and model providers are entered in the dashboard (*Integrations*, *AI & agents*), encrypted at rest and never shown again.

## Accounts, roles and security

- **Many accounts.** The owner invites people by link. Each account is `owner`, `admin` or `user`; a `user` gets **per-site access** as `viewer`, `editor` or `manager`, and sees only the sites and themes they were given.
- **Sign-in options.** Username and password, plus **TOTP two-step verification** or **passkeys** (WebAuthn), with a security policy the admin can tighten (for example, require two-step for everyone) and a re-authentication window for sensitive actions.
- **API tokens** per user, shown once and stored as hashes.
- **Audit log.** Every sensitive action is written to a hash-chained log that detects tampering and deletion; it can be browsed and filtered in the Admin screen.
- **Fail-closed access.** Every API route must appear in a route table that states who may call it, and a test fails if one is missing.
- `--reset-owner` on the command line recovers a lost owner account.

## Automation: API, MCP and the AI assistant

- **REST API (v1).** Every tool is `POST /api/v1/tools/<name>` with a bearer token, validated by the same schema as everything else. An OpenAPI description is generated from the registry.
- **MCP server.** `POST /mcp` speaks stateless Streamable HTTP and exposes the same tools (list/create/get/edit/undo/validate themes, the section catalogue, deploy, site audit, speed test, menu and settings, create a post …). It refuses foreign browser origins.
- **AI assistant.** Built into the editor, using any OpenAI-compatible model (a local Ollama by default, or OpenRouter or your own endpoint). It works through the same command layer, so each change is one undo step and nothing is applied behind your back.

## Development

```bash
npm test                 # unit, API and the gscan gate (mock Ghost / model / Google servers)
npm run typecheck
node scripts/sweep.cjs   # every section × 3 widths × light and dark: overflow, contrast, tap size
```

The repository has roughly 500 automated tests, plus browser scripts (`scripts/e2e-*.cjs`) that run real generated theme output and the editor in Chromium, and, for the newer ones, WebKit and Firefox. [`CLAUDE.md`](CLAUDE.md) explains how to run them and the rules that matter when adding a section (shared CSS, logical properties only, `gscan`-clean on every page it allows, escaped text, unique class prefixes).

Adding a capability usually means: a command in core, a tool in `apps/server/src/tools.ts`, and a UI control.

## Project layout

```
packages/core    theme model · commands · section registry · theme engine · preview · ZIP · ICS reader
apps/server      Hono API · SQLite (node:sqlite) · accounts, MFA, passkeys, audit log · Ghost client · validator · MCP
apps/web         the Vite + React editor
docs/            spec, roadmap, user guide, deployment, honesty audit, screenshots
scripts/         browser end-to-end checks, section sweep, fixtures
```

## Honest limits

Vestment has been developed and tested against **mock Ghost, model and Google servers**, a handful of real Ghost checks aside. In particular, the AI assistant and MCP server have been exercised with scripted models and protocol-level tests, **not yet with a real model or a real MCP client** in the field, and the section library is checked in Chromium, WebKit and Firefox but not on every device. [`docs/NFR-AUDIT.md`](docs/NFR-AUDIT.md) is the running, candid list of what is and is not proven. Other known edges:

- Without JavaScript the dropdown menu shows Ghost's flat list with its prefixes visible, and a few interactive sections fall back to a plain grid or list.
- Ghost's Admin API has no media-library listing, so the "pictures on your site" panel gathers what posts, pages, tags, authors and settings use.
- Copying content between sites does not copy authors, members or comments.
- SVG uploads are refused (they can carry script).

## Licence

Vestment is licensed under the [Apache License 2.0](LICENSE) (see [NOTICE](NOTICE)). **Themes you build with it are yours:** you may use, change and distribute them under any licence you like, with no attribution to Vestment required. Every dependency is under a permissive licence (MIT, Apache-2.0, ISC, BSD); the two notices that must stay with a distribution (libvips under the LGPL, and caniuse-lite data under CC-BY) are in [docs/THIRD-PARTY.md](docs/THIRD-PARTY.md). A test (`apps/server/test/licenses.test.ts`) fails if a dependency with a copyleft or unknown licence is added.

## Documentation

- [`docs/USER-GUIDE.md`](docs/USER-GUIDE.md): a guided tour with screenshots
- [`docs/INSTALL.md`](docs/INSTALL.md): installing on a server with the guided script (Caddy or a Cloudflare tunnel), with screenshots
- [`docs/DEPLOY.md`](docs/DEPLOY.md): running it, TLS, backups, upgrades, every setting
- [`docs/SPEC.md`](docs/SPEC.md) and [`docs/ROADMAP.md`](docs/ROADMAP.md): what it is meant to do and how far along each part is
- [`docs/NFR-AUDIT.md`](docs/NFR-AUDIT.md): what is proven and what is not
- [`docs/THIRD-PARTY.md`](docs/THIRD-PARTY.md): third-party material (Lucide icons, ISC)

---

<p align="center"><sub>Vestment is an independent project and is not affiliated with or endorsed by Ghost Foundation. “Ghost” is a trademark of its owner.</sub></p>

---

Ghost is a trademark of Ghost Foundation - https://ghost.org. Vestment is an independent tool and is not made or endorsed by Ghost.

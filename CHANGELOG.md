# Changelog

One entry per weekly release, newest first, written for admins deciding whether to update (Added / Changed / Fixed / Security).
The release workflow refuses to publish a version that has no entry here and uses the entry as the GitHub release notes.
Start an entry with `node scripts/release-notes.mjs --draft vYYYY.WW`. Installs on the **Latest source** channel follow `main` and see changes before they are listed here.

**Every pull request adds its own line here**, under the heading of the next weekly release (`## vYYYY.WW (date of that Monday)`; releases run Mondays 06:00 UTC and the tag uses the ISO week of that Monday). Create the heading if it is not there yet. Link the PR number. Entries for v2026.48 and earlier were reconstructed from the merged PRs and sorted into sections by keyword; v1.0.0 was a manual release.

## v2026.53 (2026-12-28)

### Added
- Form entries have a Board view for tracking follow-up: drag an entry between New, Contacted, In progress, Waiting and Done, or open it to assign it to a person with access to the site, set a due date and priority, and keep internal notes. Overdue entries are marked, the board can be filtered by person or overdue, and the "new" count and CSV export follow the new fields. The same actions are available as `update_form_entry` and `add_form_entry_note` for MCP and the API ([#329](https://github.com/personalcyber/vestment/pull/329)).
- Form entries are on the dashboard: a "New form entries" strip above the site table shows each form's unread count and latest entry, the Notifications link carries the total, and Notifications has a new Form entries tab (read, mark as spam, delete, CSV) next to Digest settings. "New" means since you last read that form; the first time you open the dashboard after updating, older entries are not counted ([#327](https://github.com/personalcyber/vestment/pull/327))
- Speed test: a built-in test is now the default and sends nothing to Google. The server opens the site in its own Chromium (a slow-4G phone or a computer), measures LCP, CLS, blocking time and first paint, scores them on Lighthouse's curves and lists the few fixes worth doing in plain words; Google PageSpeed Insights stays available with `VESTMENT_SPEED_ENGINE=google` or `?engine=google`. It needs Playwright and Chromium: Docker installs get them by building with `GB_BROWSER=1` (about 400 MB more). Reports say which test made them ([#321](https://github.com/personalcyber/vestment/pull/321)).
- The /blog/ listing can have its own search title and description: a new SEO design setting ("Own search title and description for the /blog/ page", `seo.blogPageMeta`, off by default) adds `data: page.blog` to the generated routes, and the deploy that applies routes first creates (or finds) the published Ghost page `blog` and sets only its search title and description (never its content, never to an empty value); if that step fails the routes are not uploaded. A deploy with the setting on but without routes warns that the /blog/ title will not change. New MCP/REST tools `get_blog_page_meta` and `set_blog_page_meta`; `updateDesign` now merges `seo` key by key ([#318](https://github.com/personalcyber/vestment/pull/318)).
- MCP and REST `deploy_theme` accept `applyRoutes`, the same "Also apply this theme's routes" option as the editor's deploy dialog; it stays off by default ([#317](https://github.com/personalcyber/vestment/pull/317))
- SEO audit: "Download fix report" exports the open findings as a Markdown brief (or JSON) for a coding agent: each item has the page's current title, description and excerpt, the length limits, the images missing alt text, where the fix is made (Ghost post, Ghost settings, theme or hosting) and how to check it is done ([#314](https://github.com/personalcyber/vestment/pull/314))
- SEO audit: the downloadable fix report now lists, for every broken link, each page that links to it, and adds the addresses and files visitors asked for and did not find (from the 404 report) with a suggested redirect or restore ([#319](https://github.com/personalcyber/vestment/pull/319))
- AI-built themes: the assistant, MCP and the REST API now interview you first (a theme brief with a confidence score per area, approved or skipped before anything is built), keep the brief on the theme where you can read and edit it, and run an anti-generic check (filler copy, starter-shaped pages, runs of one section, too many fonts) before reporting done; the confidence needed is set under AI & agents, default 0.8 ([#303](https://github.com/personalcyber/vestment/pull/303))

### Fixed
- The editor's top bar no longer clips on phones: the title row wraps so "Apply to site" / "Deploy" stays visible, and the tool groups become menu buttons on a wrapping row whose menus span the screen ([#332](https://github.com/personalcyber/vestment/pull/332)).
- The dashboard's top menu fits phones: the brand and account menu share one row and the links (Themes, Sites, AI & agents, Notifications, Integrations, Admin) sit on one swipeable row below instead of wrapping raggedly ([#332](https://github.com/personalcyber/vestment/pull/332)).
- SEO audit: the "Download fix report" and JSON buttons now fetch the file and save it like the other downloads, and show the server's message on the page if it fails, instead of navigating away to the address ([#320](https://github.com/personalcyber/vestment/pull/320))
- With the shared archive design, tag and author pages no longer have two H1 headings: the Blog layout's "All posts" title becomes an H2 there and the header's name stays the H1; /blog/ itself is unchanged ([#318](https://github.com/personalcyber/vestment/pull/318)).
- SEO audit: the broken-link check no longer reports links Cloudflare injects into pages (anything under `/cdn-cgi/`, such as email obfuscation and bot-trap links) or links that are both `rel="nofollow"` and `aria-hidden="true"`; real 404 links are still reported ([#316](https://github.com/personalcyber/vestment/pull/316))
- SEO audit: pictures inside a Ghost link card (the site icon and thumbnail) are no longer reported as missing alt text in a post, since the link already carries the card's title; other pictures are flagged as before ([#315](https://github.com/personalcyber/vestment/pull/315))
- SEO audit: the web manifest route is no longer checked as a page (it reported a missing title, heading and description), and the blog page's post feed title can be its main heading, so "Fix in theme" works for "No main heading" on `/blog/` and new themes start with one ([#313](https://github.com/personalcyber/vestment/pull/313)).
- Footer: the "Back to top" link now goes to `#top` instead of a bare `#`, so the SEO audit no longer reports it as a link to nowhere ([#312](https://github.com/personalcyber/vestment/pull/312)).
- Web app manifest: Ghost never serves an address that ends in a file extension, so `/site.webmanifest` always returned 404; the manifest is now served at `/manifest/` and linked from every page (redeploy with "Also apply this theme's routes" ticked) ([#311](https://github.com/personalcyber/vestment/pull/311)).
- SEO audit: the default meta description the theme writes for tag, author and blog pages is now added to every page except the home page, posts, pages and the error page, so the blog collection page (`/blog/`) is covered however Ghost labels it ([#310](https://github.com/personalcyber/vestment/pull/310)).
- Web app manifest: a deploy no longer adds the manifest link when the routes file already on your site has no `/site.webmanifest/` route (the link would 404); it warns you to tick "Also apply this theme's routes" instead. The SEO audit now reports a linked manifest that can't be loaded, and a site with no manifest ([#309](https://github.com/personalcyber/vestment/pull/309)).
- SEO audit: each "link points nowhere" finding now lists the link's text and where it sits on the page (a section, header, footer, menu or the post's own content) ([#308](https://github.com/personalcyber/vestment/pull/308)).
- SEO audit: tag, author and blog pages get a default meta description from the theme when Ghost has none, a link left empty or set to "#" now goes to the home page instead of nowhere, and a failed audit fix now lists every error instead of only the first, with a clearer message when Ghost needs a staff token to edit an author ([#307](https://github.com/personalcyber/vestment/pull/307)).
- SEO audit: the AI can now draft and apply a meta description for author pages (tag pages already could), so tag and author pages no longer have to be fixed by hand in Ghost, and its draft for a tag or author page now describes the posts listed there ([#306](https://github.com/personalcyber/vestment/pull/306)).
- Month calendar: a tinted US holiday now shows its name in the cell on larger screens, not only in a hover tooltip (on phones the month's list still names it) ([#301](https://github.com/personalcyber/vestment/pull/301)).
- The licence test failed on main since Vite 8 arrived, because Vite depends on lightningcss (MPL-2.0, build tooling only, not shipped); it is now a documented exception in `NOTICE` and `docs/THIRD-PARTY.md` ([#298](https://github.com/personalcyber/vestment/pull/298)).
- The editor showed a blank page after the dependency update that moved react-dom to 19 while React stayed on 18; React is now on 19, a test fails if the two ever differ, and Dependabot bumps them together ([#296](https://github.com/personalcyber/vestment/pull/296)).

### Added
- Month calendar: tint US holidays and observances from Google's public US holidays calendar, with a theme-wide switch (Design → Events calendar) and a per-section follow / on / off setting; holidays update with each build or deployment ([#291](https://github.com/personalcyber/vestment/pull/291)).

### Changed
- Every pull request and push to main now runs a CI check (typecheck, tests, web build, no leftover merge-conflict markers) and a pull request without a CHANGELOG line fails; the weekly release gate no longer trips on two type errors in the request-size guard ([#330](https://github.com/personalcyber/vestment/pull/330)).
- The form entries strip on the dashboard can be collapsed (remembered per browser), and the form entries inbox no longer lists forms that exist only in a template, since they are not collecting anything ([#328](https://github.com/personalcyber/vestment/pull/328))
- Administration, Updates: the tab is now two cards, "Running now" and "On GitHub", with an Up to date or Update available badge, tidy label/value rows and the same confirm and rollback behaviour ([#326](https://github.com/personalcyber/vestment/pull/326))
- Administration, Site access: built for up to 20 sites. Pick a user on the left and set their role on each site on the right, with a site search, a filter by role and a "set all shown" shortcut; each user shows how many sites they can reach ([#325](https://github.com/personalcyber/vestment/pull/325))
- Administration page: it now uses the full page width, and the Site access tab is a tidy grid with equal-width columns, a sticky user column, a short legend for viewer, editor and manager, and tinted dropdowns for sites a user can reach ([#324](https://github.com/personalcyber/vestment/pull/324))
- Speed test page: the Device picker and button sit on one aligned bar, the score is a summary card with a verdict, every number says in plain words what it measures, the worst rows come first, each fix names the number it improves, and a progress bar shows while the test runs ([#323](https://github.com/personalcyber/vestment/pull/323)).
- Docs: user guide, spec, roadmap and NFR audit brought up to date with the speed test, fix report, /blog/ title, `applyRoutes`, US holidays, footer options and the withdrawn llms.txt option ([#322](https://github.com/personalcyber/vestment/pull/322)).
- The `/llms.txt` design option is removed: Ghost cannot serve a theme route whose address ends in `.txt`, and Ghost 6 ships its own `/llms.txt` ([#311](https://github.com/personalcyber/vestment/pull/311)).
- Dashboard: the "Needs attention" list is now a strip above the site table and Recent deploys sits beside Templates, so there is no empty column next to the table ([#305](https://github.com/personalcyber/vestment/pull/305)).
- Dashboard: a new layout with a top bar instead of the left rail, one table of sites (live theme, last deploy, last SEO audit and speed test, connection, next action), a "Needs attention" list (failed connection, edits not deployed, problems from the last audit), recent deploys, and a compact template list; "Test connection" now remembers its last result ([#304](https://github.com/personalcyber/vestment/pull/304)).
- Build tooling: TypeScript 5.9 to 7.1 (the `uistandard` test keeps TypeScript 5.9 as `typescript-api`, because 7 has no JS compiler API) ([#299](https://github.com/personalcyber/vestment/pull/299)).
- Build tooling: `@vitejs/plugin-react` 4.7.0 to 6.3.1 ([#286](https://github.com/personalcyber/vestment/pull/286)).

### Security
- Every `/api` and `/mcp` request now has a size cap (8 MB for JSON; 30 MB for pictures and fonts; 24 MB for AI chat with pictures; 2 GB for installation import) and a JSON list may have at most 20,000 items; before this an authenticated caller could send a body of any size. This blocks the memory-exhaustion attack in the zod advisory that is fixed only in zod 4, while the project stays on zod 3 ([#300](https://github.com/personalcyber/vestment/pull/300)).
- Tunnel mode now runs cloudflared 2026.12.2 (was 2025.11.1, past Cloudflare's one-year support window), and Dependabot now tracks the image in `docker-compose.yml` ([#294](https://github.com/personalcyber/vestment/pull/294)).

## v2026.52 (2026-12-21)

### Added
- Footer options: **Show footer** off removes the footer from the theme (Ghost's own scripts are untouched), **Sticky** pins it to the bottom of the screen (on phones only the Simple, Centred and Minimal layouts pin), and **Glass** and **Transparent** backgrounds with a light-text option, like the header; the cookie banner and anchor jumps clear a pinned footer ([#284](https://github.com/personalcyber/vestment/pull/284))
- MCP and API tools for forms and more: `list_forms`, `list_form_entries` (inbox or spam folder, waitlist signups included), `mark_entry_spam`, `mark_entry_not_spam`, `delete_form_entry`, `clear_form_spam`, `get_integrations_status` (which keys are set, never their values), `get_theme_screenshot` (returned as an image), `list_theme_versions`, `restore_theme_version`, `list_my_sections`, `save_my_section`, `add_my_section_to_theme` and `get_donations_status`. The in-app assistant can read form entries and mark spam for the forms of the theme it is editing, and check Donations status; deleting entries is left to people. `edit_theme` now says which features (form spam checks and CAPTCHA, Ken Burns, Donations styles) are section settings ([#283](https://github.com/personalcyber/vestment/pull/283))
- MCP and API tools for pictures: `search_photos`, `search_logos`, `list_ghost_images`, `list_images` and `import_image` let an assistant find stock photos and logos with the Integrations keys, browse a Ghost site's own pictures and put them in the library for use in sections (theme editors only; imports are rate limited) ([#282](https://github.com/personalcyber/vestment/pull/282))
- Update channels: choose **Weekly** (the latest weekly release, a signed container image) or **Latest source** (the tip of `main`) in Administration → Updates, or with `./install.sh --channel weekly|source`.
- A weekly release workflow that tests, tags, publishes notes, and pushes a cosign-signed image to GHCR.
- Add Mattermost as a notification method for form digests ([#228](https://github.com/personalcyber/vestment/pull/228))
- Donations section: choose a Plain, Tidy, Card or Bold style (highlighted amount, picture, goal bar, count-up) and a Ghost + Stripe mode that opens Ghost's own tips and donations form ([#275](https://github.com/personalcyber/vestment/pull/275))
- Donations section: an optional One-off / Monthly choice for your own links, and a warning in the editor when the connected site has Stripe or Tips and donations off in Ghost mode ([#276](https://github.com/personalcyber/vestment/pull/276))
- Post with sidebar: a **Donate** widget, the Donations card in a compact form for the narrow column (Plain, Tidy, Card or Bold style, your own links or Ghost's tips and donations form, optional One-off / Monthly choice and goal bar) ([#277](https://github.com/personalcyber/vestment/pull/277))
- Ken Burns effect section background (also for the footer): up to 8 photos that slowly pan, zoom and cross-fade behind a section, with choices for seconds per photo, fade and motion, still for reduced motion and paused off screen ([#281](https://github.com/personalcyber/vestment/pull/281))

### Changed
- A rejected API token now says why: revoked, expired, or its owner's account is not active (an unknown token still gets "Invalid API token"), for `/mcp` and the REST API ([#279](https://github.com/personalcyber/vestment/pull/279))
- Update hono to 5 and `@hono/node-server` to 2, pinning one copy of hono ([#273](https://github.com/personalcyber/vestment/pull/273))
- Post creator: tidy the web research panel ([#254](https://github.com/personalcyber/vestment/pull/254))
- Post creator: research a pasted web address ([#253](https://github.com/personalcyber/vestment/pull/253))
- Show the header and page background picture in browser-drawn thumbnails ([#251](https://github.com/personalcyber/vestment/pull/251))
- Draw dashboard pictures only in the theme editor ([#249](https://github.com/personalcyber/vestment/pull/249))
- Keep one thumbnail writer per theme version and cache-safe picture addresses ([#248](https://github.com/personalcyber/vestment/pull/248))
- Refresh the theme thumbnail from the editor after edits ([#247](https://github.com/personalcyber/vestment/pull/247))
- Draw dashboard theme pictures in the browser when the server has no Chromium ([#246](https://github.com/personalcyber/vestment/pull/246))
- Store PNG previews of themes for the dashboard ([#245](https://github.com/personalcyber/vestment/pull/245))
- Improve form entries view on tablet widths ([#243](https://github.com/personalcyber/vestment/pull/243))
- Tighten expanded form entries ([#242](https://github.com/personalcyber/vestment/pull/242))
- Collapse form notifications into a summary during floods ([#237](https://github.com/personalcyber/vestment/pull/237))

### Fixed
- Revert the react-dom 19 bump, which does not match React 18 and broke the editor's typecheck and UI tests ([#272](https://github.com/personalcyber/vestment/pull/272))
- Fix installer-keys test for VESTMENT_MATTERMOST_ALLOW_PRIVATE ([#250](https://github.com/personalcyber/vestment/pull/250))
- Fix two stale e2e scripts (m6, m66) ([#226](https://github.com/personalcyber/vestment/pull/226))

### Security
- Add a security policy (SECURITY.md) with private vulnerability reporting, Dependabot updates for npm, GitHub Actions and Docker, and CODEOWNERS ([#258](https://github.com/personalcyber/vestment/pull/258))
- Polish form entries and spam view ([#241](https://github.com/personalcyber/vestment/pull/241))
- Waitlist double opt-in (spam hardening 5/5) ([#239](https://github.com/personalcyber/vestment/pull/239))
- Add optional per-form CAPTCHA (Turnstile, hCaptcha, self-hosted) ([#238](https://github.com/personalcyber/vestment/pull/238))
- Flag spam into a spam folder, per-form caps and settings (#231) ([#236](https://github.com/personalcyber/vestment/pull/236))
- Harden form IP handling and rate limits (#230) ([#235](https://github.com/personalcyber/vestment/pull/235))

## v2026.51 (2026-12-14)

### Added
- Add reservation, appointment, quote and callback form sections ([#219](https://github.com/personalcyber/vestment/pull/219))
- Add Slack as a delivery channel for form digests ([#211](https://github.com/personalcyber/vestment/pull/211))
- Add shape and size options to share and author logo links ([#195](https://github.com/personalcyber/vestment/pull/195))
- Add text / icons / both link option to Team, author header and profile authors ([#194](https://github.com/personalcyber/vestment/pull/194))
- Add three starter templates: nonprofit, event, photography ([#174](https://github.com/personalcyber/vestment/pull/174))

### Changed
- Style tables in post and page content ([#225](https://github.com/personalcyber/vestment/pull/225))
- Stop default themes linking to routes that may not exist ([#223](https://github.com/personalcyber/vestment/pull/223))
- Contained frame: clip with overflow:clip so sticky sidebars work ([#221](https://github.com/personalcyber/vestment/pull/221))
- Post with sidebar: start article and sidebar on the same line ([#220](https://github.com/personalcyber/vestment/pull/220))
- Make Images, Forms and Phone check editor panels instead of dialogs (#212) ([#218](https://github.com/personalcyber/vestment/pull/218))
- Separate templates from site themes (#215) ([#216](https://github.com/personalcyber/vestment/pull/216))
- Make New post a page instead of a dialog (#212) ([#214](https://github.com/personalcyber/vestment/pull/214))
- Make the dashboard's Workspace settings pages instead of dialogs (#212) ([#213](https://github.com/personalcyber/vestment/pull/213))
- Per-site mail servers for notification email (#206) ([#207](https://github.com/personalcyber/vestment/pull/207))
- Weekly release and update channels (weekly or latest source) (#186) ([#205](https://github.com/personalcyber/vestment/pull/205))
- Polish the Notifications dialog fields ([#204](https://github.com/personalcyber/vestment/pull/204))
- Widen the Notifications dialog (#201) ([#203](https://github.com/personalcyber/vestment/pull/203))
- Widen the Notifications dialog: mail server beside the digest setting… ([#202](https://github.com/personalcyber/vestment/pull/202))
- Email digests of new form submissions (#185) ([#200](https://github.com/personalcyber/vestment/pull/200))
- Use the real X logo instead of the Twitter bird for X links ([#199](https://github.com/personalcyber/vestment/pull/199))
- Use real brand logos for Threads, Bluesky, Reddit, Mastodon, TikTok and Pinterest ([#193](https://github.com/personalcyber/vestment/pull/193))
- Show service icons on share and author links (#187) ([#188](https://github.com/personalcyber/vestment/pull/188))
- Ribbon: readable in dark mode ([#184](https://github.com/personalcyber/vestment/pull/184))
- Editor top bar: Office-style ribbon ([#183](https://github.com/personalcyber/vestment/pull/183))
- Keep event countdown pill from wrapping on narrow screens ([#182](https://github.com/personalcyber/vestment/pull/182))
- Sidebar event lists: add-to-calendar button ([#181](https://github.com/personalcyber/vestment/pull/181))
- Event ticker: add-to-calendar button for events from a Google Calendar ([#179](https://github.com/personalcyber/vestment/pull/179))
- Month calendar polish: smaller add button, month named once ([#180](https://github.com/personalcyber/vestment/pull/180))
- Month calendar: add-to-calendar link for events from a Google Calendar ([#178](https://github.com/personalcyber/vestment/pull/178))
- Events from a Google Calendar get an 'Add to calendar' link ([#177](https://github.com/personalcyber/vestment/pull/177))
- Post creator: shared reference budget, signed web picks, keep images/tables on save ([#176](https://github.com/personalcyber/vestment/pull/176))
- Style the members paywall box ([#175](https://github.com/personalcyber/vestment/pull/175))
- Firecrawl: use the v2 API with v1 fallback ([#173](https://github.com/personalcyber/vestment/pull/173))
- Post creator: preview the body instead of showing HTML ([#172](https://github.com/personalcyber/vestment/pull/172))
- Firecrawl: shorter timeouts, clearer errors ([#171](https://github.com/personalcyber/vestment/pull/171))
- Post creator: web research via self-hosted Firecrawl ([#170](https://github.com/personalcyber/vestment/pull/170))
- Post creator: site posts and pages as AI reference ([#169](https://github.com/personalcyber/vestment/pull/169))
- Post creator with AI support (drafts only) ([#168](https://github.com/personalcyber/vestment/pull/168))
- Dashboard follow-up: e2e scripts, screenshot and narrow-screen polish ([#167](https://github.com/personalcyber/vestment/pull/167))
- Redesign dashboard: left rail, site bands, theme grid ([#166](https://github.com/personalcyber/vestment/pull/166))

### Fixed
- The weekly release no longer stops when GitHub cannot store a build attestation (not available for private repositories owned by a user); the image is still signed with cosign
- Fix the waitlist double opt-in rate-limit test, which failed whenever a run crossed a real hour boundary and blocked the weekly release gate
- Fix theme activation: send JSON body on activate PUT ([#210](https://github.com/personalcyber/vestment/pull/210))
- Fix sweep findings in calendar-month and the Literary starter ([#198](https://github.com/personalcyber/vestment/pull/198))

### Security
- Make Account, Security and the site tools pages instead of dialogs (#212) ([#217](https://github.com/personalcyber/vestment/pull/217))

## v2026.50 (2026-12-07)

### Changed
- Fill the pane with the scaled preview and pin vh units ([#165](https://github.com/personalcyber/vestment/pull/165))
- Send no-store on template preview assets ([#164](https://github.com/personalcyber/vestment/pull/164))
- Version preview asset URLs by content hash ([#163](https://github.com/personalcyber/vestment/pull/163))
- Cap the scaled preview's height so vh sections match live ([#162](https://github.com/personalcyber/vestment/pull/162))
- Stop CDNs caching the editor's preview assets ([#161](https://github.com/personalcyber/vestment/pull/161))
- Cancel the header fallback animations once the header is ready ([#160](https://github.com/personalcyber/vestment/pull/160))
- Fade the header in once it is fully built ([#159](https://github.com/personalcyber/vestment/pull/159))
- Keep the hidden header nav on one row so the header starts at final height ([#158](https://github.com/personalcyber/vestment/pull/158))
- Stop header logo resizing while it loads ([#157](https://github.com/personalcyber/vestment/pull/157))
- Hide header nav until dropdowns are built ([#156](https://github.com/personalcyber/vestment/pull/156))

## v2026.49 (2026-11-30)

### Added
- Add EmptyRow and use it for table empty states ([#149](https://github.com/personalcyber/vestment/pull/149))
- Add project glossary ([#128](https://github.com/personalcyber/vestment/pull/128))

### Changed
- Anonymize spec and roadmap documents ([#155](https://github.com/personalcyber/vestment/pull/155))
- Put menus, the icon popover and the assistant on the layer stack ([#153](https://github.com/personalcyber/vestment/pull/153))
- Refresh user guide screenshots for the design standard ([#152](https://github.com/personalcyber/vestment/pull/152))
- Update e2e-m11 for the Portal sign-up button ([#150](https://github.com/personalcyber/vestment/pull/150))
- Move every plain editor button to the Button primitive ([#148](https://github.com/personalcyber/vestment/pull/148))
- Editor design standard, part 2: Tabs/Banner/Toast/EmptyState/Loading, lint counts at zero, split Editor and App (PRs 4-5) ([#147](https://github.com/personalcyber/vestment/pull/147))
- Editor design standard: tokens, ratchet tests, Button/Field/Icon, Modal and dialogs (PRs 1-3) ([#146](https://github.com/personalcyber/vestment/pull/146))
- Pin install.sh KEYS to what Compose reads and .env.example documents ([#145](https://github.com/personalcyber/vestment/pull/145))
- Updater keeps the running image and backs up the database; rollback restarts the kept image ([#144](https://github.com/personalcyber/vestment/pull/144))
- Define "the editor is up" once: Compose health gates the front ends ([#143](https://github.com/personalcyber/vestment/pull/143))
- Forward every install setting to the container; add a drift test ([#142](https://github.com/personalcyber/vestment/pull/142))
- Editor: useDialogs for the dialog flags; remove unused web code ([#140](https://github.com/personalcyber/vestment/pull/140))
- Move MAIN_JS out of engine.ts; remove unused script; document alignment-audit ([#139](https://github.com/personalcyber/vestment/pull/139))
- Editor: extract the theme session into themeSession.ts ([#138](https://github.com/personalcyber/vestment/pull/138))
- Editor: extract view preferences into useViewPrefs ([#137](https://github.com/personalcyber/vestment/pull/137))
- Erase-all derives its table list from the database; guard test for migrate ([#136](https://github.com/personalcyber/vestment/pull/136))
- Move remaining small route groups out of app.ts; update CLAUDE.md ([#135](https://github.com/personalcyber/vestment/pull/135))
- Move AI assistant and model settings routes into aiRoutes.ts ([#134](https://github.com/personalcyber/vestment/pull/134))
- Move site and Ghost-content routes into siteRoutes.ts ([#133](https://github.com/personalcyber/vestment/pull/133))
- Move SEO audit routes into auditRoutes.ts ([#132](https://github.com/personalcyber/vestment/pull/132))
- Move image and font library routes into imageRoutes.ts ([#131](https://github.com/personalcyber/vestment/pull/131))
- Move forms, waitlist and missing-page routes into formsRoutes.ts ([#130](https://github.com/personalcyber/vestment/pull/130))
- Pin the registered route list in a snapshot test ([#129](https://github.com/personalcyber/vestment/pull/129))

### Fixed
- Lint computed-class buttons and fix shortcut collisions ([#154](https://github.com/personalcyber/vestment/pull/154))
- Fix six stale browser scripts (e2e, m16, m28, m29, m30, m34) ([#151](https://github.com/personalcyber/vestment/pull/151))
- Fix ambiguous selector in e2e-m3; correct CLAUDE.md script list ([#141](https://github.com/personalcyber/vestment/pull/141))

## v2026.48 (2026-11-23)

### Changed
- AI settings editable by admins only in the UI ([#127](https://github.com/personalcyber/vestment/pull/127))
- Product card in content lays out horizontally ([#125](https://github.com/personalcyber/vestment/pull/125))
- Deploy dialog: errors only, wider; small-screen view tools ([#124](https://github.com/personalcyber/vestment/pull/124))
- Dialogs: stay inside the window and scroll on short screens ([#123](https://github.com/personalcyber/vestment/pull/123))
- Scheduled deploy: keep calendar and event pages fresh ([#122](https://github.com/personalcyber/vestment/pull/122))
- Bulk editor: SEO badge stays on one line ([#121](https://github.com/personalcyber/vestment/pull/121))
- Tags grid: columns follow the section's width, not the window's ([#119](https://github.com/personalcyber/vestment/pull/119))

### Fixed
- Fix role badge stretching for invited editors ([#126](https://github.com/personalcyber/vestment/pull/126))
- Bulk editor SEO fixes; Add to Google Calendar button ([#120](https://github.com/personalcyber/vestment/pull/120))

## v1.0.0 (2026-11-21)

### Added
- New sections: package builder, study deck and surprise me ([#101](https://github.com/personalcyber/vestment/pull/101))
- New sections: calculator, find-your-fit quiz and image hotspots ([#100](https://github.com/personalcyber/vestment/pull/100))
- Add idea notes: calendar updates, forms without posting back, external content integrations ([#96](https://github.com/personalcyber/vestment/pull/96))
- Polish starters; add Podcast, Café & restaurant, Help centre starters ([#30](https://github.com/personalcyber/vestment/pull/30))

### Changed
- Release 1.0.0 ([#118](https://github.com/personalcyber/vestment/pull/118))
- Updates: VESTMENT_UPDATE_TOKEN for a private repository, clearer 404 message ([#117](https://github.com/personalcyber/vestment/pull/117))
- Installer checks the tunnel token shape and refuses a Cloudflare API token ([#116](https://github.com/personalcyber/vestment/pull/116))
- Installer lists the permissions granted to the Cloudflare token ([#115](https://github.com/personalcyber/vestment/pull/115))
- Installer cleans a pasted Cloudflare token and reports what it sent when refused ([#114](https://github.com/personalcyber/vestment/pull/114))
- Installer tests the Cloudflare token (active, zone visible, DNS editable) ([#113](https://github.com/personalcyber/vestment/pull/113))
- Installer: no published port behind caddy/tunnel, free-port search, clearer output ([#112](https://github.com/personalcyber/vestment/pull/112))
- Administration → Updates: check GitHub and update from the admin panel ([#111](https://github.com/personalcyber/vestment/pull/111))
- Move an install: passphrase-sealed export/import of users, keys, sites, themes and settings ([#110](https://github.com/personalcyber/vestment/pull/110))
- Manifest is vestment.json; new installs use vestment.db ([#109](https://github.com/personalcyber/vestment/pull/109))
- Rename GHOSTBUILDER_* env vars to VESTMENT_*, update repo URLs ([#108](https://github.com/personalcyber/vestment/pull/108))
- Colour theme picker is an icon button in the top bar ([#107](https://github.com/personalcyber/vestment/pull/107))
- Editor: light and dark colour themes with an Auto/Light/Dark picker ([#106](https://github.com/personalcyber/vestment/pull/106))
- feat/vestment rebrand ([#105](https://github.com/personalcyber/vestment/pull/105))
- Make sidebar 'Stay in view' effective: clear the sticky header, pin tall sidebars by their bottom ([#104](https://github.com/personalcyber/vestment/pull/104))
- Keep the footer at the bottom of the screen on short pages ([#103](https://github.com/personalcyber/vestment/pull/103))
- Page background pictures and a Glass section background ([#102](https://github.com/personalcyber/vestment/pull/102))
- AI settings: Model dropdown of the models the chosen provider offers ([#99](https://github.com/personalcyber/vestment/pull/99))
- Theme importer: pull a GhostBuilder theme back from a mapped site (second editor, recovery) ([#97](https://github.com/personalcyber/vestment/pull/97))
- Polish the starter templates: hero visual, compact header button, pricing hierarchy, placeholders, spacing ([#95](https://github.com/personalcyber/vestment/pull/95))
- Paper frame and overlap, zigzag feed, profile author cards, related tiles, typed newsletter line, Literary starter ([#94](https://github.com/personalcyber/vestment/pull/94))
- Guided install script: Caddy (DNS challenge) or Cloudflare tunnel, with INSTALL guide ([#92](https://github.com/personalcyber/vestment/pull/92))
- Events sidebar list polish ([#91](https://github.com/personalcyber/vestment/pull/91))
- Remove 26 stray scratch files ([#90](https://github.com/personalcyber/vestment/pull/90))
- Licence the product under Apache-2.0 ([#89](https://github.com/personalcyber/vestment/pull/89))
- Tags grid: exactly the chosen number of columns ([#88](https://github.com/personalcyber/vestment/pull/88))
- Docs: reorganised user guide, README/ROADMAP/SPEC updates, regenerated screenshots ([#87](https://github.com/personalcyber/vestment/pull/87))
- Event list: layouts, styles, grouping and live options ([#86](https://github.com/personalcyber/vestment/pull/86))
- Cover image section background; glass header dropdown over hero; related posts count; live preview card CSS ([#85](https://github.com/personalcyber/vestment/pull/85))
- Solid cards on coloured backgrounds; post/page content only where a content section is added ([#84](https://github.com/personalcyber/vestment/pull/84))
- Header dropdown: hover bridge and clearer link highlight ([#83](https://github.com/personalcyber/vestment/pull/83))
- Ghost sites: theme switcher on each site card ([#82](https://github.com/personalcyber/vestment/pull/82))
- Sign-up CTAs open Ghost's sign-up portal; full-height heroes fill the screen below the header ([#81](https://github.com/personalcyber/vestment/pull/81))
- Bulk editor date sorting; Ghost sites card polish with one action row and More menu ([#80](https://github.com/personalcyber/vestment/pull/80))
- Bulk editor: polished bar, single-item editing, excerpts with AI drafts ([#79](https://github.com/personalcyber/vestment/pull/79))
- Bulk editor for live posts and pages ([#78](https://github.com/personalcyber/vestment/pull/78))
- Post header title size: small, normal, large (XL removed) ([#77](https://github.com/personalcyber/vestment/pull/77))
- Tag summaries skip empty and internal tags ([#76](https://github.com/personalcyber/vestment/pull/76))
- Date and time pickers for section settings ([#75](https://github.com/personalcyber/vestment/pull/75))
- Section spacing in em (1 = Design spacing), default 1 ([#74](https://github.com/personalcyber/vestment/pull/74))
- Footer: configurable space above it ([#73](https://github.com/personalcyber/vestment/pull/73))
- Header and footer: width and frame settings like sections ([#72](https://github.com/personalcyber/vestment/pull/72))
- Editorial grid: more layouts, styles and formatting options ([#71](https://github.com/personalcyber/vestment/pull/71))
- Post feed pager written from Ghost's pagination object ([#70](https://github.com/personalcyber/vestment/pull/70))
- Post content: tall frames for portrait embeds and videos ([#69](https://github.com/personalcyber/vestment/pull/69))
- Post header: title size scales in every layout (normal < large < xl) ([#68](https://github.com/personalcyber/vestment/pull/68))
- Post header: picture shape (with square and auto) for every layout ([#65](https://github.com/personalcyber/vestment/pull/65))
- Post header: split-card layout ([#64](https://github.com/personalcyber/vestment/pull/64))
- Hide Ghost's internal (#hash) tags wherever a theme shows tags ([#63](https://github.com/personalcyber/vestment/pull/63))
- Settings panel: consistent labels, explanatory text under every control ([#62](https://github.com/personalcyber/vestment/pull/62))
- Title alignment in Design, overridable per section ([#61](https://github.com/personalcyber/vestment/pull/61))
- Header search and dark-mode icons sized to the text ([#60](https://github.com/personalcyber/vestment/pull/60))
- Reading lists use Ghost's {{recommendations}} helper (live) ([#59](https://github.com/personalcyber/vestment/pull/59))
- Reading lists from Ghost recommendations ([#58](https://github.com/personalcyber/vestment/pull/58))
- Logo: larger hard hat ([#57](https://github.com/personalcyber/vestment/pull/57))
- GhostBuilder: shared Google Calendar, event feeds, media sections, rename, README ([#56](https://github.com/personalcyber/vestment/pull/56))
- Five posts + sidebar sections ([#55](https://github.com/personalcyber/vestment/pull/55))
- Dashboard: Ghost sites as cards ([#54](https://github.com/personalcyber/vestment/pull/54))
- Copy posts, pages and tags between connected Ghost sites ([#53](https://github.com/personalcyber/vestment/pull/53))
- Image library: pictures already on the Ghost site ([#52](https://github.com/personalcyber/vestment/pull/52))
- Dashboard: wrap theme rows instead of truncating ([#51](https://github.com/personalcyber/vestment/pull/51))
- Rename themes from the dashboard and editor bar ([#50](https://github.com/personalcyber/vestment/pull/50))
- Dropdown navigation: > | » - prefixes, prefix choice, arrow keys, style options ([#49](https://github.com/personalcyber/vestment/pull/49))
- Polish the sign-in, dashboard and admin screens ([#48](https://github.com/personalcyber/vestment/pull/48))
- Ten playful sections (library 171) ([#46](https://github.com/personalcyber/vestment/pull/46))
- Browse sections: hover a card to see what the section is for ([#45](https://github.com/personalcyber/vestment/pull/45))
- Section browser previews match what is added to a page ([#44](https://github.com/personalcyber/vestment/pull/44))
- Phone header: actions move into the menu ([#43](https://github.com/personalcyber/vestment/pull/43))
- Tags section (was Topics) with grid and list layouts ([#42](https://github.com/personalcyber/vestment/pull/42))
- Design panel: font drop-downs ([#40](https://github.com/personalcyber/vestment/pull/40))
- Check the staff token against Ghost when testing a site ([#39](https://github.com/personalcyber/vestment/pull/39))
- Edit site keys and staff token; hero publication image; deploy saves fonts ([#38](https://github.com/personalcyber/vestment/pull/38))
- Editor top bar: keep Deploy pinned top-right at every width ([#37](https://github.com/personalcyber/vestment/pull/37))
- Header: no off-canvas buttons between phone and desktop widths ([#36](https://github.com/personalcyber/vestment/pull/36))
- Header grows with a large logo and keeps padding around it ([#35](https://github.com/personalcyber/vestment/pull/35))
- Header sign-in button, regrouped header panel, responsive top bar ([#34](https://github.com/personalcyber/vestment/pull/34))
- Polish the left panel; preview uses the linked site's logo ([#33](https://github.com/personalcyber/vestment/pull/33))
- Preview: show post header on page and custom templates ([#32](https://github.com/personalcyber/vestment/pull/32))
- Nine home-page sections (library 161) ([#31](https://github.com/personalcyber/vestment/pull/31))
- Nine more sections (152) and more post header layouts ([#29](https://github.com/personalcyber/vestment/pull/29))
- Polish the original sections ([#27](https://github.com/personalcyber/vestment/pull/27))
- Nine more sections (library 143) ([#26](https://github.com/personalcyber/vestment/pull/26))
- Blog, media and content sections (library 134); e2e script cleanup ([#25](https://github.com/personalcyber/vestment/pull/25))
- Settings panel polish: tabs, grid, icon button rows ([#24](https://github.com/personalcyber/vestment/pull/24))
- Visual section picker ([#23](https://github.com/personalcyber/vestment/pull/23))
- Post/page sections and post header layouts ([#22](https://github.com/personalcyber/vestment/pull/22))
- Sweep coverage, picture contrast check, cross-browser runner ([#20](https://github.com/personalcyber/vestment/pull/20))
- 404 events beyond Ghost-served pages: missing pictures/files ([#19](https://github.com/personalcyber/vestment/pull/19))
- M4: consent-gated embeds; assistant site-settings suggestions need approval ([#16](https://github.com/personalcyber/vestment/pull/16))
- Roadmap: FR-GH-05 verified on live Ghost ([#15](https://github.com/personalcyber/vestment/pull/15))
- Tag colours/icons and author details (FR-GH-05) ([#14](https://github.com/personalcyber/vestment/pull/14))
- Copy/paste across themes (M1 complete); roadmap and NFR audit update ([#13](https://github.com/personalcyber/vestment/pull/13))
- Frame option on every section; footer backgrounds ([#12](https://github.com/personalcyber/vestment/pull/12))
- Event list: Google Calendar event limit ([#11](https://github.com/personalcyber/vestment/pull/11))
- Google Calendar source; footer social icons and formatting ([#10](https://github.com/personalcyber/vestment/pull/10))
- Calendar carousel + today highlight; hero frame option ([#9](https://github.com/personalcyber/vestment/pull/9))
- Two columns section ([#8](https://github.com/personalcyber/vestment/pull/8))
- Header styling options and announcement bar ([#6](https://github.com/personalcyber/vestment/pull/6))
- Collapsible library groups; more robust double-click add ([#2](https://github.com/personalcyber/vestment/pull/2))
- Social club starter; grouped section library; double-click to add ([#1](https://github.com/personalcyber/vestment/pull/1))

### Fixed
- Fix the dashboard site card theme switcher overflowing with long theme names ([#98](https://github.com/personalcyber/vestment/pull/98))
- Fix off-centre sign-up buttons; add alignment audit ([#93](https://github.com/personalcyber/vestment/pull/93))
- Post content: centre narrow pictures, fix full-width and embed overflow ([#67](https://github.com/personalcyber/vestment/pull/67))
- Post header: picture shape fixes and excerpt in every layout ([#66](https://github.com/personalcyber/vestment/pull/66))
- Web-sized images, Ghost image import fix, styled post-feed paging ([#41](https://github.com/personalcyber/vestment/pull/41))
- Assistant fixes from a real Ollama run ([#28](https://github.com/personalcyber/vestment/pull/28))
- Lighthouse fixes and WebP/srcset pictures ([#21](https://github.com/personalcyber/vestment/pull/21))
- Audit fixes inside post content (alt text, heading levels) ([#18](https://github.com/personalcyber/vestment/pull/18))
- Fix e2e-m23 last check ([#17](https://github.com/personalcyber/vestment/pull/17))
- Footer layouts/options; fix header menu not showing Ghost navigation ([#7](https://github.com/personalcyber/vestment/pull/7))
- Deploy fixes (staff token, routes, brand colour), home post feed, post filters ([#5](https://github.com/personalcyber/vestment/pull/5))
- Section backgrounds (custom gradient, image, video); editor keeps its place; staff-token deploy fix ([#4](https://github.com/personalcyber/vestment/pull/4))
- Hero layouts + featured-posts carousel; card image positions; add-section fix ([#3](https://github.com/personalcyber/vestment/pull/3))

### Security
- Multiple accounts, roles, per-site access, MFA/passkeys and audit logging ([#47](https://github.com/personalcyber/vestment/pull/47))

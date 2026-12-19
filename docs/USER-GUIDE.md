# Vestment user guide

Vestment is a visual editor for Ghost themes that you run yourself. You design a theme by clicking on a live preview, then upload it to your Ghost site. This guide walks through the whole thing with screenshots.

> **Honest status.** Everything here has been tested against stand-in servers for Ghost, PageSpeed and the AI model, never against a real Ghost site. Try your first deploy on a staging site, and choose *upload only* (don't activate) until you've looked at the result. See [`NFR-AUDIT.md`](NFR-AUDIT.md) for exactly what is and isn't proven.

**Contents**
1. [Install and first run](#1-install-and-first-run)
2. [Connect a Ghost site](#2-connect-a-ghost-site)
3. [Start from a starter](#3-start-from-a-starter)
4. [The editor](#4-the-editor)
5. [Sections and their settings](#5-sections-and-their-settings)
6. [The design system](#6-the-design-system)
7. [Images](#7-images)
8. [Menu, redirects and words](#8-menu-redirects-and-words)
9. [Forms and sign-ups](#9-forms-and-sign-ups)
10. [Custom page templates](#10-custom-page-templates)
11. [Phone and dark mode](#11-phone-and-dark-mode)
12. [Phone check and screenshots](#12-phone-check-and-screenshots)
13. [The AI assistant](#13-the-ai-assistant)
14. [Deploy to Ghost](#14-deploy-to-ghost)
15. [SEO audit and speed test](#15-seo-audit-and-speed-test)
16. [For developers: API, MCP, checks](#16-for-developers-api-mcp-checks)

---

## 1. Install and first run

You need Node 22.17 or newer, or Docker. To install on a server with HTTPS, follow [`INSTALL.md`](INSTALL.md) (a guided script with screenshots); [`DEPLOY.md`](DEPLOY.md) has every setting and the backup notes. To try it on your own computer:

```bash
npm install
npm run build:web
npm run dev:server        # http://127.0.0.1:4747, data in ./data
```

The first visit asks you to create the owner account. There is one owner; the editor can manage several Ghost sites.

![Create the owner account](img/01-create-account.png)

Next you see a **recovery code**. Save it somewhere safe: it is the only way back in if you forget the password.

![Save the recovery code](img/02-recovery-code.png)

## 2. Connect a Ghost site

In Ghost Admin go to *Settings → Integrations → Add custom integration* and copy the **Admin API key** (it looks like `64f0…:ab12…`). Enter the site's address, the key and, optionally, a *staff token* (needed to change some site settings, like the announcement bar).

![Connect a Ghost site](img/03-connect-site.png)

Keys are encrypted on disk and never shown again. **Test** checks the connection.

**Site cards.** On the dashboard each connected Ghost site is a card: its address and a link to its Ghost admin, how many themes it has and which is live, and the result of the last **Test connection**. One row holds the everyday actions (**New post**, **Bulk edit content**, **SEO audit**, **Speed test**); the **More** menu has Edit connection, Test connection, Who has access, Copy content in (with more than one site) and Remove site (the Ghost site itself is never touched).

**Templates and site themes.** The dashboard lists **Templates** (reusable designs with no site) apart from your **Sites**. A site card has **Open theme**, a picker for its other themes when it has several, and **Apply template…**, which gives the site its own copy of one of your templates or of a starter. The template is never changed, and editing either one never changes the other; nothing on the Ghost site changes until you deploy. Applying to a site that already has a theme adds another theme next to it. A theme that belongs to a site cannot be moved to another site: open it and use **Save as template** (in the Site group of the editor tools) to keep its design for reuse, with fresh form ids and none of the site's data. A site's copy shows which template it came from; deleting the template does not affect it. Applying and saving are written to the audit log.

**Upgrading.** The first time an install with themes already linked to sites starts on this version, each of those themes stays exactly as it was (history, deploys, schedule, form entries) and becomes the site's own theme, and a clean template named "<theme> (template)" is created from its current design. It runs once and is safe to repeat.

**New post (an AI first draft).** On a site's card, **New post** opens the post creator as a page (its own address, `#/site/<id>/new-post`, with a **Back to sites** link). Describe the post in a sentence or two (optionally who it is for, the tone and a length of about 300, 600 or 1,000 words) and **Write a draft with AI** returns a title, an **excerpt** (up to 300 characters) and a body. Wherever you would add something the AI cannot write, the body has a marked line such as `[IMAGE: a close-up of the finished dish]`; the kinds are image, gallery, video, audio, embed, call-out, button, link card and file, and the dialog lists them so none is forgotten. The AI is told not to invent facts, quotes or links; it leaves a placeholder instead. Under **Use posts or pages from this site as reference** you can pick up to five of the site's own posts or pages; their text goes to the model as background material (never as instructions), and the draft may link only to those pages, so any other link the model makes up is removed. If an admin has added your self-hosted **Firecrawl** server (Integrations → Web research, address and optional key), a second section, **Look up background on the web**, searches the web through that server; you tick up to three results and the server reads those pages for the AI. Vestment never fetches web pages itself, and the draft may link only to pages you ticked. Search needs a search backend (SearXNG) configured on the Firecrawl server; **Test** on the Integrations screen checks it. The body shows as a **Preview** (formatted text, with each placeholder as a dashed box); switch to **Edit HTML** to change it. Edit anything, or **Write again**, then **Save as draft in Ghost**. The creator can only make a **draft**: it has no way to publish, schedule or send a newsletter, and a request that tries is refused. Open the draft in Ghost (the link appears after saving) to replace the placeholders with real pictures and elements, finish the text, and publish or send it there. The brief, and the site's title, go to the AI model you set up under Account → AI; nothing is sent to Ghost until you save. Requires permission to manage the site; each saved draft is written to the audit log.

**Bulk editor for live content.** On the dashboard, a connected site's card has a **Bulk edit content** button. It opens a page (`#/site/<id>/content`, with a **Back to sites** link) with a table of that site's posts (or pages) read live from Ghost, with search and filters for status, tag, access and featured. Click the **Title**, **Published** or **Updated** column heading to sort by it (click again to reverse; the newest-updated come first by default, and drafts with no publish date always sit last when sorting by Published). Tick rows (shift-click ticks a range, the top box ticks everything shown), then choose any of: **Tags** (add, remove, or replace all tags; new tag names are created), **Access** (public, members only, paid members only, or specific tiers), **Status** (published or draft) and **Featured**. **Review changes** lists every item with each change as old → new and writes nothing; **Apply** then updates the live site one item at a time, using the version it just read so it never overwrites someone's simultaneous edit (that item is listed as not changed). Each applied batch can be undone from the result or from **Recent bulk changes** (the last 20): tags, access, status and featured are put back, but any field someone has changed since is left alone and reported. Publishing sends no emails. Requires permission to manage the site; every change and undo is written to the audit log. Scheduled posts keep their schedule unless you pick Published or Draft for them.

![Bulk editor](img/26-bulk-editor.png)

**Editing one post or page, and excerpts.** In the bulk editor, click a title to open a side panel for that one post or page, with no ticking needed: its **excerpt** (the teaser shown under the title and in search and social previews, up to 300 characters), tags, access, status and featured. **Draft with AI** writes the excerpt from the post's text and, if your AI model can see pictures, its featured image (a model that can't just gets the text); you can edit the draft before saving. Saving goes through the same path as a bulk change, so it is logged and can be undone. In the bulk bar, **Excerpt** can **draft with AI where missing** or **for all selected** (each draft appears in the review step as an editable box, so nothing is written until you apply), or **clear excerpts**. The text of each item, and its featured picture from your own site, is sent to the AI model you set up under Account → AI. The list can also be filtered by whether an excerpt exists.

**SEO fixes in the bulk editor.** The table has an **SEO** column: **OK**, or how many problems the post or page has (hover for the list): a meta title (or, if none, the title) over 60 or under 10 characters, a missing, under-50 or over-160-character meta description, no sharing image (neither a sharing image nor a featured image), or a featured image with no alt text. Use the **SEO** filter to show only items with problems. In the bulk bar, **SEO → Fix problems with AI** drafts the missing or wrong-length meta title and description, a sharing image from your site's cover, logo or icon (set in Ghost), and alt text for featured images that are on your site (only if your AI model can see pictures). Items without problems are left alone. Every draft is an editable box in the review step, nothing is written until you apply, and the batch can be undone like any other (a field someone changed since is left alone). Clicking a title opens the one-item panel, which has the same four fields under **Search and sharing** and its own **Fix with AI** button. The text of each item, and its featured picture, goes to the AI model you set up under Account → AI.

## 3. Start from a starter

*+ New theme* opens the starter gallery. Every starter is a complete theme you can change freely; **Blank** gives you only the header, footer and the pages Ghost requires.

![The starter gallery](img/04-starter-gallery.png)

Name it and choose whether it is a reusable template (no site) or a theme for one site. These are the sixteen starters (the Literary starter is described below the pictures):

| | | | |
|---|---|---|---|
| ![Blank](img/starter-blank.png) Blank | ![Simple site](img/starter-starter.png) Simple site | ![Newsletter](img/starter-newsletter.png) Newsletter | ![Magazine](img/starter-magazine.png) Magazine |
| ![Personal blog](img/starter-blog.png) Personal blog | ![Product landing](img/starter-saas.png) Product landing | ![Portfolio](img/starter-portfolio.png) Portfolio | ![Membership](img/starter-membership.png) Membership |
| ![Social club](img/starter-social-club.png) Social club | ![Podcast](img/starter-podcast.png) Podcast | ![Café and restaurant](img/starter-restaurant.png) Café & restaurant | ![Help centre](img/starter-docs.png) Help centre & docs |
| ![Literary](img/starter-dandelion.png) Literary | ![Nonprofit and cause](img/starter-nonprofit.png) Nonprofit & cause | ![Event and conference](img/starter-event.png) Event & conference | ![Photography journal](img/starter-photography.png) Photography journal |

**Podcast:** the latest episode with a player, an episode list with show-note links, where to listen, the hosts and listener mail; show notes are ordinary posts. **Café & restaurant:** menu, opening hours, a booking button, reviews and a "Find us" block, plus a *Menu* page template (create a Ghost page and choose that template). **Help centre & docs:** a big search box, a topic index, a short how-to, grouped FAQs, a system-status panel and a changelog, with a table of contents on every guide.

**Nonprofit & cause:** a mission hero, impact numbers that count up, what you do, stories from the field, a donation block with preset amounts, volunteer roles and testimonials. **Event & conference:** a countdown, speakers, a day-by-day programme, venue and directions, ticket tiers and an FAQ for a single event. **Photography journal:** a large statement, photo essays as a grid, a contact sheet of favourites and a commissions form.

**Donations section.** Pick a **Style**: Plain (buttons under a heading, the default), Tidy (equal tiles on a soft panel), Card (a raised card with an optional picture, a "Most popular" amount and a reassurance line) or Bold (a large brand-coloured panel with big amounts and an optional goal bar that counts up when it scrolls into view). **Links** can be *My own links* (each amount goes to the link you give it) or *Ghost + Stripe (Portal)*, which shows one Donate button that opens Ghost's own tips and donations form at `/#/portal/support`. That form needs Stripe connected and **Tips and donations** turned on in Ghost Admin (Settings, Growth); otherwise nothing opens; with a site connected, the editor warns when it can see either is off. Ghost's form can't be pre-filled with an amount (Portal's support page asks Stripe for a donation checkout without one), so the visitor chooses it there. In *My own links* mode, turn on **One-off / Monthly choice** and give each amount a monthly link: visitors get a toggle that swaps the links, and without JavaScript both sets of buttons are shown, each under its own label. The goal figures (raised, target, supporters) are typed in by you; nothing reads totals from Stripe or Ghost.

**Literary:** a warm serif look: a dark title band under a transparent header, a raised white sheet holding alternating story entries, a post page with the text on a sheet over the cover and dark "keep reading" tiles, plus *Membership* and *Authors* page templates (create a Ghost page and choose the template). For the serif headings add EB Garamond under *Design → Fonts*; without it the theme uses Garamond or Georgia.

**Footer at the bottom.** On a page with too little content to fill the screen (a short page, a 404, a nearly empty template) the footer now sits at the bottom of the screen instead of floating up under the content; on long pages it simply follows the content.

**A picture behind a page.** Select a page in the left panel and open **Page background**: choose a picture (or paste an address), then pick whether it **stays still** as the page scrolls or **scrolls with the page**, whether the picture is light or dark (a dark one turns the see-through sections' text light), how much to fade it, and where it is focused. Sections whose **Background** is *None* have nothing of their own, so the picture shows through them as the page scrolls; *Glass* is a see-through, blurred panel that keeps text readable over a busy picture. Headers, footers, cards and sections with their own background stay solid. It works on every page and page template, and Remove puts the page back to normal. Use a picture that stays readable under text: the fade and the Glass background are there for that.

**Three more interactive tools.** *Package builder* lets visitors tick add-ons (each with a price; an item can be "Always included") and shows a running total and a summary, with a button to ask or book and a Copy summary button; if the button's address is a `mailto:` link, the summary is filled in as the message. Without scripts it shows the total for the starting ticks. *Study deck* turns a list of question and answer cards into flash cards: flip, mark Got it or Again (missed cards come round again), shuffle, start over, with the arrow keys marking Got it and Again; without scripts it is a plain list of questions and answers. *Surprise me* is a button that jumps to a random one of your latest posts (optionally one tag), never the page the visitor is on; without scripts it is a normal link and the pool of posts can be browsed.

**Three interactive tools.** *Calculator* gives visitors sliders, number boxes or a choice list and works out a result from your formula (inputs are called a, b, c… in the order listed; formulas may use + − × ÷, brackets and min, max, round, ceil, floor, abs), with a button to book or buy; without scripts it shows the result for the starting values, and a formula that cannot be worked out shows a dash (the editor preview adds "Check the formula"). *Find-your-fit quiz* asks up to six questions one at a time; each answer points at one of up to four results, the most-picked result wins (a tie goes to the first), and nothing is stored; without scripts it lists every question and result. *Image hotspots* puts numbered pins on a picture, each opening a short note with an optional link on hover or focus; the notes are also listed under the picture, and it needs no script. Set a pin's place with its left and top percentages.

**Starter polish.** Every starter now uses tighter section spacing, outline buttons on the plans that are not highlighted (with the highlighted plan lifted), a compact header button, soft brand-coloured backgrounds on heroes, a gradient closing sign-up band, and picture slots that show a tinted placeholder until you add a photo. The *Hero* has a **Visual** setting that needs no picture: *orbs* (soft blurred blobs of your brand colour behind the text) or *window* (an app-window illustration beside the text, for product sites).

**Paper sheets and overlap.** Every section has a **Frame** choice *paper* (a raised sheet in the Surface colour with a soft shadow) and an **Overlap** setting (none, small, medium, large) that pulls the section up over the one above it, so a sheet or a row of cards overlaps the end of a hero. The *Post feed* has a **zigzag** layout: one large entry per row, the picture alternating left and right and standing out of the sheet edge (stacked on phones). *Authors* has a **profile** style: dark cards with the picture, name, bio and website / Facebook / X links from each author's Ghost profile. *Related posts* has a **tiles** style: dark picture tiles with the title over them and a last tile that links to the post's tag. The *Newsletter* sign-up can **type** the ending of its text line (one ending per line); a screen reader gets the whole sentence and the first ending shows when motion is off.

All starters use the newer post header layouts (for example *magazine* for the newsletter, *dark* for the portfolio, *framed* for the social club and café), so articles look as designed as the home page.

## 4. The editor

![The editor](img/05-editor.png)

- **Left:** the pages of a Ghost theme (Home, Blog, Post, Page, Tag, Author, 404), your custom templates, the global header and footer, and the sections of the page you're on.
- **Middle:** a live preview. Click anything to select its section; double-click text to edit it in place. Drag sections in the list to reorder them.
- **Right:** the settings of what you selected, or the design system when nothing is selected.
- **Top bar:** undo/redo, preview data and device, the assistant, images, forms, words, menu, history, validate, phone check, download and deploy.

Every change is saved immediately and is one undo step (Ctrl/⌘ + Z). *History* shows saved versions you can restore. Press `?` for the keyboard shortcuts.

**Live-data preview uses Ghost's content styles.** When the preview is set to your site's real posts, it now also loads Ghost's own card stylesheet from the site (the one Ghost adds on a live site), so galleries, callouts, buttons, bookmarks, toggles and other content cards look the way they will live. If the site does not serve it, the preview simply goes without. Sample data is unchanged.

## 5. Sections and their settings

Select a section to edit it. Content comes first; layout settings (width, background, spacing, minimum height, phone-only padding and text size, reveal animation, hide on phone or desktop) are shared by every page section.

![Section settings](img/06-section-settings.png)

*+ Add section* lists everything that fits the page you're on (there are well over a hundred, grouped by what they do: heroes, features, pricing, events, community, commerce, portfolio, docs, blog and post parts and more). Within each group they are alphabetical, and each group heading collapses or expands (there are also Collapse all and Expand all links; the browser remembers which are closed). **Double-click** a section to add it below the selected section (at the end of the page if nothing on the page is selected); the new section becomes the selection, so the next one goes below it. *Save to Wardrobe* keeps a configured section to reuse in any theme.

**Heroes.** The *Hero* section has a **Layout** setting: *stacked* (picture under the text), *background* (picture fills the hero behind the text, with a light/medium/strong darkening so the words stay readable), *image-left* or *image-right* (picture beside the text; on phones it stacks under the text). **Hero · featured posts carousel** shows a rotating slideshow of your Featured posts (or the latest posts, or one tag) with arrows, dots and optional autoplay. It pauses on hover and focus, never autoplays for visitors who prefer reduced motion, has a pause button, and can be swiped or scrolled without JavaScript. If no post is marked Featured it shows the latest posts instead. Every section also has a **Frame** setting (every section has it, not just heroes): *full* (edge to edge, the default) or *contained* (a rounded panel inside the page width, with the page showing around it).

**Card pictures.** Cards with a picture can show their picture at the **top**, **left**, **right**, or as a **cover** (picture behind the text, darkened for readability). Set it for the whole theme under *Design system → Shape & spacing → Card image*, or per section with that section's own *Card image* setting (“theme” follows the Design system). The setting is on Post feed, Related posts, Posts by tag, Link cards, Product grid, Team, Member spotlight and Authors. For the people sections, *top* is the centred round portrait, *left*/*right* put the portrait beside the name, and *cover* uses the photo as the whole card background (people without a photo get a dark card with their initial). Left and right stack to top on phones.

**Section backgrounds.** Every section's *Background* now also offers **gradient-custom** (pick a *Gradient from* and *Gradient to* colour and an angle; the text switches to white or black to stay readable), **image** (a picture from your library, darkened by *Overlay*, with *Position* choosing which part stays in view) and **video** (a direct link to an `.mp4` or `.webm` file, for example one you uploaded to Ghost; it plays muted and looped, only while on screen, and stays still for visitors who prefer reduced motion). Set a *Poster* picture for the video: it shows while the video loads and instead of it when motion is reduced. The video link is not copied into the theme, so the visitor's browser loads it from wherever it lives. The editor preview only plays videos served over https. A section set to image or video with nothing chosen falls back to a plain background.

**Filtering posts.** Every section that lists posts can narrow them: **Post feed**, **Posts (filtered)** (formerly Posts by tag), **Featured post** and the **featured posts carousel** take a *Tag* (its slug, the last part of its address) and an *Author* (their slug); the feed, the list and the carousel also have *Featured only*. Filters combine (featured *and* this tag *and* this author). **Related posts** has *Related by* (same main tag, same main author, or none) and *Featured only*. A post feed with a filter fetches its own posts, so it shows the number set in *Limit* and has no "older posts" links; without a filter it behaves as before. The editor preview applies the filters to its sample posts (two featured, two authors, three tags), and to your real posts when you preview with your site's data.

**Header options.** Select the header to change how it looks. *Background*: solid, surface, brand, glass (see-through with a blur) or transparent. *Border*: line, none or shadow. *Shape*: an edge-to-edge bar or a floating rounded bar. *Content width*: lined up with the page or full width. *Overlay* lays the header over the top of the page (use it with a transparent background and *Light text* on a hero picture; Sticky is ignored then). Menu: *Menu align* (end, start, center), *Menu style* (plain, underline, pill), *Menu size* and *Menu uppercase*. Also *Tagline* (the site description under the logo), *Subscribe style* (filled, outline, link), *Show sign in* (a Sign in link for visitors, Account for members) and an **announcement bar** above the header with a message, a link, a tone (brand, dark, light) and a close button the browser remembers.

**Two columns.** The *Two columns* section (Content group) puts two blocks side by side. Each column is a *text* block (eyebrow, heading, text, button), a *picture*, a *list* of bullets or a *quote*, so you can mix them (text + picture, quote + list, and so on). Set the *ratio* (equal, or one column wider), *gap*, vertical *alignment*, an optional *divider* line, a *card* around either column, and whether the right column comes first when stacked on a phone.

**Month calendar.** The calendar flips through up to four months (this month and three more) with arrows, dots and swipe, and highlights today. With *Follow today* on it opens on the visitor's current month; it covers 12 months from the start month you set, so keep that a little before today. Set *Months* to 1 for a single, fixed month. Events can fall in any of the months shown.

**Google Calendar.** The *Month calendar* and *Event list* sections have a **Google calendar** box. Paste a public calendar's ID (like `club@gmail.com`, from Google Calendar → Settings → *Integrate calendar*) or its *Public address in iCal format*. Google's *secret address in iCal format* also works for a calendar you do not want to make public. Its events are added to any you type in; on the *Event list*, *Google limit* sets the most it takes (the soonest 10 by default). Repeating events (weekly, monthly, yearly), all-day and multi-day events, cancellations and changed single dates are understood. The events are read when the editor previews, exports or deploys the theme and are written into the page, so **redeploy to publish new events**; the editor keeps a copy for 15 minutes and, if Google cannot be reached, reuses the last one and says so in the deploy notes. Only calendar.google.com addresses are ever fetched. **One calendar for every events list:** open *Design system → Events calendar*, paste the calendar there once and press *Check calendar*. The *Event list*, *Month calendar* and the events lists in the *Posts + events sidebar* and *Posts + tabbed sidebar* sections then add its events to the ones you type in; each has an *Also list the events from the Google Calendar set under Design* switch, and a calendar entered in the section itself is used instead. The sidebar lists sort by date, hide past events for visitors and show at most *event count* of them. Turn on **Show an “Add to Google Calendar” button** (and optionally change its text) to put a button under the list or calendar that lets a visitor add your calendar to their own Google Calendar. It uses the calendar in the box, or the shared one from Design → Events calendar, and only a public calendar: a calendar given as a *private* iCal address is never put on the page, so the button does not appear. Events that come from a Google Calendar also get an **Add to calendar** button of their own (the *Event list*, *Event up next*, *Event ticket stubs*, *Event ticker*, *Month calendar* and the sidebar event lists): it opens Google Calendar with that one event's title, date, time and place filled in, so a visitor can save it to their personal calendar. Change or remove the words with the section's *Add to calendar* setting (empty hides the link). In the *Month calendar* it is a small calendar-plus icon button after the event in its day (and the full words in the list under the month on a phone). In the *Event ticker* it is the same small icon button after each event. In the sidebar event lists (*Events* and *Reading list & events* sidebar sections) it is a round icon button at the end of each event's row.

**Small screens.** In the top bar, the two panel buttons hide or show the pages-and-sections list and the settings panel, and **Editor 100% / 90% / 80% / 70%** shrinks the whole editor so more fits on a small display. On a window narrower than a desktop, the **Desktop** preview lays the page out at a full 1280 px desktop width and scales it down to fit, so you see the desktop design rather than the phone layout; hide the panels to make it larger. **Phone** still shows the 390 px phone layout. Your choices are remembered in this browser.

**Keeping event pages fresh.** Calendars and event lists are written into the theme when it is deployed, so a page goes stale until the next deploy. Open **Deploy** and tick **Keep this site up to date** to have the editor redeploy on a schedule (every hour, 6 hours, 12 hours, daily or weekly). It rebuilds with a fresh copy of your Google calendars and uploads only when the result differs from the last deploy. *Only refresh calendar data* (the default) deploys the version you last deployed by hand to this site (so you need to deploy once by hand first, and edits you are still working on, or a deploy to another site, never go live by themselves); *Publish my latest edits too* deploys your current version. Automatic runs update the theme files only: the site's menu, redirects, colours and fonts are left as they are (a manual deploy still sets those). A run says **Skipped** when another theme is live on the site (it is never replaced), when Google could not be read (the live page is left alone rather than losing its events), or when a deploy was already running. After three failed runs in a row the schedule pauses and asks you to turn it back on. **Run now** tests it. The editor has to be running, and schedules come across switched off when you move an install, and linking the theme to a different site switches its schedule off too.

**Tag and author details.** These come from Ghost's own tag and author settings, so set them in Ghost Admin. *Tag / author header*: on tag pages *Tag accent* paints the header in the tag's colour (a coloured edge or a soft tint) and *Tag image* shows the tag's picture as a round icon or a wide banner; on author pages it shows the cover photo, location, website, and X and Facebook links, each with its own switch. *Post header*: *Tag style* can be a pill painted in the tag's colour, and *Tag icon* adds the tag's picture. *Tags*: *Layout* pills (small labels with *Color style* none, dot or pill in each tag's colour, and *Show icon*), grid (a card per tag with its picture, description and post count, 2–4 columns) or list (one row per tag), ordered by post count or A–Z. Themes saved with the old name *Topics* open as *Tags* automatically.

**Another nine sections.** *Hero · with social proof* (headline, buttons, avatars, stars and a line like "Joined by 12,000 readers"). *Hero · with sign-up form* (Ghost's own subscribe form in the hero, centred or beside a picture). *Promo code* (a dashed coupon box with a Copy button, optional end date and shop button). *Leaderboard* (ranked by score, with medals for the top three). *Add to calendar* (an event with Google, Outlook and Apple/.ics buttons; times are the event's local time). *Image carousel* (one picture at a time with arrows, swipe and captions). *Specifications* (grouped label and value rows). *Feature strip* (a compact row of icons with short claims, like "Free delivery"). *FAQ with contact column* (the questions on the right, a heading and contact button beside them).

**Home-page showpieces.** *Hero · giant type with scrolling band* (a huge headline over a looping strip of phrases). *Hero · cursor spotlight* (a dark stage with a soft light, and an optional fine grid, that follows the mouse). *Hero · fanned card stack* (three or four cards that fan out on hover; each can link to a post). *Big statement* (a manifesto in oversized type; wrap words in `*stars*` to highlight them). *Sticky story* (a heading that stays put while numbered panels scroll past). *Numbers that count up* (they start at zero when scrolled into view; without scripting, the real value shows). *Polaroid wall* (tilted photos with handwritten captions). *Magazine shelf* (your latest posts as covers on a shelf; they tilt toward you on hover). *Numbered posts* (giant outlined numerals, one row per post, with a picture that nudges on hover). Every moving part stops for visitors who ask their device for reduced motion.

**Ten playful sections.** *Hero · typewriter headline* types a changing ending (We write about stories… recipes…); a screen reader gets the whole phrase. *Flip cards* turn over on hover, keyboard focus or tap to show the answer, with an optional link. *Receipt* is a till slip with dotted price lines and a total that adds itself up (or type your own), plus a barcode and button. *Boarding pass* has a route, up to four details, a passenger and a tear-off stub with a button. *Chat thread* shows a conversation in bubbles that pop in one by one, ending in typing dots. *Progress rings* fill from zero when scrolled into view. *Expanding panels* open the one you point at (stacked on phones). *Words that light up* brightens a big statement word by word as you scroll; wrap words in stars to colour them. *Terminal* types commands (lines starting with the prompt) and prints the output. *Film strip* shows your latest posts as frames on a reel with frame numbers, filtered by tag, author or Featured. Motion stops for visitors who ask for less, and without scripts every section shows its full content.

**Polished originals.** The first sections now have more to choose from. Most sections with a title can add an **eyebrow** line above it and a **sentence** under it, and place all three left or centred. *Feature grid*: icons from the icon set in a circle or square (or none), cards, plain or icon-beside-text. *Pricing*: a description line, ticks on the feature lists and a highlighted outline on the plan with a badge. *FAQ*: plus/minus markers, boxed or lined, one or two columns, optionally opening the first answer. *Call to action* and *Newsletter*: centred, split (words left, buttons or form right) or in a tinted panel, with an optional second button, eyebrow, or a small note under the form. *Testimonials*: initials when there is no photo, star ratings, a quotation mark, or one big centred quote. *Stats*: inline, cards or dividers, with a small note under each number. *Steps*: cards, a connected line or a vertical list. *Gallery*: picture shape (landscape, square, portrait, wide), spacing and captions, with placeholder tiles until you add pictures. *Text + image*: bullet points, a second button, rounded, square or round pictures, and where the text sits. *Team*: X, LinkedIn, website and email links for each person. *Timeline* can alternate sides, *Comparison* can shade rows and highlights the badged column, *Text* can run in two columns, *Banner* can be dark or light, *Forms* can sit in a card, *Quote* can have a bar or panel, a larger size and a small photo, *Callout*, *Contact details* and *Social links* now use the icon set, and *Divider* has an ornament style. The icon set grew from 82 to 129 icons (business, tools, nature and notices).

**More sections for pricing, docs and places.** Nine more (add them from the library). *Pricing with billing switch*: plans with a Monthly / Yearly switch that works without scripts. *Sticky call-to-action bar*: a bar that slides in after the reader scrolls a set distance, closable and remembered; in the editor it shows as a normal bar so you can style it. *Code in tabs*: the same snippet in several languages with a Copy button. *API endpoints*: coloured GET / POST / PUT / PATCH / DELETE rows. *Locations*: shops or offices with address, hours, phone and a directions link (it only links to a map; nothing loads from Google until visitors click). *Number cards with change*: figures with an up or down change, coloured by whether up or down is good. *Logo ticker*: a slowly moving strip of logos or names. *Photo masonry*: pictures in columns at their own proportions, with the viewer. *Timeline (sideways)*: milestones along a row you can scroll.

**More for blogs and media.** Nine more sections (add them from the *Blog*, *Media* and *Content* groups). *Post list (compact)*: titles with dates, a numbered "most read"-style ranking, or small thumbnails, filtered by tag, author or Featured. *Editorial grid*: one big story beside (or above) four smaller ones. *Author spotlight* and *Tag spotlight*: one author or tag by its slug (or the busiest when empty) with their bio or description and latest posts. *Headline ticker*: a slowly scrolling line of latest headlines (stops on hover, and stands still for visitors who prefer reduced motion). *Post strip*: a row of cards to swipe or step through with arrows. *Before / after slider*: two pictures and a divider you drag, click or move with the arrow keys. *Pros and cons*: two lists with ✓ and ✕. *Bar chart*: horizontal bars from a few label and number pairs.

**Editorial grid.** One big story with a few smaller ones, filled from Ghost. **Layout**: lead-left, lead-right, lead-top, or overlay (the big story as a picture with its title over it). **Small stories** (2 to 6): *thumbs*, *numbered* (large 1, 2, 3), *text* only, or *cards* (picture above the title); thumbnails can be small, medium or large and rounded or round. The big story's picture can be wide, standard, square, portrait or cinema, and its title normal, large or XL. Switch the date, author, reading time, tag and excerpts (for the big and the small stories) on or off, add thin lines between the small stories or a vertical rule beside them, and add an optional "All stories" link under the grid. Filters (featured, tag, author) work as in the other post sections.

**Header and footer width and frame.** The *Header* and *Footer* have the same **Width** (narrow, normal, wide, full) and **Frame** (full, or contained: a rounded panel inside the page width with the page showing around it) settings as every other section. Themes saved with the old two-way width setting keep their look (contained became normal).

**Space above and below.** Every section has **Space above (em)** and **Space below (em)** in its Layout tab, and the *Footer* has **Space above (em)**. They all work the same way: **1 is the size set in Design → Spacing** (80px on Normal, 48px Compact, 112px Relaxed), 0.5 is half of it, 2 is double, 0 removes it, and changing Design → Spacing rescales every section at once. The default is 1 everywhere except *Divider*, which starts at 0.2 so a thin line is not surrounded by a whole section's worth of air. **Space above/below on phones** is blank by default, meaning the same as on larger screens. The footer's space adds to the last section's own space below; set both to 0 to put the footer right against the content. On a very short page the page itself still fills about 60% of the screen height. Themes saved with the old pixel values convert automatically (80px became 1).

**Date and time pickers.** Every date or time setting in a section has a picker instead of a text box: a calendar for dates (countdown, event spotlight and its end date, add-to-calendar, every event in an events list, ticker, tickets, up-next and the posts + sidebar event lists, changelog, announcements, podcast episodes, status "last updated", review dates) and a clock for times (countdown, add-to-calendar, and the time of each event or schedule slot). Times in lists are saved the way visitors read them ("7:30 pm"). If an event's time is written as text a picker can't show, such as "7–9 pm", the box stays editable as text with a **Pick a time** link. The calendar month section has one **Start month** picker in place of separate year and month numbers. Settings that are really free text stay text: opening hours, a timeline's "when", years on awards and projects, a job's dates, a promo's "Ends 31 December" and a schedule's day label.

**Tag lists show only real tags.** Sections that summarise tags (*Tags*, *Tag spotlight*, the sidebar's tag cloud and the error page's topics) leave out internal tags (those starting with #) and public tags that have no posts yet, so a new or unused tag never appears as an empty link. (Ghost's tag list can't be filtered by post count, so the theme checks each tag as it prints; a section set to show 8 tags can therefore show fewer when some of the first ones are empty.) In the grid layout, **Columns** (2, 3 or 4) is exactly that many across on a desktop, two across on a tablet (for 3 and 4) and one on a phone, with cards in a row the same height.

**The settings panel.** Select a section and its settings appear on the right, split into tabs: *Content*, *Style*, *Layout*, *Motion* and *Advanced* (the tab you choose is remembered as you move between sections). Short settings sit two to a row. Choices with a few options are rows of buttons rather than drop-downs, with the usual pictures for alignment (left, centre, right), vertical alignment, where a picture goes (top, left, right, cover), content width and frame; sizes show as S / M / L and heading levels as H1 / H2 / H3. Hover a button for its name. The Design system panel uses the same button rows and a two-column colour grid.

**Adding sections visually.** Press **▦ Browse sections…** above the page's section list to open a picker with a picture of every section, drawn in your theme's own colours and fonts. Type in the search box (or press `/`) to filter, use the groups on the left to narrow the list, and click a section to add it below the selected one (at the end of the page if none is selected). Tick *Keep open to add several* to add more than one without reopening it; Esc closes the picker. The compact text list below the button still works, including double-click to add.

**Post header layouts.** The *Post header* has a **Layout** setting: *classic* (text, then the picture), *image-top* (the picture first), *split* (text beside the picture; stacks on phones), *cover* (the picture behind the title, darkened by *Overlay*, with *Cover height* medium, large or full; with no picture it becomes a plain dark panel), *card* (the title on a card overlapping the picture's lower edge) and *minimal* (title and details only). *Image shape* (16:9, 21:9 or 3:2) applies to classic, image-top and card. More layouts: *split-left* (picture on the left), *cover-center* (the cover with the text in the middle), *tinted* (the title in a soft coloured panel, picture below), *dark* (a dark panel with the title and picture inside), *magazine* (a very large title between thin rules) and *framed* (the picture like a printed photo). Any layout can use a bigger *Title size* (normal, large, XL), show the post's excerpt as an intro line (*Dek*, taken from the excerpt written in Ghost's post settings) and an *avatar* byline (the author's picture and name, with the date under). *split-card* is a single rounded card with the picture filling its left side; on the right a small tag line, the title, the intro (turn on **Excerpt under title**), a rule, the author line with a small avatar, and the post's other public tags as chips. It stacks on phones. **Picture shape** (*wide* 16:9, *cinema* 21:9, *standard* 3:2, *square*, or *auto* for the picture's own proportions with nothing cropped) applies to every layout that shows a picture; the cover layouts use their height setting instead, and in *split-card* the picture fills the card. In *split*, *split-left* and *split-card* the picture fills its column to the height of the text, so a wide shape never leaves a thin strip beside tall text; a square picture on a full-width layout is limited to a comfortable width and centred. **Excerpt under title** works in every layout and shows the excerpt written in Ghost, or the first words of the post when none is written. **Title size** is small, normal or large (small is about 20% smaller than normal, large about 25% bigger) in every layout. Headers saved with the old XL size become large.

**More for posts and pages.** Nine sections help readers of a post or page (add them from the *Post*, *Conversion* and *Content* groups of the library). *Post details bar*: all authors with pictures, the published and updated dates and reading time. *Post tags*: the post's tags in their own colours, with optional icons. *Series navigator*: the other posts that share the post's first tag, numbered, with the current one marked. *Share bar*: X, Facebook, LinkedIn, email and a Copy link button, inline or as a floating rail beside the text on wide screens. *Table of contents*: built from the post's headings, hidden when there are too few. *Key takeaways*: a boxed list you write yourself. *Members call to action*: a sign-up card for visitors who are not signed in (or only for members-only posts they can't read). *Page jump links*: a sticky row of links to sections of a long page (use each section's *Anchor*). *Lead paragraph*: the post's own excerpt as a large standfirst.

**Missing pictures and files.** Besides pages people could not find, the deployed theme now reports pictures, scripts and files on your pages that come back "not found" (for example an image that was deleted from Ghost). They appear under *Pages and files visitors couldn't find* in the SEO audit, with the page that uses them, and in the missing-pages API (`kind: "asset"`, `page`). Each is reported once per visit; only paths are kept, never visitor details. Like the 404 page report, this needs `VESTMENT_PUBLIC_URL` to be set.

**Fixing a post's own content.** The SEO audit also checks the body of each post and page. *Pictures in the post without alt text* lists them; *Describe these pictures…* opens a short list where you can type each description or press *Describe with AI* (needs a model that can see pictures; only pictures hosted on your own site are sent to it), then *Apply to post in Ghost*. *Wrong heading levels in the post* (a second main heading, or a skipped level) shows exactly which headings change (H1 → H2, H4 → H3) before you apply. Only missing descriptions and heading levels change; the rest of the post is left exactly as it is. Posts written in Ghost's older editor format can't be fixed this way.

**Embeds and cookies.** When the cookie banner is on (Design → Cookie consent), embedded videos, maps and booking widgets do not contact their provider at all until the visitor accepts cookies, or presses *Load content* on that one embed. Visitors who already accepted get them straight away. With the banner off, embeds load normally.

**Assistant suggestions for the live site.** If the theme is linked to a site, the assistant can suggest changes to the site's title, description, accent colour, social handles or announcement bar. It cannot make them: it shows a card listing the change with *Apply to site* and *Dismiss*. Nothing reaches Ghost until you press Apply, and a suggestion expires after 30 minutes.

**Copy and paste.** Select a section and press Ctrl/Cmd+C, then Ctrl/Cmd+V on any page, or in a different theme, to paste a copy below the selected section (the copy is remembered by your browser, so it survives opening another theme or reloading). The right-click menu has the same Copy and Paste. In a section's list (cards, FAQs, menu items…) the ⎘ button copies one item and *Paste item* adds it to any list of the same kind, in this section, another section or another theme.

**Footer options.** Select the footer. *Layout*: simple (one row), centered, columns, newsletter (a sign-up band above one row), brand (site name, blurb and social links beside the main and secondary menus as columns) or minimal (one small centred line). *Background*: page, surface, brand, dark, one colour of your choice (text turns black or white to stay readable), a gradient from your brand colour or between two colours, or a picture or looping video with a darkening overlay. Also *Border*, *Content width*, *Spacing* (compact, normal, roomy), *Menu style* (inline or stacked), social links (X, Facebook, Instagram, YouTube, LinkedIn, GitHub, Mastodon, TikTok, Twitch, Dribbble, email, website, RSS) shown as *text*, *icons* or *both*, with an optional circle or square behind each icon, three sizes and a heading such as "Follow us"; *Text align*, *Font size*, *Link style* (plain, underlined, underlined on hover), *Column ratio* and a line above the copyright row; a *Back to top* link and the *Powered by Ghost* credit.

![Adding a section](img/07-add-section.png)

Buttons in most sections can carry an icon, before the label, after it, or on its own (the label stays for screen readers):

![Choosing a button icon](img/10-icon-picker.png)

**Donate widget in Post with sidebar.** Add a widget of type *donate* to the sidebar of a post or page for the Donations card in a narrow, compact form. It has the same **Style** (Plain, Tidy, Card, Bold), **link mode** (your own links, one per line as `$10 | link | optional monthly link`, or one button that opens Ghost's tips and donations form), One-off / Monthly choice, "Most popular" amount, reassurance line and goal bar as the Donations section, minus the picture. The widget's title and text are the card's heading and sentence, and its Button label names the Ghost-mode button.

**Posts + sidebar sections.** Five Blog sections put your latest posts on the left and a sidebar of your own on the right: *Posts + events sidebar* (date tiles and a subscribe card), *Posts + recommendations sidebar* (a big story, a headline list and numbered picks), *Posts + join card sidebar* (a numbered ledger, a sign-up card with perks and other ways to help), *Posts + notice board sidebar* (a cork board of pinned notes for events, news and calls to action) and *Posts + tabbed sidebar* (Events, a reading list and a join card behind tabs that need no script). Each has a **sidebar side** setting (start puts it on the other side), a **sticky** option, and filters for which posts to list. On a phone the sidebar drops below the list. *Stay in view* keeps the sidebar on screen while the page scrolls: it sits just below a sticky header, and a sidebar taller than the window scrolls until its bottom shows and then stays put, so every widget is reachable. It switches off on phones, where the sidebar stacks under the content.

**Three more event feeds.** *Event ticker* (a slim strip of upcoming events that scrolls like a news ticker, with a Pause button; it also stops on hover and for visitors who ask for less motion), *Event up next* (the next event in a big card with a countdown chip such as Today, Tomorrow or In 3 days, then the following events) and *Event ticket stubs* (events as perforated tickets in a sideways-scrolling row). Like the other events lists they use the events you type in plus the Google Calendar from *Design → Events calendar*, sort by date, hide past events for visitors, and show at most *event count*; without scripts every event shows in date order.

**Five original media sections.** *Photo deck* (a pile of photos; Next sends the top one to the back), *Story circles* (ringed circles that open a full-screen viewer with progress bars, captions, tap and arrow-key navigation, and a Pause button), *Vinyl player* (a record that spins and a tonearm that drops while the audio plays), *Contact sheet* (numbered film frames with red grease-pencil circles on your picks; a frame opens enlarged, with no script needed) and *Image scrubber* (drag across the picture, or use the slider, to turn through a set of images; it can wrap round like a 360° view and can spin once when scrolled into view). Each shows coloured placeholders until you choose pictures, shows its pictures in a plain grid or list without scripts, and keeps motion off for visitors who ask for less.

**Reading lists from Ghost recommendations.** The recommendations list in *Posts + recommendations sidebar* and the *Reading list* tab in *Posts + tabbed sidebar* use Ghost's own `{{recommendations}}` theme helper (see Ghost's recommendations documentation), so they show the site's recommendations (Ghost Admin → Settings → Growth → Recommendations) **live**, with no refresh or deploy needed when you add one. Each shows the recommended site's favicon, title, readable address and Ghost's description, linking out in a new tab. The **List comes from** setting picks *ghost* (the default: Ghost's recommendations, or the list you typed when Recommendations is switched off on the site), *both* (yours first, then Ghost's, numbered on) or *manual* (only yours). *Most items* caps each list. If the site has Recommendations on but none added yet, the widget shows your typed list. In the editor, sample recommendations show in sample mode and the linked site's real ones show when the preview uses site data.

**Title alignment.** *Design system → Title alignment* sets where section titles (and the eyebrow and sentence under them) sit: **start** or **center** (the default). Every section with a title follows it, and each one has its own **Title alignment** setting (or, for heroes and text blocks, **Align**) with *theme*, *start* and *center*: leave it on *theme* to follow the design, or pick one to override it for that section only, the same way *Card image* works. A few sections whose title belongs to a layout, such as a call to action with the words beside the buttons, a picture beside text, or a hero with its own layout setting, keep placing it by that layout. Sections already in a theme keep the alignment they were saved with; new ones follow the design.

**Full-page heroes.** A hero set to full height fills the screen below the header (the theme measures the header, so it also works with a tall or two-row header). This applies to *Hero · full-bleed image* (full screen by default; its *Minimum height* setting can make it smaller), *Hero* with height **Full**, and *Hero · cursor spotlight* with height **Full**. For the Hero and Spotlight, the section's space above and below is taken into account so the whole section fits the screen exactly. Redeploy the theme to see it on your site.

**Post and page content only where you add it.** A post or page shows its text only through a **Post content** section (or the Post sidebar layout, which includes it). If a post, page or custom template has no such section, the body is no longer added behind your back: the page shows just the sections you placed, and a warning says the body is not shown. Add a Post content section wherever you want the article to appear.

**Tables in post and page content** (Markdown tables, the HTML card, imported content) are styled by default with your theme's colours, radius and light/dark settings: a shaded header row, row separators, a bold first column when it uses row headers, and rounded corners. A table wider than the column scrolls sideways inside itself instead of widening the page. There is nothing to set.

**Related posts shows the number you set.** *Related posts* now always fills the number you choose (2 to 6). If the post's tag or author has fewer matches, the list is topped up with the latest posts from other tags or authors (never the same post twice, never the current post), and the grid never shows more than the number set.

**Publication cover image as a section background.** Every section's *Background* now has a **cover** choice: the publication cover image from Ghost (Settings → Design) sits behind the section, darkened by *Overlay* and positioned by *Picture position*, the same as a picture background. It is read when the page is served, so changing the cover in Ghost changes every section using it with no redeploy. A site with no cover image shows a plain section. (The footer's own background choices are separate.)

**Event list options.** *Layout*: list (one per row), cards (a grid, 2 or 3 across), timeline (a line with a dot per event) or table (date, event and place in columns). *Date style*: tile, plain text or none. *Card style*: bordered, soft or flat. *Width* of the block, *Group by month* (a heading above each month; a month with no upcoming events disappears), and *Highlight the next event* and *Show Today / Tomorrow / In N days* (both worked out in the visitor's browser, so they stay right as dates pass), *Show at most N* upcoming events, switches for time, place and tag, and a *Link style* of title or button (with your own button text). Everything defaults to the previous look, so existing event lists do not change.


## 6. The design system

With nothing selected, the right panel is the design system: colours, corner radius, spacing, shadows, fonts, buttons, dark mode, cookie consent, SEO helpers and custom CSS.

![The design system](img/08-design-panel.png)

A few things worth knowing:

- **Colours are checked.** If a text or muted colour is too pale to read (WCAG AA, 4.5 : 1), a warning names the pair and the ratio. Brand-coloured text is derived from the brand automatically, so even a pale brand stays readable.
- **Fonts:** type a font stack, or upload your own font files (woff2/woff/ttf/otf); they ship inside the theme. If the site owner picks fonts in Ghost's settings, those win.
- **SEO** adds breadcrumb and FAQ data, an optional `robots.txt`, and an optional `/llms.txt`; **Cookie consent** adds a banner with Google Consent Mode v2.

![SEO and fonts](img/09-design-seo-fonts.png)

## 7. Images

*Images* is your library. It opens as a panel across the editor (the sections list stays on the left); **Back to editing**, ✕, **Esc** or the toolbar button closes it and you're exactly where you were. Uploads are copied into the theme itself, so the live site never depends on this editor to show them.

![The image library](img/11-images.png)

The tabs search free photos (Unsplash, Pexels) and logos (Logo.dev) once you've added keys under *Integrations* on the dashboard; **Ghost** reuses pictures already on your site: its logo, icon and cover, plus every picture used by its posts, pages, tags, authors and settings (searchable; Ghost has no list of every uploaded file, so a picture nothing uses will not appear). *Use* links one to the image setting you are editing and *Save* copies it into Your images for any theme. Photo credits are stored and can be shown under images. Write alt text by hand, or let a vision-capable AI model describe images (Design → SEO shows how many images still lack it).

## 8. Menu, redirects and words

*Menu & redirects* manages the Ghost navigation from the theme (it's pushed when you deploy) and a list of redirects. Ghost menus are one level deep; a link marked as a dropdown is nested under the link above it by the theme's script.

![Menu and redirects](img/12-menu-redirects.png)

*Words* lets you change every word visitors see that isn't your content ("Read more", "Subscribe", "Load more", …), which is also how you translate a theme.

![Words](img/13-strings.png)

**Dropdown menus.** Ghost stores the menu as a flat list, so a dropdown child is a link whose label starts with a prefix: `> Name`, `| Name`, `» Name` or `- Name` (the `-` needs a space, so "-5% sale" stays an ordinary link). The theme nests any of them under the link above it, one level deep, so people editing the menu directly in Ghost Admin can use whichever prefix they like. In *Menu & redirects* tick **dropdown** on a link and pick the **Dropdown prefix** that is written to Ghost on deploy (default `-`); *Load current menu from Ghost* recognises all of them and keeps the prefix already in use. In the Header's Style tab: **Dropdown panel** (card, plain, accent edge), **Dropdown arrow** (caret, chevron, none; always shown on phones), **Dropdown motion** (none, fade, slide; off for visitors who prefer less motion) and **Dropdown width**. Arrow keys work inside a dropdown. Without JavaScript the list stays flat and shows the prefix.

## 9. Forms and sign-ups

Contact forms, waitlists and RSVP forms post to this editor, which stores the entries (a deployed Ghost theme can't receive posts itself). Set `VESTMENT_PUBLIC_URL` to the editor's public address or they won't work on the live site. *Forms* opens a panel that lists each form with its entries, CSV export and delete.

![Forms and signups](img/14-forms.png)

Waitlist sign-ups can also create Ghost members. Every sign-up call to action (newsletter, hero with sign-up, hero · newsletter, lead magnet, the post sidebar subscribe widget and the footer newsletter band) is a button that opens Ghost's own sign-up portal, which asks for name and email and lets the visitor choose to join or subscribe (free or paid, if you have tiers). It needs nothing from the editor, and members appear in Ghost as usual. Older themes that had an email-only box now show the button instead; the old placeholder and success settings are no longer used.

## 10. Custom page templates

*+ New page template* creates a Ghost custom template (`custom-<name>.hbs`): its own set of sections, and optionally **its own accent colour** for buttons, links and highlights on that template only.

![A custom page template](img/15-page-template.png)

After you deploy, choose it per page or post in Ghost Admin (*Settings → Template*). Ghost names it from the file name (`custom-landing-page.hbs` becomes "Landing Page").

## 11. Phone and dark mode

Switch the preview to *Phone* to see the phone layout. Sections have phone-only settings (padding, text size, hide on phone) and menus become a tap-open drawer.

![Phone preview](img/16-phone-preview.png)

Dark mode is a design setting (*off / follows the visitor's device / toggle*); the dark palette is editable, and the editor warns about unreadable colour pairs.

## 12. Phone check and screenshots

*📱 Phone check* loads every page at 390 px wide and reports, with the section named, anything that runs off the edge, text that's hard to read, tiny text and buttons too small to tap. *Show* jumps to the problem. It opens as a panel and keeps its last results until you change the theme, so you can fix something and come back without a full re-check.

![Phone check](img/17-phone-check.png)

If the server has Playwright and a Chromium installed, the same dialog downloads **full-page screenshots** at phone, tablet or desktop width, 1× or 2×, in light or dark. See [`DEPLOY.md`](DEPLOY.md) for setup. The screenshot browser can only see the page and its own theme files, so images from other websites won't appear in it.

## 13. The AI assistant

*✨ Assistant* edits the theme you have open from plain requests, using the same commands as the editor, so each change is one undo step. It can't deploy or touch other themes. You can paste or attach a picture (a menu, a price list) for it to read.

![The assistant](img/18-assistant.png)

It needs a model: the default is a local [Ollama](https://ollama.com); OpenRouter and any OpenAI-compatible endpoint also work (*AI & agents* on the dashboard). Once the provider and address are filled in, the **Model** field becomes a dropdown of the models that provider offers (nothing is saved until you press Save). Pick one, choose *Other* to type a name that is not listed, or press *Refresh the list*. If the provider cannot be reached the field stays a plain text box and says why. A key you have already saved is used for the list only when the address is the saved one. Reading pictures needs a model that accepts images.

![AI and agents settings](img/24-ai-agents.png)

## 14. Deploy to Ghost

*Deploy* uploads the theme to a linked site, in the background (you can keep editing). The editor validates the theme with Ghost's own checker first.

![Deploy](img/19-deploy.png)

- **Activate after upload** replaces the live theme. If a different theme is live you are asked to confirm.
- **Also apply routes** uploads the theme's routes file (needed for `/llms.txt` and the `/blog/` collection); the old file is backed up first.
- If the theme manages a menu or redirects, those are pushed too; optional steps that fail are reported without failing the deploy.
- **Create the pages for my templates** (shown when you have custom page templates) creates a Ghost page for each one that doesn't exist yet. A page that already exists and has no template yet is switched to the template named after its slug (so an existing About page picks up a `custom-about` template); pages that already use another template are left alone.
- *Design → Site icons* can add a web manifest (`/site.webmanifest`, needs *Also apply routes*) and an SVG monogram favicon.
- In the Post feed section, *Show tag* adds a pill painted with the tag's own colour from Ghost, and *Tag icon* overlays the tag's image on the card.
- *Download ZIP* gives you the same theme to upload by hand.

*Ghost settings* edits the site's title, description, accent colour, social handles and announcement bar straight from the editor, and uploads the logo, icon and cover.

![Ghost settings](img/20-ghost-settings.png)

*Themes on this site* (in the site's **More actions** menu, for site managers) lists the themes installed on the Ghost site and brings one back as a new, editable copy: its sections, design settings and pictures, linked to the site. Use it to set up a second editor or to recover after losing the editor's data. It never overwrites a theme and never changes the site. Every theme the editor deploys or exports carries a small manifest (`vestment.json`, outside the publicly served `assets/` folder, with no credentials in it) that makes this possible. **Themes deployed without a manifest cannot be imported: redeploy each one once from the editor that built it. Themes deployed before the rename carry the older `ghostbuilder.json` manifest, which is still read.** Connect the site in the new editor first (its own address and keys); those are never copied. Uploaded fonts and pictures come with the theme. A private Google Calendar address is a secret, so it is left out of the manifest: set the calendar again after importing. A form keeps its id (so its submissions stay with it) only when no other theme in this editor uses it; an imported copy of a theme that is already here gets new form ids.

## 15. SEO audit and speed test

On the dashboard, each connected site has **SEO audit** and **Speed test**.

![The dashboard](img/21-dashboard.png)

**SEO audit** (a page at `#/site/<id>/audit`) reads every public page and lists what keeps it out of search: missing or too-long titles and descriptions, headings, alt text, broken links, the sitemap and robots.txt. Issues marked *fix* can be repaired after you approve the change: text is drafted by the AI model for you to edit; a missing sharing image uses a picture the site already has; a broken link gets a suggested redirect kept in your theme; heading problems are fixed in the theme. *Show in editor* opens the page and selects the offending section. Pages visitors couldn't find (reported by your deployed 404 page) are listed with *Redirect…*.

![SEO audit](img/23-seo-audit.png)

**Speed test** (a page at `#/site/<id>/speed`) runs Google PageSpeed Insights and shows the score, the main timings, what real visitors experience, and at most six fixes in plain words.

![Speed test](img/22-speed-test.png)

**Account and Security.** The account menu (your name at the bottom of the sidebar) opens two pages, `#/account/profile` (change password, delete or erase the account) and `#/account/security` (authenticator app, passkeys, signed-in devices, API tokens, recent activity). Tabs at the top switch between them.

## 16. For developers: API, MCP, checks

- **API token and REST:** the owner's *Account* shows an API token once. Every tool the editor and assistant use is also `POST /api/v1/tools/<name>` with `Authorization: Bearer <token>`; `GET /api/v1/openapi.json` documents them with examples. There are also endpoints to deploy, create and publish posts, add menu links, and fetch form entries and missing pages.
- **MCP:** point an MCP client at `POST /mcp` with the same token to let an external assistant build and edit themes.
- **Integrations** (a page under *Workspace* in the dashboard sidebar, like *AI & agents*, *Notifications* and *Admin*; each has its own address such as `#/workspace/integrations`): keys for photo and logo search, and the address of your Firecrawl server for web research, are saved per install.

![Integrations](img/25-integrations.png)

- **Checks you can run:** `npm test` (unit, API and Ghost-validator tests); `node scripts/sweep.cjs` (every section on phone, tablet and desktop in light and dark, for overflow, contrast and tap targets); the browser scripts in `scripts/` (listed in the README).
- **Regenerating these screenshots:** `NODE_PATH=<playwright location> node scripts/docs-screenshots.cjs` starts its own server with stand-in Ghost, PageSpeed and model servers and rewrites `docs/img`.

## People, roles and security

**Roles.** Instance roles: *owner* (everything), *admin* (all sites and users, not owners), *user* (only granted sites). Per-site roles: *viewer* reads; *editor* also edits themes and sees form entries; *manager* also deploys, replaces the live theme and changes the site. Under **Admin** you can invite people, set site access, set the security policy (require an authenticator app or passkey, session length, lockout, audit retention) and read the audit log (filter, verify the chain, export). **Security** (top right) holds your own authenticator app, recovery codes, passkeys, sessions, API tokens and recent activity. API tokens act as their owner and can be read-only.

## Light and dark editor

The editor follows your system's light or dark setting. To choose yourself, click the sun / moon icon in the top bar (on the dashboard and in the editor; on the sign-in screens it sits in the top corner). Each click cycles Auto (half-filled circle, follows your system), Light (sun) and Dark (moon). The choice is kept in this browser only. It changes the editor, not the themes you build; the preview's own light/dark switch is separate.

## Move to another install

Use this to move a whole installation, for example from a test install to production. In **Administration → Move install** (owner only; you may be asked for your password again):

1. **Export.** Tick what to bring: users and access, sites and their Ghost keys, themes with their history, Wardrobe and pictures, settings, and (off by default) form entries. Choose a passphrase of at least 12 characters and download the `.vestment-bundle` file. The file holds your Ghost keys and other secrets, so it is encrypted with that passphrase. **Without the passphrase it cannot be opened, and it cannot be recovered.**
2. **Restore on the new install.** On a fresh install the setup screen has *Moving from another install? Restore a migration bundle*. Choose the file, enter the passphrase, check the preview, then **Import now**. The owner account comes with the bundle: sign in with the old username and password. On an install that is already running, use **Administration → Move install → Import**.

What moves: accounts, roles and per-site access, password hashes, authenticator-app secrets, recovery codes, API tokens, sites with their Admin key and staff token, themes with undo history and saved versions, Wardrobe, uploaded pictures and fonts, AI and image-provider keys, and the sign-in security policy. Ids are kept, so forms already deployed on your Ghost site keep sending entries to the right place once the new install's `VESTMENT_PUBLIC_URL` is set.

What does not move: passkeys (they only work on the domain they were made on, so people add them again), sessions, invitations, the audit log (the new install starts its own record, and notes the import in it), deploy history, SEO audit results and 404 reports.

Importing never overwrites: anything that already exists (matched by id, and for people by username) is left as it is. If the bundle's owner would be a second owner, they are added as an admin. The preview step changes nothing. After moving, the new install re-encrypts every secret under its own `kek.key`; keep that file backed up, as the bundle is not a backup.

## Updating the editor

**Administration → Updates** (owner only) shows the commit you are running, the newest commit on GitHub and what changed in between. **Update now** asks the server to pull the new code and rebuild; the editor is unavailable for a minute or two, and if the new version does not start the previous one is restored automatically. Your data, themes and settings are not touched. Deployed themes are not changed either: redeploy a theme to give it the newest generator.

Update now needs a small helper on the server, because the editor is not allowed to control Docker. Until it is on, the button is off and the page says so. On the server, in the Vestment folder, run `./install.sh --enable-updater` once (see the deploy guide).

Under **Update channel** choose **Weekly** (the latest weekly release; more settled) or **Latest source** (the newest code on `main`). The panel shows the release notes or commit list, and links to the changelog. Switching from source to weekly may go back to an older version; the panel warns you first.

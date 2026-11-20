# Keeping Google Calendar events fresh without redeploying — notes (parked, 2026-11-19)

Status: **brainstorm only, nothing decided or built.** Revisit later.

## Today
`applyCalendars` (`packages/core/src/calendars.ts`) fetches the Google Calendar ICS feed (`gcal.ts`) when the theme is
built and writes the events into the generated HTML (event list, month calendar, posts + sidebar event lists, ticker,
up next, tickets). Design → Events calendar holds the shared calendar. Events therefore change only on a redeploy
(or a preview rebuild). The small event JS only hides past items client-side (`data-gb-hidepast`).

## Goal
Events on the live site follow the Google Calendar without a theme redeploy.

## Options considered
1. **Browser fetches live.** Theme JS calls the Google Calendar API v3 with a read-only API key and fills the list.
   - Always current; no server of ours involved.
   - Key is visible in the page source (restrict to the site's domain); calendar must be public; plain `.ics` URLs
     have no CORS so the API is required.
   - Events appear after load: weaker for SEO and no-JS visitors (they see the last built list).
2. **Ghost holds the events; the editor refreshes them.** On a timer or button the editor reads Google and writes the
   events into Ghost (hidden page whose content is JSON, or tagged posts). The theme reads them with `{{#get}}`.
   - No redeploy, no client script, HTML fully rendered by Ghost.
   - Editor only makes outbound calls, so it can stay private (fits "editor may not be public").
   - As fresh as the last refresh; stale if the editor is off for days. Uses the Admin API key already stored.
3. **Small public relay** (Cloudflare Worker) fetches and caches the calendar with CORS headers; theme JS reads it.
   - No Google key in the theme; one more thing to host; same load-after-page behaviour as option 1.
4. (Mentioned, not favoured) Scheduled automatic redeploy: still a redeploy.
5. (Mentioned, not favoured) Embed Google's own calendar iframe: live but unstyled.

## Leaning
Option 2 for a private editor (server-rendered, no key exposure); option 1 as the simplest alternative when the
calendar is public and a domain-restricted key is acceptable. Could offer both as a Design setting
("Update events: at deploy / from Ghost / live in browser").

## Open questions for later
- How fresh: within the hour, or daily is fine?
- Is the editor running all day, or often off?
- Is the calendar public? Is a domain-restricted API key acceptable in the page?
- Should past/recurring events and the "up next" ticker use the same stored data? (Recurrence expansion happens at build today.)
- Where does the refresh schedule live (editor cron vs button vs both) and how is a failed refresh shown?

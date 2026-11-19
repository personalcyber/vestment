# Forms that don't post back to the editor — notes (parked, 2026-11-19)

Status: **brainstorm only, nothing decided or built.** Revisit later.

## Today
Contact, waitlist and RSVP forms on a deployed theme post to the editor's public `/f/:formId`
(`apps/server/src/app.ts`). The editor stores the entry, can add the email to Ghost as a member and
sends a notification. `GHOSTBUILDER_PUBLIC_URL` must be set and the editor must be reachable from the
public internet.

## Constraints given
- The editor **may not be public**, so submissions can't need it online.
- Forms **may be customized** (custom fields), so the destination must carry arbitrary fields.

## Options considered
1. **Ghost members API** (`/members/api/send-magic-link/`): browser posts straight to the site's own Ghost.
   Ruled out as the general answer: only email/name/labels fit, no custom fields. Still fine for plain newsletter/waitlist forms.
2. **Email / hosted form service** (`mailto:`, Formspree, Basin, Web3Forms, Getform): handles all fields; third party holds the data;
   `mailto:` is unreliable.
3. **Own serverless endpoint** (Cloudflare Worker, Netlify function, n8n/Zapier webhook) forwarding to email, Slack, Airtable, Sheets, CRM.
4. **Google Sheets / Airtable direct** (Apps Script web-app URL, Airtable form): free, easy to browse; data lives with Google/Airtable.
5. **Embed an external form** (Tally, Typeform, Google Forms, Portal): least work, not styled by the theme.

## Approaches for the build (not yet chosen)
- **A. Webhook field per form** ("Send to" URL, browser posts JSON; optional secret/header; "Test submission" button;
  show the form's field list so the destination can map custom fields). Simplest; no entries view in the editor.
- **B. Presets that generate the receiver**: Google Sheets Apps Script (one column per field), Cloudflare Worker that emails entries,
  mailto fallback. Easier setup, more to maintain.
- **C. Tiny separate collector** (Worker/container) the editor pulls entries from over a private link. Keeps the entries view;
  adds something to host.

**Leaning:** A now, then B's Sheets + Worker presets; skip C unless entries must live in the editor.
Per-form "Send to": *This editor* (today) / *Ghost members* (sign-up forms only) / *Webhook URL*.

## Open questions for later
- Where should submissions end up (inbox, spreadsheet, existing tool)?
- Which forms matter most: contact, newsletter/waitlist, RSVP/custom?
- Do entries need to appear in the editor's Forms view at all?
- Spam protection without the editor (honeypot stays; rate limits and origin checks currently live in `/f/:formId`).

# Showing external services' content in the theme, with transactions on the service — notes (parked, 2026-11-20)

Status: **brainstorm only, nothing decided or built.** Revisit later. Same family as `calendar-updates-without-redeploy.md`.

## Goal (the owner's words, tightened)
Configure an integration as part of the theme and show its content on Ghost pages **in the site's own look** (fonts, colours, dark mode), while the **transaction is completed on the integrated service**. Examples given: Instagram feeds, products from a specific Printify store, event information from SignUpGenius, Google Forms.

The primary effort is therefore the **display layer** and a clear **hand-off** to the service. Data freshness, payments and personal data are secondary or out of scope.

## What a theme can and cannot do
A theme runs in the visitor's browser or at Ghost's render time. It can show public data and link out; it cannot keep a secret. Ghost's custom theme settings are visible in the page source, so they suit public values only (handle, shop ID, form URL). Tokens and API keys belong in the editor, which already stores credentials encrypted (KEK) and already has public, origin-checked, rate-limited endpoints.

## One general mechanism
An external **data source** = service + public ID/handle + optional credential (held in the editor) + refresh schedule. Sections render a source's items as a themed grid, list or card set, each item carrying a hand-off link. The parked Google Calendar idea is the same shape (its options 1 to 3 apply here too: browser fetch, editor writes into Ghost, small relay).

## Per service (facts to verify before building)
- **Instagram:** the old public-feed route no longer exists. A feed needs a Business or Creator account, a Meta app and a token renewed about every 60 days, so the token lives in the editor. Fallback: a single-post oEmbed or a paid widget.
- **Printify:** the API needs a private token and a shop ID; it lists products, images and prices. Printify has no checkout of its own, so each product needs a link to wherever it is sold (Shopify, Etsy, a pop-up store).
- **SignUpGenius:** unsure a usable public API exists on all plans; check first. Fallbacks: embed its sign-up page, or read an `.ics` / email feed.
- **Google Forms:** nothing to pull; embed the form (`?embedded=true`) or link to it. Showing responses would go through a public Google Sheet.

## Design points agreed in conversation
- Themed card or grid per source, styled by the theme tokens, light and dark.
- A hand-off button on every item ("Buy", "Sign up", "Fill in the form") that says where it leads (for example "Opens on Printify").
- No payments and no personal data on the Ghost site; the partner handles them.
- Freshness is a detail: choose a sensible default schedule rather than ask per source.

## Open question (not yet answered)
When a visitor clicks the hand-off, do they **leave for the service in a new tab**, or does the service's checkout / sign-up open **inside the page** (an overlay over the theme)?
- Overlay keeps the look at the moment of purchase, but many services and payment pages refuse to be embedded.
- A new tab always works but drops the theme at the point of purchase.
Likely answer: new tab by default, overlay as an option per source where the service allows it.

## Other open questions
- Where the data lives: editor writes it into Ghost (server-rendered, good for SEO and no-JS) versus the browser fetching from the editor or a relay at view time.
- Where configuration lives: public values in Ghost's custom theme settings (editable in Ghost Admin) versus only in the editor's Design panel.
- Which service first (Google Forms embed is the cheapest; Printify and Instagram need credentials and a refresh job).
- How a failed or expired credential (Instagram token) is shown to the owner.

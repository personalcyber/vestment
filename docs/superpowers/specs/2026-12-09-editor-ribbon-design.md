# Editor ribbon (top bar) design

Size: small-to-medium change (one component's markup plus CSS). Short design.

## Intent
The editor's top bar is one flat row of ~20 icon-only buttons and dropdowns. Users cannot tell what the icons do, and the bar wraps to two rows on narrower screens. Restyle it as an Office-style ribbon: labelled groups, no wrapping.

## Goals
- Every control keeps a visible text label (under its icon) at normal widths.
- Controls are arranged in named groups with a caption and dividers.
- The bar never wraps; it degrades by collapsing whole groups (full buttons, then compact, then one dropdown button per group).
- Every action stays one click away at wide widths; at narrow widths at most two clicks (group dropdown).

## Non-goals / anti-goals
- No tabs (Home/Insert/...). Easy to add later.
- No behaviour changes: same handlers, same permission checks (`canEdit`, `canDeploy`, `view.siteId`).
- Must not break browser test scripts: keep each control's `title`/`aria-label` text.

## Approaches considered
A. One ribbon, no tabs, collapsing groups (chosen by the user). B. Office tabs: least cluttered but hides Validate/Phone check a click deeper. C. Thin row with inline labels: smallest change but still wraps.

## Design
- Title strip (compact): ← Themes, theme name, Rename, Undo/Redo, Deploy at the end.
- Ribbon row groups (caption below each): Preview (data, colour scheme, device, editor size), Panels (sections, settings), Add content (Assistant, Images, Forms, Words, Menu & redirects), Site (Ghost settings, History, Theme picker, Help), Check (Validate, Phone check), Publish (Download ZIP).
- Large button = icon above label; selects sit in a stacked pair of rows with small labels.
- Collapse order (first to collapse last): Publish, Check, Preview, Add content, Panels, Site. Collapsed group = one "Group name ▾" button opening a popover list of its controls.
- Styling uses existing tokens in `styles.css` and the `Button` component; logical CSS properties only; no inline styles or new literal colours (`apps/server/test/uistandard.test.ts`).

## Left to the builder
Exact heights/spacing, collapse mechanism (ResizeObserver vs container queries), popover implementation, keyboard/aria behaviour, updating browser scripts that rely on toolbar layout.

## Check
Screenshots at 1900, 1400, 1000 and 700px wide; `npm test`; one browser script that drives the toolbar.

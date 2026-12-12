# Editor design standard

Status: agreed in a design interview. Tokens and ratchet tests are in place; primitives and migration follow the rollout below.

This standard covers the **editor UI** in `apps/web` only. Visitor-facing theme output (section CSS, forms) has its own `--gb-*` tokens and lint rules and is out of scope. Use the words in `GLOSSARY.md` ("editor", "site", "theme", "live").

The standard has four parts: tokens, primitives, rules, and enforcement. The doc is the source of truth. Where code and doc disagree, fix the code or change the doc in the same PR.

## 1. Tokens

All tokens are CSS custom properties in the `:root` blocks of `apps/web/src/styles.css`. No literal colour, spacing, radius, font size, shadow, z-index or duration outside those blocks.

| Scale | Values |
| --- | --- |
| Colour | existing 11 (`--bg --panel --text --muted --line --brand --on-brand --danger --ok --warn --toast-text`), defined once per theme (the light palette appears twice in `styles.css`, once for the manual choice and once for the OS media query; change both together) |
| Space | 4px base: 4, 8, 12, 16, 24, 32 |
| Radius | sm 4, md 8, lg 12, full |
| Type | xs .75rem, sm .8125rem, base .875rem, md 1rem, lg 1.25rem, xl 1.5rem |
| Elevation | three shadows: raised, overlay, modal |
| Z-index | named ladder: dropdown, sticky, drawer, modal, popover, toast |
| Motion | fast 120ms, base 200ms, one easing |

Existing values map to the nearest token. Expected visible shifts are small (radius 5 to 4, 6 to 8).

Theming: light and dark, following the OS by default with a manual override stored locally (`uiTheme.ts`). Never use `opacity` to express a disabled state; use a muted token so contrast stays checkable.

## 2. Primitives

Live in `apps/web/src/ui/`. Plain CSS classes, no UI library, no new dependency. If a primitive lacks a variant, add it there in the same PR; do not style around it.

- `Button` (done): primary, secondary, danger, ghost/link, icon-only; sizes sm and md. Async buttons show a spinner and keep their size.
- `Field` (done): label, hint and error around one control, for an input, select or textarea, passed as a render function so it gets the ids that tie them together.
- `Icon` (done): inline SVG from a generated Lucide set for editor chrome (`apps/web/src/ui/icons.ts`, emitted by `scripts/gen-icons.mjs` with its own name list). It imports nothing from `@ghost-editor/core`. Emoji and glyph-font icons are retired in the chrome.
- `Layer` (done as `useLayer`): one stack for every overlay. It makes Escape close only the top layer and restores focus to the opener. Modals and dialogs trap Tab and take z-index from the ladder. Menus (`MenuList`: arrow keys, Home, End, Tab and Escape close), the icon popover and the docked assistant use `trap: false`. Toasts are not layers (no Escape); they sit on `--z-toast`.
- **Modals are for short interactions that fit without scrolling** (a confirm, a one-field prompt, a quick pick, a small form). Anything that needs scrolling at 1280x720, or has more than one section, is a page on a hash route (`#/workspace/<id>`, `#/account/<section>`, `#/site/<id>/<tool>`). The editor's own dialogs (Images, Forms and signups, Phone check) are still modals and are tracked separately in issue 212.
- `Modal` (done; sizes sm, md, lg; the Content drawer and the section picker use `useLayer` directly): focus trap, `aria-modal`, labelled title. `ConfirmDialog` and `PromptDialog` replace native `confirm()` and `prompt()`.
- `Tabs` (done): real `role=tab`, one tab stop, arrow keys, Home and End; variants underline, segmented, pills.
- `Banner` (done; the caller must choose `role`), `Toast` and `useToast` (done; errors are `alert`, successes `status`), `EmptyState` and `Loading` (done).

## 3. Rules

**Accessibility.** WCAG 2.1 AA is a hard requirement. Contrast pairs pass `contrast.ts`. Focus is always visible. Every control is keyboard operable in a logical tab order. Minimum interactive target is 32px visually, with a 24px hard floor (the same bar as the sweep). CSS uses logical properties only, so RTL works.

**Keyboard.** Menus and tabs use arrow keys. Escape closes the topmost layer only. Shortcuts are listed in one help dialog (the `?` button, or the `?` key) and must not collide. Keys typed inside a dialog or menu never reach the page behind it, and Copy keeps its normal meaning while text is selected. Nothing is mouse-only.

**Feedback.**
- Toast: transient success ("Saved") and background results.
- Banner: errors tied to a screen or form; stays until fixed.
- Field error: inline under the field, never a toast.
- ConfirmDialog: destructive or irreversible actions only. Prefer undo where the command model allows it (every edit is one undo step).

**Copy.** Sentence case. Verb-first labels. Close dismisses without changes; Cancel abandons a pending action; Done finishes a multi-step flow; Save commits. Errors say what failed and what to do. One canonical phrasing each for loading and empty states. Disabled controls explain why when the reason is not obvious. Editor copy stays as English literals in components (no i18n layer yet), so extraction later is mechanical.

**Density and responsiveness.** One density, no compact mode. The editor targets 768px and wider; narrower viewports must be usable (no overflow, modals fit) but get no dedicated design.

**Motion.** Tokens only. All motion honours `prefers-reduced-motion`. No decorative animation.

## 4. Enforcement

Extend `apps/server/test/webcss.test.ts` with checks for:
- hex or rgb literals outside token blocks
- physical `left`/`right` properties
- raw px for spacing, radius or font size
- token colour pairs below AA contrast
- `confirm`, `prompt`, `alert` or inline `style` in TSX

Tests are in `apps/server/test/uistandard.test.ts`. Each check started as a ratchet and all are now at 0 (a count above 0 fails): `apps/web/ui-legacy.json` records the current violation count per check, the test fails if the count goes up, and fails if it goes down until you run `UPDATE_UI_LEGACY=1 npx vitest run apps/server/test/uistandard.test.ts` and commit the lower number. Token palette pairs are also checked for 4.5:1 contrast. A deliberate deviation needs a one-line comment explaining why: `/* ui-dynamic: why */` for an inline style, `/* ui-raw: why */` inside the tag for a button that stays raw. Computed class names are linted too: a button is plain unless some string in its `className` expression is a base class other than primary, danger, link, small or the `on` state, or it has a `role`.

Add `scripts/e2e-m62.cjs`: open every modal type and assert Escape, focus trap and focus restore.

## 5. Rollout

Each PR keeps `npm test` green and includes before and after screenshots.

1. This doc, tokens, ratchet tests with the allow-list seeded.
2. `Button`, `Field`, `Icon`.
3. `Layer`, `Modal`, `ConfirmDialog`, `PromptDialog`; move all modals and native dialogs.
4. `Tabs`, `Banner`, `Toast`, `EmptyState`, `Loading`.
5. (done) Cleanup: `Editor.tsx` and `App.tsx` split into `editor/` and `dashboard/`; every ratchet drained to 0, so the checks are now plain lints. Buttons: all 201 plain, primary, danger and link buttons now use `Button`; a plain `<button>` fails the lint. Specialised controls that carry their own class (tool, chip, tile, picker card…) stay raw by design. Table empty-state rows use `EmptyRow` (done).

## Baseline (audit, approximate)

One global stylesheet (208 lines); 11 colour tokens and nothing else; 11+ radius values, 20 font sizes, 8+ shadows, ad hoc z-index (two layers share 40); about 213 buttons in about 20 flavours with no component; 23 modals over one overlay class with 6 inner patterns; 23 native `confirm`/`prompt` calls; no Escape handling or focus trap outside `Picker`; no contrast or target test for editor chrome.

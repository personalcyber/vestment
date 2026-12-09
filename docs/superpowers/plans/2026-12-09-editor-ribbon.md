# Editor ribbon Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace the editor's single-row icon bar with an Office-style ribbon of labelled groups that never wraps.

**Architecture:** `Editor.tsx` keeps every control and handler; they move into `<RibbonGroup>` wrappers (new `editor/Ribbon.tsx`). A `useRibbonFit` hook measures the ribbon with a ResizeObserver and collapses groups, in a fixed order, into "Group ▾" popover buttons until the row fits. Controls stay mounted (a collapsed group's body is hidden by CSS, shown as a popover when opened).

**Tech Stack:** React, Vite, plain CSS in `apps/web/src/styles.css`, Playwright browser script.

**Spec:** `docs/superpowers/specs/2026-12-09-editor-ribbon-design.md`

## Global Constraints
- Editor UI rules (`docs/DESIGN-STANDARD.md`, enforced by `apps/server/test/uistandard.test.ts`): tokens only, no literal colours/radii/px font sizes, no inline `style` (runtime ones need `/* ui-dynamic: why */`), no plain `<button>` unless marked `/* ui-raw: why */`.
- Logical CSS properties only.
- Keep every control's `title` / `aria-label` text and the `.bar` class, `button.themebtn`, and `select` elements (browser scripts use them).
- No behaviour changes (`canEdit`, `canDeploy`, `view.siteId` gating unchanged).

## Review Focus
- Read-only user (`canEdit` false): groups with no visible controls must not render a caption or an empty dropdown.
- Group popover closes on Escape and outside click, and returns focus to its button.
- Editor size 70-100% zoom (`uiZoom`) still fits without wrapping.
- Very narrow (700px): bar stays one ribbon row; nothing overflows horizontally.
- Dark and light editor themes keep readable contrast on the ribbon.

---

### Task 1: Ribbon component and fit hook
**Files:** Create `apps/web/src/editor/Ribbon.tsx`; Test: `scripts/e2e-m65.cjs`
**Interfaces:**
- Produces: `RibbonGroup({ id: string; label: string; icon: ReactNode; collapsed: boolean; children: ReactNode })` and `useRibbonFit(order: string[]): { ref: RefObject<HTMLDivElement>; collapsed: Set<string> }` (`order` = ids in the order they collapse, first collapses first).
- [ ] Step 1: Write `scripts/e2e-m65.cjs` (fresh-server style, like `e2e-m56.cjs`): at widths 1900/1400/1000/700 assert `.bar` height does not change between widths by more than one group-collapse (i.e. no wrap: all `.ribbon-group` share one top offset), at 1900 every `.ribbon .tool` shows a visible `.lbl`, Escape closes an open collapsed group and refocuses its button, and `.bar button.themebtn` count is 1.
- [ ] Step 2: Run it against a fresh server; expect FAIL (no `.ribbon`).
- [ ] Step 3: Implement `RibbonGroup` (caption below; when `collapsed`, a `Button` "label ▾" `aria-expanded` that toggles a popover holding the children, closing via `useLayer` from `ui/layers.ts`) and `useRibbonFit` (ResizeObserver on the ribbon; while `scrollWidth > clientWidth` add the next id from `order` to `collapsed`; when there is slack larger than the group's recorded full width, expand the last collapsed one).
- [ ] Step 4: Commit.

### Task 2: Rebuild the header markup and styles
**Files:** Modify `apps/web/src/Editor.tsx:220-256`, `apps/web/src/styles.css` (rules at lines 22, 120-125, 208)
- [ ] Step 1: Title strip = ← Themes, name, Rename, Undo, Redo, spacer, Deploy. Ribbon row below it, groups in this order with ids/labels: `preview` Preview (data, scheme, device, editor size), `panels` Panels, `add` Add content (Assistant, Images, Forms, Words, Menu & redirects), `site` Site (Ghost settings, History, ThemePicker, Help), `check` Check (Validate, Phone check), `publish` Publish (Download ZIP). Skip a group whose controls are all hidden by permissions. Collapse order: `publish, check, preview, add, panels, site`.
- [ ] Step 2: CSS: ribbon row `display:flex; flex-wrap:nowrap; overflow:hidden`; `.ribbon .tool` = column (icon over label), min-inline-size for a consistent big-button width, labels always visible (delete the `@container … .lbl` hiding rule); selects in a stacked pair with small labels; group caption in muted small token size; 1px `--line` dividers between groups; popover uses panel tokens.
- [ ] Step 3: Run `npm run build:web`, `npm run typecheck`, `npx vitest run apps/server/test/uistandard.test.ts`; expect pass.
- [ ] Step 4: Run `scripts/e2e-m65.cjs`; expect PASS. Then run `e2e`, `m2`, `m6`, `m8`, `m56` and fix any selector that no longer resolves.
- [ ] Step 5: Screenshots at 1900, 1400, 1000, 700 wide, light and dark; read them.
- [ ] Step 6: `npm test`; commit and push.

# Calculator, Find-your-fit quiz and Image hotspots — short design

Status: awaiting approval. Size: a small project (three sections in one new file, one small shared script, tests, docs).

## Intent and why
Three interactive sections chosen from the "creative sections" list: a **calculator** (live estimate with a hand-off to book or buy), a **quiz** (three to five questions that end on a recommended plan, post or service) and **image hotspots** (numbered pins on a photo that open short notes). They turn passive pages into tools that convert, and each works on any starter.

## Goals
- Each is a normal section: zod schema extending `Common`, `render`, `css`, an entry in `descriptions.ts`, registered in `registry.ts`, passes gscan on every allowed page, and every `gb-` class has CSS.
- Works without JavaScript where it can: hotspots entirely (CSS only); the calculator shows the result for its default inputs, computed at build time; the quiz lists every question and the possible results.
- Accessible: real form controls, labels, `aria-live` results, keyboard-operable pins; motion respects `prefers-reduced-motion`.
- No personal data collected; hand-offs are plain links (the transaction happens on the destination).

## Non-goals / anti-goals
- No `eval`, no `new Function` on user text in the browser (the preview CSP forbids it and it is unsafe). The calculator uses its own small expression parser.
- No storing of answers or inputs, no forms posting to the editor, no analytics.
- No click-on-image pin placement in the editor in this round (pins are set by percentage fields).
- Failure to avoid: a formula typo breaking the page. A bad formula shows a neutral "Check the formula" note in the editor preview and renders nothing on the live site.

## Constraints
- Zod v3, logical CSS only, text colours from tokens, `esc()` for all user text, `url()` for links, visitor words through `ctx.t()` and `DEFAULT_STRINGS` (Result, Start again, Next, Your result, Question, of).
- Template literals in `engine.ts` eat backslashes: the script source is written with doubled escapes.
- The preview serves a restrictive CSP (no inline scripts): all behaviour lives in `MAIN_JS`, hooked by `data-gb-*` attributes added to the library test's allow-list.

## Approaches considered
- Calculator formula: **(A) small safe expression parser, one source text used both at build time and in the browser, chosen** (the same "source text run via `new Function`" precedent as `pagecheck.ts`, but the function is our fixed parser, never user code); (B) a fixed set of calculator types (loan, tip, savings): simpler but far less flexible; (C) browser `eval`: rejected (unsafe, blocked by CSP).
- Quiz scoring: **(A) each answer picks one result, most picks wins, ties go to the first result, chosen** (easy to author and to explain); (B) weighted points per result: more power, a much heavier editor form.
- Hotspots: **(A) CSS-only tooltips on focusable pins plus a numbered list beneath the picture, chosen** (works without JavaScript and on touch through focus); (B) a JavaScript popover: more polish, no gain a visitor would notice.

## Design
**File:** `packages/core/src/sections/tools.ts` exporting `TOOLS_SECTIONS` (registered in `registry.ts`); the shared script lives in `engine.ts` next to the other hooks; the parser source in `packages/core/src/calc.ts`.

**calculator** — settings: `title`, `intro`, `inputs` (up to 6: `label`, `kind` number | slider | choice, `min`, `max`, `step`, `default`, `prefix`/`suffix`, and for choice `options` one `Label = value` per line), `outputs` (up to 3: `label`, `formula`, `prefix`, `suffix`, `decimals`), `note`, `buttonLabel`, `buttonUrl`. Inputs are named `a` to `f` in order (shown in the editor next to each label); formulas use `+ - * / ( )`, `min`, `max`, `round`, `ceil`, `floor`, `abs` and numbers. Division by zero or a missing variable yields "—". The result element is `aria-live="polite"`.

**quiz** — settings: `title`, `intro`, `questions` (up to 6, each `question` and up to 4 `answers`, each with `text` and `result` 1 to 4), `results` (up to 4: `title`, `text`, `image`, `buttonLabel`, `buttonUrl`), `startLabel`. Browser: one question at a time with a step count and a progress bar, answer buttons, then the winning result and a **Start again** button. Without JavaScript: every question as a list and the possible results beneath.

**image-hotspots** — settings: `title`, `image`, `imageAlt`, `ratio` (wide, standard, square), `spots` (up to 12: `x` and `y` percent, `title`, `text`, `url`, `urlLabel`). Each pin is a numbered focusable button with a tooltip card (opens on hover and focus, flips to stay inside the picture near an edge); the same notes are listed under the picture with their numbers.

**Tests:** parser unit tests (precedence, parentheses, unary minus, functions, division by zero, unknown names, garbage input, very long input); build-time default result for the calculator; quiz winner and tie behaviour (the shared scoring function); hotspots markup and legend; library test (gscan, CSS for every class) picks the sections up automatically; a browser script drives each section (type a value and read the result; answer a quiz to a result and start again; focus a pin and read its note). The sweep covers the new types at three widths in light and dark.

## Left to the builder
Exact markup classes and prefixes (`gb-calc`, `gb-quiz`, `gb-hs` suggested), default sample content (a trip-cost calculator, a "which plan" quiz, a café photo with three pins), editor field order, icon choices, and wording of the visitor strings.

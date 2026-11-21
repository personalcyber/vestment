# Calculator, quiz and image hotspots — implementation plan

Spec: `docs/superpowers/specs/2026-11-20-calculator-quiz-hotspots-design.md`. Executed inline, TDD, one commit per task, a whole-branch review at the end.

- **Task 1 — formula parser** (`packages/core/src/calc.ts`): `CALC_BODY` (plain JS, no regex or backslashes, so it embeds in `MAIN_JS` as a normal function and is also run at build time through `new Function`), `evalFormula(expr: string, vars: Record<string, number>): number | null`. Tests in `packages/core/test/tools.test.ts`: precedence, parentheses, unary minus, `min max round ceil floor abs`, division by zero, unknown names, garbage, 200-character cap, nesting cap.
- **Task 2 — the three sections** (`packages/core/src/sections/tools.ts`, registered in `registry.ts`, `descriptions.ts`, `DEFAULT_STRINGS`, hooks in `engine.ts` `MAIN_JS`): calculator (build-time default result, live recompute, `aria-live`), quiz (list without JavaScript; one question at a time with it; most picks wins, ties to the first), image hotspots (CSS-only, notes listed under the picture). Tests: markup, build-time result, bad formula (preview note, nothing live), quiz and hotspot markup, library gate picks them up.
- **Task 3 — browser check and docs** (`scripts/e2e-m51.cjs`, `docs/USER-GUIDE.md`, `CLAUDE.md`): drive each section in Chromium, run the sweep for the three types.

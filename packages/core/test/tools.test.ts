import { describe, it, expect } from "vitest";
import { evalFormula } from "../src/calc.ts";

describe("formula parser", () => {
  const v = { a: 4, b: 3, c: 0 };
  it("follows precedence and parentheses", () => {
    expect(evalFormula("2 + 3 * 4", v)).toBe(14); expect(evalFormula("(2 + 3) * 4", v)).toBe(20); expect(evalFormula("a * b + 1", v)).toBe(13);
    expect(evalFormula("10 - 4 - 3", v)).toBe(3); expect(evalFormula("100 / 5 / 2", v)).toBe(10);
  });
  it("handles unary minus and decimals", () => { expect(evalFormula("-a + 10", v)).toBe(6); expect(evalFormula("2 * -3", v)).toBe(-6); expect(evalFormula("1.5 * 2", v)).toBe(3); expect(evalFormula(".5 + .25", v)).toBe(0.75); });
  it("has min, max, round, ceil, floor and abs", () => {
    expect(evalFormula("min(a, b)", v)).toBe(3); expect(evalFormula("max(a, b, 10)", v)).toBe(10); expect(evalFormula("round(2.5)", v)).toBe(3); expect(evalFormula("ceil(2.1)", v)).toBe(3); expect(evalFormula("floor(2.9)", v)).toBe(2); expect(evalFormula("abs(-7)", v)).toBe(7);
    expect(evalFormula("round(a / b * 100) / 100", v)).toBe(1.33);
  });
  it("gives null, never a throw, for division by zero, unknown names and non-numbers", () => {
    expect(evalFormula("a / c", v)).toBeNull(); expect(evalFormula("a / 0", v)).toBeNull(); expect(evalFormula("z + 1", v)).toBeNull(); expect(evalFormula("sqrt(4)", v)).toBeNull();
    expect(evalFormula("", v)).toBeNull(); expect(evalFormula("2 +", v)).toBeNull(); expect(evalFormula("(2", v)).toBeNull(); expect(evalFormula("2 3", v)).toBeNull(); expect(evalFormula("a b", v)).toBeNull();
  });
  it("refuses anything that is not arithmetic", () => {
    for (const bad of ["alert(1)", "a; b", "constructor", "__proto__", "this", "a.b", "1e3", "'x'", "a ** 2", "a % 2"]) expect(evalFormula(bad, v), bad).toBeNull();
  });
  it("bounds the work: a very long or deeply nested formula is refused", () => {
    expect(evalFormula("1+".repeat(150) + "1", v)).toBeNull(); expect(evalFormula("(".repeat(40) + "1" + ")".repeat(40), v)).toBeNull();
    expect(evalFormula("(".repeat(10) + "1" + ")".repeat(10), v)).toBe(1);
  });
});

import { createTheme, applyCommand, buildTheme, renderPage, getDef } from "../src/index.ts";
const add = (type: string, settings: Record<string, unknown> = {}) => applyCommand(createTheme("T", "t"), { op: "addSection", page: "home", type, settings });
const live = (t: ReturnType<typeof add>) => buildTheme(t).files.get("home.hbs") as string;
const css = (t: ReturnType<typeof add>) => buildTheme(t).files.get("assets/css/screen.css") as string;

describe("calculator section", () => {
  const inputs = [{ label: "Guests", kind: "slider", min: 1, max: 20, step: 1, default: 4, prefix: "", suffix: "", options: [] }, { label: "Nights", kind: "number", min: 1, max: 30, step: 1, default: 3, prefix: "", suffix: " nights", options: [] }, { label: "Room", kind: "choice", min: 0, max: 100, step: 1, default: 140, prefix: "$", suffix: "", options: ["Standard = 90", "Deluxe = 140"] }];
  it("shows the result for the default inputs without JavaScript, and wires the live recompute", () => {
    const t = add("calculator", { inputs, outputs: [{ label: "Estimated total", formula: "ceil(a / 2) * b * c", prefix: "$", suffix: "", decimals: 0 }] });
    const html = live(t);
    expect(html).toContain('data-gb-calc'); expect(html).toContain('aria-live="polite"'); expect(html).toMatch(/gb-calc-ov">\$840</); // ceil(4/2) * 3 * 140
    expect(html).toContain('data-formula="ceil(a / 2) * b * c"'); expect(html).toContain('data-var="a"'); expect(html).toContain('data-var="c"');
    expect(html).toMatch(/<option value="140" selected>Deluxe<\/option>/);
    expect(buildTheme(t).files.get("assets/js/main.js")).toContain("data-gb-calc");
  });
  it("shows a neutral note in the preview, and nothing live, for a bad formula", () => {
    const t = add("calculator", { inputs, outputs: [{ label: "Total", formula: "a +", prefix: "", suffix: "", decimals: 0 }, { label: "Fine", formula: "a * 2", prefix: "", suffix: "", decimals: 0 }] });
    expect(renderPage(t, "home", { assetBase: "/a/" })).toContain("Check the formula"); expect(live(t)).not.toContain("Check the formula");
    expect(live(t)).toContain("Fine"); expect(live(t)).not.toContain(">Total<");
  });
  it("escapes what it prints and carries no inline script", () => {
    const html = live(add("calculator", { title: "<img src=x onerror=alert(1)>", inputs: [{ ...inputs[0], label: "<b>x</b>" }] }));
    expect(html).not.toContain("<img src=x"); expect(html).not.toContain("<b>x</b>"); expect(html).not.toMatch(/<script(?![^>]*ld\+json)/);
  });
});

describe("quiz section", () => {
  const q = { questions: [{ question: "Q1?", answers: [{ text: "A1", result: 1 }, { text: "A2", result: 2 }] }, { question: "Q2?", answers: [{ text: "B1", result: 2 }, { text: "B2", result: 1 }] }], results: [{ title: "Plan one", text: "t1", image: "", buttonLabel: "Pick one", buttonUrl: "/one/" }, { title: "Plan two", text: "t2", image: "", buttonLabel: "", buttonUrl: "" }] };
  it("lists every question and every possible result without JavaScript", () => {
    const html = live(add("quiz", q));
    for (const s of ["Q1?", "Q2?", "A1", "B2", "Plan one", "Plan two", 'data-gb-quiz', "/one/"]) expect(html).toContain(s);
    expect(html).toMatch(/data-r="2"/); expect(html).not.toMatch(/gb-quiz-q[^>]*hidden/); expect(html).not.toMatch(/gb-quiz-r[^>]*hidden/); // nothing is hidden until the script runs
  });
  it("ships the step script and the strings it needs", () => {
    const t = add("quiz", q); expect(buildTheme(t).files.get("assets/js/main.js")).toContain("data-gb-quiz"); expect(live(t)).toContain('data-q="Question"'); expect(live(t)).toContain("Start again");
  });
});

describe("image hotspots section", () => {
  const spots = [{ x: 20, y: 30, title: "Counter", text: "Where you order", url: "", urlLabel: "" }, { x: 80, y: 75, title: "Garden", text: "Sit outside", url: "/garden/", urlLabel: "See the garden" }];
  it("draws numbered pins, a tooltip each, and the same notes as a list", () => {
    const html = live(add("image-hotspots", { spots }));
    expect(html.match(/class="gb-hs-btn"/g)?.length).toBe(2); expect(html).toContain('style="--x:20%;--y:30%"'); expect(html).toContain("Where you order"); expect(html.match(/gb-hs-list/g)?.length).toBeGreaterThan(0); expect(html).toContain('href="/garden/"');
  });
  it("keeps tooltips inside the picture by flipping them near the right and bottom edges", () => {
    const html = live(add("image-hotspots", { spots })); expect(html).toMatch(/gb-hs-pin gb-hs-r gb-hs-b/); // x 80, y 75
  });
  it("works with no script at all", () => { expect(css(add("image-hotspots", { spots }))).toContain(".gb-hs-pin:focus-within .gb-hs-tip"); });
});

describe("registry", () => { it("knows the three sections, each with a description", () => { for (const t of ["calculator", "quiz", "image-hotspots"]) expect(getDef(t).description, t).toBeTruthy(); }); });


describe("fixes from the review", () => {
  const base = [{ label: "A", kind: "number", min: 0, max: 100, step: 1, default: 2, prefix: "", suffix: "", options: [] }, { label: "B", kind: "number", min: 0, max: 100, step: 1, default: 1, prefix: "", suffix: "", options: [] }, { label: "C", kind: "number", min: 0, max: 100, step: 1, default: 0, prefix: "", suffix: "", options: [] }];
  const outs = (formula: string) => [{ label: "Out", formula, prefix: "", suffix: "", decimals: 0 }];
  it("lets the editor show the choice options one per line", async () => {
    const { describeFields } = await import("../src/index.ts");
    const f = describeFields(getDef("calculator").schema).find((x) => x.key === "inputs")!; expect(JSON.stringify(f)).toMatch(/options/); expect(Array.isArray((getDef("calculator").schema.parse({}) as any).inputs[2].options)).toBe(true);
  });
  it("shows the variable letters only in the editor preview, never to visitors", () => {
    const t = add("calculator", { inputs: base, outputs: outs("a") }); expect(live(t)).not.toMatch(/\(a\)/); expect(renderPage(t, "home", { assetBase: "/a/" })).toMatch(/\(a\)/);
  });
  it("judges a formula once, the same way for the preview note and the live site", () => {
    const html = (f: string) => ({ live: live(add("calculator", { inputs: base, outputs: outs(f) })), prev: renderPage(add("calculator", { inputs: base, outputs: outs(f) }), "home", { assetBase: "/a/" }) });
    for (const ok of ["a / (b - 1)", "a / c - 1", "a * 2"]) { const h = html(ok); expect(h.live, ok).toContain('<p class="gb-calc-o"'); expect(h.prev, ok).not.toContain("Check the formula"); } // valid even if the starting values divide by zero
    const typo = html("d * 2"); expect(typo.live).not.toContain('<p class="gb-calc-o"'); expect(typo.prev).toContain("Check the formula"); // d is not an input
    expect(html("a +").live).not.toContain('<p class="gb-calc-o"');
  });
  it("reads a formula typed over several lines or with tabs", () => { expect(evalFormula("a\n+\tb", { a: 1, b: 2 })).toBe(3); });
});

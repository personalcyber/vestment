import { describe, it, expect } from "vitest";
import { buildTheme, createFromTemplate, createTheme, applyCommand, PAGE_CHECK_BODY } from "../src/index.ts";

const css = (t: ReturnType<typeof createTheme>) => buildTheme(t).files.get("assets/css/screen.css") as string;

describe("sweep findings fixed in #196", () => {
  it("clips the month calendar's hidden captions to its scroll track", () => {
    const t = applyCommand(createTheme("T", "t"), { op: "addSection", page: "home", type: "calendar-month", settings: {} });
    expect(css(t)).toMatch(/\.gb-calc-track\{position:relative;display:flex;overflow-x:auto;/);
  });
  it("keeps the zigzag picture overhang inside the page gutter", () => {
    const t = applyCommand(createTheme("T", "t"), { op: "addSection", page: "home", type: "post-feed", settings: { layout: "zigzag" } });
    const c = css(t);
    expect(c).toContain("--gb-zzo:min(clamp(.5rem,3vw,2.5rem),max(1.25rem,calc((100vw - 92rem)/2)))");
    expect(c.match(/calc\(-1\*var\(--gb-zzo\)\)/g)!.length).toBe(2); expect(c).not.toContain("calc(-1*clamp(.5rem,3vw,2.5rem))");
  });
  it("judges an overlay header against what is under it", () => {
    expect(PAGE_CHECK_BODY).toContain('closest(".gb-hov")'); expect(PAGE_CHECK_BODY).toContain("elementsFromPoint");
  });
  it("opens every Literary (dandelion) page on a dark band, for the light header text, with a brand that carries white text", () => {
    const t = createFromTemplate("dandelion", "S", "s");
    for (const p of ["posts", "page", "tag", "author", "error"] as const) {
      const first = t.pages[p][0];
      const dark = first.settings.background === "gradient-custom" || (first.type === "post-header" && first.settings.layout === "cover-center");
      expect(dark, p).toBe(true);
    }
    const lin = (v: number) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
    const hex = t.design.brand; const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const Y = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b); expect(1.05 / (Y + 0.05)).toBeGreaterThanOrEqual(4.5); // white on brand buttons
  });
});

import { describe, it, expect } from "vitest";
import { createFromTemplate, applyCommand, buildTheme } from "../src/index.ts";

const theme = (settings: object) => { let t: any = createFromTemplate("blank", "T", "t"); t = applyCommand(t, { op: "updateSection", id: t.footer.id, settings } as any); const f = buildTheme(t).files; return { css: String(f.get("assets/css/screen.css")), tpl: String(f.get("default.hbs")) }; };
describe("space above the footer", () => {
  it("defaults to the old 4rem and writes nothing extra", () => { const { css, tpl } = theme({}); expect(css).toContain("margin-top:var(--gb-fgap,4rem)"); expect(tpl).not.toContain("--gb-fgap"); });
  it("is set per theme in pixels, 0 included", () => {
    expect(theme({ gapAbove: 0 }).tpl).toContain("--gb-fgap:0px"); expect(theme({ gapAbove: 120 }).tpl).toContain("--gb-fgap:120px");
  });
  it("rejects values outside 0 to 240", () => { let t: any = createFromTemplate("blank", "T", "t"); expect(() => applyCommand(t, { op: "updateSection", id: t.footer.id, settings: { gapAbove: 500 } } as any)).toThrow(); });
});

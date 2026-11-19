import { describe, it, expect } from "vitest";
import { createFromTemplate, applyCommand, buildTheme } from "../src/index.ts";

const theme = (settings: object) => { let t: any = createFromTemplate("blank", "T", "t"); t = applyCommand(t, { op: "updateSection", id: t.footer.id, settings } as any); const f = buildTheme(t).files; return { css: String(f.get("assets/css/screen.css")), tpl: String(f.get("default.hbs")) }; };
describe("space above the footer", () => {
  it("defaults to 1 and writes nothing extra", () => { const { css, tpl } = theme({}); expect(css).toContain("margin-top:calc(var(--gb-fgap,1)*var(--gb-space))"); expect(tpl).not.toContain("--gb-fgap"); });
  it("is set per theme in em, 0 included", () => {
    expect(theme({ spaceAbove: 0 }).tpl).toContain("--gb-fgap:0"); expect(theme({ spaceAbove: 2.5 }).tpl).toContain("--gb-fgap:2.5");
  });
  it("rejects values outside 0 to 6", () => { let t: any = createFromTemplate("blank", "T", "t"); expect(() => applyCommand(t, { op: "updateSection", id: t.footer.id, settings: { spaceAbove: 9 } } as any)).toThrow(); });
});

import { describe, it, expect } from "vitest";
import { createFromTemplate, applyCommand, buildTheme, Theme } from "../src/index.ts";

const build = (which: "header" | "footer", settings: object) => { let t: any = createFromTemplate("blank", "T", "t"); t = applyCommand(t, { op: "updateSection", id: t[which].id, settings } as any); const f = buildTheme(t).files; return { css: String(f.get("assets/css/screen.css")), tpl: String(f.get("default.hbs")) }; };
describe("header and footer share the sections' width and frame settings", () => {
  it.each(["narrow", "normal", "wide", "full"])("header and footer width %s is applied and styled", (w) => {
    const h = build("header", { width: w }); expect(h.tpl).toContain(`gb-hw-${w}`); expect(h.css).toContain(`.gb-hw-${w} .gb-header-inner`);
    const f = build("footer", { width: w }); expect(f.tpl).toContain(`gb-fw-${w}`); expect(f.css).toContain(`.gb-fw-${w} .gb-footer-inner`);
  });
  it("frame contained is a rounded panel inside the page width, full reaches the edges", () => {
    for (const [which, p] of [["header", "hfr"], ["footer", "ffr"]] as const) {
      const c = build(which, { frame: "contained" }); expect(c.tpl).toContain(`gb-${p}-contained`); expect(c.css).toContain(`.gb-${p}-contained{width:calc(100% - 2.5rem)`);
      const f = build(which, {}); expect(f.tpl).toContain(`gb-${p}-full`); expect(f.css).toContain(`.gb-${p}-full`);
    }
  });
  it("themes saved with the old contentWidth keep their look", () => {
    const t: any = createFromTemplate("blank", "T", "t"); const raw = JSON.parse(JSON.stringify(t));
    raw.header.settings = { ...raw.header.settings, contentWidth: "full" }; delete raw.header.settings.width; raw.footer.settings = { ...raw.footer.settings, contentWidth: "contained" }; delete raw.footer.settings.width;
    const back = Theme.parse(raw) as any; expect(back.header.settings.width).toBe("full"); expect(back.footer.settings.width).toBe("normal"); expect("contentWidth" in back.header.settings).toBe(false);
  });
  it("the same width values the sections use", () => { const t: any = createFromTemplate("blank", "T", "t"); expect(() => applyCommand(t, { op: "updateSection", id: t.header.id, settings: { width: "huge" } } as any)).toThrow(); });
});

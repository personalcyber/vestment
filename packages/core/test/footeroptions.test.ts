import { describe, it, expect } from "vitest";
import { createFromTemplate, applyCommand, buildTheme } from "../src/index.ts";

const theme = (settings: object) => { let t: any = createFromTemplate("blank", "T", "t"); t = applyCommand(t, { op: "updateSection", id: t.footer.id, settings } as any); const f = buildTheme(t).files; return { css: String(f.get("assets/css/screen.css")), tpl: String(f.get("default.hbs")), js: String(f.get("assets/js/main.js")) }; };

describe("footer: no footer, sticky, glass and transparent", () => {
  it("defaults change nothing", () => {
    const { tpl } = theme({});
    expect(tpl).toContain("<footer");
    expect(tpl).not.toContain("gb-fsticky"); expect(tpl).not.toContain("gb-flt");
  });
  it("show off drops the footer but keeps Ghost's hooks and the theme script", () => {
    const { tpl } = theme({ show: false });
    expect(tpl).not.toContain("<footer");
    for (const h of ["{{ghost_head}}", "{{ghost_foot}}", "js/main.js", "{{{body}}}"]) expect(tpl).toContain(h);
  });
  it("sticky adds the pinning class, and big layouts opt out on phones", () => {
    expect(theme({ sticky: true }).tpl).toMatch(/class="[^"]*\bgb-fsticky\b(?![-\w])/);
    expect(theme({ sticky: true }).tpl).not.toContain("gb-fsticky-big");
    for (const layout of ["brand", "columns", "newsletter"]) expect(theme({ sticky: true, layout }).tpl, layout).toContain("gb-fsticky-big");
    const { css } = theme({ sticky: true });
    expect(css).toContain(".gb-fsticky{position:sticky;bottom:0");
    expect(css).toContain("@media(max-width:720px){.gb-fsticky-big{position:static}}");
  });
  it("glass and transparent backgrounds have rules, and lightText is a class", () => {
    for (const bg of ["glass", "transparent"]) { const { tpl, css } = theme({ bg, lightText: true }); expect(tpl).toContain(`gb-fbg-${bg}`); expect(tpl).toContain("gb-flt"); expect(css).toContain(`.gb-fbg-${bg}{`); }
    expect(theme({ bg: "glass" }).css).toContain("backdrop-filter:blur(12px)");
  });
  it("a pinned footer lifts the cookie banner and anchor jumps", () => {
    const { css, js } = theme({ sticky: true });
    expect(css).toContain("body:has(.gb-fsticky) .gb-consent");
    expect(css).toContain("scroll-padding-block-end:var(--gb-fh,0px)");
    expect(js).toContain("--gb-fh");
  });
});

import { describe, it, expect } from "vitest";
import { createFromTemplate, applyCommand, buildTheme, renderPage } from "../src/index.ts";

const grid = (settings: object = {}) => {
  let t: any = createFromTemplate("blank", "T", "t"); for (const s of [...t.pages.home]) t = applyCommand(t, { op: "removeSection", page: "home", id: s.id } as any);
  t = applyCommand(t, { op: "addSection", page: "home", type: "editorial-grid", settings } as any); const files = buildTheme(t, { preview: true }).files;
  return { tpl: String(files.get("home.hbs")), css: String(files.get("assets/css/screen.css")), html: renderPage(t, "home", { files }) };
};
describe("editorial grid", () => {
  it("keeps its original look by default: lead left, four small stories with pictures and dates", () => {
    const { tpl, html } = grid(); expect(tpl).toContain('limit="5"'); expect(tpl).toContain("gb-egl-lead-left"); expect(tpl).toContain("gb-egs-thumbs"); expect(html).toContain("gb-eg-thumb"); expect(html).toContain("Oct"); expect(tpl).not.toContain("gb-eg-more");
  });
  it("sideCount sets how many posts Ghost fetches", () => { expect(grid({ sideCount: 2 }).tpl).toContain('limit="3"'); expect(grid({ sideCount: 6 }).tpl).toContain('limit="7"'); });
  it.each(["lead-left", "lead-right", "lead-top", "overlay"])("layout %s builds and is styled", (layout) => { const g = grid({ layout }); expect(g.tpl).toContain(`gb-egl-${layout}`); expect(g.css).toContain(`.gb-egl-${layout}`); });
  it("side styles change the markup: pictures only for thumbs and cards, numbers by CSS counter", () => {
    expect(grid({ sideStyle: "text" }).tpl).not.toMatch(/gb-eg-thumb"|gb-eg-cardimg"/); expect(grid({ sideStyle: "cards" }).tpl).toContain('class="gb-eg-cardimg"'); expect(grid({ sideStyle: "numbered" }).css).toContain("counter(gbeg)"); expect(grid({ sideStyle: "numbered" }).tpl).not.toContain('class="gb-eg-thumb"');
  });
  it("shape, size and thumbnail options reach the markup", () => {
    const t = grid({ leadShape: "portrait", leadSize: "xl", thumbSize: "large", thumbShape: "round", dividers: false, rule: true }).tpl;
    for (const c of ["gb-egh-portrait", "gb-egz-xl", "gb-egt-large", "gb-egp-round", "gb-egv"]) expect(t).toContain(c); expect(t).not.toContain(" gb-egd");
  });
  it("meta line follows the switches; excerpts for small stories are opt-in", () => {
    const off = grid({ showDate: false }).tpl; expect(off).not.toContain("gb-meta"); const on = grid({ showAuthor: true, showReadingTime: true, sideExcerpt: true }).tpl; expect(on).toContain("{{reading_time}}"); expect(on).toContain("By"); expect(on).toContain('excerpt words="14"');
  });
  it("the 'more' link shows only with a label, and only safe addresses are linked", () => {
    expect(grid({ moreLabel: "All stories", moreUrl: "/blog/" }).tpl).toContain('href="/blog/">All stories'); expect(grid({ moreLabel: "x", moreUrl: "javascript:alert(1)" }).tpl).not.toContain("javascript:");
  });
  it("internal tags are not shown", () => { expect(grid().tpl).toContain('{{#match visibility "internal"}}'); });
});

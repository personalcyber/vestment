import { describe, it, expect } from "vitest";
import { createFromTemplate, applyCommand, buildTheme, renderPage } from "../src/index.ts";

const page = (type: string, settings: object = {}, onPage = "home") => {
  let t: any = createFromTemplate("blank", "T", "t"); for (const s of [...t.pages[onPage]]) t = applyCommand(t, { op: "removeSection", page: onPage, id: s.id } as any);
  t = applyCommand(t, { op: "addSection", page: onPage, type, settings } as any); const files = buildTheme(t, { preview: true }).files;
  return { tpl: String(files.get(`${onPage}.hbs`)), html: renderPage(t, onPage as any, { files }) };
};
const SUMMARIES: [string, object, string][] = [["tags", { layout: "pills" }, "home"], ["tags", { layout: "grid" }, "home"], ["tags", { layout: "list" }, "home"], ["tag-spotlight", {}, "home"], ["error-help", { showTopics: true }, "error"]];
describe("tag summaries leave out tags with no posts and internal tags", () => {
  it.each(SUMMARIES)("%s %j asks for post counts and guards every tag", (type, settings, on) => {
    const { tpl } = page(type, settings, on); expect(tpl).toContain('include="count.posts"'); expect(tpl).toContain('{{#foreach tags visibility="public"'); expect(tpl).toContain('{{#if count.posts}}{{#match visibility "internal"}}{{else}}');
    expect(tpl).not.toMatch(/filter="[^"]*count\.posts/); // Ghost's tag API rejects a count filter, so the guard lives in the template
  });
  it("the sidebar's tag cloud is guarded the same way", () => {
    let t: any = createFromTemplate("blank", "T", "t"); for (const s of [...t.pages.post]) t = applyCommand(t, { op: "removeSection", page: "post", id: s.id } as any);
    t = applyCommand(t, { op: "addSection", page: "post", type: "post-sidebar", settings: { widgets: [{ type: "tags" }] } } as any); const tpl = String(buildTheme(t).files.get("post.hbs"));
    expect(tpl).toContain("gb-tagcloud"); expect(tpl).toContain('{{#if count.posts}}{{#match visibility "internal"}}{{else}}'); expect(tpl).toContain('include="count.posts"');
  });
  it.each(SUMMARIES.slice(0, 3))("the preview, whose sample site has an unused tag and an internal tag, shows only real ones (%s %j)", (type, settings) => {
    const { html } = page(type, settings); expect(html).toContain("Updates"); expect(html).not.toMatch(/Archive/); expect(html).not.toMatch(/members-only/i);
  });
});

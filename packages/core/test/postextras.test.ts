import { describe, it, expect } from "vitest";
import { createTheme, applyCommand, buildTheme, renderPage } from "../src/index.ts";

const build = (page: any, type: string, settings: object = {}) => {
  let t = createTheme("P", "p"); for (const s of [...(t.pages[page as "post"] as any[])]) t = applyCommand(t, { op: "removeSection", page, id: s.id } as any);
  t = applyCommand(t, { op: "addSection", page, type, settings } as any); const files = buildTheme(t, { preview: true }).files;
  return { html: renderPage(t, page, { files }), tpl: String(files.get(page === "home" ? "home.hbs" : `${page}.hbs`) ?? "") };
};
describe("post and page enhancement sections", () => {
  it("details bar shows every author, the dates and reading time, each switchable", () => {
    const { html, tpl } = build("post", "post-byline"); expect(html).toContain("Alex Rivera"); expect(html).toContain("Updated"); expect(html).toMatch(/min read/); expect(tpl).toContain("{{#foreach authors}}");
    const off = build("post", "post-byline", { showUpdated: false, showReadingTime: false, showAvatars: false }); expect(off.html).not.toContain("Updated"); expect(off.html).not.toMatch(/min read/); expect(off.html).not.toContain("gb-bl-av");
  });
  it("post tags use each tag's own colour; text style is plain links", () => {
    const a = build("post", "post-tags", { showIcon: true }).html; expect(a).toContain("gb-tagpill"); expect(a).toContain("--gb-tag:#6366f1"); expect(a).toContain("Updates");
    expect(build("post", "post-tags", { style: "text" }).html).toContain("gb-pt-link");
  });
  it("series navigator filters on the post's main tag, numbered or not, and marks the current post", () => {
    const { tpl, html } = build("post", "post-series", { limit: 5, order: "newest" }); expect(tpl).toContain('filter="tag:{{slug}}"'); expect(tpl).toContain('{{#foreach tags limit="1"}}'); expect(tpl).toContain('order="published_at desc"'); expect(tpl).toContain("{{link_class for=(url)}}"); expect(tpl).toContain("<ol class=\"gb-sr-list\">"); expect(html).toContain("gb-sr-item");
    expect(build("post", "post-series", { numbered: false }).tpl).toContain('<ul class="gb-sr-list">');
  });
  it("share bar: icons need names for screen readers; rail/inline layouts; copy button only when asked", () => {
    const { html } = build("post", "share-bar", {}); expect(html).toContain('<span class="gb-sr">X</span>'); expect(html).toContain("data-gb-copylink"); expect(html).toContain("<svg");
    const t = build("post", "share-bar", { display: "text", copyLink: false, email: false, layout: "rail" }).html; expect(t).toContain("gb-shl-rail"); expect(t).not.toContain("data-gb-copylink"); expect(t).not.toContain("mailto:"); expect(t.replace(/<header[\s\S]*?<\/header>/, "")).not.toContain("<svg");
  });
  it("inline TOC carries its rules to the script and starts hidden", () => {
    const h = build("post", "inline-toc", { includeSub: false, minHeadings: 4, open: false }).html; expect(h).toContain('data-sub="0"'); expect(h).toContain('data-min="4"'); expect(h).toMatch(/<details[^>]*hidden/); expect(h).not.toMatch(/<details[^>]* open/);
  });
  it("key takeaways, members call to action, jump links and lead paragraph", () => {
    const k = build("home", "key-points", { marker: "number", items: ["One", "Two"] }).html; expect(k).toContain("<ol"); expect(k).toContain("One");
    expect(build("post", "member-gate", {}).tpl).toContain("{{#unless @member}}"); expect(build("post", "member-gate", { when: "locked" }).tpl).toContain("{{#unless access}}");
    const a = build("page", "anchor-nav", { items: [{ label: "A", anchor: "a" }, { label: "B", anchor: "b" }] }).html; expect(a).toContain('href="#a"'); expect(a).toContain("gb-an-sticky");
    expect(build("post", "post-lede", {}).tpl).toContain('{{excerpt words="35"}}'); expect(build("post", "post-lede", { source: "custom" }).tpl).not.toContain("{{excerpt");
  });
});

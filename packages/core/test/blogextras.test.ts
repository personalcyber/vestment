import { describe, it, expect } from "vitest";
import { createTheme, applyCommand, buildTheme, renderPage } from "../src/index.ts";

const out = (type: string, settings: object = {}, page: any = "home") => {
  let t = createTheme("B", "b"); for (const s of [...(t.pages[page as "home"] as any[])]) t = applyCommand(t, { op: "removeSection", page, id: s.id } as any);
  t = applyCommand(t, { op: "addSection", page, type, settings } as any); const files = buildTheme(t, { preview: true }).files;
  return { html: renderPage(t, page, { files }), tpl: String(files.get(page === "home" ? "home.hbs" : `${page}.hbs`) ?? "") };
};
describe("blog and media sections", () => {
  it("post list: three styles, filters and the details each can show", () => {
    const n = out("post-list", { style: "numbered", showAuthor: true, showTag: true, showExcerpt: true, tag: "updates", featuredOnly: true, limit: 4 }); expect(n.tpl).toContain('filter="featured:true+tag:updates"'); expect(n.tpl).toContain('limit="4"'); expect(n.html).toContain("<ol"); expect(n.html).toContain("Alex Rivera"); expect(n.html).toContain("gb-pl-tag");
    expect(out("post-list", { style: "thumbs" }).html).toContain("gb-pl-thumb"); expect(out("post-list", { style: "plain", showDate: false }).html).not.toContain("<time");
  });
  it("editorial grid: one lead story and the others beside or below it, balanced for any number of posts", () => {
    const e = out("editorial-grid", { layout: "lead-top" }); expect(e.html).toContain("gb-egl-lead-top"); expect(e.html).toContain("gb-eg-lead"); expect((e.html.match(/class="gb-eg-item"/g) ?? []).length).toBe(4); expect(e.tpl).toContain('{{#if @first}}'); expect(e.tpl).toContain("{{#if @last}}</div>{{/if}}");
  });
  it("author and topic spotlights pick by slug, or the busiest when empty, and list latest posts", () => {
    const a = out("author-spotlight", { author: "alex", posts: 3 }); expect(a.tpl).toContain('filter="slug:alex"'); expect(a.tpl).toContain('filter="authors:{{slug}}"'); expect(a.html).toContain("Alex Rivera"); expect(a.html).toContain("Lisbon, Portugal"); expect(a.html).toContain("gb-as-posts");
    expect(out("author-spotlight", {}).tpl).toContain('order="count.posts desc"'); expect(out("author-spotlight", { author: "nobody" }).html).not.toContain("gb-as-name"); // an unknown author draws nothing
    const t = out("topic-spotlight", { tag: "guides" }); expect(t.tpl).toContain('filter="slug:guides"'); expect(t.html).toContain("Guides"); expect(t.html).toContain("--gb-tag:#059669");
    expect(out("topic-spotlight", { posts: 0 }).html).not.toContain("gb-ts-posts");
  });
  it("ticker repeats its list once for a seamless loop; the copy is hidden from screen readers and the tab order", () => {
    const k = out("headline-ticker", { speed: "fast", tone: "dark" }).tpl; expect(k).toContain("gb-tks-fast"); expect(k).toContain("gb-tkt-dark"); expect((k.match(/<ul class="gb-tk-list"/g) ?? []).length).toBe(2); expect(k).toMatch(/<ul class="gb-tk-list" aria-hidden="true">[^]*tabindex="-1"/);
  });
  it("post strip is a scrollable list that the script adds buttons to", () => {
    const h = out("post-strip", { cardWidth: "large", showExcerpt: true }); expect(h.html).toContain("data-gb-strip"); expect(h.html).toContain("gb-psw-large"); expect(h.html).toContain("gb-ps-ex"); expect(h.html).toMatch(/<ul class="gb-ps-track" tabindex="0"/);
  });
  it("before/after slider: both pictures, an accessible range input and the starting position", () => {
    const h = out("image-compare", { start: 30, ratio: "square", before: "https://x.test/a.jpg", beforeAlt: "Old kitchen", after: "https://x.test/b.jpg", afterAlt: "New kitchen" }).html; expect(h).toContain("--gb-pos:30%"); expect(h).toContain('value="30"'); expect(h).toContain('aria-label="Compare"'); expect(h).toContain("Old kitchen"); expect(h).toContain("New kitchen"); expect(h).toContain("gb-icr-square"); expect(h).toContain("Before"); expect(out("image-compare", {}).html).toContain("gb-ic-ph");
  });
  it("pros and cons and bar chart", () => {
    const p = out("pros-cons", { pros: ["Fast"], cons: ["Pricey", "Heavy"], verdict: "Worth it." }).html; expect(p).toContain("Fast"); expect(p).toContain("Heavy"); expect(p).toContain("Worth it."); expect((p.match(/gb-pc2-mark/g) ?? []).length).toBeGreaterThanOrEqual(3);
    const c = out("bar-chart", { unit: " ms", scale: "largest", items: [{ label: "A", value: 200 }, { label: "B", value: 50 }] }).html; expect(c).toContain("--gb-w:100.0%"); expect(c).toContain("--gb-w:25.0%"); expect(c).toContain("200 ms");
    expect(out("bar-chart", { scale: "hundred", showValues: false, items: [{ label: "A", value: 40 }, { label: "B", value: 10 }] }).html).toContain('<span class="gb-sr">40%</span>');
  });
});

import { describe, expect, it } from "vitest";
import { applyCommand, buildTheme, createFromTemplate, renderPage } from "../src/index.ts";

const page = (pg: "home" | "posts" | "post", type: string, settings: Record<string, unknown>) => {
  let t = createFromTemplate("blank", "T", "t");
  for (const s of [...t.pages[pg]]) t = applyCommand(t, { op: "removeSection", page: pg, id: s.id });
  t = applyCommand(t, { op: "addSection", page: pg, type, settings });
  const files = buildTheme(t).files;
  return { t, hbs: String(files.get(pg === "home" ? "home.hbs" : pg === "posts" ? "index.hbs" : "post.hbs")), preview: renderPage(t, pg) };
};
const titles = (html: string) => [...html.matchAll(/class="gb-pc-title">([^<]*)</g)].map((m) => m[1]);

describe("post filters (featured, tag, author)", () => {
  it("post feed: a filter switches it to its own query on every page, without page links", () => {
    const { hbs } = page("posts", "post-feed", { featuredOnly: true, tag: "news", author: "alex", limit: 5 });
    expect(hbs).toContain('{{#get "posts" limit="5" include="authors,tags" filter="featured:true+tag:news+authors:alex"}}'); expect(hbs).not.toContain("{{pagination}}");
  });
  it("post feed without filters keeps the page's own posts and page links", () => {
    const { hbs } = page("posts", "post-feed", {}); expect(hbs).not.toContain("{{#get"); expect(hbs).toContain("{{pagination}}");
  });
  it("posts list, featured post and carousel build the same filter", () => {
    expect(page("home", "tagged-posts", { featuredOnly: true, author: "sam" }).hbs).toContain('filter="featured:true+authors:sam"');
    expect(page("home", "featured-post", { tag: "guides", author: "alex" }).hbs).toContain('filter="featured:true+tag:guides+authors:alex"');
    const car = page("home", "hero-carousel", { source: "latest", tag: "notes", author: "alex" }).hbs;
    expect(car).toContain('filter="tag:notes+authors:alex"');
    const feat = page("home", "hero-carousel", { source: "featured", author: "sam" }).hbs;
    expect(feat).toContain('filter="featured:true+authors:sam"'); expect(feat).toMatch(/\{\{else\}\}\{\{#get "posts" limit="4" filter="authors:sam"\}\}/);
  });
  it("related posts can match on tag, author or nothing, and only featured ones", () => {
    expect(page("post", "related-posts", {}).hbs).toContain("primary_tag:{{primary_tag.slug}}+id:-{{id}}");
    expect(page("post", "related-posts", { relatedBy: "author", featuredOnly: true }).hbs).toContain("primary_author:{{primary_author.slug}}+id:-{{id}}+featured:true");
    const any = page("post", "related-posts", { relatedBy: "any" }).hbs; expect(any).not.toContain("primary_tag:"); expect(any).not.toContain("primary_author:");
  });
  it("rejects a bad slug", () => {
    expect(() => page("home", "tagged-posts", { tag: "Not A Slug" })).toThrow(); expect(() => page("home", "tagged-posts", { author: "a\"b" })).toThrow();
  });
  it("the editor preview applies the filters to its sample posts", () => {
    expect(titles(page("home", "tagged-posts", { limit: 12 }).preview)).toHaveLength(6);
    expect(titles(page("home", "tagged-posts", { featuredOnly: true, limit: 12 }).preview)).toEqual(["Welcome to the new site", "Designing for dark mode"]);
    expect(titles(page("home", "tagged-posts", { author: "sam", limit: 12 }).preview)).toEqual(["How we ship every week", "Designing for dark mode", "What&#x27;s next"]);
    expect(titles(page("home", "tagged-posts", { tag: "guides", limit: 12 }).preview)).toEqual(["How we ship every week", "Notes on reading time"]);
    expect(titles(page("home", "tagged-posts", { featuredOnly: true, author: "sam", limit: 12 }).preview)).toEqual(["Designing for dark mode"]);
  });
});

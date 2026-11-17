import { describe, expect, it } from "vitest";
import { applyCommand, buildTheme, createFromTemplate } from "../src/index.ts";

const feed = (page: "home" | "posts" | "tag", settings: Record<string, unknown> = {}) => {
  let t = createFromTemplate("blank", "T", "t");
  for (const s of [...t.pages[page]]) t = applyCommand(t, { op: "removeSection", page, id: s.id });
  t = applyCommand(t, { op: "addSection", page, type: "post-feed", settings });
  const files = buildTheme(t).files; return String(files.get(page === "home" ? "home.hbs" : page === "posts" ? "index.hbs" : "tag.hbs"));
};

describe("post feed and Ghost's routes", () => {
  it("on the home page it fetches the latest posts itself (Ghost's static / route has no posts)", () => {
    const html = feed("home", { limit: 4 });
    expect(html).toContain('{{#get "posts" limit="4" include="authors,tags"}}'); expect(html).toMatch(/\{\{#get[^}]*\}\}<ul[^>]*data-gb-feed>\{\{#foreach posts\}\}/); expect(html).not.toContain("{{pagination}}");
  });
  it("on the blog and tag pages it uses the page's own posts and page links", () => {
    for (const page of ["posts", "tag"] as const) { const html = feed(page); expect(html, page).not.toContain("{{#get"); expect(html, page).toContain("{{#foreach posts}}"); }
    expect(feed("posts")).toContain("{{pagination}}");
  });
});

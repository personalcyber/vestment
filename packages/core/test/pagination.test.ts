import { describe, it, expect } from "vitest";
import { createFromTemplate, applyCommand, buildTheme, renderPage } from "../src/index.ts";

const posts = (pagination: string, preview = false) => {
  let t: any = createFromTemplate("starter", "x", "x");
  const feed = t.pages.posts.find((s: any) => s.type === "post-feed");
  t = applyCommand(t, { op: "updateSection", id: feed.id, settings: { pagination } } as any);
  return { t, files: buildTheme(t, { preview }).files };
};

describe("post feed paging", () => {
  it("ships a styled pagination partial for Ghost's {{pagination}} helper", () => {
    const p = String(posts("pages").files.get("partials/pagination.hbs"));
    expect(p).toContain('class="gb-pager"'); expect(p).toContain("{{page_url next}}"); expect(p).toMatch(/Page \{\{page\}\} of \{\{pages\}\}/);
  });
  it("shows numbered pager in the editor preview, not a bare link", () => {
    const { t, files } = posts("pages", true); const html = renderPage(t, "posts", { files });
    expect(html).toContain("Page 1 of 3"); expect(html).toContain("gb-pg-next"); expect(html).not.toContain('<a href="#">Older posts</a>');
  });
  it("marks the preview's Load more so it can demonstrate itself", () => {
    const { t, files } = posts("loadmore", true); expect(renderPage(t, "posts", { files })).toContain("data-gb-demo");
    const live = posts("loadmore", false); expect(String(live.files.get("posts.hbs") ?? live.files.get("index.hbs"))).not.toContain("data-gb-demo");
  });
});

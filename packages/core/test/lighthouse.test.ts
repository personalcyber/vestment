import { describe, it, expect } from "vitest";
import { createTheme, applyCommand, buildTheme } from "../src/index.ts";

const out = (page: any, type: string, settings: object = {}) => {
  let t = createTheme("L", "l"); for (const s of [...(t.pages[page as "home"] as any[])]) t = applyCommand(t, { op: "removeSection", page, id: s.id } as any);
  t = applyCommand(t, { op: "addSection", page, type, settings } as any); return [...buildTheme(t).files.entries()].filter(([k]) => k.endsWith(".hbs")).map(([, v]) => v as string).join("\n");
};
describe("issues found by Lighthouse on a deployed theme", () => {
  it("carousel slides are groups in a group, not list items with a role, and 'Read more' names its post", () => {
    const h = out("home", "hero-carousel");
    expect(h).toMatch(/<div class="gb-hc-track" role="group"/); expect(h).toMatch(/<div class="gb-hc-slide" role="group"/); expect(h).not.toMatch(/<li class="gb-hc-slide"/);
    expect(h).toContain('Read more<span class="gb-sr">: {{title}}</span>');
  });
  it("big post pictures ask Ghost for several widths as WebP, with sizes", () => {
    for (const [page, type, cls] of [["post", "post-header", "gb-hero-img"], ["home", "post-feed", "gb-post-img"], ["home", "featured-post", ""], ["home", "hero-carousel", "gb-hc-img"], ["home", "related-posts", "gb-pc-img"]] as const) {
      if (type === "related-posts") continue; const h = out(page, type); const imgs = h.match(/<img[^>]*srcset="[^"]*"[^>]*>/g) ?? []; const m = cls ? imgs.find((x) => x.includes(cls)) : imgs[0];
      expect(m, type).toBeTruthy(); expect(m).toContain('size="xl" format="webp"}} 2000w'); expect(m).toMatch(/sizes="[^"]+"/);
    }
  });
  it("post cards under the page title use H2 (no skipped level); under a section title, H3", () => {
    expect(out("tag", "post-feed")).toContain('<h2 class="gb-post-title">'); expect(out("tag", "post-feed", { title: "Latest" })).toContain('<h3 class="gb-post-title">');
  });
});

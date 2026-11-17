import { describe, it, expect } from "vitest";
import { createTheme, applyCommand, buildTheme, renderPage } from "../src/index.ts";

const header = (settings: object, page: any = "post") => {
  let t = createTheme("H", "h"); for (const s of [...(t.pages[page as "post"] as any[])]) t = applyCommand(t, { op: "removeSection", page, id: s.id } as any);
  t = applyCommand(t, { op: "addSection", page, type: "post-header", settings } as any); const files = buildTheme(t, { preview: true }).files;
  return { html: renderPage(t, page, { files }), tpl: String(files.get(`${page}.hbs`)) };
};
describe("post header layouts", () => {
  it("every layout builds with the title, details and (except minimal) the picture", () => {
    for (const layout of ["classic", "image-top", "split", "cover", "card", "minimal"]) {
      const { html } = header({ layout }); expect(html, layout).toContain(`gb-phl-${layout}`); expect(html, layout).toContain("Welcome to the new site"); expect(html, layout).toContain("Alex Rivera");
      expect(/<img[^>]*(gb-hero-img|gb-bgm-img)/.test(html), layout).toBe(layout !== "minimal");
    }
  });
  it("order and structure: image-top puts the picture first; split is a grid; card overlaps; cover reuses the background-picture machinery", () => {
    const top = header({ layout: "image-top" }).tpl; expect(top.indexOf("gb-hero-img")).toBeLessThan(top.indexOf("gb-hero-title"));
    expect(header({ layout: "classic" }).tpl.indexOf("gb-hero-title")).toBeLessThan(header({ layout: "classic" }).tpl.indexOf("gb-hero-img"));
    expect(header({ layout: "split" }).html).toContain("gb-ph-grid"); expect(header({ layout: "card" }).html).toContain("gb-ph-cardbox");
    const c = header({ layout: "cover", overlay: 70, coverHeight: "full" }); expect(c.html).toContain("gb-bg-image gb-has-bgm"); expect(c.html).toContain("--gb-ov:0.7"); expect(c.html).toContain("gb-ph-ch-full"); expect(c.html).toContain("gb-bgm-shade"); expect(c.tpl).toContain("{{else}}gb-bg-brand");
  });
  it("picture shape and a switched-off picture are honoured; pages keep Ghost's own show-title check", () => {
    expect(header({ imageShape: "cinema" }).html).toContain("gb-phs-cinema"); expect(/<img[^>]*gb-hero-img/.test(header({ layout: "classic", showImage: false }).html)).toBe(false); expect(/<img[^>]*gb-bgm-img/.test(header({ layout: "cover", showImage: false }).html)).toBe(false);
    expect(header({ layout: "cover" }, "page").tpl).toContain("{{#if @page.show_title_and_feature_image}}");
  });
});

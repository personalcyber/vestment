import { describe, expect, it } from "vitest";
import { applyCommand, buildTheme, createFromTemplate } from "../src/index.ts";

const home = (type: string, settings: Record<string, unknown>) => {
  let t = createFromTemplate("blank", "T", "t");
  for (const s of [...t.pages.home]) t = applyCommand(t, { op: "removeSection", page: "home", id: s.id });
  t = applyCommand(t, { op: "addSection", page: "home", type, settings });
  const f = buildTheme(t).files; const text = (k: string) => String(f.get(k));
  return { html: text("home.hbs"), css: text("assets/css/screen.css"), js: text("assets/js/main.js") };
};
const IMG = "https://example.com/a.jpg";

describe("hero layouts", () => {
  it("stacked is the default and keeps the image under the text", () => {
    const { html } = home("hero", { image: IMG });
    expect(html).toMatch(/gb-hl-stacked/); expect(html.indexOf("gb-hero-copy")).toBeLessThan(html.indexOf('class="gb-hero-img"'));
  });
  it("background puts a decorative (empty alt) image and a shade behind the text", () => {
    const { html, css } = home("hero", { image: IMG, imageAlt: "x", layout: "background", overlay: "strong" });
    expect(html).toMatch(/gb-hl-background gb-ho-strong/); expect(html).toMatch(/class="gb-hero-bg"[^>]*alt=""/); expect(html).toContain("gb-hero-shade");
    expect(html.indexOf("gb-hero-bg")).toBeLessThan(html.indexOf("gb-hero-copy")); expect(css).toContain(".gb-hl-background");
  });
  it("image-left and image-right put the image beside the text and keep its alt text", () => {
    for (const layout of ["image-left", "image-right"]) {
      const { html, css } = home("hero", { image: IMG, imageAlt: "A camera", layout });
      expect(html).toContain(`gb-hl-${layout}`); expect(html).toMatch(/class="gb-hero-img"[^>]*alt="A camera"/); expect(css).toContain(`.gb-hl-${layout}`);
    }
  });
  it("without a picture every layout falls back to plain stacked text", () => {
    expect(home("hero", { layout: "background" }).html).toContain("gb-hl-stacked");
  });
});

describe("hero carousel", () => {
  it("fetches featured posts and falls back to the latest when there are none", () => {
    const { html } = home("hero-carousel", {});
    expect(html).toContain('{{#get "posts" filter="featured:true" limit="4"}}'); // Ghost renders a get block with an empty list (it does not run {{else}}) when nothing is featured, so the fallback must test the list itself.
    expect(html).toMatch(/\{\{#if posts\}\}.*\{\{else\}\}\{\{#get "posts" limit="4"\}\}/);
    expect((html.match(/fetchpriority="high"/g) ?? []).length).toBe(1);
  });
  it("can use the latest posts or one tag, with the slide count", () => {
    expect(home("hero-carousel", { source: "latest", count: 6 }).html).toContain('{{#get "posts" limit="6"}}');
    expect(home("hero-carousel", { source: "tag", tag: "news" }).html).toContain('filter="tag:news"');
  });
  it("is a labelled region with controls that need script, and the script is shipped", () => {
    const { html, js, css } = home("hero-carousel", { autoplay: true, seconds: 8 });
    expect(html).toMatch(/role="region" aria-roledescription="carousel"/); expect(html).toContain('data-gb-autoplay="8"'); expect(html).toContain('class="gb-hc-ctrl" hidden');
    expect(js).toContain("data-gb-carousel"); expect(js).toContain("prefers-reduced-motion"); expect(css).toContain("scroll-snap-type");
  });
  it("autoplay off disables the timer and the pause button", () => {
    const { html } = home("hero-carousel", { autoplay: false });
    expect(html).toContain('data-gb-autoplay="0"'); expect(html).not.toContain("data-gb-hc-pause");
  });
});

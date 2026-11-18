import { describe, it, expect } from "vitest";
import { createFromTemplate, applyCommand, buildTheme, renderPage } from "../src/index.ts";

const home = (settings: Record<string, unknown>) => {
  let t: any = createFromTemplate("starter", "x", "x");
  const hero = t.pages.home.find((s: any) => s.type === "hero");
  t = applyCommand(t, { op: "updateSection", id: hero.id, settings } as any);
  return { t, tpl: String(buildTheme(t).files.get("home.hbs")) };
};

describe("hero: publication image", () => {
  it("is off by default", () => {
    expect(home({}).tpl).not.toContain("@site.cover_image");
  });
  it("uses the Ghost cover image, and falls back to stacked when the site has none", () => {
    const { tpl } = home({ useSiteImage: true, layout: "background" });
    expect(tpl).toContain('src="{{@site.cover_image}}"');
    expect(tpl).toMatch(/gb-hl-\{\{#if @site\.cover_image\}\}background\{\{else\}\}stacked\{\{\/if\}\}/);
    expect(tpl).toMatch(/\{\{#if @site\.cover_image\}\}<div class="gb-hero-shade">/);
  });
  it("shows in the preview", () => {
    const { t } = home({ useSiteImage: true, layout: "image-right" });
    expect(renderPage(t, "home")).toContain("gb-hero-img");
  });
});

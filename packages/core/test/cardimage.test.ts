import { describe, expect, it } from "vitest";
import { applyCommand, buildTheme, createFromTemplate } from "../src/index.ts";

const build = (type: string, settings: Record<string, unknown>, design: Record<string, unknown> = {}) => {
  let t = createFromTemplate("blank", "T", "t");
  if (Object.keys(design).length) t = applyCommand(t, { op: "updateDesign", patch: design });
  for (const s of [...t.pages.home]) t = applyCommand(t, { op: "removeSection", page: "home", id: s.id });
  t = applyCommand(t, { op: "addSection", page: "home", type, settings });
  const f = buildTheme(t).files; return { html: String(f.get("home.hbs")), css: String(f.get("assets/css/screen.css")) };
};

describe("card image position", () => {
  it("defaults to the picture on top", () => {
    expect(build("post-feed", {}).html).toContain("gb-ci-top");
  });
  it("follows the design system setting", () => {
    for (const v of ["left", "right", "cover"]) expect(build("post-feed", {}, { cardImage: v }).html, v).toContain(`gb-ci-${v}`);
  });
  it("a section can override the design system, on every card list", () => {
    expect(build("post-feed", { cardImage: "cover" }, { cardImage: "left" }).html).toContain("gb-ci-cover");
    expect(build("tagged-posts", { cardImage: "right" }).html).toContain("gb-ci-right");
    let t = createFromTemplate("blank", "T", "t"); t = applyCommand(t, { op: "addSection", page: "post", type: "related-posts", settings: { cardImage: "left" } });
    expect(String(buildTheme(t).files.get("post.hbs"))).toContain("gb-ci-left");
  });
  it("link cards, products, team, members and authors take the same setting", () => {
    for (const type of ["cards", "product-grid", "team", "member-spotlight", "authors-grid"]) {
      expect(build(type, {}).html, type).toContain("gb-ci-top");
      expect(build(type, {}, { cardImage: "left" }).html, type).toContain("gb-ci-left");
      expect(build(type, { cardImage: "cover" }, { cardImage: "left" }).html, type).toContain("gb-ci-cover");
    }
  });
  it("an item without a link still gets the layout wrapper", () => {
    const { html } = build("product-grid", { items: [{ image: "", name: "Mug", price: "$1", badge: "", url: "" }] });
    expect(html).toContain('<span class="gb-pg-link">');
  });
  it("ships rules for every position, using logical properties", () => {
    const { css } = build("post-feed", {});
    for (const v of ["top", "left", "right", "cover"]) expect(css).toContain(`.gb-ci-${v} `);
    expect(css).toMatch(/@media\(max-width:560px\)\{\.gb-ci-left/);
  });
  it("rejects an unknown position", () => {
    expect(() => build("post-feed", {}, { cardImage: "diagonal" })).toThrow();
  });
});

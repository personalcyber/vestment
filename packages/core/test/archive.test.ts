import { describe, it, expect } from "vitest";
import { createTheme, createFromTemplate, Theme, applyCommand, buildTheme, renderPage } from "../src/index.ts";

const html = (page: any, type: string, settings: object) => {
  let t = createTheme("A", "a");
  for (const s of [...(t.pages[page as "tag"] as any[])]) t = applyCommand(t, { op: "removeSection", page, id: s.id } as any);
  t = applyCommand(t, { op: "addSection", page, type, settings } as any);
  return renderPage(t, page, { files: buildTheme(t, { preview: true }).files });
};
describe("tag and author details (FR-GH-05)", () => {
  it("tag header paints the tag colour and shows its picture", () => {
    const h = html("tag", "archive-header", { tagAccent: "tint", tagImage: "cover" });
    expect(h).toContain("gb-aha-tint"); expect(h).toContain("--gb-tag:#6366f1"); expect(h).toContain('class="gb-ah-cover"');
    expect(html("tag", "archive-header", { tagImage: "icon" })).toContain('class="gb-ah-icon"');
    expect(html("tag", "archive-header", { tagImage: "none" })).not.toContain('class="gb-ah-icon"');
  });
  it("author header shows cover, location, website and social links, each switchable", () => {
    const h = html("author", "archive-header", {});
    for (const x of ["gb-ah-cover", "Lisbon, Portugal", "https://example.com", "https://twitter.com/alexrivera", "facebook.com/alexrivera"]) expect(h, x).toContain(x);
    const off = html("author", "archive-header", { authorCover: false, authorLocation: false, authorWebsite: false, authorSocial: false });
    for (const x of ["gb-ah-cover", "Lisbon", "twitter.com", "facebook.com"]) expect(off, x).not.toContain(x);
  });
  it("post header: tag pill in the tag colour, optional icon; tags section: dots, pills, icons", () => {
    const p = html("post", "post-header", { tagStyle: "pill", tagIcon: true });
    expect(p).toContain("gb-tagpill"); expect(p).toContain("--gb-tag:"); expect(p).toMatch(/gb-tagpill[^]*<img/);
    expect(html("post", "post-header", { tagStyle: "eyebrow", tagIcon: true })).toContain("gb-ph-ico");
    const t = html("home", "tags", { colorStyle: "dot", showIcon: true });
    expect(t).toContain("gb-tp-dot"); expect(t).toContain("gb-tp-ico"); expect(t).toContain("--gb-tag:#6366f1");
    expect(html("home", "tags", { colorStyle: "none", showCount: false })).not.toContain("gb-tp-dot");
  });
});

describe("tags section", () => {
  const build = (settings: Record<string, unknown>) => {
    let t: any = createFromTemplate("starter", "x", "x"); t = applyCommand(t, { op: "addSection", page: "home", type: "tags", settings } as any);
    return { t, tpl: String(buildTheme(t).files.get("home.hbs")), html: renderPage(t, "home") };
  };
  it("is pills by default, and can be a card grid or a list", () => {
    expect(build({}).tpl).toContain('class="gb-tp gb-tpc-pill"');
    const g = build({ layout: "grid", columns: 4 }); expect(g.tpl).toContain("gb-tg-grid gb-tgc-4"); expect(g.tpl).toContain('include="count.posts"'); expect(g.html).toContain("gb-tg-item"); expect(g.html).toContain("gb-tg-name");
    const l = build({ layout: "list", showImage: false, showDescription: false, order: "name" }); expect(l.tpl).toContain('class="gb-tg-list"'); expect(l.tpl).not.toContain("gb-tg-img"); expect(l.tpl).toContain('order="name asc"');
  });
  it("opens saved themes that still use the old Topics names", () => {
    const base: any = createFromTemplate("starter", "x", "x"); const doc = JSON.parse(JSON.stringify(base));
    doc.pages.home.push({ id: "old1", type: "topics", settings: {} }, { id: "old2", type: "topic-spotlight", settings: {} });
    doc.pages.post = doc.pages.post.map((s: any) => (s.type === "post-sidebar" ? { ...s, settings: { ...s.settings, widgets: [{ type: "topics", title: "Topics" }] } } : s));
    const t = Theme.parse(doc); expect(t.pages.home.slice(-2).map((s: any) => s.type)).toEqual(["tags", "tag-spotlight"]);
    expect(applyCommand(base, { op: "addSection", page: "home", type: "topics" } as any).pages.home.at(-1)!.type).toBe("tags");
  });
});

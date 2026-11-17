import { describe, it, expect } from "vitest";
import { createTheme, applyCommand, buildTheme, renderPage } from "../src/index.ts";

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
  it("post header: tag pill in the tag colour, optional icon; topics: dots, pills, icons", () => {
    const p = html("post", "post-header", { tagStyle: "pill", tagIcon: true });
    expect(p).toContain("gb-tagpill"); expect(p).toContain("--gb-tag:"); expect(p).toMatch(/gb-tagpill[^]*<img/);
    expect(html("post", "post-header", { tagStyle: "eyebrow", tagIcon: true })).toContain("gb-ph-ico");
    const t = html("home", "topics", { colorStyle: "dot", showIcon: true });
    expect(t).toContain("gb-tp-dot"); expect(t).toContain("gb-tp-ico"); expect(t).toContain("--gb-tag:#6366f1");
    expect(html("home", "topics", { colorStyle: "none", showCount: false })).not.toContain("gb-tp-dot");
  });
});

import { describe, it, expect } from "vitest";
import { createFromTemplate, createTheme, applyCommand, buildTheme, renderPage } from "../src/index.ts";

const css = (t: ReturnType<typeof createTheme>) => buildTheme(t).files.get("assets/css/screen.css") as string;
const withSection = (page: "home" | "post", type: string, settings: Record<string, unknown>) =>
  applyCommand(createTheme("T", "t"), { op: "addSection", page, type, settings });

describe("paper frame and overlap (any section)", () => {
  it("adds the paper and overlap classes, with CSS for each", () => {
    const t = withSection("home", "text", { frame: "paper", overlap: "large" });
    const html = renderPage(t, "home", { assetBase: "/a/" });
    expect(html).toContain("gb-fr-paper"); expect(html).toContain("gb-ov-large");
    const c = css(t);
    expect(c).toMatch(/\.gb-fr-paper\{[^}]*box-shadow/); expect(c).toMatch(/\.gb-ov-large\{margin-block-start:-9rem/);
  });
  it("adds neither class by default", () => {
    const html = renderPage(withSection("home", "text", {}), "home", { assetBase: "/a/" });
    expect(html).not.toContain("gb-fr-paper"); expect(html).not.toContain("gb-ov-");
  });
});

describe("zigzag post feed", () => {
  it("wraps the text so it can sit opposite the picture, and alternates sides in CSS", () => {
    const t = withSection("home", "post-feed", { layout: "zigzag" });
    const f = buildTheme(t).files; const home = f.get("home.hbs") as string;
    expect(home).toContain('class="gb-grid gb-zz '); expect(home).toContain('<div class="gb-post-body">');
    expect(home).not.toContain("gb-cards-");
    expect(css(t)).toContain(".gb-zz .gb-post:nth-child(even) .gb-post-body");
  });
  it("leaves the grid and list layouts without the wrapper", () => {
    const home = buildTheme(withSection("home", "post-feed", { layout: "grid" })).files.get("home.hbs") as string;
    expect(home).not.toContain("gb-post-body");
  });
});

describe("profile author cards", () => {
  it("shows picture, name, bio and the profile links", () => {
    const home = buildTheme(withSection("home", "authors-grid", { style: "profile" })).files.get("home.hbs") as string;
    for (const s of ["gb-aup-card", "{{bio}}", "{{facebook_url}}", "{{twitter_url}}", "{{website}}"]) expect(home).toContain(s);
  });
  it("keeps the plain style unchanged", () => {
    const home = buildTheme(withSection("home", "authors-grid", {})).files.get("home.hbs") as string;
    expect(home).toContain("gb-au-link"); expect(home).not.toContain("gb-aup-card");
  });
});

describe("related posts as tiles", () => {
  it("adds a last tile linking to the tag, and keeps it when the list is capped", () => {
    const t = withSection("post", "related-posts", { style: "tiles", limit: 2 });
    const post = buildTheme(t).files.get("post.hbs") as string;
    expect(post).toContain("gb-pt-more"); expect(post).toContain("{{primary_tag.url}}"); expect(post).toContain("See all articles");
    expect(css(t)).toContain(".gb-pt-cap-2>:nth-child(n+3):not(.gb-pt-more){display:none}");
  });
});

describe("newsletter typed line", () => {
  it("keeps the full sentence for screen readers and types the endings", () => {
    const home = renderPage(withSection("home", "newsletter", { text: "Delivered right to your", typed: "inbox\nphone" }), "home", { assetBase: "/a/" });
    expect(home).toContain('data-gb-type="inbox|phone"'); expect(home).toContain("Delivered right to your inbox, phone");
  });
  it("is a plain line without endings", () => {
    const home = renderPage(withSection("home", "newsletter", { text: "Plain line" }), "home", { assetBase: "/a/" });
    expect(home).not.toContain("gb-nl-tw"); expect(home).toContain("Plain line");
  });
});

describe("Literary starter", () => {
  it("builds with the custom Membership and Authors pages and a transparent overlay header", () => {
    const t = createFromTemplate("dandelion", "D", "d");
    expect(Object.keys(t.pages)).toEqual(expect.arrayContaining(["custom-membership", "custom-authors"]));
    const f = buildTheme(t).files;
    expect(f.has("custom-membership.hbs")).toBe(true);
    const home = renderPage(t, "home", { assetBase: "/a/" });
    expect(home).toContain("gb-zz"); expect(home).toContain("gb-hov");
  });
});

describe("hero visual decorations", () => {
  it("draws the app window beside the text when the hero has no picture", () => {
    const t = withSection("home", "hero", { visual: "window" });
    const html = renderPage(t, "home", { assetBase: "/a/" });
    expect(html).toContain("gb-hl-visual"); expect(html).toContain("gb-hv-win");
    expect(css(t)).toContain(".gb-hv-chart i:nth-child(8)");
  });
  it("draws the window only when there is no picture, and orbs behind any layout", () => {
    const withImg = renderPage(withSection("home", "hero", { visual: "window", image: "https://x.test/a.png" }), "home", { assetBase: "/a/" });
    expect(withImg).not.toContain("gb-hv-win");
    const orbs = renderPage(withSection("home", "hero", { visual: "orbs" }), "home", { assetBase: "/a/" });
    expect(orbs).toContain("gb-hv-orb"); expect(orbs).toContain("gb-hv-has");
  });
});

describe("pricing hierarchy", () => {
  const plans = [{ name: "A", price: "$0", period: "", features: ["x"], buttonLabel: "Go A", tierSlug: "", url: "", badge: "" }, { name: "B", price: "$9", period: "", features: ["x"], buttonLabel: "Go B", tierSlug: "", url: "", badge: "Popular" }];
  it("outlines the buttons of the plans that are not highlighted", () => {
    const html = renderPage(withSection("home", "pricing", { plans }), "home", { assetBase: "/a/" });
    expect(html).toMatch(/gb-btn gb-btn-ghost[^>]*>Go A/); expect(html).toMatch(/class="gb-btn[^"]*"[^>]*>Go B/); expect(html).not.toMatch(/gb-btn-ghost[^>]*>Go B/);
  });
  it("keeps every button filled when no plan is highlighted", () => {
    const html = renderPage(withSection("home", "pricing", { plans: plans.map((p) => ({ ...p, badge: "" })) }), "home", { assetBase: "/a/" });
    expect(html).not.toContain("gb-btn-ghost");
  });
});

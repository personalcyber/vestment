import { describe, it, expect } from "vitest";
import { createTheme, applyCommand, buildTheme } from "../src/index.ts";

describe("footer options", () => {
  const build = (fs: object) => { let t = createTheme("F", "f"); t = applyCommand(t, { op: "updateSection", id: t.footer.id, settings: fs }); return buildTheme(t).files; };
  const all = (f: Map<string, string | Uint8Array>) => [...f.values()].filter((v) => typeof v === "string").join("\n");
  it("brand layout has about block, menu columns, social links, back to top", () => {
    const f = build({ layout: "brand", twitter: "https://x.com/a", rss: true, backToTop: true, bg: "dark", spacing: "roomy" });
    const h = all(f);
    expect(h).toContain("gb-fl-brand"); expect(h).toContain("gb-fbg-dark"); expect(h).toContain("gb-fsp-roomy");
    expect(h).toContain("gb-fabout"); expect(h).toContain("https://x.com/a"); expect(h).toContain("gb-ftop"); expect(h).toContain(`class="gb-ftop" href="#top"`); expect(h).not.toContain(`class="gb-ftop" href="#"`); // "#" alone is reported as a link to nowhere
    expect(h).toContain("{{navigation}}");
  });
  it("every option builds", () => {
    for (const layout of ["simple", "centered", "columns", "newsletter", "brand", "minimal"]) for (const bg of ["page", "surface", "brand", "dark"]) expect(build({ layout, bg, menuStyle: "stacked", contentWidth: "full", border: "none" }).size).toBeGreaterThan(0);
  });
});

describe("footer social links and formatting", () => {
  const build = (fs: object) => { let t = createTheme("F", "f"); t = applyCommand(t, { op: "updateSection", id: t.footer.id, settings: fs }); return [...buildTheme(t).files.values()].filter((v) => typeof v === "string").join("\n"); };
  it("icons-only links keep an accessible name; both shows icon and name", () => {
    const a = build({ twitter: "https://x.com/a", github: "https://github.com/a", email: "hi@example.com", socialStyle: "icons", socialShape: "circle", socialSize: "large" });
    expect(a).toContain('<span class="gb-sr">X</span>'); expect(a).toContain("<svg"); expect(a).toContain("mailto:hi@example.com"); expect(a).toContain("gb-fsh-circle"); expect(a).toContain("gb-fsz-large");
    const b = build({ website: "https://example.com", socialStyle: "both" });
    expect(b).toMatch(/gb-fsl"[^>]*><svg[^]*?<\/svg>Website/);
    expect(build({ twitter: "https://x.com/a" })).not.toMatch(/gb-fsl"[^>]*><svg/);
  });
  it("rejects javascript: links and builds with every formatting option", () => {
    expect(build({ twitter: "javascript:alert(1)", socialStyle: "icons" })).not.toContain("href=\"javascript:");
    for (const textAlign of ["auto", "start", "center", "end"]) for (const linkStyle of ["plain", "underline", "hover"]) expect(build({ textAlign, linkStyle, fontSize: "large", columnRatio: "equal", baseDivider: false, layout: "brand", socialTitle: "Follow us", twitter: "https://x.com/a" })).toContain("Follow us");
  });
});

describe("footer backgrounds", () => {
  const build = (fs: object) => { let t = createTheme("F", "f"); t = applyCommand(t, { op: "updateSection", id: t.footer.id, settings: fs }); return [...buildTheme(t).files.values()].filter((v) => typeof v === "string").join("\n"); };
  const foot = (h: string) => /<footer[^>]*>/.exec(h)![0];
  it("custom colour picks readable text; gradients and pictures reuse the section machinery", () => {
    expect(foot(build({ bg: "color", bgColor: "#ffffff" }))).toContain("--gb-on-brand:#000000");
    expect(foot(build({ bg: "color", bgColor: "#102030" }))).toContain("--gb-on-brand:#ffffff");
    expect(foot(build({ bg: "gradient-custom", bgFrom: "#112233", bgTo: "#445566" }))).toContain("--gb-g1:#112233");
    expect(foot(build({ bg: "gradient" }))).toContain("gb-bg-gradient");
    const img = build({ bg: "image", bgImage: "https://example.com/p.jpg" });
    expect(foot(img)).toContain("gb-has-bgm"); expect(img).toContain('class="gb-bgm"');
    expect(build({ bg: "image" })).not.toContain('class="gb-bgm"'); // no picture chosen: plain footer
    expect(build({ bg: "video", bgVideo: "https://example.com/v.mp4", bgPoster: "https://example.com/p.jpg", layout: "brand" })).toContain("<video");
  });
});

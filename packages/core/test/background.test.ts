import { describe, expect, it } from "vitest";
import { applyCommand, buildTheme, createFromTemplate } from "../src/index.ts";

const home = (settings: Record<string, unknown>) => {
  let t = createFromTemplate("blank", "T", "t");
  for (const s of [...t.pages.home]) t = applyCommand(t, { op: "removeSection", page: "home", id: s.id });
  t = applyCommand(t, { op: "addSection", page: "home", type: "features", settings });
  const f = buildTheme(t).files; const html = String(f.get("home.hbs"));
  return { html, section: html.match(/<section[^>]*>/)![0], css: String(f.get("assets/css/screen.css")), js: String(f.get("assets/js/main.js")) };
};
const IMG = "https://example.com/bg.jpg", VID = "https://example.com/loop.mp4";

describe("section backgrounds: custom gradient", () => {
  it("uses your two colours and angle", () => {
    const { section, css } = home({ background: "gradient-custom", bgFrom: "#112233", bgTo: "#445566", bgAngle: 45 });
    expect(section).toContain("gb-bg-gradient-custom"); expect(section).toContain("--gb-g1:#112233"); expect(section).toContain("--gb-g2:#445566"); expect(section).toContain("--gb-gdeg:45deg");
    expect(css).toContain(".gb-bg-gradient-custom{background:linear-gradient(");
  });
  it("picks white text on a dark gradient and black on a light one", () => {
    expect(home({ background: "gradient-custom", bgFrom: "#101030", bgTo: "#202060" }).section).toContain("--gb-on-brand:#ffffff");
    expect(home({ background: "gradient-custom", bgFrom: "#e0f2fe", bgTo: "#fef9c3" }).section).toContain("--gb-on-brand:#000000");
  });
  it("rejects a bad colour", () => {
    expect(() => home({ background: "gradient-custom", bgFrom: "red" })).toThrow();
  });
});

describe("section backgrounds: image and video", () => {
  it("an image sits behind the content, darkened by the overlay, with empty alt text", () => {
    const { html, section } = home({ background: "image", bgImage: IMG, bgOverlay: 60, bgPosition: "top" });
    expect(section).toContain("gb-bg-image gb-has-bgm"); expect(section).toContain("--gb-ov:0.6"); expect(section).toContain("--gb-op:center top");
    expect(html).toMatch(/<div class="gb-bgm" aria-hidden="true"><img class="gb-bgm-img" src="https:\/\/example.com\/bg.jpg" alt=""/);
    expect(html.indexOf("gb-bgm")).toBeLessThan(html.indexOf("gb-inner"));
  });
  it("a video is muted, looped and inline, with the poster as the fallback picture", () => {
    const { html } = home({ background: "video", bgVideo: VID, bgPoster: IMG });
    expect(html).toMatch(/<video class="gb-bgm-vid" src="https:\/\/example.com\/loop.mp4" autoplay muted loop playsinline/); expect(html).toContain('class="gb-bgm-img"');
  });
  it("the script keeps background video still for reduced motion and pauses it off screen", () => {
    const { js } = home({ background: "video", bgVideo: VID });
    expect(js).toContain(".gb-bgm-vid"); expect(js).toContain("prefers-reduced-motion"); expect(js).toContain("IntersectionObserver");
  });
  it("without a picture or video the section falls back to a plain background", () => {
    expect(home({ background: "image" }).section).toContain("gb-bg-none"); expect(home({ background: "video" }).section).toContain("gb-bg-none");
  });
  it("only accepts a direct link to a video file", () => {
    for (const bad of ["javascript:alert(1)", "https://example.com/page.html", "https://x.com/a.mp4\"onload=\""]) expect(() => home({ background: "video", bgVideo: bad }), bad).toThrow();
    expect(() => home({ background: "video", bgVideo: "/content/media/loop.webm?v=2" })).not.toThrow();
  });
});

describe("picture and video backgrounds stay readable", () => {
  it("the default overlay keeps white text at AA even on the brightest possible picture", async () => {
    const { Common } = await import("../src/sections/types.ts"); const ov = (Common.parse({}) as any).bgOverlay as number;
    const lum = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const bg = Math.round(255 * (1 - ov / 100)); const text = Math.round(255 * 0.9 + bg * 0.1); // the slightly dimmer secondary text
    expect((1 + 0.05) / (lum(bg) + 0.05)).toBeGreaterThanOrEqual(4.5); expect((lum(text) + 0.05) / (lum(bg) + 0.05)).toBeGreaterThanOrEqual(4.5);
  });
});

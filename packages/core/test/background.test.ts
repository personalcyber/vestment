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

describe("section backgrounds: Ken Burns effect", () => {
  const photos = (n: number) => Array.from({ length: n }, (_, i) => ({ image: `https://example.com/p${i}.jpg` }));
  it("stacks the photos behind the content under the same overlay, first one eager and the rest lazy", () => {
    const { html, section } = home({ background: "kenburns", bgImages: photos(3), bgOverlay: 50, bgKbDuration: 10 });
    expect(section).toContain("gb-bg-image gb-has-bgm"); expect(section).toContain("--gb-ov:0.5");
    expect(html).toContain('class="gb-bgm gb-kb gb-kb-n3 gb-kb-f-smooth"'); expect(html).toContain("--gb-kbt:30s");
    expect(html.match(/class="gb-kb-l"/g)).toHaveLength(3); expect(html.match(/alt=""/g)!.length).toBeGreaterThanOrEqual(3);
    expect(html.match(/<img class="gb-bgm-img"[^>]*loading="lazy"/g)).toHaveLength(2); expect(html).toContain("--kd:-30s"); expect(html).toContain("--kd:-20s");
    expect(html).toContain("gb-bgm-shade"); expect(html.indexOf("gb-bgm")).toBeLessThan(html.indexOf("gb-inner"));
  });
  it("ships keyframes for every photo count, animates only transform and opacity, and holds still for reduced motion", () => {
    const { css, js } = home({ background: "kenburns", bgImages: photos(2) });
    for (let n = 2; n <= 8; n++) for (const f of ["quick", "smooth", "slow"]) expect(css).toContain(`@keyframes gb-kbo-${n}-${f}`);
    const kb = css.match(/@keyframes gb-kb[^{]+\{.*?\}\}/g)!.join(""); expect(kb).toMatch(/opacity/); expect(kb).toMatch(/transform/); expect(kb).not.toMatch(/(width|height|top|inset|margin|filter)\s*:/);
    expect(css).toMatch(/@media\(prefers-reduced-motion:reduce\)\{\.gb-kb-l,\.gb-kb-l \.gb-bgm-img\{animation:none!important/); expect(css).toContain(".gb-kb-l:first-child");
    expect(js).toContain(".gb-kb"); expect(js).toContain("IntersectionObserver");
  });
  it("one photo just pans and zooms, and a section with no photos falls back to plain", () => {
    expect(home({ background: "kenburns", bgImages: photos(1) }).html).toContain("gb-kb-n1");
    expect(home({ background: "kenburns" }).section).toContain("gb-bg-none"); expect(home({ background: "kenburns", bgImages: [{ image: "" }] }).section).toContain("gb-bg-none");
  });
  it("accepts at most 8 photos and a sensible duration", () => {
    expect(() => home({ background: "kenburns", bgImages: photos(9) })).toThrow(); expect(() => home({ background: "kenburns", bgImages: photos(8) })).not.toThrow();
    expect(() => home({ background: "kenburns", bgImages: photos(2), bgKbDuration: 2 })).toThrow();
  });
  it("mixes motion per photo by default and honours a chosen one", () => {
    const mixed = home({ background: "kenburns", bgImages: photos(4) }).html, zi = home({ background: "kenburns", bgImages: photos(4), bgKbMotion: "zoom-in" }).html;
    expect(new Set(mixed.match(/--s0:[\d.]+;--s1:[\d.]+;--x0:[-\d.]+/g)).size).toBeGreaterThan(1); expect(new Set(zi.match(/--s0:[\d.]+;--s1:[\d.]+;--x0:[-\d.]+/g)).size).toBe(1);
  });
});

import { describe, it, expect } from "vitest";
import { createTheme, applyCommand, buildTheme, renderPage } from "../src/index.ts";

const out = (type: string, settings: object = {}) => {
  let t = createTheme("M", "m"); for (const s of [...(t.pages.home as any[])]) t = applyCommand(t, { op: "removeSection", page: "home", id: s.id } as any);
  t = applyCommand(t, { op: "addSection", page: "home", type, settings } as any); const files = buildTheme(t, { preview: true }).files;
  return { html: renderPage(t, "home", { files }), css: String(files.get("assets/css/screen.css") ?? ""), js: [...files].filter(([n]) => n.endsWith(".js")).map(([, v]) => String(v)).join("\n") };
};
describe("home page sections with a point of view", () => {
  it("scrolling band: two copies for a seamless loop (one hidden from screen readers), still when motion is reduced", () => {
    const h = out("hero-marquee", { band: "One\nTwo", bandStyle: "plain", speed: "fast", reverse: true });
    expect((h.html.match(/<ul class="gb-hmq-group"/g) ?? []).length).toBe(2); expect(h.html).toContain('aria-hidden="true"><li>One'); expect(h.html).toContain("gb-hmqv-fast"); expect(h.html).toContain("gb-hmq-rev"); expect(h.css).toContain("prefers-reduced-motion"); expect(out("hero-marquee", { band: "" }).html).not.toContain("gb-hmq-band");
  });
  it("spotlight follows the pointer through a data hook; glow and grid are options", () => {
    const h = out("hero-spotlight", { glow: "warm", grid: false }); expect(h.html).toContain("data-gb-spot"); expect(h.html).toContain("gb-hspg-warm"); expect(h.html).not.toContain("gb-hsp-grid"); expect(h.js).toContain("data-gb-spot"); expect(h.js).toContain("prefers-reduced-motion");
  });
  it("stack, statement, story", () => {
    expect((out("hero-stack").html.match(/gb-hst-card/g) ?? []).length).toBe(3);
    const st = out("statement", { text: "Be *bold* and <b>safe</b>", highlight: "underline" }).html; expect(st).toContain('<mark class="gb-stm-mark">bold</mark>'); expect(st).toContain("&lt;b&gt;"); expect(st).toContain("gb-stmh-underline");
    const sy = out("sticky-story").html; expect(sy).toContain("gb-sst-side"); expect(sy).toContain(">01<"); expect(sy).toContain(">03<");
  });
  it("count-up shows the final number without scripting and animates through a hook", () => {
    const c = out("count-up", { items: [{ value: 12400, decimals: 0, prefix: "$", suffix: "k", label: "Raised" }, { value: 4.5, decimals: 1, prefix: "", suffix: "", label: "Stars" }] });
    expect(c.html).toContain('data-gb-countup="12400" data-dec="0">12,400<'); expect(c.html).toContain(">4.5<"); expect(c.html).toContain("$"); expect(c.js).toContain("data-gb-countup");
  });
  it("polaroid wall, shelf and numbered posts", () => {
    const p = out("polaroid-wall", { items: [{ image: "https://x.test/a.jpg", caption: "Summer" }], tape: false }).html; expect(p).toContain("Summer"); expect(p).not.toContain("gb-pol-tape");
    expect(out("polaroid-wall").html).toContain("Add a few photos");
    const sh = out("magazine-shelf", { limit: 4, showDate: false }).html; expect(sh).toContain("gb-shf-cover"); expect(sh).not.toContain("gb-shf-date");
    const n = out("numbered-posts", { showImage: false, showTag: false }).html; expect(n).toContain("gb-npo-link"); expect(n).not.toContain("gb-npo-img"); expect(n).not.toContain("gb-npo-tag");
  });
});

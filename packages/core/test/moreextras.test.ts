import { describe, it, expect } from "vitest";
import { createTheme, applyCommand, buildTheme, renderPage } from "../src/index.ts";

const out = (type: string, settings: object = {}, preview = true) => {
  let t = createTheme("M", "m"); for (const s of [...(t.pages.home as any[])]) t = applyCommand(t, { op: "removeSection", page: "home", id: s.id } as any);
  t = applyCommand(t, { op: "addSection", page: "home", type, settings } as any); const files = buildTheme(t, { preview }).files;
  return { html: renderPage(t, "home", { files }), tpl: String(files.get("home.hbs") ?? ""), css: String(files.get("assets/css/screen.css") ?? "") };
};
describe("more sections", () => {
  it("pricing switch: both prices in the page, radios before the plans so CSS alone switches them, starting choice honoured", () => {
    const h = out("pricing-toggle", { startYearly: true }).html; expect(h).toContain("gb-bp-m"); expect(h).toContain("gb-bp-y"); expect(h).toMatch(/gb-bt-ry"[^>]*checked/); expect(h).not.toMatch(/gb-bt-rm"[^>]*checked/); expect(h.indexOf("gb-bt-ry")).toBeLessThan(h.indexOf("gb-bp-grid")); expect(h).toContain("Save 20%");
    expect(out("pricing-toggle", { saveNote: "" }).html).not.toContain("gb-bt-save\"");
  });
  it("sticky bar: hidden until scrolled on the live site, plain and visible in the editor preview; close is optional", () => {
    const live = out("sticky-cta", { showAfter: 700 }, false).tpl; expect(live).toMatch(/data-gb-sticky="[a-z0-9]+" data-after="700" hidden/); expect(live).toContain("data-gb-sticky-close");
    const prev = out("sticky-cta", { dismiss: false }).html; expect(prev).toContain("gb-sc-static"); expect(prev).not.toMatch(/data-gb-sticky="[a-z0-9]+" data-after="\d+" hidden/); expect(prev).not.toContain("data-gb-sticky-close");
  });
  it("code tabs: the tabs script's markup, escaped code, a copy button per panel", () => {
    const h = out("code-tabs", { items: [{ label: "A", file: "a.js", code: "if (a < b) {}" }, { label: "B", file: "", code: "x" }] }).html; expect(h).toContain("data-gb-tabs"); expect(h).toContain("if (a &lt; b) &#123;&#125;"); expect(h).not.toContain("if (a < b)"); expect((h.match(/data-gb-copycode/g) ?? []).length).toBe(2); expect(h).toContain("a.js"); expect(h).toContain("data-gb-later");
  });
  it("api endpoints, locations and KPI cards", () => {
    expect(out("api-endpoints", {}).html).toContain("gb-epm-delete");
    const l = out("locations", {}).html; expect(l).toContain("https://www.google.com/maps/search/?api=1&query=12%20Main%20Street%2C%20Springfield"); expect(l).toContain('href="tel:+15550100"'); expect(l).toContain("Mon–Fri 9:00–17:00");
    const k = out("kpi-cards", { goodIs: "down" }).html; expect(k).toMatch(/gb-kp2-bad[^>]*>[^]*12%/); expect(k).toMatch(/gb-kp2-good[^>]*>[^]*0\.1 pts/); expect(k).toContain('<span class="gb-sr">up </span>');
  });
  it("logo ticker repeats once (the copy hidden from assistive tech and tabbing); masonry can switch the lightbox off", () => {
    const t = out("logo-ticker", { speed: "fast", items: [{ name: "A", image: "", url: "https://a.example" }, { name: "B", image: "", url: "" }, { name: "C", image: "", url: "" }] }).html; expect((t.match(/class="gb-lt-list"/g) ?? []).length).toBe(2); expect(t).toMatch(/aria-hidden="true"><li><a href="https:\/\/a.example"[^>]*tabindex="-1"/); expect(t).toContain("gb-lts-fast");
    const m = out("photo-masonry", { lightbox: false, items: [{ image: "https://x.test/a.jpg", alt: "A", caption: "Cap" }] }).html; expect(m).not.toContain("data-gb-lightbox"); expect(m).toContain("gb-msc-3");
    const ml = out("photo-masonry", { captions: true, items: [{ image: "https://x.test/a.jpg", alt: "A", caption: "Cap" }] }).html; expect(ml).toContain("data-gb-lightbox"); expect(ml).toContain("data-gb-lb"); expect(ml).toContain("Cap");
    expect(out("timeline-horizontal", {}).html).toContain("gb-th-item");
  });
});

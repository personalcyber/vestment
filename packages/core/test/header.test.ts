import { describe, expect, it } from "vitest";
import { applyCommand, buildTheme, createTheme } from "../src/index.ts";

const build = (settings: Record<string, unknown>) => {
  let t = createTheme("T", "t"); t = applyCommand(t, { op: "updateSection", id: t.header.id, settings });
  const f = buildTheme(t).files; const html = String(f.get("default.hbs"));
  return { html, header: html.match(/<header[^>]*>/)![0], css: String(f.get("assets/css/screen.css")), js: String(f.get("assets/js/main.js")) };
};

describe("header options", () => {
  it("defaults keep the familiar bar", () => {
    const { header, html } = build({});
    for (const c of ["gb-hbg-solid", "gb-hbd-line", "gb-hsh-bar", "gb-hw-contained", "gb-hma-end", "gb-hms-plain", "gb-hmz-normal", "gb-hsb-filled", "gb-sticky"]) expect(header, c).toContain(c);
    expect(html).not.toContain("gb-announce"); expect(html).not.toContain("gb-signin"); expect(html).not.toContain("gb-brand-tag");
  });
  it("each option adds its own class", () => {
    const { header } = build({ bg: "glass", border: "shadow", shape: "floating", contentWidth: "full", lightText: true, menuAlign: "center", menuStyle: "pill", menuSize: "large", menuUppercase: true, subscribeStyle: "link", tagline: true });
    for (const c of ["gb-hbg-glass", "gb-hbd-shadow", "gb-hsh-floating", "gb-hw-full", "gb-hlt", "gb-hma-center", "gb-hms-pill", "gb-hmz-large", "gb-hmu", "gb-hsb-link", "gb-htag"]) expect(header, c).toContain(c);
  });
  it("overlay takes the header out of the flow and ignores sticky", () => {
    const { header } = build({ overlay: true, sticky: true }); expect(header).toContain("gb-hov"); expect(header).not.toContain("gb-sticky");
  });
  it("outline subscribe uses the ghost button", () => {
    expect(build({ showSubscribe: true, subscribeStyle: "outline" }).html).toMatch(/class="gb-btn gb-btn-ghost[^"]*"[^>]*data-portal="signup"/);
  });
  it("sign in / account link follows the member state", () => {
    const { html } = build({ showSignIn: true }); expect(html).toContain('{{#if @member}}<a class="gb-signin" href="#/portal/account"'); expect(html).toContain('data-portal="signin"');
  });
  it("tagline shows the site description", () => {
    expect(build({ tagline: true }).html).toContain("{{#if @site.description}}<span class=\"gb-brand-tag\">{{@site.description}}</span>{{/if}}");
  });
  it("an announcement bar sits above the header, links safely, and closes when allowed", () => {
    const { html, js } = build({ announcement: "Quiz <night> & more", announcementUrl: "/events/", announcementTone: "dark" });
    expect(html.indexOf("gb-announce")).toBeLessThan(html.indexOf("<header")); expect(html).toContain("gb-an-dark"); expect(html).toContain("Quiz &lt;night&gt; &amp; more"); expect(html).toContain('href="/events/"');
    expect(html).toContain("data-gb-ann-close"); expect(js).toContain("data-gb-announce"); expect(js).toContain("localStorage");
    expect(build({ announcement: "Hi", announcementDismiss: false }).html).not.toContain("data-gb-ann-close");
    expect(build({ announcement: "Hi", announcementUrl: "javascript:alert(1)" }).html).not.toContain("javascript:");
  });
  it("with an overlay header the announcement travels inside it", () => {
    const { html } = build({ overlay: true, announcement: "Hi" }); expect(html.indexOf("<header")).toBeLessThan(html.indexOf("gb-announce"));
  });
  it("rejects unknown values", () => {
    expect(() => build({ bg: "rainbow" })).toThrow(); expect(() => build({ announcement: "x".repeat(201) })).toThrow();
  });
});

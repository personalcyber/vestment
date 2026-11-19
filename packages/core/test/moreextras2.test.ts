import { describe, it, expect } from "vitest";
import { createTheme, applyCommand, buildTheme, renderPage } from "../src/index.ts";

const out = (type: string, settings: object = {}, preview = true) => {
  let t = createTheme("M", "m"); for (const s of [...(t.pages.home as any[])]) t = applyCommand(t, { op: "removeSection", page: "home", id: s.id } as any);
  t = applyCommand(t, { op: "addSection", page: "home", type, settings } as any); const files = buildTheme(t, { preview }).files;
  return { html: renderPage(t, "home", { files }), tpl: String(files.get("home.hbs") ?? "") };
};
describe("batch four sections", () => {
  it("hero with social proof: avatars (or initials), stars and text, switchable", () => {
    const h = out("hero-proof", {}).html; expect(h).toContain("gb-hpr-av"); expect(h).toContain('aria-label="4.9 / 5"'); expect(h).toContain("Joined by 12,000"); expect(h).toContain('data-portal="signup"');
    const n = out("hero-proof", { rating: 0, avatars: [], proofText: "" }).html; expect(n).not.toContain("gb-hpr-proof");
  });
  it("hero with a form uses Ghost's own members form, with a picture only in the split layout", () => {
    const c = out("hero-form", {}).html; expect(c).toContain('data-portal="signup"'); expect(c).not.toContain("data-members-form"); expect(c).not.toContain("gb-hf-img");
    const sp = out("hero-form", { layout: "split", note: "" }).html; expect(sp).toContain("gb-hf-img"); expect(sp).not.toContain("gb-hf-note");
  });
  it("promo code copies the code; leaderboard ranks by score with medals", () => {
    const p = out("promo-code", { code: "SAVE5", buttonLabel: "Shop", buttonUrl: "/shop/", expiry: "Ends soon" }).html; expect(p).toContain('data-gb-copy="SAVE5"'); expect(p).toContain("SAVE5</code>"); expect(p).toContain("Ends soon"); expect(p).toContain("Shop");
    const l = out("leaderboard", { items: [{ name: "Low", score: 5, note: "", avatar: "" }, { name: "High", score: 9000, note: "", avatar: "" }, { name: "Mid", score: 50, note: "", avatar: "" }] }).html; expect(l.indexOf("High")).toBeLessThan(l.indexOf("Mid")); expect(l.indexOf("Mid")).toBeLessThan(l.indexOf("Low")); expect(l).toContain("gb-lbd-1"); expect(l).toContain("9,000");
    expect(out("leaderboard", { showMedals: false }).html).not.toContain("gb-lbd-top");
  });
  it("add to calendar builds Google, Outlook and .ics links for the event, floating times", () => {
    const h = out("add-to-calendar", { title: "Quiz, night", date: "2027-03-12", startTime: "19:00", endTime: "21:30", place: "Hall" }).html;
    expect(h).toContain("dates=20270312T190000%2F20270312T213000"); expect(h).toContain("calendar.google.com/calendar/render"); expect(h).toContain("outlook.live.com"); expect(h).toContain("startdt=2027-03-12T19%3A00%3A00");
    const ics = decodeURIComponent(/href="data:text\/calendar;charset=utf-8,([^"]+)"/.exec(h)![1]); expect(ics).toContain("DTSTART:20270312T190000"); expect(ics).toContain("DTEND:20270312T213000"); expect(ics).toContain("SUMMARY:Quiz  night"); expect(ics).toMatch(/^BEGIN:VCALENDAR/); expect(h).toContain('download="event.ics"');
  });
  it("image carousel, spec table, feature strip and FAQ with contact column", () => {
    const c = out("image-carousel", { items: [{ image: "https://x.test/a.jpg", alt: "A", caption: "Cap" }, { image: "https://x.test/b.jpg", alt: "B", caption: "" }], ratio: "square" }).html; expect(c).toContain("data-gb-strip"); expect(c).toContain("data-gb-track"); expect((c.match(/gb-icr-slide/g) ?? []).length).toBe(2); expect(c).toContain("Cap"); expect(c).toContain("gb-icrr-square");
    const sp = out("spec-table", { groups: [{ name: "G", rows: "A | 1\nB | two | parts" }] }).html; expect(sp).toContain("<dt>A</dt><dd>1</dd>"); expect(sp).toContain("<dd>two | parts</dd>");
    const f = out("feature-strip", { style: "boxed" }).html; expect(f).toContain("gb-fss-boxed"); expect(f).toContain("<svg");
    const q = out("faq-split", { openFirst: true }).html; expect(q).toContain("gb-fqs"); expect(q).toMatch(/<details class="gb-faq-item" open>/); expect(q).toContain("Contact us"); expect(q).toContain("application/ld+json");
  });
});

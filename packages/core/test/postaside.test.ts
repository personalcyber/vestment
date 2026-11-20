import { describe, it, expect } from "vitest";
import { createFromTemplate, applyCommand, buildTheme, renderPage } from "../src/index.ts";

const build = (type: string, settings: Record<string, unknown> = {}) => {
  let t: any = createFromTemplate("blank", "T", "t");
  t = applyCommand(t, { op: "addSection", page: "home", type, settings } as any);
  const files = buildTheme(t, { preview: true }).files;
  return { tpl: String(files.get("home.hbs")), css: String(files.get("assets/css/screen.css")), html: renderPage(t, "home", { files }) };
};
const TYPES = ["feed-events-aside", "feed-picks-aside", "feed-join-aside", "feed-noticeboard-aside", "feed-tabs-aside"];

describe("posts + sidebar sections", () => {
  it.each(TYPES)("%s puts the post list first and the sidebar in an aside, with a side option", (type) => {
    const { tpl, css } = build(type); expect(tpl).toContain("{{#get \"posts\""); expect(tpl.indexOf("-main")).toBeLessThan(tpl.indexOf("<aside")); expect(tpl).toContain('aria-label="Sidebar"');
    expect(tpl).toContain("-end"); expect(tpl).toContain("-sticky"); expect(css).toMatch(/-start\{grid-template-columns:minmax\(15rem/);
    const flipped = build(type, { sidebarSide: "start", sticky: false }).tpl; expect(flipped).toContain("-start"); expect(flipped).not.toContain("-sticky");
  });
  it("events show date tiles, the weekday and place, and link only when given an address", () => {
    const { tpl } = build("feed-events-aside", { events: [{ date: "2026-12-05", time: "10:00", title: "Market", place: "Square", url: "/market/" }, { date: "2026-12-12", title: "Mic", url: "" }] });
    expect(tpl).toContain('datetime="2026-12-05"'); expect(tpl).toContain("Saturday · 10:00"); expect(tpl).toContain('<p class="gb-pe-evp">Square</p>'); expect(tpl).not.toContain("gb-pe-evp\">Mic"); expect(tpl).toContain('href="/market/">Market</a>'); expect(tpl).not.toContain(">Mic</a>");
  });
  it("the events list counts down to the next event and has an empty state the page script can reveal", () => {
    const { tpl, css } = build("feed-events-aside", {}) as any;
    expect(tpl).toContain("data-gb-rel"); expect(tpl).toContain('data-t-tomorrow="Tomorrow"'); expect(tpl).toContain('class="gb-ev-empty gb-pe-none" hidden>No upcoming events');
    expect(css).toContain(".gb-pe-none.gb-ev-empty");
  });
  it("a badly formatted event date is refused, and the subscribe card can be switched off", () => {
    let t: any = createFromTemplate("blank", "T", "t");
    expect(() => applyCommand(t, { op: "addSection", page: "home", type: "feed-events-aside", settings: { events: [{ date: "5 Dec", title: "x" }] } } as any)).toThrow();
    expect(build("feed-events-aside", { ctaLabel: "" }).tpl).not.toContain("gb-pe-cta");
  });
  it("recommendations are numbered and the first is the pick of the week", () => {
    const { tpl, css } = build("feed-picks-aside"); expect(tpl).toContain('class="gb-pk-n" aria-hidden="true">1<'); expect(tpl).toContain(">3<"); expect(css).toContain(".gb-pk-card .gb-pk-pki:first-child");
    expect(tpl).toContain("{{#if @first}}"); // the lead story and the headline list come from the same posts
  });
  it("the join card turns portal links into sign-up buttons and lists the perks", () => {
    const { tpl } = build("feed-join-aside", { perks: "One\nTwo" }); expect(tpl).toContain('data-portal="signup"'); expect((tpl.match(/gb-pj-perks"><li>/g) ?? []).length).toBe(1); expect((tpl.match(/<li>(One|Two)<\/li>/g) ?? []).length).toBe(2);
    expect(build("feed-join-aside", { ctaUrl: "/donate/" }).tpl).not.toContain('data-portal="signup"'); expect(tpl).toContain("{{@number}}");
  });
  it("notice board notes carry their kind and escape what is typed", () => {
    const { tpl } = build("feed-noticeboard-aside", { notes: [{ kind: "event", label: "Event", when: "Sat", title: "<b>x</b>", text: "", linkLabel: "Go", url: "javascript:alert(1)" }] });
    expect(tpl).toContain("gb-fnb-k-event"); expect(tpl).toContain("&lt;b&gt;x&lt;/b&gt;"); expect(tpl).not.toContain("javascript:");
  });
  it("tabs are radio buttons wired to their labels with no script, and an empty tab name drops the tab", () => {
    const { tpl } = build("feed-tabs-aside"); const names = [...tpl.matchAll(/type="radio" name="([^"]+)" id="([^"]+)"/g)];
    expect(names.length).toBe(3); expect(new Set(names.map((m) => m[1])).size).toBe(1); for (const m of names) expect(tpl).toContain(`for="${m[2]}"`); expect(tpl).toContain("checked");
    const two = build("feed-tabs-aside", { tabPicks: "" }).tpl; expect((two.match(/type="radio"/g) ?? []).length).toBe(2);
  });
  it("two tab sections on one page keep separate radio groups", () => {
    let t: any = createFromTemplate("blank", "T", "t"); for (let i = 0; i < 2; i++) t = applyCommand(t, { op: "addSection", page: "home", type: "feed-tabs-aside", settings: {} } as any);
    const tpl = String(buildTheme(t, { preview: true }).files.get("home.hbs")); expect(new Set([...tpl.matchAll(/name="(gb-ftb-[^"]+)"/g)].map((m) => m[1])).size).toBe(2);
  });
});

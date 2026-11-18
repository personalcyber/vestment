import { describe, it, expect } from "vitest";
import { parseIcs, googleIcsUrl, applyCalendars, calendarSources, createTheme, applyCommand, buildTheme } from "../src/index.ts";

const ICS = (body: string) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nX-WR-TIMEZONE:America/New_York\r\n${body}END:VCALENDAR\r\n`;
const ev = (lines: string) => `BEGIN:VEVENT\r\n${lines}\r\nEND:VEVENT\r\n`;

describe("ics parser", () => {
  it("reads timed, all-day and multi-day events with escapes and folded lines", () => {
    const t = ICS(ev("UID:1\r\nDTSTART;TZID=America/New_York:20270312T190000\r\nSUMMARY:Quiz night\\, big\r\nLOCATION:Town Hall\\, Main St\\, Springfield") + ev("UID:2\r\nDTSTART;VALUE=DATE:20270320\r\nDTEND;VALUE=DATE:20270323\r\nSUMMARY:Camp wee\r\n kend") + ev("UID:3\r\nDTSTART:20270401T230000Z\r\nSUMMARY:Late"));
    const r = parseIcs(t, "2027-03-01", "2027-04-30");
    expect(r[0]).toMatchObject({ date: "2027-03-12", time: "7:00 pm", title: "Quiz night, big", place: "Town Hall, Main St" });
    expect(r[1]).toMatchObject({ date: "2027-03-20", endDate: "2027-03-22", time: "", title: "Camp weekend" });
    expect(r[2]).toMatchObject({ date: "2027-04-01", time: "7:00 pm" }); // 23:00Z is 7 pm in New York (EDT)
  });
  it("expands weekly and monthly rules, honours EXDATE, COUNT and modified instances", () => {
    const wk = ICS(ev("UID:w\r\nDTSTART;TZID=America/New_York:20270302T190000\r\nRRULE:FREQ=WEEKLY;BYDAY=TU\r\nEXDATE;TZID=America/New_York:20270316T190000\r\nSUMMARY:Choir") + ev("UID:w\r\nRECURRENCE-ID;TZID=America/New_York:20270323T190000\r\nDTSTART;TZID=America/New_York:20270324T200000\r\nSUMMARY:Choir (moved)"));
    const r = parseIcs(wk, "2027-03-01", "2027-03-31");
    expect(r.map((e) => e.date)).toEqual(["2027-03-02", "2027-03-09", "2027-03-24", "2027-03-30"]);
    const mo = ICS(ev("UID:m\r\nDTSTART;VALUE=DATE:20270101\r\nRRULE:FREQ=MONTHLY;BYDAY=1FR;COUNT=3\r\nSUMMARY:First Friday"));
    expect(parseIcs(mo, "2027-01-01", "2027-12-31").map((e) => e.date)).toEqual(["2027-01-01", "2027-02-05", "2027-03-05"]);
    const un = ICS(ev("UID:d\r\nDTSTART;VALUE=DATE:20270301\r\nRRULE:FREQ=DAILY;UNTIL=20270303\r\nSUMMARY:Run"));
    expect(parseIcs(un, "2027-03-01", "2027-03-31")).toHaveLength(3);
  });
  it("skips cancelled events and anything outside the window", () => {
    const t = ICS(ev("UID:c\r\nDTSTART;VALUE=DATE:20270305\r\nSTATUS:CANCELLED\r\nSUMMARY:No") + ev("UID:o\r\nDTSTART;VALUE=DATE:20280305\r\nSUMMARY:Later"));
    expect(parseIcs(t, "2027-03-01", "2027-03-31")).toEqual([]);
  });
});

describe("google address", () => {
  it("accepts ids and calendar.google.com links only", () => {
    expect(googleIcsUrl("club@group.calendar.google.com")).toBe("https://calendar.google.com/calendar/ical/club%40group.calendar.google.com/public/basic.ics");
    expect(googleIcsUrl("webcal://calendar.google.com/calendar/ical/x%40y.com/public/basic.ics")).toBe("https://calendar.google.com/calendar/ical/x%40y.com/public/basic.ics");
    expect(googleIcsUrl("https://calendar.google.com/calendar/embed?src=a%40b.com&ctz=UTC")).toContain("/ical/a%40b.com/");
    for (const bad of ["https://evil.example/x.ics", "http://169.254.169.254/", "https://calendar.google.com.evil.com/calendar/ical/a/public/basic.ics", "a b", ""]) expect(googleIcsUrl(bad), bad).toBeNull();
  });
});

describe("applyCalendars", () => {
  it("merges feed events into the calendar and the list without touching the original", () => {
    let t = createTheme("G", "g");
    t = applyCommand(t, { op: "addSection", page: "home", type: "calendar-month", settings: { year: 2027, month: 3, googleCalendar: "a@b.com", events: ["2027-03-01 | Mine"] } } as any);
    t = applyCommand(t, { op: "addSection", page: "home", type: "event-list", settings: { googleCalendar: "a@b.com", items: [] } } as any);
    expect(calendarSources(t)).toHaveLength(1);
    const out = applyCalendars(t, () => [{ date: "2027-03-12", endDate: "2027-03-13", time: "7:00 pm", title: "Quiz", place: "Hall", url: "" }], new Date("2027-03-01"));
    const secs = out.pages.home as any[];
    expect(secs.find((s) => s.type === "calendar-month").settings.events).toEqual(["2027-03-01 | Mine", "2027-03-12 | Quiz", "2027-03-13 | Quiz"]);
    expect(secs.find((s) => s.type === "event-list").settings.items[0]).toMatchObject({ date: "2027-03-12", title: "Quiz" });
    expect((t.pages.home as any[]).find((s) => s.type === "calendar-month").settings.events).toEqual(["2027-03-01 | Mine"]);
    expect(applyCalendars(t, () => undefined)).toEqual(t);
  });
  it("limits how many feed events the list takes, soonest first, not counting its own", () => {
    let t = createTheme("G", "g");
    t = applyCommand(t, { op: "addSection", page: "home", type: "event-list", settings: { googleCalendar: "a@b.com", googleLimit: 2 } } as any);
    const feed = [1, 2, 3, 4].map((d) => ({ date: `2027-03-0${d}`, endDate: `2027-03-0${d}`, time: "", title: `E${d}`, place: "", url: "" }));
    const items = (applyCalendars(t, () => feed, new Date("2027-03-01")).pages.home as any[]).find((s) => s.type === "event-list").settings.items;
    expect(items.filter((i: any) => /^E/.test(i.title)).map((i: any) => i.title)).toEqual(["E1", "E2"]);
  });
});

describe("one Google Calendar for the whole theme (Design → Events calendar)", () => {
  const FEED = [{ date: "2027-03-12", endDate: "2027-03-12", time: "7:00 pm", title: "Quiz night", place: "Pub", url: "https://x.example/q" }, { date: "2027-03-20", endDate: "2027-03-20", time: "", title: "Hand listed", place: "", url: "" }];
  const make = () => {
    let t: any = createTheme("S", "s"); t = applyCommand(t, { op: "updateDesign", patch: { calendar: { google: "club@gmail.com", limit: 5 } } } as any);
    for (const type of ["event-list", "calendar-month", "feed-events-aside", "feed-tabs-aside", "event-ticker", "event-up-next", "event-tickets"]) t = applyCommand(t, { op: "addSection", page: "home", type, settings: type === "calendar-month" ? { year: 2027, month: 3 } : {} } as any);
    return t;
  };
  const seen: string[] = []; const feed = (src: string) => { seen.push(src); return FEED; };
  it("is offered to every events section, once", () => {
    const t = make(); expect(calendarSources(t).map((x) => x.source)).toEqual(["club@gmail.com"]);
    expect(calendarSources(applyCommand(createTheme("S", "s"), { op: "addSection", page: "home", type: "feed-events-aside", settings: {} } as any))).toEqual([]);
  });
  it("adds the events to the event list, month calendar and both sidebar lists, dropping ones already listed by hand", () => {
    let t = make(); const aside = t.pages.home.find((x: any) => x.type === "feed-events-aside"); t = applyCommand(t, { op: "updateSection", id: aside.id, settings: { events: [{ date: "2027-03-20", title: "Hand listed" }] } } as any);
    const out: any = applyCalendars(t, feed, new Date("2027-03-01")); const by = (type: string) => out.pages.home.find((x: any) => x.type === type).settings;
    expect(by("event-list").items.map((e: any) => e.title)).toContain("Quiz night"); expect(by("calendar-month").events).toContain("2027-03-12 | Quiz night | https://x.example/q");
    expect(by("feed-events-aside").events.map((e: any) => e.title)).toEqual(["Hand listed", "Quiz night"]); // not Hand listed twice
    expect(by("feed-tabs-aside").events.map((e: any) => e.title)).toContain("Quiz night");
    for (const type of ["event-ticker", "event-up-next", "event-tickets"]) expect(by(type).events.map((e: any) => e.title)).toContain("Quiz night");
    expect(new Set(seen)).toEqual(new Set(["club@gmail.com"]));
  });
  it("a section can switch it off or use its own calendar, and the limit comes from Design", () => {
    let t = make(); const ofType = (x: string) => t.pages.home.find((e: any) => e.type === x); const list = ofType("event-list"), aside = ofType("feed-events-aside");
    t = applyCommand(t, { op: "updateSection", id: list.id, settings: { useSiteCalendar: false } } as any); t = applyCommand(t, { op: "updateSection", id: aside.id, settings: { useSiteCalendar: false } } as any);
    const srcs = calendarSources(t).map((x) => x.source); expect(srcs).toEqual(["club@gmail.com"]); // still used by the month calendar and the tabs
    const own = applyCommand(t, { op: "updateSection", id: list.id, settings: { useSiteCalendar: false, googleCalendar: "other@gmail.com" } } as any);
    expect(calendarSources(own).map((x) => x.source).sort()).toEqual(["club@gmail.com", "other@gmail.com"]);
    const out: any = applyCalendars(t, (_s, _f, _t) => FEED, new Date("2027-03-01")); expect(out.pages.home.find((x: any) => x.id === list.id).settings.items.map((e: any) => e.title)).not.toContain("Quiz night"); // switched off: only what is typed in
    let small: any = applyCommand(make(), { op: "updateDesign", patch: { calendar: { google: "club@gmail.com", limit: 1 } } } as any); small = applyCalendars(small, () => FEED, new Date("2027-03-01"));
    const titles = small.pages.home.find((x: any) => x.type === "event-list").settings.items.map((e: any) => e.title); expect(titles).toContain("Quiz night"); expect(titles).not.toContain("Hand listed"); // only the first of the calendar's two
  });
  it("renders the merged events in order with a visible cap, hidden past events and no script needed to read them", () => {
    let t: any = createTheme("S", "s"); t = applyCommand(t, { op: "addSection", page: "home", type: "feed-events-aside", settings: { eventCount: 2, events: [{ date: "2027-05-01", title: "Later" }, { date: "2027-04-01", title: "Sooner" }] } } as any);
    const html = String([...buildTheme(t).files.entries()].find(([n]) => n === "home.hbs")![1]);
    expect(html).toContain('data-gb-hidepast data-gb-max="2"'); expect(html.indexOf("Sooner")).toBeLessThan(html.indexOf("Later")); expect(html).toContain('data-gb-date="2027-04-01"');
  });
});


describe("Ghost recommendations in reading lists", () => {
  const RECS = [{ title: "Good Blog", url: "https://www.goodblog.example/", excerpt: "  Slow   writing\nabout food. ", image: "" }, { title: "Bad link", url: "javascript:alert(1)", excerpt: "", image: "" }, { title: "Other", url: "https://other.example/x", excerpt: "", image: "" }];
  const make = (settings: object = {}) => { let t: any = createTheme("R", "r"); for (const type of ["feed-picks-aside", "feed-tabs-aside"]) t = applyCommand(t, { op: "addSection", page: "home", type, settings } as any); return t; };
  const picks = (t: any, type: string) => t.pages.home.find((x: any) => x.type === type).settings.picks;
  it("by default the Ghost recommendations replace the sample list, with safe links only", async () => {
    const { applyRecommendations, usesRecommendations } = await import("../src/index.ts"); const t = make(); expect(usesRecommendations(t)).toBe(true);
    const out: any = applyRecommendations(t, RECS); expect(picks(out, "feed-picks-aside")).toEqual([{ kind: "Recommended", title: "Good Blog", by: "goodblog.example", note: "Slow writing about food.", url: "https://www.goodblog.example/" }, { kind: "Recommended", title: "Other", by: "other.example", note: "", url: "https://other.example/x" }]);
    expect(picks(out, "feed-tabs-aside").length).toBe(2);
  });
  it("keeps what you typed when the site has none, is not linked, or you choose manual", async () => {
    const { applyRecommendations, usesRecommendations } = await import("../src/index.ts"); const t = make(); const typed = picks(t, "feed-picks-aside").length;
    expect(picks(applyRecommendations(t, []) as any, "feed-picks-aside").length).toBe(typed); expect(applyRecommendations(t, undefined)).toBe(t);
    const man = make({ picksSource: "manual" }); expect(usesRecommendations(man)).toBe(false); expect(picks(applyRecommendations(man, RECS) as any, "feed-picks-aside").length).toBe(typed);
  });
  it("both: your list first, then Ghost's without repeating a link, with your own label", async () => {
    const { applyRecommendations } = await import("../src/index.ts"); let t: any = make({ picksSource: "both", recLabel: "Friend" }); const first = t.pages.home.find((x: any) => x.type === "feed-picks-aside");
    t = applyCommand(t, { op: "updateSection", id: first.id, settings: { picks: [{ kind: "Book", title: "Mine", by: "", note: "", url: "https://other.example/x" }] } } as any);
    const out: any = applyRecommendations(t, RECS); expect(picks(out, "feed-picks-aside").map((p: any) => p.title)).toEqual(["Mine", "Good Blog"]); expect(picks(out, "feed-picks-aside")[1].kind).toBe("Friend");
  });
  it("shows at most the chosen number", () => { let t: any = createTheme("R", "r"); t = applyCommand(t, { op: "addSection", page: "home", type: "feed-picks-aside", settings: { pickCount: 2, picks: [1, 2, 3, 4].map((n) => ({ kind: "K", title: `T${n}` })) } } as any); const h = String(buildTheme(t, { preview: true }).files.get("home.hbs")); expect(h).toContain("T2"); expect(h).not.toContain("T3"); });
});

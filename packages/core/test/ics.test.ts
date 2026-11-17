import { describe, it, expect } from "vitest";
import { parseIcs, googleIcsUrl, applyCalendars, calendarSources, createTheme, applyCommand } from "../src/index.ts";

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

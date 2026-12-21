import { describe, it, expect } from "vitest";
import { createTheme, applyCommand, applyCalendars } from "@ghost-editor/core";
import { createCalendarFeed } from "../src/gcal.ts";

const ICS = "BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:1\r\nDTSTART;VALUE=DATE:20270312\r\nSUMMARY:Quiz\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n";
const theme = (g: string) => applyCommand(createTheme("G", "g"), { op: "addSection", page: "home", type: "calendar-month", settings: { year: 2027, month: 3, googleCalendar: g } } as any);

describe("google calendar feed", () => {
  it("fetches once per address, caches, and feeds events into the build", async () => {
    let calls = 0; const f = createCalendarFeed(async (u) => { calls++; expect(u).toContain("calendar.google.com/calendar/ical/"); return ICS; });
    const t = theme("club@gmail.com");
    expect(await f.warm(t)).toEqual([]); await f.warm(t); expect(calls).toBe(1);
    const out = applyCalendars(t, f.events, new Date("2027-03-01"));
    expect(JSON.stringify(out.pages.home)).toContain("2027-03-12 | Quiz");
  });
  it("never fetches a non-Google address and says so", async () => {
    let calls = 0; const f = createCalendarFeed(async () => { calls++; return ICS; });
    const w = await f.warm(theme("https://evil.example/a.ics"));
    expect(calls).toBe(0); expect(w[0]).toContain("not a calendar ID");
  });
  it("reports a failure, then keeps the last good copy when a refresh fails", async () => {
    let fail = false; const f = createCalendarFeed(async () => { if (fail) throw new Error("boom"); return ICS; });
    const t = theme("a@b.com"); await f.warm(t); fail = true;
    const w = await f.warm(t, true); expect(w[0]).toContain("using the last copy");
    expect(f.events("a@b.com", "2027-03-01", "2027-03-31")).toHaveLength(1);
    const g = createCalendarFeed(async () => { throw new Error("nope"); });
    expect((await g.warm(theme("c@d.com")))[0]).toContain("nope"); expect(g.events("c@d.com", "2027-03-01", "2027-03-31")).toBeUndefined();
  });
  it("fetches the US holidays calendar only when a section shows holidays, and names it plainly when it fails", async () => {
    let urls: string[] = []; const f = createCalendarFeed(async (u) => { urls.push(u); return ICS; });
    const off = theme(""); await f.warm(off); expect(urls).toEqual([]);
    const on = applyCommand(createTheme("G", "g"), { op: "addSection", page: "home", type: "calendar-month", settings: { holidays: "on" } } as any);
    await f.warm(on); expect(urls).toEqual(["https://calendar.google.com/calendar/ical/en.usa%23holiday%40group.v.calendar.google.com/public/basic.ics"]);
    const g = createCalendarFeed(async () => { throw new Error("nope"); }); const w = await g.warm(on);
    expect(w[0]).toContain("The US holidays calendar"); expect(w[0]).toContain("nope"); // a warning, not an exception
  });
});

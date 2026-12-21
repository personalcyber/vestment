import { describe, it, expect } from "vitest";
import { createTheme, applyCommand, buildTheme } from "../src/index.ts";

const build = (settings: object) => { let t = createTheme("C", "c"); t = applyCommand(t, { op: "addSection", page: "home", type: "calendar-month", settings } as any); return [...buildTheme(t).files.values()].filter((v) => typeof v === "string").join("\n"); };
describe("month calendar carousel", () => {
  it("renders 4 visible months of 12 when following today, with dated cells", () => {
    const h = build({ year: 2027, month: 1, events: ["2027-04-02 | Workshop"] });
    expect(h.match(/data-gb-m="/g)?.length).toBe(12); expect(h.match(/data-gb-m="[\d-]+" hidden/g)?.length).toBe(8);
    expect(h).toContain('data-gb-d="2027-04-02"'); expect(h).toContain("data-gb-follow"); expect(h).toContain("data-gb-cnext");
  });
  it("a single month has no carousel", () => {
    const h = build({ months: 1, followToday: false });
    expect(h).not.toContain("data-gb-m="); expect(h).not.toContain("<button class=\"gb-calc-btn\"");
  });
  it("rolls over the year", () => { expect(build({ year: 2027, month: 11, months: 4, followToday: false })).toContain('data-gb-m="2028-02"'); });
});

import { googleSubscribeUrl } from "../src/index.ts";
describe("Add to Google Calendar button", () => {
  const html = (type: string, settings: object, design?: object) => { let t = createTheme("C", "c"); if (design) t = applyCommand(t, { op: "updateDesign", patch: design } as any); t = applyCommand(t, { op: "addSection", page: "home", type, settings } as any); return [...buildTheme(t).files.values()].filter((v) => typeof v === "string").join("\n") as string; };
  it("builds Google's subscribe link from an id, an iCal link or an embed link, and never from a private address", () => {
    expect(googleSubscribeUrl("club@group.calendar.google.com")).toBe("https://calendar.google.com/calendar/r?cid=club%40group.calendar.google.com");
    expect(googleSubscribeUrl("https://calendar.google.com/calendar/ical/x%40y.com/public/basic.ics")).toBe("https://calendar.google.com/calendar/r?cid=x%40y.com");
    expect(googleSubscribeUrl("webcal://calendar.google.com/calendar/ical/x%40y.com/public/basic.ics")).toBe("https://calendar.google.com/calendar/r?cid=x%40y.com");
    expect(googleSubscribeUrl("https://calendar.google.com/calendar/embed?src=x%40y.com&ctz=UTC")).toBe("https://calendar.google.com/calendar/r?cid=x%40y.com");
    expect(googleSubscribeUrl("https://calendar.google.com/calendar/ical/x%40y.com/private-abc123/basic.ics")).toBeNull(); // the secret address must never reach a public page
    expect(googleSubscribeUrl("")).toBeNull(); expect(googleSubscribeUrl("https://evil.example/x.ics")).toBeNull();
  });
  it("event list and month calendar show the button only when switched on and a calendar is set", () => {
    for (const type of ["event-list", "calendar-month"]) {
      const on = html(type, { addButton: true, googleCalendar: "club@gmail.com" }); expect(on).toContain('href="https://calendar.google.com/calendar/r?cid=club%40gmail.com"'); expect(on).toContain("Add to Google Calendar"); expect(on).toMatch(/target="_blank"[^>]*rel="noopener/);
      expect(html(type, { googleCalendar: "club@gmail.com" })).not.toContain("calendar/r?cid="); // off by default
      expect(html(type, { addButton: true })).not.toContain("calendar/r?cid="); // no calendar, nothing to add
      expect(html(type, { addButton: true, addLabel: "Subscribe", googleCalendar: "club@gmail.com" })).toContain("Subscribe");
    }
  });
  it("uses the site-wide calendar unless the section opts out", () => {
    const design = { calendar: { google: "site@gmail.com", limit: 10 } };
    expect(html("event-list", { addButton: true }, design)).toContain("cid=site%40gmail.com"); expect(html("event-list", { addButton: true, useSiteCalendar: false }, design)).not.toContain("calendar/r?cid=");
    expect(html("calendar-month", { addButton: true, googleCalendar: "own@gmail.com" }, design)).toContain("cid=own%40gmail.com");
  });
});

import { readFileSync } from "node:fs";
import { applyCalendars, calendarSources, HOLIDAY_SOURCE, parseIcs } from "../src/index.ts";
describe("US holidays in the month calendar", () => {
  // a trimmed copy of Google's real US holidays feed (public holidays, observances, substitute days)
  const FEED = readFileSync(new URL("./fixtures-us-holidays.ics", import.meta.url), "utf8");
  const feed = (_s: string, from: string, to: string) => parseIcs(FEED, from, to);
  const make = (settings: object, design?: object) => { let t = createTheme("C", "c"); if (design) t = applyCommand(t, { op: "updateDesign", patch: design } as any); return applyCommand(t, { op: "addSection", page: "home", type: "calendar-month", settings: { year: 2027, month: 12, months: 1, followToday: false, events: ["2027-12-25 | Party"], ...settings } } as any); };
  const pages = (t: any, f: any) => [...buildTheme(applyCalendars(t, f, new Date("2027-12-01"))).files].filter(([k, v]) => k.endsWith(".hbs") && typeof v === "string" && v.includes("gb-cal")).map(([, v]) => v).join("\n"); // markup only, not the CSS
  const html = (t: any) => pages(t, feed);
  it("is off by default: nothing is fetched and the markup has no holiday cells", () => {
    const t = make({}); expect(calendarSources(t)).toEqual([]);
    const h = html(t); expect(h).not.toContain('class="gb-cal-hol')
  });
  it("tints holiday cells, names them for screen readers, and keeps them apart from events", () => {
    const t = make({ holidays: "on" }); expect(calendarSources(t).map((s) => s.source)).toEqual([HOLIDAY_SOURCE]);
    const h = html(t);
    expect(h).toMatch(/<td data-gb-d="2027-12-24" class="gb-cal-hol" title="Christmas Day \(substitute\), Christmas Eve">/);
    expect(h).toContain('<span class="gb-sr">Christmas Day (substitute), Christmas Eve</span>'); // two entries on one day
    expect(h).toContain('<span class="gb-cal-hn" aria-hidden="true">Christmas Day (substitute), Christmas Eve</span>'); // the name is also visible in the cell (not only a tooltip)
    expect(h).toMatch(/<td data-gb-d="2027-12-25" class="gb-cal-has gb-cal-hol" title="Christmas Day">/); // a holiday with an event keeps both
    expect(h).toContain('<li class="gb-cal-hl"><b>25</b> Christmas Day</li>'); expect(h).toContain("Party");
    expect(h).not.toMatch(/data-gb-d="2027-12-23"[^>]*gb-cal-hol/);
    const out = applyCalendars(t, feed, new Date("2027-12-01")).pages.home.find((x: any) => x.type === "calendar-month") as any; expect(out.settings.events).toEqual(["2027-12-25 | Party"]); // holidays are not written into the events
  });
  it("follows the theme-wide switch, and each section can override it both ways", () => {
    const theme = { calendar: { google: "", limit: 10, holidays: true } };
    expect(html(make({}, theme))).toContain("gb-cal-hol"); expect(html(make({ holidays: "theme" }, theme))).toContain("gb-cal-hol");
    expect(html(make({ holidays: "off" }, theme))).not.toContain("gb-cal-hol");
    expect(html(make({ holidays: "on" }))).toContain("gb-cal-hol"); expect(calendarSources(make({ holidays: "off" }, theme))).toEqual([]);
  });
  it("renders without holidays when the feed is unavailable", () => {
    const t = make({ holidays: "on" }); const h = pages(t, () => undefined);
    expect(h).toContain("gb-cal"); expect(h).not.toContain("gb-cal-hol");
  });
});

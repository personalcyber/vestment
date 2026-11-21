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

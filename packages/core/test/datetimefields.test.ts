import { describe, it, expect } from "vitest";
import { registry } from "../src/registry.ts";
import { describeFields } from "../src/introspect.ts";
import { createFromTemplate, applyCommand, buildTheme } from "../src/index.ts";
import { parseClock, formatClock, isIsoDate, monthValue, parseMonth } from "../../../apps/web/src/dateTime.ts";

const all = () => { const out: Record<string, string> = {}; for (const [type, d] of registry) for (const f of describeFields(d.schema)) { if (f.format) out[`${type}.${f.key}`] = f.format; for (const x of f.item?.fields ?? []) if (x.format) out[`${type}.${f.key}.${x.key}`] = x.format; } return out; };
describe("date and time settings are recognised for pickers", () => {
  it("lists every date and time field in the library", () => {
    const f = all();
    expect(f).toMatchObject({ "countdown.date": "date", "countdown.time": "time", "add-to-calendar.date": "date", "add-to-calendar.startTime": "time", "add-to-calendar.endTime": "time", "event-spotlight.date": "date", "event-spotlight.endDate": "date", "event-spotlight.time": "time-text", "event-list.items.date": "date", "event-list.items.time": "time-text", "schedule.items.time": "time-text", "changelog.entries.date": "date", "announcements.items.date": "date", "podcast-episodes.items.date": "date", "status.updated": "date", "reviews.items.date": "date-text" });
    for (const t of ["event-ticker", "event-tickets", "event-up-next", "feed-events-aside", "feed-tabs-aside"]) expect(f[`${t}.events.date`], t).toBe("date"), expect(f[`${t}.events.time`], t).toBe("time-text");
  });
  it("marks which pickers can be cleared", () => {
    const d = describeFields(registry.get("event-spotlight")!.schema); expect(d.find((x) => x.key === "endDate")!.allowEmpty).toBe(true); expect(d.find((x) => x.key === "date")!.allowEmpty).toBe(false);
    expect(describeFields(registry.get("countdown")!.schema).find((x) => x.key === "time")!.allowEmpty).toBe(false);
  });
  it("only date and time fields get a format", () => { for (const [k] of Object.entries(all())) expect(k).toMatch(/date|time|updated|Date|Time/i); });
});
describe("clock and date helpers", () => {
  it.each([["7:30 pm", "19:30"], ["7pm", "19:00"], ["7 PM", "19:00"], ["12:05 am", "00:05"], ["12 pm", "12:00"], ["19:30", "19:30"], ["09:00", "09:00"], ["6.45pm", "18:45"]])("reads %s", (t, hhmm) => expect(parseClock(t)).toBe(hhmm));
  it.each(["7–9pm", "doors at 7", "25:00", "13pm", "7", "noon", ""])("leaves %s as text", (t) => expect(parseClock(t)).toBeNull());
  it("writes times the way the theme and Google events do", () => { expect(formatClock("19:30")).toBe("7:30 pm"); expect(formatClock("00:05")).toBe("12:05 am"); expect(formatClock("12:00")).toBe("12:00 pm"); expect(parseClock(formatClock("07:45"))).toBe("07:45"); });
  it("checks dates and months", () => { expect(isIsoDate("2028-02-29")).toBe(true); expect(isIsoDate("2027-02-29")).toBe(false); expect(isIsoDate("March 2026")).toBe(false); expect(monthValue(2027, 3)).toBe("2027-03"); expect(parseMonth("2029-11")).toEqual({ year: 2029, month: 11 }); expect(parseMonth("2029-13")).toBeNull(); });
});
describe("reviews show a picked date written out and keep older text as it is", () => {
  const render = (date: string) => { let t: any = createFromTemplate("blank", "T", "t"); t = applyCommand(t, { op: "addSection", page: "home", type: "reviews", settings: { items: [{ rating: 5, title: "Good", text: "x", name: "A", date }] } } as any); return String(buildTheme(t).files.get("home.hbs")); };
  it("formats an ISO date", () => expect(render("2026-03-20")).toContain("March 20, 2026"));
  it("leaves free text alone", () => expect(render("March 2026")).toContain("March 2026"));
});

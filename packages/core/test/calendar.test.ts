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

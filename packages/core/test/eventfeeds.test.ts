import { describe, it, expect } from "vitest";
import { createFromTemplate, applyCommand, buildTheme } from "../src/index.ts";

const build = (type: string, settings: Record<string, unknown> = {}) => {
  let t: any = createFromTemplate("blank", "T", "t"); t = applyCommand(t, { op: "addSection", page: "home", type, settings } as any);
  const files = buildTheme(t, { preview: true }).files; return { tpl: String(files.get("home.hbs")), css: String(files.get("assets/css/screen.css")), js: String(files.get("assets/js/main.js")) };
};
const EV = [{ date: "2027-05-01", time: "7 pm", title: "Later", place: "Hall", url: "/later/" }, { date: "2027-04-01", title: "Sooner", url: "" }];

describe("event feeds", () => {
  it.each(["event-ticker", "event-up-next", "event-tickets"])("%s sorts events, hides past ones and caps them with the shared script", (type) => {
    const { tpl, js } = build(type, { events: EV, eventCount: 2 }); expect(tpl.indexOf("Sooner")).toBeLessThan(tpl.indexOf("Later")); expect(tpl).toContain('data-gb-hidepast data-gb-max="2"'); expect(tpl).toContain('data-gb-date="2027-04-01"');
    expect(js).toContain("data-gb-hidepast"); expect(js).toContain("data-gb-next"); expect(tpl).toContain('href="/later/"');
  });
  it("the ticker repeats its strip for a seamless loop but hides the copy from screen readers and the tab order, and has a pause control", () => {
    const { tpl, css } = build("event-ticker", { events: EV }); expect((tpl.match(/<ul class="gb-etk-list"/g) ?? []).length).toBe(2); expect(tpl).toMatch(/aria-hidden="true"><li[^>]*>.*tabindex="-1"/s);
    expect(tpl).toContain('type="checkbox"'); expect(tpl).toContain("Pause"); expect(css).toContain("prefers-reduced-motion"); expect(build("event-ticker", { pauseButton: false }).tpl).not.toContain('type="checkbox"');
  });
  it("up next carries the words for Today, Tomorrow and In n days for the script, and a link label only when there is a link", () => {
    const { tpl } = build("event-up-next", { events: EV }); expect(tpl).toContain('data-t-today="Today"'); expect(tpl).toContain('data-t-tomorrow="Tomorrow"'); expect(tpl).toContain('data-t-in="In &#123;n&#125; days"'); expect(tpl).toContain("data-gb-rel");
    expect((tpl.match(/class="gb-eun-go"/g) ?? []).length).toBe(1); expect(build("event-up-next", { events: EV, linkLabel: "" }).tpl).not.toContain("gb-eun-go");
  });
  it("tickets cycle three colours, show the admit line and escape what is typed", () => {
    const { tpl } = build("event-tickets", { events: [...EV, { date: "2027-06-01", title: "<i>x</i>" }, { date: "2027-07-01", title: "Fourth" }], admit: "Admit two" });
    expect(tpl).toContain("gb-ets-c0"); expect(tpl).toContain("gb-ets-c1"); expect(tpl).toContain("gb-ets-c2"); expect(tpl).toContain("Admit two"); expect(tpl).toContain("&lt;i&gt;x&lt;/i&gt;");
  });
});

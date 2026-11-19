import { describe, it, expect } from "vitest";
import { createFromTemplate, applyCommand, buildTheme, registry, DesignSystem } from "../src/index.ts";

const home = (design: object, sections: [string, object?][]) => {
  let t: any = createFromTemplate("blank", "T", "t"); t = applyCommand(t, { op: "updateDesign", patch: design } as any);
  for (const s of [...t.pages.home]) t = applyCommand(t, { op: "removeSection", page: "home", id: s.id } as any);
  for (const [type, settings] of sections) t = applyCommand(t, { op: "addSection", page: "home", type, settings: settings ?? {} } as any);
  return String(buildTheme(t, { preview: true }).files.get("home.hbs"));
};
const titleClasses = (html: string) => [...html.matchAll(/<h[1-3] class="gb-title (gb-align-\w+)"/g)].map((m) => m[1]);
/** Sections whose title is part of a layout block (copy beside a picture, a hero or call-to-action with its own layout setting, a box): their position comes from that layout, not from the section-title alignment. */
const LAYOUT_BLOCKS = new Set("cta newsletter split waitlist not-found callout event-spotlight venue rsvp quick-facts lead-magnet case-study hero-video cta-image inline-toc key-points member-gate hero-form promo-code add-to-calendar faq-split hero-marquee hero-stack sticky-story".split(" "));
const SECTIONS = ["faq", "testimonials", "features", "event-list", "gallery", "team", "feed-picks-aside", "photo-deck", "post-list", "pricing"];

describe("title alignment follows the design, and a section can override it", () => {
  it("defaults to centred, as before", () => { expect(DesignSystem.parse({}).titleAlign).toBe("center"); for (const type of SECTIONS) expect(titleClasses(home({}, [[type]])).every((c) => c === "gb-align-center")).toBe(true); });
  it.each(SECTIONS)("%s starts its title at the start when the design says start", (type) => {
    const cls = titleClasses(home({ titleAlign: "start" }, [[type, { title: "Hello" }]])); expect(cls.length).toBeGreaterThan(0); expect(new Set(cls)).toEqual(new Set(["gb-align-start"]));
  });
  it.each(SECTIONS)("%s can be set to centre or start itself whatever the design says", (type) => {
    expect(titleClasses(home({ titleAlign: "start" }, [[type, { title: "Hello", headAlign: "center" }]]))).toContain("gb-align-center");
    expect(titleClasses(home({ titleAlign: "center" }, [[type, { title: "Hello", headAlign: "start" }]]))).toContain("gb-align-start");
  });
  it("every section with a title offers the setting, with 'theme' as its default", () => {
    const missing: string[] = []; for (const d of registry.values()) { if (d.global) continue; const shape = (d.schema as any).shape ?? {}; if (!("title" in shape)) continue; if (LAYOUT_BLOCKS.has(d.type)) continue; const f = shape.headAlign ?? shape.align; if (!f) missing.push(d.type); else if (f.parse(undefined) !== "theme") missing.push(`${d.type} (default ${f.parse(undefined)})`); }
    expect(missing).toEqual([]);
  });
  it("sections with their own alignment control follow the design when left on theme", () => {
    expect(home({ titleAlign: "start" }, [["hero-minimal"]])).toContain("gb-align-start"); expect(home({ titleAlign: "center" }, [["hero-minimal"]])).toContain("gb-align-center");
    expect(home({ titleAlign: "start" }, [["hero-minimal", { align: "center" }]])).toContain("gb-align-center");
  });
  it("saved themes that stored the older 'left' value still render at the start", () => { expect(home({}, [["features", { align: "left" }]])).toContain("gb-align-start"); });
});

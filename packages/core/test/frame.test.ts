import { describe, it, expect } from "vitest";
import { registry, createTheme, applyCommand, buildTheme } from "../src/index.ts";

describe("frame: every page section can be contained", () => {
  it("is a setting on all page sections and renders the class when contained", () => {
    for (const d of registry.values()) {
      if (d.type === "header" || d.type === "footer") continue;
      expect(Object.keys((d.schema as any).shape), d.type).toContain("frame");
    }
    for (const type of ["hero", "features", "cta-banner", "calendar-month", "two-columns", "post-feed", "newsletter"]) {
      if (!registry.has(type)) continue;
      let t = createTheme("F", "f");
      t = applyCommand(t, { op: "addSection", page: "home", type, settings: { frame: "contained", background: "surface" } } as any);
      const html = [...buildTheme(t).files.values()].filter((v) => typeof v === "string").join("\n");
      expect(/class="gb-section[^"]*gb-fr-contained/.test(html), type).toBe(true);
    }
  });
});

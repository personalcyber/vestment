import { describe, it, expect } from "vitest";
import { createTheme, applyCommand, buildTheme } from "../src/index.ts";

describe("hero frame", () => {
  const types = ["hero", "hero-minimal", "hero-image", "hero-search", "hero-carousel", "hero-newsletter", "hero-stats", "hero-video"];
  it("every hero can be contained; default is full", () => {
    for (const type of types) {
      let t = createTheme("H", "h");
      t = applyCommand(t, { op: "addSection", page: "home", type, settings: { frame: "contained" } } as any);
      const f = [...buildTheme(t).files.values()].filter((v) => typeof v === "string").join("\n");
      expect(f, type).toContain("gb-fr-contained");
      t = applyCommand(t, { op: "addSection", page: "home", type } as any);
    }
    let t = createTheme("H", "h"); t = applyCommand(t, { op: "addSection", page: "home", type: "hero" } as any);
    expect([...buildTheme(t).files.values()].filter((v) => typeof v === "string").some((v) => /class="gb-section[^"]*gb-fr-contained/.test(v))).toBe(false);
  });
});

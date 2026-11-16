import { describe, it, expect } from "vitest";
import { applyCommand, buildTheme, createTheme, registry, renderPage, PAGE_TYPES, type Theme } from "@ghost-editor/core";
import { validateTheme } from "../src/validate.ts";

/** FR-LIB-02: every section renders valid Ghost output wherever it may be placed. */
describe("section library gate", () => {
  it("every section on every allowed page passes gscan and previews cleanly", async () => {
    let t: Theme = createTheme("Lib", "lib");
    const placed: string[] = [];
    for (const def of registry.values()) {
      if (def.global) continue;
      for (const page of PAGE_TYPES) {
        if (!def.pages.includes("*") && !def.pages.includes(page)) continue;
        t = applyCommand(t, { op: "addSection", page, type: def.type }); placed.push(`${def.type}@${page}`);
      }
    }
    expect(placed.length).toBeGreaterThan(40);
    const { files } = buildTheme(t);
    const r = await validateTheme(files);
    expect(r.errors, JSON.stringify(r.errors)).toEqual([]);
    for (const p of PAGE_TYPES) expect(renderPage(t, p), p).not.toMatch(/\{\{/);
  });
  it("only advertises section types that exist and have unique ids", () => {
    const types = [...registry.keys()]; expect(new Set(types).size).toBe(types.length);
    expect(types.length).toBeGreaterThanOrEqual(18);
  });
});

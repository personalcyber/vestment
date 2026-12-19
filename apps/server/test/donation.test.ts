import { describe, it, expect } from "vitest";
import { applyCommand, buildTheme, createTheme } from "@ghost-editor/core";
import { validateTheme } from "../src/validate.ts";

describe("donation section variants pass gscan", () => {
  for (const settings of [{ style: "tidy" }, { style: "card", suggested: 1, note: "n" }, { style: "bold", linkMode: "ghost", goalTarget: 10, goalRaised: 4 }, { style: "bold", suggested: 2, goalTarget: 10, background: "image" }]) {
    it(JSON.stringify(settings), async () => {
      const t = applyCommand(createTheme("D", "d"), { op: "addSection", page: "home", type: "donation", settings } as any);
      const r = await validateTheme(buildTheme(t).files); expect(r.errors, JSON.stringify(r.errors)).toEqual([]);
    });
  }
});

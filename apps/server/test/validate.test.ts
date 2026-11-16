import { describe, it, expect } from "vitest";
import { buildTheme, createTheme, applyCommand } from "@ghost-editor/core";
import { validateTheme } from "../src/validate.ts";

describe("theme validator gate", () => {
  it("starter theme passes gscan with no errors", async () => {
    const { files } = buildTheme(createTheme("Starter", "starter"));
    const r = await validateTheme(files);
    if (!r.ok) console.log(JSON.stringify(r.errors, null, 1));
    console.log("warnings:", r.warnings.map((w) => w.code + " " + w.rule));
    expect(r.errors).toEqual([]);
  });
  it("stays valid when sections are removed (post body guaranteed)", async () => {
    let t = createTheme("X", "x");
    for (const s of [...t.pages.post]) t = applyCommand(t, { op: "removeSection", page: "post", id: s.id });
    const { files, warnings } = buildTheme(t);
    expect(warnings.join()).toMatch(/Post content section was added/);
    expect((await validateTheme(files)).errors).toEqual([]);
  });
});

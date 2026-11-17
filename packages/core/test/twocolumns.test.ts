import { describe, it, expect } from "vitest";
import { createTheme, applyCommand, buildTheme } from "../src/index.ts";

describe("two-columns section", () => {
  const build = (settings: object) => {
    let t = createTheme("T", "t");
    t = applyCommand(t, { op: "addSection", page: "home", type: "two-columns", settings } as any);
    return [...buildTheme(t).files.values()].filter((v) => typeof v === "string").join("\n");
  };
  it("renders each kind and the layout classes", () => {
    const h = build({ leftKind: "list", leftItems: ["One", "Two"], rightKind: "quote", rightText: "Great", rightCite: "Sam", ratio: "wide-left", colAlign: "top", divider: true, reverseOnPhone: true, leftBoxed: true });
    for (const c of ["gb-tcr-wide-left", "gb-tcv-top", "gb-tc-div", "gb-tc-rev", "gb-tc-list", "gb-tc-quote", "gb-tc-boxed"]) expect(h).toContain(c);
    expect(h).toContain("<li>Two</li>");
  });
  it("defaults to text + picture placeholder", () => {
    const h = build({});
    expect(h).toContain("gb-tc-text"); expect(h).toContain("gb-tc-ph");
  });
});

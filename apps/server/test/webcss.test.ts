import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../../web/src/styles.css", import.meta.url), "utf8");
const rule = (sel: string) => [...css.matchAll(new RegExp(`${sel.replace(/[.]/g, "\\.")}\\{([^}]*)\\}`, "g"))].map((m) => m[1]).join(";");

describe("dashboard site card", () => {
  it("lets the theme switcher shrink inside the card, so a long theme name never pushes Open past the border", () => {
    // .sitecard is a grid: its children must be allowed to be narrower than their content
    expect(rule(".siteswitch")).toMatch(/min-width:0/);
    expect(rule(".siteswitch select")).toMatch(/min-width:0/); expect(rule(".siteswitch select")).toMatch(/max-width:100%/);
    expect(rule(".siteswitch button")).toMatch(/flex:none/);
  });
});

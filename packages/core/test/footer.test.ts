import { describe, it, expect } from "vitest";
import { createTheme, applyCommand, buildTheme } from "../src/index.ts";

describe("footer options", () => {
  const build = (fs: object) => { let t = createTheme("F", "f"); t = applyCommand(t, { op: "updateSection", id: t.footer.id, settings: fs }); return buildTheme(t).files; };
  const all = (f: Map<string, string | Uint8Array>) => [...f.values()].filter((v) => typeof v === "string").join("\n");
  it("brand layout has about block, menu columns, social links, back to top", () => {
    const f = build({ layout: "brand", twitter: "https://x.com/a", rss: true, backToTop: true, bg: "dark", spacing: "roomy" });
    const h = all(f);
    expect(h).toContain("gb-fl-brand"); expect(h).toContain("gb-fbg-dark"); expect(h).toContain("gb-fsp-roomy");
    expect(h).toContain("gb-fabout"); expect(h).toContain("https://x.com/a"); expect(h).toContain("gb-ftop");
    expect(h).toContain("{{navigation}}");
  });
  it("every option builds", () => {
    for (const layout of ["simple", "centered", "columns", "newsletter", "brand", "minimal"]) for (const bg of ["page", "surface", "brand", "dark"]) expect(build({ layout, bg, menuStyle: "stacked", contentWidth: "full", border: "none" }).size).toBeGreaterThan(0);
  });
});

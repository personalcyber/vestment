import { describe, it, expect } from "vitest";
import { splitDropdown, parseMenu, flattenMenu, markerOf, createFromTemplate, applyCommand, buildTheme, renderPage } from "../src/index.ts";

describe("dropdown markers", () => {
  it("recognises > | » and - as the prefix of a child, with the spacing each needs", () => {
    for (const [raw, want] of [["> Plans", "Plans"], [">Plans", "Plans"], ["|  Plans", "Plans"], ["|Plans", "Plans"], ["» Plans", "Plans"], ["- Plans", "Plans"], ["– Plans", "Plans"]] as const) expect(splitDropdown(raw), raw).toEqual({ child: true, label: want });
    for (const raw of ["-5% sale", "-Plans", "Plans", "A > B", "->", ">", "| ", "- "]) expect(splitDropdown(raw).child, raw).toBe(false);
  });
  it("reads a menu back from Ghost whatever marker it uses, and never makes the first link a child", () => {
    const flat = [{ label: "> Home", url: "/" }, { label: "Products", url: "/p/" }, { label: "| Plans", url: "/plans/" }, { label: "> Docs", url: "/docs/" }, { label: "-5% sale", url: "/sale/" }];
    expect(parseMenu(flat).map((l) => [l.label, l.dropdown])).toEqual([["> Home", false], ["Products", false], ["Plans", true], ["Docs", true], ["-5% sale", false]]);
  });
  it("writes the chosen marker and round-trips for each one", () => {
    const links = [{ label: "Home", url: "/", dropdown: false }, { label: "Products", url: "/p/", dropdown: false }, { label: "Plans", url: "/plans/", dropdown: true }];
    for (const m of ["-", ">", "|"] as const) { const flat = flattenMenu(links, m); expect(flat[2].label).toBe(`${m} Plans`); expect(parseMenu(flat)).toEqual(links); expect(markerOf(flat)).toBe(m); }
    expect(flattenMenu(links)[2].label).toBe("- Plans"); expect(flattenMenu([{ label: "X", url: "/", dropdown: true }], ">")[0].label).toBe("X");
    expect(markerOf([{ label: "Home" }, { label: "About" }])).toBe("-");
  });
  it("setMenu strips a typed marker, keeps the chosen one, and the preview writes it", () => {
    let t: any = createFromTemplate("starter", "x", "x");
    t = applyCommand(t, { op: "setMenu", navigation: [{ label: "Home", url: "/" }, { label: "Products", url: "/p/" }, { label: "> Plans", url: "/plans/", dropdown: true }], marker: ">" } as any);
    expect(t.menu.navigation[2].label).toBe("Plans"); expect(t.menu.marker).toBe(">");
    expect(renderPage(t, "home")).toContain("&gt; Plans");
    t = applyCommand(t, { op: "setMenu", navigation: t.menu.navigation, secondary: [] } as any); expect(t.menu.marker).toBe(">"); // an unchanged marker sticks
    expect(createFromTemplate("starter", "x", "x").menu).toBeNull();
  });
  it("ships the same rule in the theme script, and the new style classes", () => {
    const t: any = createFromTemplate("starter", "x", "x"); const js = String(buildTheme(t).files.get("assets/js/main.js")); const css = String(buildTheme(t).files.get("assets/css/screen.css"));
    expect(js).toMatch(/\[>\|»\]\\s\*\|\[-–\]\\s\+/); expect(js).toContain("ArrowDown");
    for (const c of ["gb-hss-card", "gb-hsi-caret", "gb-hsm-none", "gb-hsw-auto"]) expect(String(buildTheme(t).files.get("default.hbs"))).toContain(c);
    expect(css).toContain("gb-sub-ico");
  });
});

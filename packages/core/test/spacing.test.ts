import { describe, it, expect } from "vitest";
import { createFromTemplate, applyCommand, buildTheme, registry, Theme } from "../src/index.ts";

const base = (): any => applyCommand(createFromTemplate("blank", "T", "t"), { op: "addSection", page: "home", type: "text", settings: { title: "Hi", text: "x" } } as any);
describe("space above and below sections (em, 1 = the Design spacing)", () => {
  it("every page section defaults to 1 (a divider to 0.2, so a thin line isn't ringed by a whole section of air)", () => {
    const off: string[] = [];
    for (const d of registry.values()) { if (d.global) continue; const def = d.schema.parse({}) as any; const want = d.type === "divider" ? 0.2 : 1; if (def.spaceAbove !== want || def.spaceBelow !== want) off.push(`${d.type}: ${def.spaceAbove}/${def.spaceBelow}`); }
    expect(off).toEqual([]);
  });
  it("no section hard-codes its own pixel spacing any more", () => {
    const home = (type: string) => { let t: any = createFromTemplate("blank", "T", "t"); for (const s of [...t.pages.home]) t = applyCommand(t, { op: "removeSection", page: "home", id: s.id } as any); t = applyCommand(t, { op: "addSection", page: "home", type, settings: {} } as any); return String(buildTheme(t).files.get("home.hbs")); };
    for (const type of ["hero-newsletter", "hero-minimal", "hero-search", "text", "features"]) expect(home(type), type).not.toMatch(/--gb-pt:|--gb-pb:/);
  });
  it("writes a unitless multiplier only when it differs from 1, and CSS multiplies it by the Design spacing", () => {
    let t: any = base(); const id = t.pages.home[0].id;
    t = applyCommand(t, { op: "updateSection", id, settings: { spaceAbove: 2, spaceBelow: 0.5, phoneSpaceAbove: 0.25 } } as any);
    const f = buildTheme(t).files; const hbs = String(f.get("home.hbs")); expect(hbs).toContain("--gb-pt:2"); expect(hbs).toContain("--gb-pb:0.5"); expect(hbs).toContain("--gb-ppt:0.25");
    const css = String(f.get("assets/css/screen.css")); expect(css).toContain("padding-block:calc(var(--gb-pt,1)*var(--gb-space)) calc(var(--gb-pb,1)*var(--gb-space))"); expect(css).not.toContain("var(--gb-pt,var(--gb-space))");
  });
  it("rejects values outside the allowed range", () => { const t: any = base(); const id = t.pages.home[0].id; for (const bad of [{ spaceAbove: -1 }, { spaceBelow: 7 }, { phoneSpaceAbove: 5 }]) expect(() => applyCommand(t, { op: "updateSection", id, settings: bad } as any)).toThrow(); });
  it("themes saved with pixel padding convert to em (80px = 1) and the footer's pixel gap too", () => {
    const raw: any = JSON.parse(JSON.stringify(base()));
    raw.pages.home[0].settings = { ...raw.pages.home[0].settings, paddingTop: 160, paddingBottom: 40, phonePaddingTop: 12, phonePaddingBottom: 0 };
    raw.footer.settings = { ...raw.footer.settings, gapAbove: 64 };
    const back: any = Theme.parse(raw); const s = back.pages.home[0].settings;
    expect(s.spaceAbove).toBe(2); expect(s.spaceBelow).toBe(0.5); expect(s.phoneSpaceAbove).toBe(0.15); expect(s.phoneSpaceBelow).toBe(0);
    for (const k of ["paddingTop", "paddingBottom", "phonePaddingTop", "phonePaddingBottom"]) expect(k in s).toBe(false);
    expect(back.footer.settings.spaceAbove).toBe(0.8); expect("gapAbove" in back.footer.settings).toBe(false);
    expect(Theme.parse(JSON.parse(JSON.stringify(back))).pages.home[0].settings.spaceAbove).toBe(2); // converting twice changes nothing
  });
});

import { describe, expect, it } from "vitest";
import { createFromTemplate, applyCommand, buildTheme, registry } from "../src/index.ts";
import { renderPage } from "../src/preview.ts";

/** Ghost's internal (#hash) tags must never be displayed by any section that shows tags. */
describe("internal tags are never displayed", () => {
  it("every tag-showing template skips internal tags", () => {
    const bad = new Set<string>();
    for (const d of registry.values()) {
      if (d.global) continue; const page = d.pages[0] as any; if (!page) continue;
      let t: any = createFromTemplate("blank", "T", "t");
      for (const s of [...(t.pages[page] ?? [])]) t = applyCommand(t, { op: "removeSection", page, id: s.id } as any);
      try { t = applyCommand(t, { op: "addSection", page, type: d.type, settings: { showTag: true, showTags: true, tagIcon: true } } as any); } catch { continue; }
      for (const [name, body] of buildTheme(t, { preview: true }).files) {
        if (!/\.hbs$/.test(String(name))) continue; const s = String(body);
        for (const m of s.matchAll(/\{\{#primary_tag\}\}/g)) if (!s.slice(m.index!, m.index! + 60).includes('{{#match visibility "internal"}}')) bad.add(`${d.type}: ${name} primary_tag`);
        if (/\{\{#foreach tags\}\}/.test(s)) bad.add(`${d.type}: ${name} foreach tags without visibility`);
      }
    }
    expect([...bad]).toEqual([]);
  });

  it("the preview, whose sample post carries an internal tag, shows the public tags only", () => {
    let t: any = createFromTemplate("blank", "T", "t");
    for (const type of ["post-tags", "post-header"]) t = applyCommand(t, { op: "addSection", page: "post", type, settings: {} } as any);
    const html = renderPage(t, "post");
    expect(html).toContain("Updates"); expect(html).not.toMatch(/members-only/i);
  });
});

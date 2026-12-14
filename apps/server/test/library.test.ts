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
  it("styles tables in post content with theme tokens", () => {
    let t = createTheme("T", "t"); t = applyCommand(t, { op: "addSection", page: "post", type: "post-content" });
    const css = buildTheme(t).files.get("assets/css/theme.css") as string ?? [...buildTheme(t).files.entries()].filter(([k]) => k.endsWith(".css")).map(([, v]) => String(v)).join("\n");
    expect(css).toMatch(/\.gb-prose table\{[^}]*overflow-x:auto/);
    expect(css).toMatch(/\.gb-prose thead th\{[^}]*var\(--gb-surface\)/);
    expect(css).toMatch(/\.gb-prose th,\.gb-prose td\{[^}]*var\(--gb-line\)/);
    expect(css).toContain(".gb-prose caption");
  });
  it("only advertises section types that exist and have unique ids", () => {
    const types = [...registry.keys()]; expect(new Set(types).size).toBe(types.length);
    expect(types.length).toBeGreaterThanOrEqual(18);
  });
});

import { TEMPLATES, createFromTemplate, Theme as ThemeSchema } from "@ghost-editor/core";
describe("starter portfolio", () => {
  it("offers Blank first plus a distinct set of designed starters", () => {
    expect(TEMPLATES[0].id).toBe("blank"); expect(TEMPLATES.length).toBeGreaterThanOrEqual(7);
    expect(new Set(TEMPLATES.map((t) => t.id)).size).toBe(TEMPLATES.length);
    const looks = TEMPLATES.map((t) => { const d = createFromTemplate(t.id, "X", "x").design; return `${d.brand}|${d.bg}|${d.fontHeading}|${d.radius}`; });
    // every designed starter has its own look (Blank/Simple share the default look by design)
    expect(new Set(looks.slice(2)).size).toBe(looks.length - 2);
    for (const t of TEMPLATES) { expect(t.description.length, t.id).toBeGreaterThan(20); expect(t.tags.length, t.id).toBeGreaterThan(0); }
  });
  for (const t of TEMPLATES) {
    it(`"${t.id}" is a valid, editable, validator-clean theme`, async () => {
      const doc = createFromTemplate(t.id, `${t.name} Test`, `${t.id}-test`);
      expect(ThemeSchema.safeParse(doc).success).toBe(true);
      const { files } = buildTheme(doc);
      const r = await validateTheme(files); expect(r.errors, JSON.stringify(r.errors)).toEqual([]);
      for (const p of PAGE_TYPES) expect(renderPage(doc, p), `${t.id}/${p}`).not.toMatch(/\{\{/);
      // editable: every section it uses is a registered type that accepts its own settings
      for (const s of [doc.header, doc.footer, ...Object.values(doc.pages).flat()]) expect(() => registry.get(s.type)!.schema.parse(s.settings), `${t.id}:${s.type}`).not.toThrow();
    });
  }
  it("Blank has an empty home and only the pages Ghost needs", () => {
    const b = createFromTemplate("blank", "B", "b");
    expect(b.pages.home).toEqual([]); expect(b.pages.post.map((s) => s.type)).toEqual(["post-header", "post-content"]);
    expect(Object.values(b.pages).flat().length).toBeLessThan(12);
  });
});

describe("styles ship with the markup that needs them", () => {
  /** Section CSS is only emitted for sections in use, so shared primitives must not live inside one section's CSS. */
  const classesIn = (files: Map<string, string | Uint8Array>) => {
    const out = new Set<string>();
    for (const [k, v] of files) if (k.endsWith(".hbs")) for (const m of String(v).matchAll(/class="([^"]*)"/g)) for (const c of m[1].split(/\s+/)) if (/^gb-[a-z0-9-]+$/.test(c)) out.add(c);
    return out;
  };
  /** Classes that are intentionally style-less hooks (selectors for scripts, tests or per-section CSS elsewhere). */
  const HOOKS = /^(gb-s-.+|gb-bg-none|gb-code-(auto|dark|light|ln)|gb-logo(-text)?|gb-hero-copy|gb-split-copy|gb-img-(left|right)|gb-pcols-[12]|gb-plans|gb-has-toc|gb-wl-copy|gb-wl-form|gb-side-right|gb-widget-[a-z]+)$/;
  const missing = (files: Map<string, string | Uint8Array>) => {
    const css = files.get("assets/css/screen.css") as string;
    return [...classesIn(files)].filter((c) => !HOOKS.test(c) && !new RegExp(`\\.${c}(?![\\w-])`).test(css));
  };
  for (const t of TEMPLATES) {
    it(`"${t.id}": every gb- class used has a style rule`, () => {
      expect(missing(buildTheme(createFromTemplate(t.id, "T", "t")).files)).toEqual([]);
    });
  }
  it("a theme with a single section still styles it (no hidden cross-section dependency)", () => {
    for (const def of registry.values()) {
      if (def.global) continue;
      for (const page of PAGE_TYPES) {
        if (!def.pages.includes("*") && !def.pages.includes(page)) continue;
        let t = createFromTemplate("blank", "T", "t");
        t = applyCommand(t, { op: "addSection", page, type: def.type });
        expect(missing(buildTheme(t).files), `${def.type}@${page}`).toEqual([]);
      }
    }
  });
});

describe("shared archive mode is validator-clean for every starter", () => {
  for (const t of TEMPLATES) {
    it(`"${t.id}" with shared tag/author layout`, async () => {
      const doc = applyCommand(createFromTemplate(t.id, "T", "t"), { op: "setArchive", mode: "shared" });
      const { files } = buildTheme(doc); const r = await validateTheme(files); expect(r.errors, JSON.stringify(r.errors)).toEqual([]);
      for (const p of PAGE_TYPES) expect(renderPage(doc, p), `${t.id}/${p}`).not.toMatch(/\{\{/);
      const css = files.get("assets/css/screen.css") as string;
      for (const f of ["tag.hbs", "author.hbs"]) for (const m of String(files.get(f)).matchAll(/class="([^"]*)"/g)) for (const c of m[1].split(/\s+/)) if (/^gb-[a-z0-9-]+$/.test(c) && !/^(gb-s-.+|gb-bg-none|gb-code-.+|gb-logo(-text)?|gb-hero-copy|gb-split-copy|gb-img-.+|gb-pcols-.+|gb-plans|gb-has-toc|gb-wl-copy|gb-wl-form|gb-side-right|gb-widget-[a-z]+)$/.test(c)) expect(new RegExp(`\\.${c}(?![\\w-])`).test(css), `${t.id}:${f}:${c}`).toBe(true);
    });
  }
});

describe("right-to-left readiness (FR-I18N-04)", () => {
  /** Physical left/right properties break RTL layouts. Use logical ones (margin-inline-start, inset-inline-end, text-align:start…). */
  const PHYSICAL = /(?:^|[;{}\s])(?:margin-left|margin-right|padding-left|padding-right|border-left|border-right|border-top-left-radius|border-top-right-radius|left|right|float|text-align\s*:\s*(?:left|right)|clear\s*:\s*(?:left|right))\s*[:]/g;
  const allSections = () => { let t = createFromTemplate("blank", "T", "t"); for (const def of registry.values()) { if (def.global) continue; for (const page of PAGE_TYPES) { if (def.pages.includes("*") || def.pages.includes(page)) { t = applyCommand(t, { op: "addSection", page, type: def.type }); break; } } } return t; };
  it("no section or base style uses a physical left/right property", () => {
    const css = buildTheme(allSections()).files.get("assets/css/screen.css") as string;
    const hits = [...css.matchAll(PHYSICAL)].map((m) => m[0].trim()); expect([...new Set(hits)]).toEqual([]);
    // shorthand padding/margin with four DIFFERENT values is also direction-dependent
    const four = [...css.matchAll(/(?:padding|margin)\s*:\s*([^;}{]+)/g)].map((m) => m[1].trim().split(/\s+/)).filter((p) => p.length === 4 && p[1] !== p[3]).map((p) => p.join(" "));
    expect(four).toEqual([]);
  });
  it("declares dir=rtl on the document when enabled and ltr otherwise", () => {
    const t = createTheme("T", "t"); expect(buildTheme(t).files.get("default.hbs") as string).toContain('dir="ltr"');
    const r = applyCommand(t, { op: "updateDesign", patch: { rtl: true } }); expect(buildTheme(r).files.get("default.hbs") as string).toContain('dir="rtl"');
  });
});

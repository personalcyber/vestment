// Dev helper: for every section, list gb- classes used in its markup that have no CSS rule (see library.test.ts for the rule).
import { applyCommand, buildTheme, createFromTemplate, PAGE_TYPES, registry } from "@ghost-editor/core";
const HOOKS = /^(gb-s-.+|gb-bg-none|gb-code-(auto|dark|light|ln)|gb-logo(-text)?|gb-hero-copy|gb-split-copy|gb-img-(left|right)|gb-pcols-[12]|gb-plans|gb-has-toc|gb-wl-copy|gb-wl-form|gb-side-right|gb-widget-[a-z]+)$/;
const only = process.argv[2];
for (const def of registry.values()) {
  if (def.global || (only && def.type !== only)) continue;
  const page = PAGE_TYPES.find((p) => def.pages.includes("*") || def.pages.includes(p as any)); if (!page) continue;
  let t = createFromTemplate("blank", "T", "t"); t = applyCommand(t, { op: "addSection", page, type: def.type });
  const files = buildTheme(t).files; const css = files.get("assets/css/screen.css") as string; const used = new Set<string>();
  for (const [k, v] of files) if (k.endsWith(".hbs")) for (const m of String(v).matchAll(/class="([^"]*)"/g)) for (const c of m[1].split(/\s+/)) if (/^gb-[a-z0-9-]+$/.test(c)) used.add(c);
  const miss = [...used].filter((c) => !HOOKS.test(c) && !new RegExp(`\\.${c}(?![\\w-])`).test(css));
  if (miss.length) console.log(def.type, miss.join(" "));
}

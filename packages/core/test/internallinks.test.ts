import { describe, it, expect } from "vitest";
import { applyCommand, buildTheme, createTheme, createFromTemplate, TEMPLATES } from "../src/index.ts";

/** Every same-site link a built theme emits must be a file it ships or a route its routes.yaml creates (or a Ghost built-in). */
const GHOST_BUILTINS = [/^\/$/, /^\/(tag|author)\//, /^\/rss\/$/, /^\/sitemap/, /^\/ghost\//, /^\/content\//, /^\/members\//, /^\/#\//, /^\/blog\/?$/, /^\/search\/?$/];
function internalRefs(html: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/\b(?:href|src)="(\/[^"#?{}]*)/g)) out.push(m[1]);
  return out;
}
function unresolved(files: Map<string, string | Uint8Array>): string[] {
  const routes = String(files.get("routes.yaml") ?? "");
  const declared = [...routes.matchAll(/^ {2}(\/[^:\s]*):/gm)].map((m) => m[1]);
  const bad = new Set<string>();
  for (const [name, body] of files) {
    if (!name.endsWith(".hbs") || typeof body !== "string") continue;
    for (const p of internalRefs(body)) {
      if (files.has(p.slice(1)) || declared.includes(p) || GHOST_BUILTINS.some((r) => r.test(p))) continue;
      if (p === "/blog/rss/" && declared.includes("/blog/")) continue; // Ghost adds the feed under every collection
      if (p === "/rss/" && !declared.some((d) => d.startsWith("/blog"))) continue; // Ghost's default feed exists while the posts collection stays at /
      bad.add(`${name}: ${p}`);
    }
  }
  return [...bad];
}

describe("internal links resolve to a shipped file or a route", () => {
  const withBoth = () => { let t = applyCommand(createTheme("T", "t"), { op: "updateDesign", patch: { icons: { webManifest: true } } }); return t; };
  for (const routesApplied of [false, true]) {
    it(`default theme (routes applied: ${routesApplied})`, () => {
      expect(unresolved(buildTheme(createTheme("T", "t"), { routesApplied }).files)).toEqual([]);
    });
    it(`manifest on (routes applied: ${routesApplied})`, () => {
      const f = buildTheme(withBoth(), { routesApplied }).files;
      expect(unresolved(f)).toEqual([]);
      expect(String(f.get("default.hbs")).includes('rel="manifest"')).toBe(routesApplied);
    });
  }
  it("a feed link points at /blog/rss/ once the generated routes are applied, /rss/ otherwise", () => {
    const podcast = TEMPLATES.find((x) => x.id === "podcast"); if (!podcast) return;
    for (const [applied, want] of [[true, "/blog/rss/"], [false, "/rss/"]] as const) {
      const f = buildTheme(createFromTemplate("podcast", "P", "p"), { routesApplied: applied }).files;
      const html = [...f.entries()].filter(([n]) => n.endsWith(".hbs")).map(([, b]) => String(b)).join("\n");
      expect(html).toContain(`href="${want}"`); expect(html).not.toContain(`href="${applied ? "/rss/" : "/blog/rss/"}"`);
      expect(unresolved(f)).toEqual([]);
    }
  });
});

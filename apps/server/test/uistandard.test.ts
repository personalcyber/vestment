// Enforces docs/DESIGN-STANDARD.md for the editor UI (apps/web). Each check is a ratchet: the count of
// existing violations is recorded in apps/web/ui-legacy.json and may only go down. When you fix some,
// run `UPDATE_UI_LEGACY=1 npx vitest run apps/server/test/uistandard.test.ts` and commit the lower numbers.
import { describe, it, expect } from "vitest";
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
// TypeScript 7 no longer ships the JS compiler API this test walks the syntax tree with, so it uses the 5.9 copy installed as `typescript-api`.
import ts from "typescript-api";
import { ratio } from "../../../packages/core/src/contrast.ts";

const webSrc = new URL("../../web/src/", import.meta.url).pathname;
const legacyPath = new URL("../../web/ui-legacy.json", import.meta.url).pathname;
const css = readFileSync(join(webSrc, "styles.css"), "utf8");
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const tsx = walk(webSrc).filter((f) => f.endsWith(".tsx")).map((f) => ({ f: f.slice(webSrc.length), src: readFileSync(f, "utf8") }));

// CSS with the token/palette blocks removed: these may hold literals, nothing else may.
const tokenBlock = /:root(?:\[data-theme=\w+\]|:not\(\[data-theme=dark\]\))?\{[^}]*\}/g;
const cssBody = css.replace(tokenBlock, "").replace(/\/\*[\s\S]*?\*\//g, "");
const count = (re: RegExp, s: string) => (s.match(re) || []).length;

// A plain <button> (no className, or only primary/danger/link/small, computed or not) must be the Button primitive. Specialised controls that carry their own class (tool, chip, tile…) or a role (menuitem, radio…) may stay raw, and so may one marked `/* ui-raw: why */` in its tag.
const plainButtons = tsx.filter((t) => !t.f.startsWith("ui/")).reduce((n, t) => {
  const sf = ts.createSourceFile(t.f, t.src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX); let c = 0;
  const visit = (node: ts.Node) => {
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText() === "button") {
      const attrs = node.openingElement.attributes.properties; const names = attrs.map((a) => (ts.isJsxAttribute(a) ? a.name.getText() : "..."));
      const ca = attrs.find((a) => ts.isJsxAttribute(a) && a.name.getText() === "className") as ts.JsxAttribute | undefined;
      let plain = !names.includes("ref") && !names.includes("style") && !names.includes("...") && !names.includes("role");
      // A deliberate raw button carries a `/* ui-raw: why */` comment inside its opening tag.
      if (node.openingElement.getText().includes("ui-raw:")) plain = false;
      if (ca) {
        const init = ca.initializer;
        if (!init) plain = false;
        else if (ts.isStringLiteral(init)) { const k = init.text.split(/\s+/); if (!k.every((x) => ["primary", "danger", "link", "small"].includes(x)) || (k.includes("link") && k.includes("danger"))) plain = false; }
        else {
          // Computed className: only the string pieces are known. A stable base class (anything besides primary/danger/link/small and the "on" state) makes it a specialised control.
          const parts: string[] = []; const grab = (n: ts.Node) => { if (ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n)) parts.push(n.text); ts.forEachChild(n, grab); };
          grab(init);
          if (parts.join(" ").split(/\s+/).some((x) => x && !["primary", "danger", "link", "small", "on"].includes(x))) plain = false;
        }
      }
      if (plain) c++;
    }
    ts.forEachChild(node, visit);
  };
  visit(sf); return n + c;
}, 0);

const checks: Record<string, number> = {
  "css hex colour outside tokens": count(/#[0-9a-fA-F]{3,8}\b/g, cssBody),
  "css rgb()/rgba() outside tokens": count(/rgba?\(/g, cssBody),
  "css physical left/right property": count(/(?:^|[{;])\s*(?:margin|padding|border)-(?:left|right)\s*:|(?:^|[{;])\s*(?:left|right)\s*:|text-align\s*:\s*(?:left|right)/g, cssBody),
  "css px radius": count(/border-radius\s*:[^;}]*\d+px/g, cssBody),
  "css px font-size": count(/font-size\s*:\s*\d+px/g, cssBody),
  "css opacity on disabled": count(/:disabled[^{]*\{[^}]*opacity/g, cssBody),
  "tsx native confirm/prompt/alert": tsx.reduce((n, t) => n + count(/(?<![\w.$])(?:window\.)?(?:confirm|prompt|alert)\(/g, t.src), 0),
  // Geometry that depends on runtime values (zoom, pointer, chosen font) may keep an inline style, marked `/* ui-dynamic: why */` on the same line.
  "tsx plain button (use Button)": plainButtons,
  "tsx inline style": tsx.reduce((n, t) => n + count(/\bstyle=\{\{(?![^\n]*ui-dynamic)/g, t.src), 0),
};

const legacy: Record<string, number> = JSON.parse(readFileSync(legacyPath, "utf8"));
if (process.env.UPDATE_UI_LEGACY) writeFileSync(legacyPath, JSON.stringify(checks, null, 2) + "\n");

describe("editor design standard: ratchets", () => {
  for (const [name, n] of Object.entries(checks)) {
    it(name, () => {
      const allowed = process.env.UPDATE_UI_LEGACY ? n : legacy[name];
      expect(allowed, `no baseline for "${name}" in apps/web/ui-legacy.json`).toBeTypeOf("number");
      expect(n, `"${name}" went up: new code must use tokens/primitives (docs/DESIGN-STANDARD.md)`).toBeLessThanOrEqual(allowed);
      expect(n, `"${name}" went down: run UPDATE_UI_LEGACY=1 to lock in the gain`).toBeGreaterThanOrEqual(allowed);
    });
  }
});

describe("editor design standard: contrast", () => {
  const vars = (block: string) => Object.fromEntries([...block.matchAll(/--([\w-]+):(#[0-9a-fA-F]{3,8})/g)].map((m) => [m[1], m[2].length === 4 ? "#" + [...m[2].slice(1)].map((c) => c + c).join("") : m[2]]));
  const dark = vars(css.match(/:root\{--bg[^}]*\}/)![0]);
  const light = vars(css.match(/:root\[data-theme=light\]\{[^}]*\}/)![0]);
  const pairs: [string, string][] = [["text", "bg"], ["text", "panel"], ["muted", "bg"], ["muted", "panel"], ["on-brand", "brand"], ["brand", "panel"], ["danger", "panel"], ["ok", "panel"], ["warn", "panel"], ["toast-text", "ok"], ["toast-text", "danger"]];
  // Known failures to fix when the palette is touched; may only shrink. Format "palette:fg/bg".
  const known: string[] = JSON.parse(readFileSync(legacyPath, "utf8"))["_contrast_known"] ?? [];
  const failing = (): string[] => [["dark", dark], ["light", light]].flatMap(([n, p]) => pairs.filter(([a, b]) => ratio((p as any)[a], (p as any)[b]) < 4.5).map(([a, b]) => `${n}:${a}/${b}`));
  it("token pairs meet AA 4.5:1 except the recorded ones", () => {
    const f = failing();
    expect(f.filter((x) => !known.includes(x)), "new contrast failure").toEqual([]);
    expect(known.filter((x) => !f.includes(x)), "fixed: remove from _contrast_known").toEqual([]);
  });
});

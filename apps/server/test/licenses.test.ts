import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

// The product is Apache-2.0 (LICENSE, NOTICE). Dependencies must stay permissive, so nothing with a copyleft, network-copyleft,
// non-commercial or unknown licence can arrive unnoticed. The known exceptions are listed in docs/THIRD-PARTY.md and NOTICE.
const ROOT = join(import.meta.dirname, "..", "..", "..");
const ALLOWED = /^(MIT|MIT-0|ISC|0BSD|BSD-2-Clause|BSD-3-Clause|Apache-2\.0|BlueOak-1\.0\.0|Unlicense|CC0-1\.0|Python-2\.0|BSD)$/;
const EXCEPTIONS: Record<string, string> = { "caniuse-lite": "CC-BY-4.0", "@img/sharp-libvips-linux-x64": "LGPL-3.0-or-later", "@img/sharp-libvips-linuxmusl-x64": "LGPL-3.0-or-later", "@img/sharp-libvips-linux-arm64": "LGPL-3.0-or-later", "@img/sharp-libvips-linuxmusl-arm64": "LGPL-3.0-or-later", "@img/sharp-libvips-darwin-x64": "LGPL-3.0-or-later", "@img/sharp-libvips-darwin-arm64": "LGPL-3.0-or-later", "@img/sharp-wasm32": "Apache-2.0 AND LGPL-3.0-or-later AND MIT" };
// lightningcss (MPL-2.0, file-level copyleft) and its per-platform binaries come with Vite 8 and are build tooling only: unmodified, not bundled.
const exceptionFor = (name: string) => (EXCEPTIONS[name] ?? (/^lightningcss(-[a-z0-9-]+)?$/.test(name) ? "MPL-2.0" : undefined));
const licenceOf = (j: any): string => (typeof j.license === "string" ? j.license : j.license?.type || (j.licenses ?? []).map((l: any) => l.type).join(" OR ") || "UNKNOWN");
const split = (l: string) => l.replace(/[()]/g, "").split(/\s+(?:OR|AND)\s+/);

function installed(dir: string, out: { name: string; license: string }[] = []) {
  for (const e of readdirSync(dir)) {
    if (e.startsWith(".")) continue; const p = join(dir, e);
    if (e.startsWith("@")) { installed(p, out); continue; }
    const pj = join(p, "package.json"); if (!existsSync(pj)) continue;
    try { const j = JSON.parse(readFileSync(pj, "utf8")); out.push({ name: j.name, license: licenceOf(j) }); } catch { /* not a package */ }
    if (existsSync(join(p, "node_modules"))) installed(join(p, "node_modules"), out);
  }
  return out;
}

describe("licences", () => {
  it("the product carries the Apache-2.0 licence, a notice, and the licence in every package.json", () => {
    expect(readFileSync(join(ROOT, "LICENSE"), "utf8")).toContain("Apache License");
    expect(readFileSync(join(ROOT, "NOTICE"), "utf8")).toMatch(/Themes you build are yours/);
    for (const f of ["package.json", "apps/server/package.json", "apps/web/package.json", "packages/core/package.json"]) expect(JSON.parse(readFileSync(join(ROOT, f), "utf8")).license, f).toBe("Apache-2.0");
  });
  it("every installed dependency is permissively licensed (apart from the documented notices)", () => {
    const bad = installed(join(ROOT, "node_modules")).filter((p) => !p.name.startsWith("@ghost-editor/")).filter((p) => (exceptionFor(p.name) ? exceptionFor(p.name) !== p.license : !split(p.license).every((l) => ALLOWED.test(l))));
    expect(bad, `disallowed or unknown licences: ${bad.map((b) => `${b.name} (${b.license})`).join(", ")}`).toEqual([]);
  });
  it("the exceptions are written up in the third-party notice", () => {
    const t = readFileSync(join(ROOT, "docs", "THIRD-PARTY.md"), "utf8"); expect(t).toContain("libvips"); expect(t).toContain("caniuse-lite");
  });
});

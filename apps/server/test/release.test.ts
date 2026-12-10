import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
// @ts-expect-error plain .mjs helper without types
import { entryFor, draftFor } from "../../../scripts/release-notes.mjs";

const ROOT = join(__dirname, "../../..");
describe("weekly release", () => {
  const log = "# Changelog\n\n## v2026.51 (2026-12-21)\n\n### Fixed\n- B\n\n## v2026.50 (2026-12-14)\n\n### Added\n- A\n\n### Security\n";
  it("takes exactly one version's entry from CHANGELOG.md and treats a missing or empty one as missing", () => {
    expect(entryFor(log, "v2026.50")).toBe("### Added\n- A\n\n### Security"); expect(entryFor(log, "v2026.51")).toContain("- B"); expect(entryFor(log, "v2026.49")).toBeNull();
    expect(entryFor("## v2026.50 (x)\n\n### Added\n\n### Fixed\n", "v2026.50")).toBeNull(); expect(entryFor(log, "v2026.5")).toBeNull(); expect(entryFor(log, "main")).toBeNull();
    expect(entryFor("## v2026.500 (x)\n- A\n", "v2026.50")).toBeNull();
  });
  it("drafts an entry from commit subjects, and the script rejects a bad tag or a missing entry", () => {
    expect(draftFor("v2026.50", ["One (#1)", "Two (#2)"], "2026-12-14")).toBe("## v2026.50 (2026-12-14)\n\n### Added\n\n### Changed\n- One (#1)\n- Two (#2)\n\n### Fixed\n\n### Security\n");
    const run = (...a: string[]) => spawnSync("node", ["scripts/release-notes.mjs", ...a], { cwd: ROOT, encoding: "utf8" });
    expect(run("nope").status).toBe(2); const miss = run("v1999.01"); expect(miss.status).toBe(1); expect(miss.stderr).toMatch(/no entry for v1999\.01/);
  });
  it("the workflow gates before it publishes, signs by digest, and keeps secrets out of the image", () => {
    const y = readFileSync(join(ROOT, ".github/workflows/release.yml"), "utf8"); const at = (s: string) => y.indexOf(s);
    expect(at("&& npm test")).toBeGreaterThan(0); expect(at("&& npm test")).toBeLessThan(at("build-push-action")); expect(at("cosign sign --yes")).toBeGreaterThan(at("build-push-action")); expect(at("gh release create")).toBeGreaterThan(at("cosign sign --yes"));
    expect(y).toContain("steps.build.outputs.digest"); expect(y).toContain("id-token: write"); expect(y).toContain("packages: write"); expect(y).toMatch(/release-notes\.mjs/);
    const ign = readFileSync(join(ROOT, ".dockerignore"), "utf8").split("\n").map((l) => l.trim());
    for (const must of [".env", ".env.*", "data", ".git", "update"]) expect(ign, must).toContain(must);
  });
});

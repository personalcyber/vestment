import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

/** Install settings (GLOSSARY): every VESTMENT_* / OLLAMA_* variable the server reads must reach the container, or be listed here with a reason.
 *  Compose forwards only the names it lists and `.env` is not an env_file, so a missing line is a setting that silently does nothing in Docker. */
const ROOT = resolve(__dirname, "../../..");
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
const NAME = /\b(?:VESTMENT|OLLAMA)_[A-Z][A-Z_]*\b/g;

/** Not forwarded on purpose. */
const NOT_FORWARDED: Record<string, string> = {
  VESTMENT_PLAYWRIGHT: "optional screenshots are not part of the Docker image (docs/DEPLOY.md)",
  VESTMENT_CHROMIUM: "optional screenshots are not part of the Docker image (docs/DEPLOY.md)",
  VESTMENT_CHROMIUM_NOSANDBOX: "optional screenshots are not part of the Docker image (docs/DEPLOY.md)",
  VESTMENT_VERSION: "overrides the version read from package.json; set by builds, not by installs",
  VESTMENT_UPDATE_API: "mirror of the GitHub API for tests; undocumented",
};

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? sourceFiles(join(dir, e.name)) : e.name.endsWith(".ts") ? [join(dir, e.name)] : []));
}
/** Names the server reads: every match in apps/server/src, comments included (a name in a comment is still a name a person will set). */
const read_by_server = new Set(sourceFiles(join(ROOT, "apps/server/src")).filter((f) => !f.endsWith("envcompat.ts")).flatMap((f) => readFileSync(f, "utf8").match(NAME) ?? []));

const composeText = read("docker-compose.yml");
const service = composeText.slice(composeText.indexOf("\n  ghost-editor:"), composeText.indexOf("\n  caddy:"));
const forwardedByCompose = new Set([...service.matchAll(/^ {6}([A-Z][A-Z0-9_]*):/gm)].map((m) => m[1]));
const setByImage = new Set([...read("Dockerfile").matchAll(/\b(VESTMENT_[A-Z_]+)=/g)].map((m) => m[1]));
const reaches = (n: string) => forwardedByCompose.has(n) || setByImage.has(n);

describe("install settings reach the container", () => {
  it("finds the lists it compares (guards the scan itself)", () => {
    expect(read_by_server.size).toBeGreaterThan(15);
    expect(forwardedByCompose.has("VESTMENT_PUBLIC_URL")).toBe(true);
    expect(setByImage.has("VESTMENT_WEB")).toBe(true);
  });
  it("every variable the server reads is forwarded, set by the image, or listed with a reason", () => {
    const missing = [...read_by_server].filter((n) => !reaches(n) && !(n in NOT_FORWARDED)).sort();
    expect(missing, `add each to the ghost-editor environment: in docker-compose.yml (bare "NAME:" lines), or to NOT_FORWARDED with a reason`).toEqual([]);
  });
  it("the allow-list holds only names the server reads and compose does not forward", () => {
    for (const n of Object.keys(NOT_FORWARDED)) { expect(read_by_server.has(n), `${n} is no longer read`).toBe(true); expect(reaches(n), `${n} is forwarded now`).toBe(false); }
  });
  it("every variable in the docs/DEPLOY.md table is forwarded, set by the image, or listed with a reason", () => {
    const table = read("docs/DEPLOY.md").split("\n").filter((l) => l.startsWith("| `")).map((l) => l.split("|")[1]);
    const documented = new Set(table.flatMap((cell) => cell.match(NAME) ?? []));
    expect(documented.size).toBeGreaterThan(10);
    const missing = [...documented].filter((n) => !reaches(n) && !(n in NOT_FORWARDED)).sort();
    expect(missing).toEqual([]);
  });
});

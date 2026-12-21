import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

// A react-dom that does not match react renders the editor as a blank page
// ("Cannot read properties of undefined (reading 'S')"), and nothing else in the tests loads the web bundle.
const web = new URL("../../web/", import.meta.url);
const req = createRequire(new URL("package.json", web));
const version = (name: string): string => JSON.parse(readFileSync(req.resolve(`${name}/package.json`), "utf8")).version;
const major = (v: string) => v.split(".")[0];

describe("editor React versions", () => {
  it("resolves react and react-dom to the same version from apps/web", () => {
    expect(version("react-dom")).toBe(version("react"));
  });
  it("keeps the declared ranges and @types on the same major", () => {
    const pkg = JSON.parse(readFileSync(new URL("package.json", web), "utf8"));
    const all = { ...pkg.dependencies, ...pkg.devDependencies };
    const majors = ["react", "react-dom", "@types/react", "@types/react-dom"].map((n) => major(String(all[n]).replace(/^[^\d]*/, "")));
    expect(new Set(majors).size).toBe(1);
  });
});

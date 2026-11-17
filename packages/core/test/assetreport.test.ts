import { describe, it, expect } from "vitest";
import { createTheme, buildTheme } from "../src/index.ts";

describe("missing picture/file reporting in the theme", () => {
  it("ships the report address and script only on a deployed theme that has an editor address", () => {
    const t = createTheme("R", "r");
    const dep = buildTheme(t, { formEndpoint: "https://editor.example" }).files; const hbs = dep.get("default.hbs") as string;
    expect(hbs).toContain('<meta name="gb-missing" content="https://editor.example/e/missing">'); expect(dep.get("assets/js/main.js") as string).toContain("gb-missing");
    expect(buildTheme(t, { formEndpoint: "https://editor.example", preview: true }).files.get("default.hbs") as string).not.toContain("gb-missing");
    expect(buildTheme(t, {}).files.get("default.hbs") as string).not.toContain("gb-missing");
  });
});

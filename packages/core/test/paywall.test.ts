import { describe, it, expect } from "vitest";
import { createFromTemplate, buildTheme } from "../src/index.ts";

describe("members paywall box (Ghost's gh-post-upgrade-cta)", () => {
  for (const id of ["starter", "docs"]) it(`is styled from tokens, and never listed in the table of contents (${id})`, () => {
    const files = buildTheme(createFromTemplate(id, "T", "t")).files; const css = files.get("assets/css/screen.css") as string; const js = [...files].filter(([k]) => /\.js$/.test(k)).map(([, v]) => String(v)).join("\n");
    expect(css).toContain(".gh-post-upgrade-cta-content"); expect(css).toContain(".gh-btn");
    const rules = css.slice(css.indexOf(".gb-prose .gh-post-upgrade-cta{"), css.indexOf(".gb-prose .gh-post-upgrade-cta-content :focus-visible") + 80);
    expect(rules).toMatch(/background:var\(--gb-brand\)!important/); expect(rules).toMatch(/color:var\(--gb-on-brand\)/); expect(rules).not.toMatch(/(^|[^-])(left|right|margin-left|margin-right|padding-left|padding-right)\s*:/);
    expect(js).toContain('closest(".gh-post-upgrade-cta")');
  });
});

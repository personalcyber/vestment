import { describe, it, expect } from "vitest";
import { createTheme, applyCommand, buildTheme } from "../src/index.ts";

const CASES: [string, object][] = [
  ["video", { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" }],
  ["map", {}],
  ["booking", { bookingUrl: "https://calendly.com/someone/30min", embed: true }],
  ["hero-video", { videoUrl: "https://vimeo.com/76979871" }],
];
const out = (type: string, settings: object, consent: boolean) => {
  let t = createTheme("E", "e");
  if (consent) t = applyCommand(t, { op: "updateDesign", patch: { consent: { enabled: true } } } as any);
  t = applyCommand(t, { op: "addSection", page: "home", type, settings } as any);
  const files = buildTheme(t).files;
  return { html: [...files.entries()].filter(([k]) => k.endsWith(".hbs")).map(([, v]) => v as string).join("\n"), js: files.get("assets/js/main.js") as string };
};
describe("third-party embeds wait for consent (FR-FORM-03)", () => {
  for (const [type, settings] of CASES) {
    it(`${type}: no src until consent when the banner is on; a plain iframe when it is off`, () => {
      const on = out(type, settings, true).html;
      expect(on).toContain("data-gb-gate"); expect(on).toMatch(/<iframe data-src="https:\/\//); expect(on).not.toMatch(/<iframe src=/); expect(on).toContain("data-gb-gate-load");
      const off = out(type, settings, false).html;
      expect(off).toMatch(/<iframe src="https:\/\//); expect(off).not.toContain("data-gb-gate");
    });
  }
  it("the theme script loads gated embeds on acceptance or on click", () => {
    const { js } = out("video", CASES[0][1], true);
    expect(js).toContain("data-gb-gate-load"); expect(js).toContain("gbLoadGates");
  });
});

import { describe, it, expect } from "vitest";
import { createFromTemplate, applyCommand, buildTheme } from "../src/index.ts";

const css = (side: string) => {
  let t: any = createFromTemplate("blank", "T", "t");
  t = applyCommand(t, { op: "addSection", page: "post", type: "post-sidebar", settings: { side } } as any);
  return String(buildTheme(t).files.get("assets/css/screen.css"));
};
describe("post with sidebar starts flush at the top", () => {
  for (const side of ["right", "left"]) it(`${side}: first line of the article and of the sidebar share one top edge`, () => {
    const c = css(side);
    expect(c).toContain(".gb-post-layout>article>:first-child");
    expect(c).toContain(".gb-sidebar>.gb-widget:first-child>:first-child{margin-block-start:0}");
    expect(c).toContain("align-items:start");
  });
});

describe("contained frame keeps a sticky sidebar working", () => {
  it("clips with overflow:clip (hidden is only the fallback), so the section is not a scroll container", () => {
    let t: any = createFromTemplate("blank", "T", "t");
    t = applyCommand(t, { op: "addSection", page: "post", type: "post-sidebar", settings: { frame: "contained" } } as any);
    const c = String(buildTheme(t).files.get("assets/css/screen.css"));
    expect(c).toMatch(/\.gb-fr-contained\{[^}]*overflow:hidden;overflow:clip/);
  });
});

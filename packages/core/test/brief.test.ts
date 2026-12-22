import { describe, it, expect } from "vitest";
import { createFromTemplate, applyCommand, antiGenericCheck, blockingFindings, briefMissing, briefBlocks, emptyBrief, mergeBrief, skipBrief, Theme, TEMPLATES, REQUIRED_AREAS } from "../src/index.ts";

const area = (value: string, confidence = 0.9) => ({ value, confidence, source: "asked" as const });
const full = () => mergeBrief(emptyBrief(), { confidence: 0.9, areas: Object.fromEntries(REQUIRED_AREAS.map((a) => [a, area(`Harbour bakery, sourdough and rye, ${a}`)])) });

describe("theme brief", () => {
  it("lists every required area for an empty brief", () => {
    expect(briefMissing(undefined).length).toBe(REQUIRED_AREAS.length + 1);
  });
  it("is ready only with every required area and enough confidence", () => {
    expect(briefMissing(full())).toEqual([]);
    expect(briefMissing(mergeBrief(full(), { confidence: 0.5 })).map((m) => m.area)).toEqual([undefined]);
    expect(briefMissing(mergeBrief(full(), { areas: { look: area("airy serif", 0.4) } })).map((m) => m.area)).toEqual(["look"]);
    expect(briefMissing(full(), 0.95).length).toBeGreaterThan(0); // a higher threshold asks more
  });
  it("blocks edits while interviewing, not for hand-made themes or after approval", () => {
    expect(briefBlocks(undefined)).toBeNull();
    expect(briefBlocks(emptyBrief())).toMatch(/no approved brief/);
    expect(briefBlocks({ ...full(), status: "approved" })).toBeNull();
  });
  it("skipping approves and records what was assumed", () => {
    const s = skipBrief(mergeBrief(emptyBrief(), { areas: { purpose: area("a bakery") } }));
    expect(s.status).toBe("approved"); expect(s.skipped).toBe(true);
    expect(s.assumptions.join(" ")).toMatch(/No answer for voice/); expect(s.assumptions.join(" ")).not.toMatch(/No answer for purpose/);
  });
  it("is stored on the theme through the setBrief command and can be removed", () => {
    let t = createFromTemplate("blank", "T", "t");
    t = applyCommand(t, { op: "setBrief", brief: full() }); expect(Theme.parse(JSON.parse(JSON.stringify(t))).brief?.areas.purpose?.value).toMatch(/bakery/);
    t = applyCommand(t, { op: "setBrief", brief: null }); expect(t.brief).toBeUndefined();
  });
});

describe("anti-generic check", () => {
  const starter = TEMPLATES.find((x) => x.id !== "blank")!;
  it("fails an unchanged starter with filler copy", () => {
    let t = createFromTemplate(starter.id, "T", "t");
    const hero = t.pages.home[0];
    t = applyCommand(t, { op: "updateSection", id: hero.id, settings: { title: "Unlock the power of your seamless journey!" } });
    const f = antiGenericCheck(t);
    expect(blockingFindings(f).map((x) => x.code)).toEqual(expect.arrayContaining(["filler-copy", "starter-shape"]));
  });
  it("flags three of the same section in a row", () => {
    let t = createFromTemplate("blank", "T", "t");
    for (let i = 0; i < 3; i++) t = applyCommand(t, { op: "addSection", page: "home", type: "text" });
    expect(antiGenericCheck(t).some((x) => x.code === "repeated-type")).toBe(true);
  });
  it("passes a considered theme", () => {
    let t = createFromTemplate("blank", "Harbour Bakery", "harbour-bakery");
    t = applyCommand(t, { op: "updateDesign", patch: { brand: "#8a4b1f", bg: "#fbf7f2", surface: "#f1e8dc", text: "#2b2118", muted: "#6b5a49", fontHeading: "Georgia, serif", fontBody: "system-ui, sans-serif" } });
    const f = antiGenericCheck(t, full());
    expect(blockingFindings(f)).toEqual([]);
  });
});

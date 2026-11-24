import { describe, it, expect } from "vitest";
import { closed, opened, toggled, withState, type Dialog } from "../src/editor/dialogs.ts";

const s = (...n: Dialog[]) => new Set<Dialog>(n);

describe("open dialogs", () => {
  it("opens and closes one without touching the others, and gives back the same set when nothing changes", () => {
    expect([...opened(s("forms"), "images")].sort()).toEqual(["forms", "images"]);
    expect([...closed(s("forms", "images"), "forms")]).toEqual(["images"]);
    const same = s("forms"); expect(opened(same, "forms")).toBe(same); expect(closed(same, "images")).toBe(same);
  });
  it("toggles", () => {
    expect([...toggled(s(), "help")]).toEqual(["help"]); expect([...toggled(s("help"), "help")]).toEqual([]);
  });
  it("sets by a boolean (for a native <details> that reports its own state)", () => {
    expect([...withState(s(), "add", true)]).toEqual(["add"]); expect([...withState(s("add"), "add", false)]).toEqual([]);
  });
  it("does not change the set it was given", () => {
    const a = s("help"); opened(a, "forms"); closed(a, "help"); toggled(a, "help"); expect([...a]).toEqual(["help"]);
  });
});

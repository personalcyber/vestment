import { describe, it, expect } from "vitest";
import { DESKTOP_W, ZOOMS, cleanZoom, fitFor, scaledFrameHeight, readPref, readSet, writePref, writeSet, type KeyValueStore } from "../src/editor/viewPrefs.ts";

const store = (init: Record<string, string> = {}): KeyValueStore & { data: Record<string, string> } => {
  const data = { ...init };
  return { data, getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = v; } };
};
const broken: KeyValueStore = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };

describe("saved view preferences", () => {
  it("reads a saved value, and falls back when it is missing, not JSON, or storage is blocked", () => {
    expect(readPref(store({ k: '{"left":false}' }), "k", { left: true })).toEqual({ left: false });
    expect(readPref(store(), "k", 5)).toBe(5);
    expect(readPref(store({ k: "{oops" }), "k", 5)).toBe(5);
    expect(readPref(broken, "k", 5)).toBe(5);
  });
  it("writes JSON, and a blocked store does not throw", () => {
    const s = store(); writePref(s, "k", { a: 1 }); expect(s.data.k).toBe('{"a":1}');
    expect(() => writePref(broken, "k", 1)).not.toThrow();
  });
  it("keeps only the editor sizes that exist", () => {
    expect(ZOOMS).toEqual([100, 90, 80, 70]);
    expect(cleanZoom(80)).toBe(80); expect(cleanZoom(55)).toBe(100); expect(cleanZoom("x" as unknown as number)).toBe(100);
  });
  it("reads and writes a set of strings", () => {
    const s = store(); expect([...readSet(s, "g")]).toEqual([]);
    writeSet(s, "g", new Set(["a", "b"])); expect([...readSet(s, "g")]).toEqual(["a", "b"]);
    expect([...readSet(store({ g: "nope" }), "g")]).toEqual([]);
  });
});

describe("desktop preview scale", () => {
  it("shrinks the desktop page to fit a narrow pane, never enlarges, and leaves phone alone", () => {
    expect(DESKTOP_W).toBe(1280);
    expect(fitFor("desktop", 1000 + 32)).toBeCloseTo(1000 / 1280);
    expect(fitFor("desktop", 1280 + 32)).toBe(1); expect(fitFor("desktop", 2000)).toBe(1);
    expect(fitFor("phone", 600)).toBe(1);
    expect(fitFor("desktop", 0)).toBe(1); expect(fitFor("desktop", 20)).toBe(1);
  });
});

describe("scaledFrameHeight", () => {
  it("fills the pane but is never taller than a real browser window", () => {
    expect(scaledFrameHeight(0.5)).toBe("min(200%, 800px)");
    expect(scaledFrameHeight(1)).toBe("min(100%, 800px)");
  });
});

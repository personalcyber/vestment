import { describe, it, expect } from "vitest";
import { createThemeSession, type SessionApi } from "../src/editor/themeSession.ts";

const view = (head: number) => ({ id: "t1", siteId: "s1", head, canUndo: head > 0, canRedo: false, theme: {} }) as never;
/** A fake server: answers by path, records every call, and can be told to fail a path. */
function fake(answers: Record<string, unknown> = {}, failing: string[] = []) {
  const calls: string[] = [];
  const api: SessionApi = {
    get: async (p) => { calls.push("GET " + p); if (failing.includes(p)) throw new Error("boom " + p); return answers[p] as never; },
    post: async (p, body) => { calls.push("POST " + p + (body ? " " + JSON.stringify(body) : "")); if (failing.includes(p)) throw new Error("boom " + p); return answers[p] as never; },
  };
  const errors: string[] = []; const onError = (e: unknown) => errors.push((e as Error).message);
  return { api, calls, errors, onError };
}
const world = { "/api/themes/t1": view(1), "/api/sections": [{ type: "hero" }], "/api/sites": [{ id: "s1" }], "/api/my-sections": [{ id: "m1" }] };

describe("theme session", () => {
  it("loads the theme, the section list, the sites and the saved sections, and returns what the editor needs to start", async () => {
    const f = fake(world); const s = createThemeSession("t1", f.api, f.onError);
    const r = await s.load();
    expect(r?.view.head).toBe(1); expect(r?.sites).toEqual([{ id: "s1" }]);
    expect(s.getState()).toMatchObject({ meta: [{ type: "hero" }], sites: [{ id: "s1" }], mine: [{ id: "m1" }] }); expect(s.getState().view?.head).toBe(1);
  });
  it("a failed load reports the error and leaves the editor on its loading screen", async () => {
    const f = fake(world, ["/api/sections"]); const s = createThemeSession("t1", f.api, f.onError);
    expect(await s.load()).toBeNull(); expect(f.errors).toEqual(["boom /api/sections"]); expect(s.getState().view).toBeNull();
  });
  it("send posts the commands, shows the new theme and drops the old check report", async () => {
    const f = fake({ ...world, "/api/themes/t1/commands": view(2) }); const s = createThemeSession("t1", f.api, f.onError); await s.load();
    s.setReport({ ok: true, errors: [], warnings: [], buildWarnings: [] });
    expect(await s.send([{ op: "x" }])).toBe(true);
    expect(f.calls.at(-1)).toBe('POST /api/themes/t1/commands {"commands":[{"op":"x"}]}');
    expect(s.getState().view?.head).toBe(2); expect(s.getState().report).toBeNull();
  });
  it("a rejected command reports the error, returns false and keeps the theme as it was", async () => {
    const f = fake(world, ["/api/themes/t1/commands"]); const s = createThemeSession("t1", f.api, f.onError); await s.load();
    expect(await s.send([])).toBe(false); expect(f.errors).toEqual(["boom /api/themes/t1/commands"]); expect(s.getState().view?.head).toBe(1);
  });
  it("undo and redo post to their own paths and replace the theme", async () => {
    const f = fake({ ...world, "/api/themes/t1/undo": view(0), "/api/themes/t1/redo": view(1) }); const s = createThemeSession("t1", f.api, f.onError); await s.load();
    await s.hist("undo"); expect(s.getState().view?.head).toBe(0); await s.hist("redo"); expect(s.getState().view?.head).toBe(1);
    expect(f.calls.filter((c) => /undo|redo/.test(c))).toEqual(["POST /api/themes/t1/undo", "POST /api/themes/t1/redo"]);
  });
  it("replace (assistant, design panel) swaps the theme and clears the report; refresh fetches it again", async () => {
    const f = fake({ ...world, "/api/themes/t1": view(5) }); const s = createThemeSession("t1", f.api, f.onError);
    s.setReport({ ok: false, errors: [], warnings: [], buildWarnings: [] }); s.replace(view(3)); expect(s.getState().view?.head).toBe(3); expect(s.getState().report).toBeNull();
    await s.refresh(); expect(s.getState().view?.head).toBe(5);
  });
  it("validate stores the report, and reports a failure", async () => {
    const rep = { ok: true, errors: [], warnings: [], buildWarnings: [] };
    const f = fake({ "/api/themes/t1/validate": rep }); const s = createThemeSession("t1", f.api, f.onError); await s.validate(); expect(s.getState().report).toEqual(rep);
    const g = fake({}, ["/api/themes/t1/validate"]); const s2 = createThemeSession("t1", g.api, g.onError); await s2.validate(); expect(g.errors.length).toBe(1);
  });
  it("saving to the Wardrobe posts the section and reloads the saved list", async () => {
    const f = fake({ "/api/my-sections": [{ id: "m2" }] }); const s = createThemeSession("t1", f.api, f.onError);
    expect(await s.saveToWardrobe("Hero", "hero", { a: 1 })).toBe(true);
    expect(f.calls).toEqual(['POST /api/my-sections {"name":"Hero","type":"hero","settings":{"a":1}}', "GET /api/my-sections"]); expect(s.getState().mine).toEqual([{ id: "m2" }]);
    const g = fake({}, ["/api/my-sections"]); const s2 = createThemeSession("t1", g.api, g.onError); expect(await s2.saveToWardrobe("x", "hero", {})).toBe(false); expect(g.errors.length).toBe(1);
  });
  it("version history: open, save one, restore (which swaps the theme and closes), and a failed restore keeps the list", async () => {
    const list = [{ id: "v1", kind: "manual", label: null, created: 1 }];
    const f = fake({ "/api/themes/t1/versions": list, "/api/themes/t1/versions/v1/restore": view(7) }); const s = createThemeSession("t1", f.api, f.onError);
    await s.openVersions(); expect(s.getState().versions).toEqual(list);
    await s.saveVersion("before launch"); expect(f.calls).toContain('POST /api/themes/t1/versions {"label":"before launch"}');
    await s.restoreVersion("v1"); expect(s.getState().view?.head).toBe(7); expect(s.getState().versions).toBeNull();
    const g = fake({ "/api/themes/t1/versions": list }, ["/api/themes/t1/versions/v1/restore"]); const s2 = createThemeSession("t1", g.api, g.onError);
    await s2.openVersions(); await s2.restoreVersion("v1"); expect(g.errors.length).toBe(1); expect(s2.getState().versions).toEqual(list);
    s2.closeVersions(); expect(s2.getState().versions).toBeNull();
  });
  it("tells subscribers about every change, and stops after unsubscribe", async () => {
    const f = fake({ ...world, "/api/themes/t1/commands": view(2) }); const s = createThemeSession("t1", f.api, f.onError); let n = 0; const off = s.subscribe(() => { n++; });
    await s.load(); const afterLoad = n; expect(afterLoad).toBeGreaterThan(0); await s.send([]); expect(n).toBeGreaterThan(afterLoad);
    off(); const before = n; s.replace(view(9)); expect(n).toBe(before);
  });
});

import { describe, it, expect } from "vitest";
import { boot } from "./helpers.ts";

/**
 * Hono runs the first matching handler, so the order routes are registered in is behaviour. This pins the full list (method and path, in order)
 * so a refactor that moves routes between files cannot silently drop, add or reorder one. An intended route change: run `npx vitest run
 * apps/server/test/routes.test.ts -u` and commit the new routes.snap.txt in the same change.
 */
describe("registered routes", () => {
  it("are the same routes in the same order", async () => {
    const b = boot();
    const list = (b.app as unknown as { routes: { method: string; path: string }[] }).routes.map((r) => `${r.method} ${r.path}`).join("\n") + "\n";
    await expect(list).toMatchFileSnapshot("./routes.snap.txt");
  });
});

import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createServer, type Server } from "node:http";
import { boot, setupOwner } from "./helpers.ts";

type Seen = { url: string; auth?: string };
const mk = async (reply: (url: string) => unknown, seen: Seen[]) => {
  const s = createServer((req, res) => { seen.push({ url: req.url ?? "", auth: req.headers.authorization }); res.setHeader("content-type", "application/json"); const r = reply(req.url ?? ""); if (r === 500) { res.statusCode = 500; return res.end("{}"); } res.end(JSON.stringify(r)); });
  await new Promise<void>((r) => s.listen(0, "127.0.0.1", r)); return { s, url: `http://127.0.0.1:${(s.address() as any).port}/v1` };
};
let a: { s: Server; url: string }; let bSrv: { s: Server; url: string }; const seenA: Seen[] = [], seenB: Seen[] = []; let mode: "openai" | "ollama" | "down" | "many" = "openai";
beforeAll(async () => {
  a = await mk(() => mode === "down" ? 500 : mode === "ollama" ? { models: [{ name: "qwen3:8b" }, { name: "llama3.1:8b" }, { name: "llama3.1:8b" }] } : mode === "many" ? { data: Array.from({ length: 700 }, (_, i) => ({ id: `m-${String(i).padStart(3, "0")}` })) } : { data: [{ id: "zeta" }, { id: "alpha" }, { id: "Beta" }] }, seenA);
  bSrv = await mk(() => ({ data: [{ id: "other" }] }), seenB);
});
afterAll(() => { a.s.close(); bSrv.s.close(); });

async function world() { const b = boot(); const { c } = await setupOwner(b); return { c }; }

describe("model list for an identified provider", () => {
  it("lists the models of the provider and URL in the form, sorted, without saving anything", async () => {
    const { c } = await world(); mode = "openai";
    const r = await c.req("POST", "/api/ai/models", { provider: "custom", baseUrl: a.url }); expect(r.status).toBe(200);
    expect((await r.json()).models).toEqual(["alpha", "Beta", "zeta"]);
    expect((await c.json("GET", "/api/ai/config")).provider).toBe("ollama"); // nothing was saved
  });
  it("understands Ollama's own list shape and removes duplicates", async () => {
    const { c } = await world(); mode = "ollama";
    expect((await (await c.req("POST", "/api/ai/models", { provider: "ollama", baseUrl: a.url })).json()).models).toEqual(["llama3.1:8b", "qwen3:8b"]);
  });
  it("caps a very long list", async () => {
    const { c } = await world(); mode = "many";
    expect((await (await c.req("POST", "/api/ai/models", { provider: "openrouter", baseUrl: a.url })).json()).models.length).toBe(500);
  });
  it("reuses the saved key for the saved address only, never sending it elsewhere", async () => {
    const { c } = await world(); mode = "openai"; seenA.length = 0; seenB.length = 0;
    await c.req("PUT", "/api/ai/config", { provider: "custom", baseUrl: a.url, model: "alpha", apiKey: "sk-saved-123" });
    await c.req("POST", "/api/ai/models", { provider: "custom", baseUrl: a.url }); expect(seenA.at(-1)?.auth).toBe("Bearer sk-saved-123");
    await c.req("POST", "/api/ai/models", { provider: "custom", baseUrl: bSrv.url }); expect(seenB.at(-1)?.auth).toBeUndefined();
    await c.req("POST", "/api/ai/models", { provider: "custom", baseUrl: a.url, apiKey: "sk-typed" }); expect(seenA.at(-1)?.auth).toBe("Bearer sk-typed"); // a key typed in the form wins
  });
  it("answers clearly when the provider is down or the address is bad", async () => {
    const { c } = await world(); mode = "down";
    const down = await c.req("POST", "/api/ai/models", { provider: "custom", baseUrl: a.url }); expect(down.status).toBe(502); expect((await down.json()).error).toMatch(/500/);
    expect((await c.req("POST", "/api/ai/models", { provider: "custom", baseUrl: "http://127.0.0.1:1/v1" })).status).toBe(502);
    expect((await c.req("POST", "/api/ai/models", { provider: "custom", baseUrl: "ftp://x" })).status).toBe(400);
  });
});

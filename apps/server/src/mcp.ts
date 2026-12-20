import { VERSION } from "./version.ts";
import { z } from "zod";
import { inputSchema, isToolImage, toText, type Tool } from "./tools.ts";

const SUPPORTED = ["2025-06-18", "2025-03-26", "2024-11-05"];
type Id = string | number | null;
const err = (id: Id, code: number, message: string) => ({ jsonrpc: "2.0", id, error: { code, message } });
const ok = (id: Id, result: unknown) => ({ jsonrpc: "2.0", id, result });

/**
 * Minimal Model Context Protocol server (stateless Streamable HTTP, JSON responses).
 * Returns undefined for notifications (the HTTP layer answers 202).
 */
export async function handleRpc(msg: any, tools: Tool[], by: string, audit: (tool: string, ok: boolean) => void): Promise<unknown | undefined> {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return err(msg?.id ?? null, -32600, "Invalid JSON-RPC request");
  const isNotification = msg.id === undefined;
  const id: Id = isNotification ? null : msg.id;
  switch (msg.method) {
    case "initialize": {
      const asked = msg.params?.protocolVersion;
      return ok(id, { protocolVersion: SUPPORTED.includes(asked) ? asked : SUPPORTED[0], capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "ghost-editor", version: VERSION },
        instructions: "Build and edit Ghost themes. Start with list_themes or create_theme, use list_section_types before adding sections, change themes with edit_theme, check with validate_theme. Deploying replaces a live theme only with confirmReplace=true." });
    }
    case "ping": return ok(id, {});
    case "tools/list":
      return ok(id, { tools: tools.map((t) => ({ name: t.name, description: t.description, inputSchema: inputSchema(t), annotations: { readOnlyHint: t.readOnly, destructiveHint: t.destructive, idempotentHint: false, openWorldHint: false } })) });
    case "tools/call": {
      const name = msg.params?.name; const tool = tools.find((t) => t.name === name);
      if (!tool) return err(id, -32602, `Unknown tool: ${String(name).slice(0, 80)}`);
      const parsed = tool.schema.safeParse(msg.params?.arguments ?? {});
      if (!parsed.success) { audit(tool.name, false); return ok(id, { isError: true, content: [{ type: "text", text: "Invalid arguments: " + parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"} ${i.message}`).join("; ") }] }); }
      try { const r = await tool.run(parsed.data, by); audit(tool.name, true); return ok(id, { content: isToolImage(r) ? [{ type: "image", data: r.__image.data, mimeType: r.__image.mimeType }, { type: "text", text: r.note }] : [{ type: "text", text: toText(r) }] }); }
      catch (e) {
        audit(tool.name, false);
        const m = e instanceof z.ZodError ? e.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ") : (e as Error).message;
        return ok(id, { isError: true, content: [{ type: "text", text: m }] }); // tool errors are results, so the model can react
      }
    }
    default:
      if (isNotification) return undefined; // notifications/initialized, notifications/cancelled, …
      return err(id, -32601, `Method not found: ${msg.method.slice(0, 80)}`);
  }
}

/** Handle a request body (single message or batch). */
export async function handleMcpBody(body: unknown, tools: Tool[], by: string, audit: (tool: string, ok: boolean) => void): Promise<{ status: number; json?: unknown }> {
  if (Array.isArray(body)) {
    if (!body.length) return { status: 400, json: err(null, -32600, "Empty batch") };
    const out = (await Promise.all(body.map((m) => handleRpc(m, tools, by, audit)))).filter((r) => r !== undefined);
    return out.length ? { status: 200, json: out } : { status: 202 };
  }
  const r = await handleRpc(body, tools, by, audit);
  return r === undefined ? { status: 202 } : { status: 200, json: r };
}

import { z } from "zod";
import { inputSchema, toText, type Tool } from "./tools.ts";

export interface LlmConfig { baseUrl: string; model: string; apiKey?: string }
export type ContentPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };
export interface ChatMsg { role: "system" | "user" | "assistant" | "tool"; content: string | null | ContentPart[]; tool_calls?: any[]; tool_call_id?: string; name?: string }
export interface StepLog { tool: string; ok: boolean; summary: string }

export class LlmError extends Error {}

/** Provider presets. Everything speaks the OpenAI-compatible chat API (Ollama, OpenRouter, vLLM, LM Studio…). */
export const PROVIDERS: Record<string, { label: string; baseUrl: string; needsKey: boolean; model: string }> = {
  ollama: { label: "Ollama (local)", baseUrl: process.env.OLLAMA_URL ?? "http://127.0.0.1:11434/v1", needsKey: false, model: process.env.OLLAMA_MODEL ?? "llama3.1" },
  openrouter: { label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", needsKey: true, model: "anthropic/claude-sonnet-4.5" },
  custom: { label: "Custom OpenAI-compatible", baseUrl: "", needsKey: false, model: "" },
};

async function complete(cfg: LlmConfig, body: unknown, fetchImpl: typeof fetch): Promise<any> {
  let res: Response;
  try {
    res = await fetchImpl(`${cfg.baseUrl.replace(/\/+$/, "")}/chat/completions`, {
      method: "POST", signal: AbortSignal.timeout(180_000),
      headers: { "Content-Type": "application/json", ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}) }, body: JSON.stringify(body),
    });
  } catch (e) { throw new LlmError(`Could not reach the AI model at ${new URL(cfg.baseUrl).host} (${(e as any).cause?.code ?? (e as Error).message}). Is it running?`); }
  const text = await res.text();
  let j: any; try { j = JSON.parse(text); } catch { j = {}; }
  if (!res.ok) throw new LlmError(`The AI model returned ${res.status}${j?.error?.message ? `: ${String(j.error.message).slice(0, 200)}` : ""}`);
  if (!j?.choices?.[0]?.message) throw new LlmError("The AI model returned an unexpected response");
  return j.choices[0].message;
}

const parseArgs = (raw: unknown): unknown => { if (typeof raw !== "string") return raw ?? {}; try { return JSON.parse(raw || "{}"); } catch { return undefined; } };

/** Tool-calling loop. Tool errors go back to the model as tool results so it can correct itself. */
export async function runChat(o: { config: LlmConfig; system: string; messages: ChatMsg[]; tools: Tool[]; by: string; maxSteps?: number; fetchImpl?: typeof fetch }): Promise<{ reply: string; steps: StepLog[]; stoppedEarly: boolean }> {
  const fetchImpl = o.fetchImpl ?? fetch; const max = o.maxSteps ?? 8;
  const convo: ChatMsg[] = [{ role: "system", content: o.system }, ...o.messages];
  const toolDefs = o.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: inputSchema(t) } }));
  const steps: StepLog[] = [];
  for (let i = 0; i < max; i++) {
    const m = await complete(o.config, { model: o.config.model, messages: convo, tools: toolDefs, temperature: 0.2, stream: false }, fetchImpl);
    const calls: any[] = Array.isArray(m.tool_calls) ? m.tool_calls : [];
    if (!calls.length) return { reply: String(m.content ?? "").trim() || "(no reply)", steps, stoppedEarly: false };
    const withIds = calls.map((c, k) => ({ ...c, id: c.id ?? `call_${i}_${k}`, type: "function" }));
    convo.push({ role: "assistant", content: m.content ?? null, tool_calls: withIds });
    for (const c of withIds) {
      const name = String(c.function?.name ?? ""); const tool = o.tools.find((t) => t.name === name);
      let text: string; let ok = false;
      if (!tool) text = `Error: unknown tool "${name.slice(0, 60)}". Available: ${o.tools.map((t) => t.name).join(", ")}`;
      else {
        const args = parseArgs(c.function?.arguments);
        const parsed = args === undefined ? undefined : tool.schema.safeParse(args);
        if (!parsed) text = "Error: arguments were not valid JSON";
        else if (!parsed.success) text = "Error: invalid arguments: " + parsed.error.issues.map((x) => `${x.path.join(".") || "(root)"} ${x.message}`).join("; ");
        else {
          try { text = toText(await tool.run(parsed.data, o.by), 30_000); ok = true; }
          catch (e) { text = "Error: " + (e instanceof z.ZodError ? e.issues.map((x) => `${x.path.join(".")} ${x.message}`).join("; ") : (e as Error).message); }
        }
      }
      steps.push({ tool: name.slice(0, 60), ok, summary: ok ? "done" : text.slice(0, 200) });
      convo.push({ role: "tool", tool_call_id: c.id, name, content: text });
    }
  }
  return { reply: "I stopped after several steps without finishing. Your theme keeps any changes made so far (undo with Ctrl+Z).", steps, stoppedEarly: true };
}

/** One plain completion (no tools), for drafting short text. */
export async function simpleCompletion(config: LlmConfig, system: string, user: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const m = await complete(config, { model: config.model, messages: [{ role: "system", content: system }, { role: "user", content: user }], temperature: 0.4, stream: false }, fetchImpl);
  return String(m.content ?? "").trim();
}

/** Describe a picture for screen readers using a vision-capable model (the image is sent as a data URL). */
export async function describeImage(config: LlmConfig, dataUrl: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const system = "You write alt text for images on websites. Reply with ONLY the alt text: one plain sentence under 125 characters, no quotes, no label, no 'image of' or 'picture of'. Describe what is visible; do not guess names, brands or places unless text in the image shows them.";
  const m = await complete(config, { model: config.model, temperature: 0.2, stream: false, messages: [{ role: "system", content: system }, { role: "user", content: [{ type: "text", text: "Write the alt text for this image." }, { type: "image_url", image_url: { url: dataUrl } }] }] }, fetchImpl);
  return String(m.content ?? "").trim();
}

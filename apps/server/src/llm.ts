import { z } from "zod";
import { inputSchema, toText, type Tool } from "./tools.ts";
import { buildPostPrompt, parsePostDraft, trimReferences, type PostDraft, type PostLength, type PostReference } from "./postDraft.ts";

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

/** Local reasoning models (Qwen, Gemma and friends on Ollama) can spend minutes "thinking" before answering; for editing a theme that only slows things down. Ollama accepts reasoning_effort on its OpenAI-compatible API; OLLAMA_REASONING changes it (e.g. "low"), or set it empty to send nothing. */
export const reasoningParam = (cfg: LlmConfig): Record<string, string> => { if ((cfg as any).provider !== "ollama") return {}; const v = process.env.OLLAMA_REASONING ?? "none"; return v ? { reasoning_effort: v } : {}; };

async function complete(cfg: LlmConfig, body: unknown, fetchImpl: typeof fetch): Promise<any> {
  let res: Response; body = { ...(body as object), ...reasoningParam(cfg) };
  try {
    res = await fetchImpl(`${cfg.baseUrl.replace(/\/+$/, "")}/chat/completions`, {
      method: "POST", signal: AbortSignal.timeout(300_000),
      headers: { "Content-Type": "application/json", ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}) }, body: JSON.stringify(body),
    });
  } catch (e) { throw new LlmError(`Could not reach the AI model at ${new URL(cfg.baseUrl).host} (${(e as any).cause?.code ?? (e as Error).message}). Is it running?`); }
  const text = await res.text();
  let j: any; try { j = JSON.parse(text); } catch { j = {}; }
  if (!res.ok) throw new LlmError(`The AI model returned ${res.status}${j?.error?.message ? `: ${String(j.error.message).slice(0, 200)}` : ""}`);
  if (!j?.choices?.[0]?.message) throw new LlmError("The AI model returned an unexpected response");
  if (process.env.VESTMENT_LLM_DEBUG) console.error("[llm]", JSON.stringify({ finish: j.choices[0].finish_reason, content: String(j.choices[0].message.content ?? "").slice(0, 300), reasoning: String(j.choices[0].message.reasoning ?? j.choices[0].message.reasoning_content ?? "").slice(0, 200), tools: (j.choices[0].message.tool_calls ?? []).map((c: any) => c.function?.name) }));
  return j.choices[0].message;
}

const parseArgs = (raw: unknown): unknown => { if (typeof raw !== "string") return raw ?? {}; try { return JSON.parse(raw || "{}"); } catch { return undefined; } };

/** Some local models print their tool calls as text instead of using the API's tool_calls field (Qwen3-Coder's <function=…><parameter=…> blocks, or Hermes-style <tool_call>{json}</tool_call>). Read those so they still work. */
export function textToolCalls(content: string): { calls: { function: { name: string; arguments: string } }[]; rest: string } {
  const calls: { function: { name: string; arguments: string } }[] = []; let rest = content;
  for (const m of content.matchAll(/<function=([\w.-]{1,60})>([\s\S]*?)<\/function>/g)) {
    const args: Record<string, unknown> = {};
    for (const p of m[2].matchAll(/<parameter=([\w.-]{1,60})>([\s\S]*?)<\/parameter>/g)) { const raw = p[2].replace(/^\n|\n$/g, ""); try { args[p[1]] = JSON.parse(raw); } catch { args[p[1]] = raw; } }
    calls.push({ function: { name: m[1], arguments: JSON.stringify(args) } }); rest = rest.replace(m[0], "");
  }
  for (const m of content.matchAll(/<tool_call>\s*(\{[\s\S]*?\})\s*<\/tool_call>/g)) {
    try { const j = JSON.parse(m[1]); if (typeof j?.name === "string") { calls.push({ function: { name: j.name.slice(0, 60), arguments: JSON.stringify(j.arguments ?? j.parameters ?? {}) } }); rest = rest.replace(m[0], ""); } } catch { /* not a tool call */ }
  }
  return { calls, rest: rest.replace(/<\/?tool_call>/g, "").trim() };
}

/** Tool-calling loop. Tool errors go back to the model as tool results so it can correct itself. */
export async function runChat(o: { config: LlmConfig; system: string; messages: ChatMsg[]; tools: Tool[]; by: string; maxSteps?: number; fetchImpl?: typeof fetch }): Promise<{ reply: string; steps: StepLog[]; stoppedEarly: boolean }> {
  const fetchImpl = o.fetchImpl ?? fetch; const max = o.maxSteps ?? 8;
  const convo: ChatMsg[] = [{ role: "system", content: o.system }, ...o.messages];
  const toolDefs = o.tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: inputSchema(t) } }));
  const steps: StepLog[] = []; let nudges = 0;
  for (let i = 0; i < max; i++) {
    const m = await complete(o.config, { model: o.config.model, messages: convo, tools: toolDefs, temperature: 0.2, stream: false }, fetchImpl);
    let calls: any[] = Array.isArray(m.tool_calls) ? m.tool_calls : [];
    if (!calls.length && typeof m.content === "string" && /<function=|<tool_call>/.test(m.content)) { const t = textToolCalls(m.content); if (t.calls.length) { calls = t.calls; m.content = t.rest; } }
    if (!calls.length) {
      const said = String(m.content ?? "").trim();
      // Some models stop after announcing what they will do ("Let me check…") or after reading the theme, without ever calling the tool that does it. Ask them, twice at most, to carry on.
      const announced = !steps.some((x) => x.tool === "edit_theme" && x.ok) && /\b(let me|i'll|i will|i am going to|i'm going to|first,|next,)\b/i.test(said);
      if (nudges < 2 && (!said || announced)) { nudges++; convo.push({ role: "assistant", content: said || "(no answer)" }, { role: "user", content: "Carry on: call the tools now to make the change, then tell me in a sentence or two what you changed. Do not describe what you will do." }); continue; }
      return { reply: said || (steps.length ? "The model stopped without finishing or telling me what it did. Some models cannot use the editing tools reliably: if this keeps happening, pick a different model in AI & agents (Qwen 3 models worked well in testing). Anything it already changed is kept; Ctrl+Z undoes it." : "The model did not answer. If it keeps happening, pick a different model in AI & agents."), steps, stoppedEarly: false };
    }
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

/** Draft a post's excerpt from its text and, when the model can see pictures, its featured image. Falls back to text only if the model rejects the picture. */
export async function draftExcerpt(config: LlmConfig, input: { title: string; text: string; imageDataUrl?: string; imageAlt?: string }, fetchImpl: typeof fetch = fetch): Promise<string> {
  const system = "You write the short excerpt (teaser) that appears under a post's title on a website and in search and social previews. Reply with ONLY the excerpt: one or two plain sentences, at most 280 characters, in the same language as the post. Say what the reader will get, in an inviting, concrete tone. No quotes, no hashtags, no emoji, no label, and do not start with 'In this post', 'This article' or the title.";
  const body = `Title: ${input.title}\n${input.imageAlt ? `Featured image description: ${input.imageAlt}\n` : ""}\nContent:\n${input.text.slice(0, 6000)}`;
  const ask = async (parts: ContentPart[]) => String((await complete(config, { model: config.model, temperature: 0.4, stream: false, messages: [{ role: "system", content: system }, { role: "user", content: parts }] }, fetchImpl)).content ?? "").trim();
  const text: ContentPart = { type: "text", text: body };
  let out: string;
  if (input.imageDataUrl) { try { out = await ask([text, { type: "image_url", image_url: { url: input.imageDataUrl } }]); } catch (e) { if (!(e instanceof LlmError)) throw e; out = await ask([text]); } } else out = await ask([text]);
  return out.replace(/^["“'‘]+|["”'’]+$/g, "").replace(/\s+/g, " ").slice(0, 300).trim();
}

/** Describe a picture for screen readers using a vision-capable model (the image is sent as a data URL). */
export async function describeImage(config: LlmConfig, dataUrl: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const system = "You write alt text for images on websites. Reply with ONLY the alt text: one plain sentence under 125 characters, no quotes, no label, no 'image of' or 'picture of'. Describe what is visible; do not guess names, brands or places unless text in the image shows them.";
  const m = await complete(config, { model: config.model, temperature: 0.2, stream: false, messages: [{ role: "system", content: system }, { role: "user", content: [{ type: "text", text: "Write the alt text for this image." }, { type: "image_url", image_url: { url: dataUrl } }] }] }, fetchImpl);
  return String(m.content ?? "").trim();
}

/** The post creator's first draft: title, excerpt and a body with marked placeholders for pictures, video and other elements. Writes nothing anywhere. */
export async function draftPost(config: LlmConfig, input: { brief: string; audience?: string; tone?: string; length: PostLength; siteTitle?: string; references?: PostReference[] }, fetchImpl: typeof fetch = fetch): Promise<PostDraft> {
  const references = trimReferences(input.references ?? []); const { system, user } = buildPostPrompt({ ...input, references });
  const m = await complete(config, { model: config.model, temperature: 0.6, stream: false, messages: [{ role: "system", content: system }, { role: "user", content: user }] }, fetchImpl);
  try { return parsePostDraft(String(m.content ?? ""), { allowedLinks: references.map((r) => r.url) }); } catch (e) { throw new LlmError((e as Error).message); }
}

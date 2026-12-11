import { decrypt, encrypt } from "./crypto.ts";

/**
 * Slack as a delivery channel for form digests: one incoming-webhook URL per site. The URL is a secret (whoever holds it can post to the channel),
 * so it is stored encrypted under the KEK, bound to its site, and never returned: the editor only learns that one is set and its last characters.
 */
type Kv = { get(k: string): string | undefined; set(k: string, v: string | null): unknown };
export type SlackPoster = (url: string, text: string) => Promise<void>;
const key = (siteId: string) => `slack:site:${siteId}`;
export const slackAad = (siteId: string) => `slack:site:${siteId}`;

/** Only Slack's own incoming-webhook endpoint is accepted, so the server can never be pointed at an internal address. */
export function checkWebhook(raw: unknown): string {
  const s = typeof raw === "string" ? raw.trim() : "";
  let u: URL; try { u = new URL(s); } catch { throw new Error("Paste the whole webhook URL from Slack, starting with https://hooks.slack.com/services/"); }
  if (u.protocol !== "https:" || u.hostname !== "hooks.slack.com" || u.port || u.username || u.password || u.search || u.hash || !/^\/services\/T[A-Za-z0-9]+\/B[A-Za-z0-9]+\/[A-Za-z0-9]+$/.test(u.pathname))
    throw new Error("That is not a Slack incoming webhook URL. It looks like https://hooks.slack.com/services/T…/B…/…");
  return u.toString();
}
export function readSlack(kv: Kv, kek: Buffer, siteId: string): string | null {
  const raw = kv.get(key(siteId)); if (!raw) return null;
  try { return decrypt(kek, raw, slackAad(siteId)); } catch { return null; }
}
export const hasSlack = (kv: Kv, siteId: string) => !!kv.get(key(siteId));
/** What the editor, REST API and tools may see. */
export function slackView(kv: Kv, kek: Buffer, siteId: string): { configured: boolean; hint: string | null } {
  const u = readSlack(kv, kek, siteId); return u ? { configured: true, hint: `…${u.slice(-4)}` } : { configured: false, hint: null };
}
export function writeSlack(kv: Kv, kek: Buffer, siteId: string, url: unknown): void { kv.set(key(siteId), encrypt(kek, checkWebhook(url), slackAad(siteId))); }
export function clearSlack(kv: Kv, siteId: string): void { kv.set(key(siteId), null); }

/** Slack formatting: `&`, `<` and `>` are control characters (a visitor must not be able to write `<!channel>`). */
export const slackEscape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Posts one message. Tests replace it; the default is a plain HTTPS POST that never follows redirects. */
export const webhookPoster: SlackPoster = async (url, text) => {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }), redirect: "error", signal: AbortSignal.timeout(10_000) });
  if (!res.ok) { const body = (await res.text().catch(() => "")).slice(0, 80); throw new Error(`Slack answered ${res.status}${body ? ` (${body.replace(/[\r\n]+/g, " ")})` : ""}`); }
};

import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { decrypt, encrypt } from "./crypto.ts";

/**
 * Mattermost as a delivery channel for form digests: one incoming-webhook URL per site. Like Slack's, the URL is a secret, so it is stored encrypted under the
 * KEK, bound to its site, and never returned: the editor only learns that one is set and its last characters.
 *
 * Mattermost is self-hosted, so (unlike Slack) there is no single host to allow. To keep the server from being pointed at an internal address, a URL must be
 * `https://<host>[/prefix]/hooks/<26 characters>` and its host must not be loopback, private, link-local or otherwise internal, checked when it is saved and
 * again (after DNS) when a message is posted. `VESTMENT_MATTERMOST_ALLOW_PRIVATE=1` lifts that for a Mattermost on the same private network or Docker host; only then is plain `http:` accepted too.
 */
type Kv = { get(k: string): string | undefined; set(k: string, v: string | null): unknown };
export type MattermostPoster = (url: string, text: string) => Promise<void>;
const key = (siteId: string) => `mattermost:site:${siteId}`;
export const mattermostAad = (siteId: string) => `mattermost:site:${siteId}`;
const allowPrivate = () => process.env.VESTMENT_MATTERMOST_ALLOW_PRIVATE === "1";

/** True for addresses that are not on the public internet (IPv4 and IPv6, including IPv4-mapped forms). */
export function isInternalAddress(addr: string): boolean {
  let a = addr.toLowerCase().replace(/^\[|\]$/g, "").split("%")[0];
  const mapped = a.match(/^::ffff:(?:(\d+\.\d+\.\d+\.\d+)|([0-9a-f]{1,4}):([0-9a-f]{1,4}))$/);
  if (mapped) a = mapped[1] ?? `${parseInt(mapped[2], 16) >> 8}.${parseInt(mapped[2], 16) & 255}.${parseInt(mapped[3], 16) >> 8}.${parseInt(mapped[3], 16) & 255}`;
  if (isIP(a) === 4) {
    const [p, q] = a.split(".").map(Number);
    return p === 0 || p === 10 || p === 127 || (p === 100 && q >= 64 && q <= 127) || (p === 169 && q === 254) || (p === 172 && q >= 16 && q <= 31) || (p === 192 && q === 168) || (p === 192 && q === 0) || (p === 198 && (q === 18 || q === 19)) || p >= 224;
  }
  if (isIP(a) === 6) return a === "::" || a === "::1" || /^f[cd]/.test(a) || /^fe[89ab]/.test(a) || /^ff/.test(a) || a.startsWith("64:ff9b:") || a.startsWith("2001:db8");
  return false;
}
const internalName = (h: string) => { const n = h.toLowerCase().replace(/\.$/, ""); return n === "localhost" || n.endsWith(".localhost") || n.endsWith(".local") || n.endsWith(".internal") || !n.includes(".") && isIP(n.replace(/^\[|\]$/g, "")) === 0; };

export function checkWebhook(raw: unknown): string {
  const s = typeof raw === "string" ? raw.trim() : "";
  const shape = "It looks like https://chat.example.com/hooks/<26 letters and digits>";
  let u: URL; try { u = new URL(s); } catch { throw new Error(`Paste the whole incoming webhook URL from Mattermost. ${shape}`); }
  const priv = allowPrivate();
  if ((u.protocol !== "https:" && !(priv && u.protocol === "http:")) || !u.hostname || u.username || u.password || u.search || u.hash || !/^(?:\/[A-Za-z0-9._~-]+)*\/hooks\/[a-z0-9]{26}$/.test(u.pathname))
    throw new Error(`That is not a Mattermost incoming webhook URL. ${shape}`);
  if (!priv && (internalName(u.hostname) || isInternalAddress(u.hostname)))
    throw new Error("That address is on a private or internal network, so this server will not post to it. If your Mattermost runs there, set VESTMENT_MATTERMOST_ALLOW_PRIVATE=1 on the server.");
  return u.toString();
}
export function readMattermost(kv: Kv, kek: Buffer, siteId: string): string | null {
  const raw = kv.get(key(siteId)); if (!raw) return null;
  try { return decrypt(kek, raw, mattermostAad(siteId)); } catch { return null; }
}
export const hasMattermost = (kv: Kv, siteId: string) => !!kv.get(key(siteId));
/** What the editor, REST API and tools may see. */
export function mattermostView(kv: Kv, kek: Buffer, siteId: string): { configured: boolean; hint: string | null } {
  const u = readMattermost(kv, kek, siteId); return u ? { configured: true, hint: `…${u.slice(-4)}` } : { configured: false, hint: null };
}
export function writeMattermost(kv: Kv, kek: Buffer, siteId: string, url: unknown): void { kv.set(key(siteId), encrypt(kek, checkWebhook(url), mattermostAad(siteId))); }
export function clearMattermost(kv: Kv, siteId: string): void { kv.set(key(siteId), null); }

/**
 * Mattermost renders Markdown and notifies people for `@name`, `@channel`, `@all` and `@here`: visitor text is escaped so it can do neither
 * (a zero-width space after every `@`, a backslash before each Markdown punctuation character).
 */
export const mattermostEscape = (s: string) => s.replace(/@/g, "@\u200b").replace(/[\\`*_~[\]()<>|#!{}]/g, "\\$&").replace(/^([-+]|\d+[.)]) /gm, "\\$1 ").replace(/:(?=[a-z0-9_+-]+:)/gi, ":\u200b");

/** Posts one message. Tests replace it; the default refuses internal addresses (after DNS), never follows redirects, and gives up after 10 s. */
export const mattermostWebhookPoster: MattermostPoster = async (url, text) => {
  const u = new URL(url);
  if (!allowPrivate()) {
    const host = u.hostname.replace(/^\[|\]$/g, "");
    const addrs = isIP(host) ? [host] : (await lookup(host, { all: true }).catch(() => { throw new Error("The Mattermost address could not be resolved"); })).map((a) => a.address);
    if (!addrs.length || addrs.some(isInternalAddress)) throw new Error("The Mattermost address points to a private or internal network");
  }
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }), redirect: "error", signal: AbortSignal.timeout(10_000) });
  if (!res.ok) { const body = (await res.text().catch(() => "")).slice(0, 80); throw new Error(`Mattermost answered ${res.status}${body ? ` (${body.replace(/[\r\n]+/g, " ")})` : ""}`); }
};

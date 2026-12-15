import type { Context } from "hono";

/** How the editor learns a visitor's address. `true` = last X-Forwarded-For entry (one proxy you control); "cloudflare" = CF-Connecting-IP from a Cloudflare tunnel. */
export type TrustProxy = boolean | "cloudflare";

/** Parses VESTMENT_TRUST_PROXY: "1" (X-Forwarded-For), "cloudflare", anything else is off. */
export const parseTrustProxy = (v: string | undefined): TrustProxy => (v === "cloudflare" ? "cloudflare" : v === "1");

/** True for loopback, private, link-local and unique-local addresses (and IPv4-mapped forms of them): where a tunnel connector or local proxy connects from. */
export function isPrivateAddress(a: string): boolean {
  const s = a.toLowerCase().replace(/^::ffff:/, "");
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(s)) { const [x, y] = s.split(".").map(Number); return x === 10 || x === 127 || (x === 172 && y >= 16 && y <= 31) || (x === 192 && y === 168) || (x === 169 && y === 254); }
  return s === "::1" || /^f[cd][0-9a-f]{2}:/.test(s) || /^fe[89ab][0-9a-f]:/.test(s);
}

/**
 * The visitor's address. Cloudflare mode honours CF-Connecting-IP only when the connection itself comes from a local or private address
 * (cloudflared connects out from inside the host or Docker network); a direct request with a forged header is ignored. With no socket
 * (in-process requests) the peer is "local", which counts as private.
 */
export function clientIpOf(c: Context, trust: TrustProxy): string {
  const peer: string = (c.env as any)?.incoming?.socket?.remoteAddress ?? "local";
  if (trust === "cloudflare") { const h = c.req.header("cf-connecting-ip")?.trim(); if (h && h.length <= 45 && (peer === "local" || isPrivateAddress(peer))) return h; return peer; }
  if (trust) { const h = c.req.header("x-forwarded-for")?.split(",").pop()?.trim(); if (h) return h; }
  return peer;
}

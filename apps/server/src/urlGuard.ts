/**
 * Which web addresses a person may ask the research server to read. This is a first check on OUR side, before an address is signed:
 * it refuses anything that is plainly on a private network. The page itself is fetched by the owner's Firecrawl server, which resolves
 * names and follows redirects on its own, so this narrows the risk and does not replace running Firecrawl without access to internal networks.
 */
import { isIP } from "node:net";
import { lookup } from "node:dns/promises";

export type UrlCheck = { ok: true; url: string } | { ok: false; reason: string };
export type Resolve = (host: string) => Promise<string[]>;

const PRIVATE_MSG = "That address is on a private network and can't be read";

/** Parse an IPv4 address in dotted form into four numbers, or undefined. */
const v4 = (s: string): number[] | undefined => { const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s); if (!m) return undefined; const n = m.slice(1).map(Number); return n.every((x) => x <= 255) ? n : undefined; };

/** True for loopback, private, link-local (cloud metadata), carrier-grade NAT, multicast, reserved and unspecified addresses, IPv4 and IPv6. */
export function isPrivateIp(ip: string): boolean {
  const s = ip.toLowerCase().replace(/^\[|\]$/g, "").split("%")[0];
  const a = v4(s);
  if (a) { const [p, q] = a; return p === 0 || p === 10 || p === 127 || (p === 100 && q >= 64 && q <= 127) || (p === 169 && q === 254) || (p === 172 && q >= 16 && q <= 31) || (p === 192 && q === 168) || (p === 192 && q === 0) || (p === 198 && (q === 18 || q === 19)) || p >= 224; }
  if (isIP(s) !== 6) return true; // not an address we understand: treat as unsafe
  const mapped = /^(?:0{0,4}:){0,5}:?(?:ffff:)?(\d+\.\d+\.\d+\.\d+)$/.exec(s) ?? /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(s);
  if (mapped) return isPrivateIp(mapped[1]);
  const hex = /^(?:0{0,4}:){0,5}:?ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(s); // ::ffff:7f00:1 style
  if (hex) { const hi = parseInt(hex[1], 16), lo = parseInt(hex[2], 16); return isPrivateIp(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`); }
  if (s === "::" || s === "::1") return true;
  const first = parseInt(s.split(":")[0] || "0", 16);
  return (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80 || (first & 0xff00) === 0xff00 || (first & 0xffc0) === 0xfec0; // unique-local, link-local, multicast, site-local
}

const INTERNAL_NAME = /(^|\.)(localhost|local|internal|intranet|lan|home|corp|localdomain)$/i;

/** Checks that need no network: scheme, credentials, internal-looking names and IP literals. */
export function checkResearchUrl(raw: string): UrlCheck {
  let u: URL; try { u = new URL(String(raw).trim()); } catch { return { ok: false, reason: "That does not look like a web address" }; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return { ok: false, reason: "Only http and https addresses can be read" };
  if (u.username || u.password) return { ok: false, reason: "Addresses with a name or password in them can't be read" };
  const host = u.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!host) return { ok: false, reason: "That does not look like a web address" };
  if (isIP(host)) return isPrivateIp(host) ? { ok: false, reason: PRIVATE_MSG } : { ok: true, url: u.href };
  if (/^\d+$/.test(host) || /^0x/i.test(host) || /^[\d.x]+$/i.test(host)) return { ok: false, reason: PRIVATE_MSG }; // numeric forms the URL parser did not turn into dotted form
  if (!host.includes(".") || INTERNAL_NAME.test(host)) return { ok: false, reason: PRIVATE_MSG };
  return { ok: true, url: u.href };
}

const systemResolve: Resolve = async (host) => (await lookup(host, { all: true })).map((r) => r.address);

/** The full check: the offline rules, then every address the name resolves to must be public. A name that does not resolve is refused. */
export async function checkResearchUrlResolved(raw: string, resolve: Resolve = systemResolve): Promise<UrlCheck> {
  const c = checkResearchUrl(raw); if (!c.ok) return c;
  const host = new URL(c.url).hostname.replace(/^\[|\]$/g, "");
  if (isIP(host)) return c;
  let addrs: string[]; try { addrs = await resolve(host); } catch { return { ok: false, reason: "That address could not be found" }; }
  if (!addrs.length) return { ok: false, reason: "That address could not be found" };
  return addrs.some(isPrivateIp) ? { ok: false, reason: PRIVATE_MSG } : c;
}

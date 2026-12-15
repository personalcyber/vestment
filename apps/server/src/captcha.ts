import { createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { sha256 } from "./crypto.ts";

/**
 * Optional CAPTCHA for public forms. Three providers:
 * - "selfhosted": a proof of work served from this editor (ALTCHA-style, no third-party script). Costs a bot CPU time; it does not prove a human.
 * - "turnstile" and "hcaptcha": the visitor's browser talks to the provider, and this server asks the provider whether the answer is good.
 */
export const THIRD_PARTY = ["turnstile", "hcaptcha"] as const;
export type Provider = "turnstile" | "hcaptcha" | "selfhosted";
export const DEFAULT_CHOICES = ["off", "turnstile", "hcaptcha", "selfhosted"] as const;

const VERIFY_URL = { turnstile: "https://challenges.cloudflare.com/turnstile/v0/siteverify", hcaptcha: "https://api.hcaptcha.com/siteverify" } as const;
/** The field the provider's widget adds to the form. */
export const RESPONSE_FIELD = { turnstile: "cf-turnstile-response", hcaptcha: "h-captcha-response" } as const;
/** The numbers the self-hosted challenge hides its answer in: a bigger range costs a visitor's browser more hashes (about 50,000 on average). */
export const MAX_NUMBER = 100_000;
export const CHALLENGE_TTL = 10 * 60_000;

export type CaptchaSettings = { default: string; sites: Record<string, string>; secrets: Record<string, string> };

/** The site-wide setup, read from the encrypted integration keys. The secrets stay on the server; only default and sites go to the theme. */
export function captchaSettings(integKey: (n: string) => string | undefined, kvGet: (k: string) => string | undefined): CaptchaSettings {
  const d = kvGet("captcha_default") ?? "off";
  const sites: Record<string, string> = {}; const secrets: Record<string, string> = {};
  for (const p of THIRD_PARTY) { const s = integKey(`${p}Site`); if (s) sites[p] = s; const k = integKey(`${p}Secret`); if (k) secrets[p] = k; }
  return { default: (DEFAULT_CHOICES as readonly string[]).includes(d) ? d : "off", sites, secrets };
}

/** What a form is protected with: its own choice, or the site default. "" means unprotected (including a third-party provider that is missing a key). */
export function providerFor(choice: unknown, cfg: CaptchaSettings): Provider | "" {
  const p = !choice || choice === "site" ? cfg.default : String(choice);
  if (p === "selfhosted") return p;
  if ((p === "turnstile" || p === "hcaptcha") && cfg.sites[p] && cfg.secrets[p]) return p;
  return "";
}

const mac = (secret: string, salt: string, challenge: string) => createHmac("sha256", secret).update(`cap:${salt}:${challenge}`).digest("hex");

export type Challenge = { algorithm: "SHA-256"; challenge: string; salt: string; maxnumber: number; signature: string };
/** A challenge for one form: the visitor's browser must find the number n (0..maxnumber) whose SHA-256 of salt+n equals `challenge`. The salt carries the form and the expiry and the signature covers both. */
export function makeChallenge(secret: string, formId: string, at: number): Challenge {
  const salt = `${randomBytes(12).toString("hex")}?f=${formId}&e=${at + CHALLENGE_TTL}`;
  const challenge = sha256(salt + randomInt(0, MAX_NUMBER + 1));
  return { algorithm: "SHA-256", challenge, salt, maxnumber: MAX_NUMBER, signature: mac(secret, salt, challenge) };
}

/** Checks a posted answer (base64 JSON). `seen` records the challenge as used and answers false when it was already used. */
export function checkSolution(secret: string, formId: string, payload: unknown, at: number, seen: (id: string, exp: number) => boolean): boolean {
  if (typeof payload !== "string" || !payload || payload.length > 2000) return false;
  let p: any; try { p = JSON.parse(Buffer.from(payload, "base64").toString("utf8")); } catch { return false; }
  if (!p || typeof p.salt !== "string" || typeof p.challenge !== "string" || typeof p.signature !== "string" || !Number.isInteger(p.number) || p.number < 0 || p.number > MAX_NUMBER) return false;
  const m = /\?f=([\w]+)&e=(\d+)$/.exec(p.salt); if (!m || m[1] !== formId || Number(m[2]) < at) return false;
  const want = Buffer.from(mac(secret, p.salt, p.challenge)), got = Buffer.from(p.signature);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return false;
  if (sha256(p.salt + p.number) !== p.challenge) return false;
  return seen(p.signature, Number(m[2])); // a solved challenge works once
}

/** "ok" (the provider accepts it), "failed" (it refuses it) or "unreachable" (no usable answer: the entry is then flagged, not turned away). The visitor's address is not sent. */
export async function verifyRemote(provider: "turnstile" | "hcaptcha", secret: string, token: unknown, timeoutMs = 5000): Promise<"ok" | "failed" | "unreachable"> {
  if (typeof token !== "string" || !token || token.length > 4096) return "failed";
  try {
    const r = await fetch(VERIFY_URL[provider], { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: new URLSearchParams({ secret, response: token }), signal: AbortSignal.timeout(timeoutMs) });
    if (!r.ok) return "unreachable";
    const j = await r.json() as { success?: boolean; "error-codes"?: string[] };
    if (j.success === true) return "ok";
    // A wrong secret or a provider-side fault is not the visitor's mistake: don't lock people out for it.
    return (j["error-codes"] ?? []).some((e) => /invalid-input-secret|missing-input-secret|internal-error|sitekey-secret-mismatch/.test(e)) ? "unreachable" : "failed";
  } catch { return "unreachable"; }
}

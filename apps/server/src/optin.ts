import { createHmac, timingSafeEqual } from "node:crypto";

/** Double opt-in for waitlists: a signup stays "unconfirmed" (no Ghost member) until the visitor opens the emailed link and presses Confirm. */
export const CONFIRM_TTL = 48 * 3600_000;
/** Unconfirmed entries are removed this long after the signup. */
export const UNCONFIRMED_KEEP = 7 * 24 * 3600_000;
/** Confirmation emails: per address per day, per client address per hour, and per form per hour. Above a limit nothing is sent and nothing is stored. */
export const MAIL_LIMIT_ADDRESS_DAY = 3, MAIL_LIMIT_IP_HOUR = 5, MAIL_LIMIT_FORM_HOUR = 100;

const mac = (salt: string, formId: string, entryId: string, exp: number) => createHmac("sha256", salt).update(`c:${formId}:${entryId}:${exp}`).digest("hex").slice(0, 32);
/** A signed, expiring token for one entry of one form. Nothing about it is stored. */
export const makeConfirmToken = (salt: string, formId: string, entryId: string, at: number) => { const exp = at + CONFIRM_TTL; return `${entryId}.${exp}.${mac(salt, formId, entryId, exp)}`; };
export function readConfirmToken(salt: string, formId: string, token: unknown, at: number): { entryId: string } | "bad" | "expired" {
  const m = typeof token === "string" ? /^(s_[a-f0-9]{10})\.(\d{10,15})\.([a-f0-9]{32})$/.exec(token) : null; if (!m) return "bad";
  const want = Buffer.from(mac(salt, formId, m[1], Number(m[2]))), got = Buffer.from(m[3]);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return "bad";
  return Number(m[2]) < at ? "expired" : { entryId: m[1] };
}

export const confirmEmail = (siteName: string, link: string) => ({
  subject: `Confirm your signup to ${siteName}`,
  text: `Someone, hopefully you, asked to join the waitlist of ${siteName} with this address.\n\nTo confirm, open this link and press the Confirm button (it works for 48 hours):\n\n${link}\n\nIf this wasn't you, ignore this email: nothing happens unless you confirm, and your address is removed after a few days.\n`,
});

const esc = (t: string) => t.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]!));
/** The small public page behind the emailed link. With `confirm`, it holds the button that posts the token back (so a mail scanner opening the link confirms nothing). */
export const confirmPage = (title: string, text: string, confirm?: { action: string; token: string; label: string }) =>
  `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title><body style="font-family:system-ui;max-width:32rem;margin:4rem auto;padding:0 1rem"><h1>${esc(title)}</h1><p>${esc(text)}</p>${confirm ? `<form method="post" action="${esc(confirm.action)}"><input type="hidden" name="t" value="${esc(confirm.token)}"><button type="submit" style="font:inherit;padding:.6rem 1.2rem">${esc(confirm.label)}</button></form>` : ""}</body>`;

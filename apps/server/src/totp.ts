import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const base32Encode = (buf: Uint8Array): string => { let bits = 0, val = 0, out = ""; for (const b of buf) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } } if (bits > 0) out += B32[(val << (5 - bits)) & 31]; return out; };
export const base32Decode = (s: string): Buffer => { let bits = 0, val = 0; const out: number[] = []; for (const ch of s.replace(/[\s=-]/g, "").toUpperCase()) { const i = B32.indexOf(ch); if (i < 0) throw new Error("Not a base32 secret"); val = (val << 5) | i; bits += 5; if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; } } return Buffer.from(out); };
export const newTotpSecret = (): string => base32Encode(randomBytes(20));

/** RFC 6238 / RFC 4226: HMAC-SHA1, 6 digits. `step` is the 30-second counter. */
export function totpCode(secretBase32: string, step: number): string {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step)); const h = createHmac("sha1", base32Decode(secretBase32)).update(msg).digest();
  const o = h[h.length - 1] & 15; const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1_000_000).padStart(6, "0");
}
export const TOTP_STEP_MS = 30_000;
/** Accepts the previous, current and next step; a step that was already used (`lastStep`) is rejected so a code works once. */
export function verifyTotp(secretBase32: string, code: string, nowMs: number, lastStep: number | null): { ok: boolean; step: number } {
  const clean = code.replace(/\s/g, ""); const cur = Math.floor(nowMs / TOTP_STEP_MS);
  if (!/^\d{6}$/.test(clean)) return { ok: false, step: cur };
  for (const s of [cur - 1, cur, cur + 1]) {
    if (lastStep !== null && s <= lastStep) continue;
    const want = Buffer.from(totpCode(secretBase32, s)); const got = Buffer.from(clean);
    if (want.length === got.length && timingSafeEqual(want, got)) return { ok: true, step: s };
  }
  return { ok: false, step: cur };
}
export const otpauthUri = (issuer: string, account: string, secretBase32: string): string =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secretBase32}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;

const RC_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"; // no look-alikes (i, l, o, 0, 1)
/** Ten single-use codes, shown once as xxxxx-xxxxx. */
export function newRecoveryCodes(n = 10): string[] { return Array.from({ length: n }, () => { const b = randomBytes(10); const c = Array.from(b, (x) => RC_ALPHABET[x % RC_ALPHABET.length]).join(""); return `${c.slice(0, 5)}-${c.slice(5)}`; }); }
export const normalizeRecovery = (c: string) => c.toLowerCase().replace(/[\s-]/g, "");

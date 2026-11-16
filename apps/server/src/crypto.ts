import { createCipheriv, createDecipheriv, createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

/** Load the 32-byte key-encryption-key: env GHOSTBUILDER_KEK (hex/base64) or a 0600 key file (generated on first run). */
export function loadKek(keyFile: string, env: string | undefined = process.env.GHOSTBUILDER_KEK): Buffer {
  const parse = (s: string) => {
    const t = s.trim();
    const b = /^[0-9a-f]{64}$/i.test(t) ? Buffer.from(t, "hex") : Buffer.from(t, "base64");
    if (b.length !== 32) throw new Error("KEK must be 32 bytes (64 hex chars or base64)");
    return b;
  };
  if (env) return parse(env);
  if (existsSync(keyFile)) return parse(readFileSync(keyFile, "utf8"));
  mkdirSync(dirname(keyFile), { recursive: true });
  const k = randomBytes(32);
  writeFileSync(keyFile, k.toString("hex"), { mode: 0o600 });
  return k;
}

/** AES-256-GCM. Output: v1.<iv>.<tag>.<ciphertext> (base64url). `aad` binds a ciphertext to its row. */
export function encrypt(kek: Buffer, plaintext: string, aad = ""): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", kek, iv);
  if (aad) c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(plaintext, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), ct.toString("base64url")].join(".");
}
export function decrypt(kek: Buffer, blob: string, aad = ""): string {
  const [v, iv, tag, ct] = blob.split(".");
  if (v !== "v1" || !iv || !tag || !ct) throw new Error("Bad ciphertext");
  const d = createDecipheriv("aes-256-gcm", kek, Buffer.from(iv, "base64url"));
  if (aad) d.setAAD(Buffer.from(aad));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(ct, "base64url")), d.final()]).toString("utf8");
}

const scryptAsync = (pw: string, salt: Buffer) =>
  new Promise<Buffer>((res, rej) => scrypt(pw, salt, 64, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? rej(e) : res(k))));
export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("base64url")}$${(await scryptAsync(pw, salt)).toString("base64url")}`;
}
export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [alg, salt, hash] = stored.split("$");
  if (alg !== "scrypt" || !salt || !hash) return false;
  const expect = Buffer.from(hash, "base64url");
  const got = await scryptAsync(pw, Buffer.from(salt, "base64url"));
  return got.length === expect.length && timingSafeEqual(got, expect);
}
export const sha256 = (s: string | Uint8Array) => createHash("sha256").update(s).digest("hex");
export const newToken = (prefix = "") => prefix + randomBytes(32).toString("base64url");

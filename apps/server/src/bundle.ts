import { createCipheriv, createDecipheriv, randomBytes, scrypt } from "node:crypto";
import { HttpError } from "./errors.ts";

const MAGIC = Buffer.from("VSTB1");
export const MIN_PASSPHRASE = 12;
const kdf = (pass: string, salt: Buffer) => new Promise<Buffer>((res, rej) => scrypt(pass.normalize("NFKC"), salt, 32, { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 }, (e, k) => (e ? rej(e) : res(k))));

/** Seal bytes under a passphrase: VSTB1 | salt(16) | iv(12) | tag(16) | AES-256-GCM ciphertext. The magic is authenticated too. */
export async function sealBundle(plain: Uint8Array, passphrase: string): Promise<Buffer> {
  if (passphrase.length < MIN_PASSPHRASE) throw new HttpError(400, `The passphrase needs at least ${MIN_PASSPHRASE} characters.`);
  const salt = randomBytes(16), iv = randomBytes(12), c = createCipheriv("aes-256-gcm", await kdf(passphrase, salt), iv);
  c.setAAD(MAGIC); const ct = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([MAGIC, salt, iv, c.getAuthTag(), ct]);
}

export async function openBundle(file: Uint8Array, passphrase: string): Promise<Buffer> {
  const b = Buffer.from(file.buffer, file.byteOffset, file.byteLength);
  if (b.length < MAGIC.length + 44 || !b.subarray(0, MAGIC.length).equals(MAGIC)) throw new HttpError(400, "That file is not a Vestment migration bundle.");
  const salt = b.subarray(5, 21), iv = b.subarray(21, 33), tag = b.subarray(33, 49), ct = b.subarray(49);
  try {
    const d = createDecipheriv("aes-256-gcm", await kdf(passphrase, salt), iv); d.setAAD(MAGIC); d.setAuthTag(tag);
    return Buffer.concat([d.update(ct), d.final()]);
  } catch { throw new HttpError(400, "Wrong passphrase, or the file is damaged."); }
}

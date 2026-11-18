import { createHash, generateKeyPairSync, randomBytes, sign, type KeyObject } from "node:crypto";

// A tiny software passkey (ES256, "none" attestation) so the server can be tested without a browser.
const cbor = (v: any): Buffer => {
  const head = (major: number, n: number) => (n < 24 ? Buffer.from([(major << 5) | n]) : n < 256 ? Buffer.from([(major << 5) | 24, n]) : Buffer.from([(major << 5) | 25, n >> 8, n & 255]));
  if (typeof v === "number") return v >= 0 ? head(0, v) : head(1, -1 - v);
  if (typeof v === "string") { const b = Buffer.from(v); return Buffer.concat([head(3, b.length), b]); }
  if (Buffer.isBuffer(v)) return Buffer.concat([head(2, v.length), v]);
  const entries = v instanceof Map ? [...v.entries()] : Object.entries(v);
  return Buffer.concat([head(5, entries.length), ...entries.flatMap(([k, x]) => [cbor(k), cbor(x)])]);
};
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest();

export class SoftKey {
  id = randomBytes(16); private priv: KeyObject; private pub: Buffer; counter = 0;
  constructor(public rpId: string, public origin: string, private opts: { userVerified?: boolean } = {}) {
    const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" }); this.priv = privateKey;
    const jwk = publicKey.export({ format: "jwk" }) as any; this.pub = cbor(new Map<any, any>([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, "base64url")], [-3, Buffer.from(jwk.y, "base64url")]]));
  }
  get credentialId() { return this.id.toString("base64url"); }
  private flags(extra = 0) { return (this.opts.userVerified === false ? 0x01 : 0x05) | extra; }
  private authData(extra: number, attested: boolean) {
    const counter = Buffer.alloc(4); counter.writeUInt32BE(this.counter);
    const base = Buffer.concat([sha(this.rpId), Buffer.from([this.flags(extra)]), counter]);
    if (!attested) return base; const len = Buffer.alloc(2); len.writeUInt16BE(this.id.length);
    return Buffer.concat([base, Buffer.alloc(16), len, this.id, this.pub]);
  }
  register(challenge: string, origin = this.origin) {
    const clientDataJSON = Buffer.from(JSON.stringify({ type: "webauthn.create", challenge, origin, crossOrigin: false }));
    const attestationObject = cbor({ fmt: "none", attStmt: {}, authData: this.authData(0x40, true) });
    return { id: this.credentialId, rawId: this.credentialId, type: "public-key", response: { clientDataJSON: clientDataJSON.toString("base64url"), attestationObject: attestationObject.toString("base64url"), transports: ["internal"] }, clientExtensionResults: {}, authenticatorAttachment: "platform" };
  }
  authenticate(challenge: string, o: { origin?: string; counter?: number } = {}) {
    this.counter = o.counter ?? this.counter + 1;
    const clientDataJSON = Buffer.from(JSON.stringify({ type: "webauthn.get", challenge, origin: o.origin ?? this.origin, crossOrigin: false })); const authData = this.authData(0, false);
    const signature = sign("sha256", Buffer.concat([authData, sha(clientDataJSON)]), this.priv);
    return { id: this.credentialId, rawId: this.credentialId, type: "public-key", response: { clientDataJSON: clientDataJSON.toString("base64url"), authenticatorData: authData.toString("base64url"), signature: signature.toString("base64url"), userHandle: undefined }, clientExtensionResults: {}, authenticatorAttachment: "platform" };
  }
}

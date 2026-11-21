import { Unzip, UnzipInflate } from "fflate";
import { Theme } from "./model.ts";
import type { Files } from "./engine.ts";

/** The file that makes a deployed theme importable again. At the zip root: Ghost serves only assets/ to the public. */
export const MANIFEST_FILE = "vestment.json";
/** Name used before the rename to Vestment; still read so themes deployed earlier can be imported. */
export const LEGACY_MANIFEST_FILE = "ghostbuilder.json";
export const MANIFEST_FORMAT = 1;
export type ImageMeta = { alt: string; credit: string };

const ASSET_REF = /asset:([a-f0-9]{8,64}\.[a-z0-9]{2,5})/g;
/** A Google Calendar "secret address": anyone holding it can read the calendar, so it never goes into a manifest. */
const PRIVATE_ICAL = /\/calendar\/ical\/[^"\s]*\/private-/;
const IMAGE_FILE = /^[a-f0-9]{8,64}\.[a-z0-9]{2,5}$/;
const UNSAFE_NAME = /(^|\/)\.\.(\/|$)|^\/|\\|^[a-zA-Z]:/;

/** Add the manifest to a built theme: the stored model, and alt text and credit for each picture it uses, plus the uploaded fonts. Never holds credentials (private calendar addresses are blanked). */
export function withManifest(files: Files, theme: Theme, imageMeta: (file: string) => ImageMeta | undefined): void {
  const safe: Theme = JSON.parse(JSON.stringify(theme), (_k, v) => (typeof v === "string" && PRIVATE_ICAL.test(v) ? "" : v));
  const images: Record<string, ImageMeta> = {}; const fonts: string[] = [];
  for (const m of JSON.stringify(safe).matchAll(ASSET_REF)) {
    const f = m[1];
    if (files.has(`assets/images/${f}`)) { if (!images[f]) images[f] = imageMeta(f) ?? { alt: "", credit: "" }; }
    else if (files.has(`assets/fonts/${f}`) && !fonts.includes(f)) fonts.push(f);
  }
  files.set(MANIFEST_FILE, JSON.stringify({ format: MANIFEST_FORMAT, generator: "Vestment", theme: safe, images, fonts }));
}

export type ReadResult =
  | { ok: true; theme: Theme; images: Map<string, { bytes: Uint8Array } & ImageMeta>; fonts: Map<string, { bytes: Uint8Array }> }
  | { ok: false; reason: "not-a-zip" | "no-manifest" | "unsafe" | "too-large" | "bad-manifest" | "newer-format"; message: string };

const fail = (reason: Extract<ReadResult, { ok: false }>["reason"], message: string): ReadResult => ({ ok: false, reason, message });
const text = (v: unknown) => (typeof v === "string" ? v.slice(0, 300) : "");

class Abort extends Error { constructor(public reason: "unsafe" | "too-large") { super(reason); } }
const concat = (chunks: Uint8Array[], n: number) => { const out = new Uint8Array(n); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; } return out; };

/** Read the manifest and its pictures and fonts from a downloaded theme zip. The zip is untrusted: names are checked as entries appear, and the bytes actually produced are counted while inflating, so a header that lies about sizes cannot make this do unbounded work. With `images: false` (listing) only the manifest is inflated. */
export function readManifest(zip: Uint8Array, limits: { bytes?: number; entries?: number; images?: boolean } = {}): ReadResult {
  const maxBytes = limits.bytes ?? 50 * 1024 * 1024, maxEntries = limits.entries ?? 5000, wantMedia = limits.images !== false;
  if (!(zip.length > 4 && zip[0] === 0x50 && zip[1] === 0x4b)) return fail("not-a-zip", "That file is not a readable theme zip.");
  let entries = 0, declared = 0, produced = 0; const got = new Map<string, Uint8Array>();
  try {
    const u = new Unzip(); u.register(UnzipInflate);
    u.onfile = (f) => {
      entries++; declared += f.originalSize ?? 0;
      if (UNSAFE_NAME.test(f.name)) throw new Abort("unsafe");
      if (entries > maxEntries || declared > maxBytes) throw new Abort("too-large");
      const media = wantMedia && (f.name.startsWith("assets/images/") || f.name.startsWith("assets/fonts/"));
      if (f.name !== MANIFEST_FILE && f.name !== LEGACY_MANIFEST_FILE && !media) return;
      const chunks: Uint8Array[] = []; let n = 0;
      f.ondata = (err, chunk, final) => {
        if (err) throw err;
        n += chunk.length; produced += chunk.length; if (produced > maxBytes) throw new Abort("too-large");
        chunks.push(chunk); if (final) got.set(f.name, concat(chunks, n));
      };
      f.start();
    };
    u.push(zip, true);
  } catch (e) {
    if (e instanceof Abort) return e.reason === "unsafe" ? fail("unsafe", "The theme zip contains file names that are not allowed.") : fail("too-large", "The theme zip is larger than the importer accepts.");
    return fail("not-a-zip", "That file is not a readable theme zip.");
  }
  const raw = got.get(MANIFEST_FILE) ?? got.get(LEGACY_MANIFEST_FILE);
  if (!raw) return fail("no-manifest", "This theme has no Vestment manifest. Redeploy it once from the editor that built it, then import.");
  let m: any; try { m = JSON.parse(new TextDecoder().decode(raw)); } catch { return fail("bad-manifest", "The theme's manifest is not valid."); }
  if (typeof m?.format === "number" && m.format > MANIFEST_FORMAT) return fail("newer-format", "This theme was made by a newer Vestment; update this editor to import it.");
  if (m?.format !== MANIFEST_FORMAT) return fail("bad-manifest", "The theme's manifest is not valid.");
  const parsed = Theme.safeParse(m.theme);
  if (!parsed.success) { const i = parsed.error.issues[0]; return fail("bad-manifest", `The theme's manifest is not valid: ${i?.path.length ? `${i.path.join(".")}: ` : ""}${i?.message ?? "unknown problem"}.`); }
  const images = new Map<string, { bytes: Uint8Array } & ImageMeta>(); const fonts = new Map<string, { bytes: Uint8Array }>();
  for (const [file, meta] of Object.entries(m.images && typeof m.images === "object" ? m.images : {})) {
    const bytes = IMAGE_FILE.test(file) ? got.get(`assets/images/${file}`) : undefined; if (!bytes) continue;
    images.set(file, { bytes, alt: text((meta as any)?.alt), credit: text((meta as any)?.credit) });
  }
  for (const file of Array.isArray(m.fonts) ? m.fonts : []) { const bytes = typeof file === "string" && IMAGE_FILE.test(file) ? got.get(`assets/fonts/${file}`) : undefined; if (bytes) fonts.set(file, { bytes }); }
  return { ok: true, theme: parsed.data, images, fonts };
}

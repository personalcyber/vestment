import { unzipSync } from "fflate";
import { Theme } from "./model.ts";
import type { Files } from "./engine.ts";

/** The file that makes a deployed theme importable again. At the zip root: Ghost serves only assets/ to the public. */
export const MANIFEST_FILE = "ghostbuilder.json";
export const MANIFEST_FORMAT = 1;
export type ImageMeta = { alt: string; credit: string };

const ASSET_REF = /asset:([a-f0-9]{8,64}\.[a-z0-9]{2,5})/g;
const IMAGE_FILE = /^[a-f0-9]{8,64}\.[a-z0-9]{2,5}$/;
const UNSAFE_NAME = /(^|\/)\.\.(\/|$)|^\/|\\|^[a-zA-Z]:/;

/** Add the manifest to a built theme: the stored model, and alt text and credit for each picture it uses. Never holds credentials. */
export function withManifest(files: Files, theme: Theme, imageMeta: (file: string) => ImageMeta | undefined): void {
  const images: Record<string, ImageMeta> = {};
  for (const m of JSON.stringify(theme).matchAll(ASSET_REF)) {
    const f = m[1]; if (images[f] || !files.has(`assets/images/${f}`)) continue;
    images[f] = imageMeta(f) ?? { alt: "", credit: "" };
  }
  files.set(MANIFEST_FILE, JSON.stringify({ format: MANIFEST_FORMAT, generator: "GhostBuilder", theme, images }));
}

export type ReadResult =
  | { ok: true; theme: Theme; images: Map<string, { bytes: Uint8Array } & ImageMeta> }
  | { ok: false; reason: "not-a-zip" | "no-manifest" | "unsafe" | "too-large" | "bad-manifest" | "newer-format"; message: string };

const fail = (reason: Extract<ReadResult, { ok: false }>["reason"], message: string): ReadResult => ({ ok: false, reason, message });
const text = (v: unknown) => (typeof v === "string" ? v.slice(0, 300) : "");

/** Read the manifest and its pictures from a downloaded theme zip. The zip is untrusted: names are checked and sizes counted before anything is inflated. */
export function readManifest(zip: Uint8Array, limits: { bytes?: number; entries?: number } = {}): ReadResult {
  const maxBytes = limits.bytes ?? 50 * 1024 * 1024, maxEntries = limits.entries ?? 5000;
  let entries = 0, total = 0, unsafe = false, large = false;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(zip, {
      filter: (f) => {
        entries++; total += f.originalSize;
        if (UNSAFE_NAME.test(f.name)) unsafe = true;
        if (entries > maxEntries || total > maxBytes) large = true;
        return !unsafe && !large && (f.name === MANIFEST_FILE || f.name.startsWith("assets/images/"));
      },
    });
  } catch { return fail("not-a-zip", "That file is not a readable theme zip."); }
  if (unsafe) return fail("unsafe", "The theme zip contains file names that are not allowed.");
  if (large) return fail("too-large", "The theme zip is larger than the importer accepts.");
  const raw = files[MANIFEST_FILE];
  if (!raw) return fail("no-manifest", "This theme has no GhostBuilder manifest. Redeploy it once from the editor that built it, then import.");
  let m: any; try { m = JSON.parse(new TextDecoder().decode(raw)); } catch { return fail("bad-manifest", "The theme's manifest is not valid."); }
  if (typeof m?.format === "number" && m.format > MANIFEST_FORMAT) return fail("newer-format", "This theme was made by a newer GhostBuilder; update this editor to import it.");
  if (m?.format !== MANIFEST_FORMAT) return fail("bad-manifest", "The theme's manifest is not valid.");
  const parsed = Theme.safeParse(m.theme);
  if (!parsed.success) return fail("bad-manifest", `The theme's manifest is not valid: ${parsed.error.issues[0]?.message ?? "unknown problem"}.`);
  const images = new Map<string, { bytes: Uint8Array } & ImageMeta>();
  for (const [file, meta] of Object.entries(m.images && typeof m.images === "object" ? m.images : {})) {
    const bytes = IMAGE_FILE.test(file) ? files[`assets/images/${file}`] : undefined; if (!bytes) continue;
    images.set(file, { bytes, alt: text((meta as any)?.alt), credit: text((meta as any)?.credit) });
  }
  return { ok: true, theme: parsed.data, images };
}
